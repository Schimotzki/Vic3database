function bindTopbarNavigationMenus() {
  const desktopHover = window.matchMedia("(min-width: 1001px) and (hover: hover) and (pointer: fine)");
  const groups = [...document.querySelectorAll(".topbar-nav-group")];
  const closeTimers = new Map();
  const openTimers = new Map();
  const closeOthers = (current) => groups.forEach((group) => {
    if (group !== current) {
      group.open = false;
      delete group.dataset.clickOpen;
    }
  });
  const cancelClose = (group) => {
    const timer = closeTimers.get(group);
    if (timer) clearTimeout(timer);
    closeTimers.delete(group);
  };
  const scheduleClose = (group) => {
    cancelClose(group);
    closeTimers.set(group, setTimeout(() => {
      group.open = false;
      closeTimers.delete(group);
    }, 180));
  };
  const syncHoverState = () => {
    groups.forEach((group) => {
      group.onpointerenter = null;
      group.onpointerleave = null;
      cancelClose(group);
      clearTimeout(openTimers.get(group));
    });
    if (!desktopHover.matches) return;
    groups.forEach((group) => {
      group.onpointerenter = () => {
        cancelClose(group);
        clearTimeout(openTimers.get(group));
        openTimers.set(group, setTimeout(() => {
          closeOthers(group);
          group.open = true;
        }, 80));
      };
      group.onpointerleave = () => {
        clearTimeout(openTimers.get(group));
        delete group.dataset.clickOpen;
        scheduleClose(group);
      };
    });
  };
  syncHoverState();
  desktopHover.addEventListener?.("change", syncHoverState);
  groups.forEach((group) => {
    group.querySelector("summary")?.addEventListener("click", (event) => {
      if (!desktopHover.matches || event.detail === 0) return;
      event.preventDefault();
      clearTimeout(openTimers.get(group));
      cancelClose(group);
      const wasClickedOpen = group.dataset.clickOpen === "true";
      closeOthers(group);
      group.open = !wasClickedOpen;
      group.dataset.clickOpen = String(group.open);
    });
    group.addEventListener("toggle", () => { if (group.open) closeOthers(group); });
    group.addEventListener("focusout", (event) => {
      if (!desktopHover.matches) return;
      if (!group.contains(event.relatedTarget)) group.open = false;
    });
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".topbar-nav")) closeTopbarNavigationMenus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      const openGroup = document.querySelector(".topbar-nav .topbar-nav-group[open]");
      closeTopbarNavigationMenus();
      openGroup?.querySelector("summary")?.focus();
    }
  });
}

function bindNavigationDrawer() {
  const drawer = document.querySelector("#navigationDrawer");
  const trigger = document.querySelector("#navigationDrawerButton");
  const content = document.querySelector("#navigationDrawerContent");
  const library = document.querySelector("#navigationDrawerLibrary");
  const language = document.querySelector("#navigationDrawerLanguage");
  if (!drawer || !trigger || !content || !library || !language) return;
  const narrow = window.matchMedia("(max-width: 1000px)");
  trigger.addEventListener("click", () => {
    closeTopbarNavigationMenus();
    const groups = [...document.querySelectorAll(".topbar-nav > .topbar-nav-group")];
    if (groups.length > 0) {
      content.replaceChildren(...groups.map((group) => {
        const clone = group.cloneNode(true);
        clone.open = false;
        return clone;
      }));
    } else {
      const flatButtons = [...document.querySelectorAll(".topbar-nav > button[data-nav-view], .topbar-nav > button[data-nav-tool], .topbar-nav > button[data-nav-route]")];
      const flatGroup = document.createElement("div");
      flatGroup.className = "navigation-drawer-flat-links";
      for (const btn of flatButtons) {
        const clone = btn.cloneNode(true);
        clone.hidden = false;
        flatGroup.appendChild(clone);
      }
      content.replaceChildren(flatGroup);
    }
    const librarySource = els.librarySelect || document.querySelector("#standaloneLibrarySelect");
    library.innerHTML = librarySource?.innerHTML || "";
    library.value = librarySource?.value || "vic3";
    language.value = localeRuntime.current;
    drawer.showModal();
    document.querySelector("#navigationDrawerClose")?.focus();
  });
  document.querySelector("#navigationDrawerClose")?.addEventListener("click", () => drawer.close());
  drawer.addEventListener("click", (event) => {
    if (event.target === drawer) drawer.close();
    const button = event.target.closest("[data-nav-view], [data-nav-tool], [data-nav-route]");
    if (!button || button.disabled) return;
    drawer.close();
    void navigateTopbarButton(button);
  });
  content.addEventListener("toggle", (event) => {
    const group = event.target;
    if (group.open) content.querySelectorAll("details[open]").forEach((other) => { if (other !== group) other.open = false; });
  }, true);
  drawer.addEventListener("close", () => {
    content.replaceChildren();
    if (narrow.matches) trigger.focus();
  });
  narrow.addEventListener?.("change", () => { if (!narrow.matches && drawer.open) drawer.close(); });
  library.addEventListener("change", () => {
    const librarySource = els.librarySelect || document.querySelector("#standaloneLibrarySelect");
    if (!librarySource) return;
    librarySource.value = library.value;
    librarySource.dispatchEvent(new Event("change", { bubbles: true }));
  });
  language.addEventListener("change", () => { void switchLocale(language.value); });
}

let routeNavigationSeq = 0;
let lastNavigatedHref = typeof location !== "undefined" ? location.href : "";

function syncLastNavigatedHref() {
  if (typeof location !== "undefined") {
    lastNavigatedHref = location.href;
  }
}

function preApplyRouteForLoading(parts = []) {
  const seg = parts[0] || "";
  if (!seg || seg === "search" || seg === "settings" || seg === "about") return;
  let nextView = seg;
  let nextDetailKind = seg;
  if (["state-region", "strategic-region", "geographic-region"].includes(seg)) {
    nextView = "region";
    nextDetailKind = "stateRegion";
  } else if (seg === "region") {
    nextDetailKind = parts[1] === "statistics" ? "stateStatistics" : "stateRegion";
  } else if (seg === "culture") {
    nextDetailKind = parts[1] === "incorporation" ? "cultureIncorporation" : "culture";
  } else if (seg === "company") {
    nextDetailKind = parts[1] === "solver" ? "companySolver" : parts[1] === "composer" ? "companyComposer" : "company";
  } else if (seg === "building") {
    nextDetailKind = parts[1] === "output" ? "outputCalculator" : parts[1] === "planner" ? "industryPlanner" : "building";
  } else if (seg === "goods" && parts[1] === "needs") {
    nextView = "goods";
    nextDetailKind = "goods";
  } else if (seg === "qualifications") {
    nextView = "pop";
    nextDetailKind = "pop";
  }
  if (!siteViewAvailable(nextView) || !siteRouteAvailable(seg)) return;
  const targetChunks = typeof dataChunksForCurrentRoute === "function" ? dataChunksForCurrentRoute() : [];
  const hasPendingChunk = typeof isDataChunkPending === "function" && targetChunks.some((k) => isDataChunkPending(k));
  const viewChanged = nextView !== state.view;
  if (!viewChanged && !hasPendingChunk) return;

  if (viewChanged) {
    changeBoard(nextView, nextDetailKind);
  }
  if (nextView === "character") {
    const rawTab = parts[1] === "traits" ? "traits" : parts[1] === "name-pools" ? "name-pools" : "characters";
    const allowedTab = (typeof siteCharacterTabAvailable !== "function" || siteCharacterTabAvailable(rawTab)) ? rawTab : "characters";
    state.characterTab = allowedTab;
    state.selectedCharacter = "";
    state.selectedCharacterTrait = "";
    state.selectedNamePool = "";
  } else if (nextView === "law") {
    state.lawTab = parts[1] === "amendments" ? "amendments" : "laws";
    state.selectedLaw = "";
    state.selectedLawAmendment = "";
    state.detailKind = state.lawTab === "amendments" ? "lawAmendment" : "law";
  } else if (nextView === "military") {
    const branch = parts[1] === "navy" ? "navy" : parts[1] === "general" ? "general" : "army";
    state.militaryBranch = branch;
    state.militaryTopic = branch === "navy"
      ? (parts[2] === "modifications" ? "modifications" : "ships")
      : branch === "general"
        ? "overview"
        : (parts[2] === "mobilization" ? "mobilization" : "units");
    state.selectedCombatUnit = "";
    state.selectedMobilizationOption = "";
    state.selectedShipType = "";
    state.selectedShipModification = "";
  } else if (nextView === "goods") {
    if (parts[1] === "needs") {
      state.goodsPanel = "needs";
      state.needsTable = parts[2] === "wealth" ? "wealth" : "substitutes";
      state.selectedGood = "";
      state.selectedPrestigeGood = "";
    } else if (parts[1] === "prestige") {
      state.goodsPanel = "prestige";
      state.selectedGood = "";
      state.selectedPrestigeGood = parts[2] ? decodeURIComponent(parts[2]) : "";
    } else {
      state.goodsPanel = "list";
    }
  } else if (nextView === "pop") {
    if (parts[1] === "needs") {
      nextView = "goods";
      state.goodsPanel = "needs";
      state.needsTable = parts[2] === "wealth" ? "wealth" : "substitutes";
      state.view = "goods";
      state.detailKind = "goods";
    } else if (parts[1] === "calculator") {
      state.popTab = "calculator";
      state.selectedPopType = "";
    } else if (parts[1] === "modifiers") {
      state.popTab = "modifiers";
      state.selectedPopType = "";
      state.selectedPopModifier = parts[2] ? decodeURIComponent(parts[2]) : "";
    } else {
      state.popTab = "professions";
      state.selectedPopType = (parts[1] === "professions" || parts[1] === "qualifications") && parts[2] ? decodeURIComponent(parts[2]) : "";
    }
  }
  if (els.countryList) els.countryList.innerHTML = "";
  if (els.detail) els.detail.innerHTML = "";
  if (els.resultCount) els.resultCount.textContent = "";
  if (els.activeHint) els.activeHint.textContent = "";
  render();
}

async function navigateTopbarButton(button) {
  closeTopbarNavigationMenus();
  if (button.dataset.navTool) {
    const navToken = ++routeNavigationSeq;
    pushHash(button.dataset.navTool);
    const toolSegment = button.dataset.navTool.replace(/^\/+/, "").split("/")[0];
    const nextDetailKind = button.dataset.navTool === "/building/planner"
      ? "industryPlanner"
      : button.dataset.navTool === "/building/output"
        ? "outputCalculator"
        : (toolSegment === "region" ? "stateStatistics" : toolSegment === "culture" ? "cultureIncorporation" : toolSegment);
    if (toolSegment && siteViewAvailable(toolSegment)) {
      changeBoard(toolSegment, nextDetailKind);
      render();
    }
    if (button.dataset.navTool === "/building/planner" || button.dataset.navTool === "/building/output") {
      await ensureDataChunksForRoute();
      if (navToken !== routeNavigationSeq) return;
    }
    await applyHash();
    if (navToken !== routeNavigationSeq) return;
  } else if (button.dataset.navRoute) {
    const route = button.dataset.navRoute;
    const parentView = button.dataset.navParentView || route.replace(/^\/+/, "").split("/")[0];
    if (!parentView || !siteViewAvailable(parentView)) return;
    const navToken = ++routeNavigationSeq;
    hideTransientOverlays();
    if (!state.globalSearchDialogOpen) {
      state.globalSearch = "";
      state.selectedGlobalResult = "";
      if (els.globalSearchDialogInput) els.globalSearchDialogInput.value = "";
    }
    pushHash(route);
    preApplyRouteForLoading(routeHashParts().parts);
    try {
      await ensureDataChunksForRoute();
      if (navToken !== routeNavigationSeq) return;
      await applyHash();
      if (navToken !== routeNavigationSeq) return;
      renderStrategicRegionFilterOptions();
      renderSortOptions();
    } finally {
      if (typeof visibleDataChunkWaiters === "number" && visibleDataChunkWaiters === 0) {
        document.body.classList.remove("data-loading");
      }
    }
  } else {
    await setView(button.dataset.navView);
  }
  render();
}

function closeTopbarNavigationMenus() {
  document.querySelectorAll(".topbar-nav-group[open]").forEach((group) => {
    group.open = false;
  });
}

function activeTopbarToolRoute() {
  if (state.view === "culture" && state.detailKind === "cultureIncorporation") {
    return typeof cultureIncorporationRoutePath === "function" ? cultureIncorporationRoutePath() : "/culture/incorporation";
  }
  if (state.view === "region" && state.detailKind === "stateStatistics") {
    return typeof stateStatisticsRoutePath === "function" ? stateStatisticsRoutePath() : "/region/statistics";
  }
  if (state.view === "company" && state.detailKind === "companySolver") {
    return typeof companySolverRoutePath === "function" ? companySolverRoutePath() : "/company/solver";
  }
  if (state.view === "company" && state.detailKind === "companyComposer") {
    return typeof companyComposerRoutePath === "function" ? companyComposerRoutePath() : "/company/composer";
  }
  if (state.view === "building" && state.detailKind === "outputCalculator") {
    return typeof outputCalcRoutePath === "function" ? outputCalcRoutePath() : "/building/output";
  }
  if (state.view === "building" && state.detailKind === "industryPlanner") {
    return typeof industryPlannerRoutePath === "function" ? industryPlannerRoutePath() : "/building/planner";
  }
  return "";
}

function activeTopbarSubroute() {
  if (state.view === "character" && state.characterTab === "traits") return "/character/traits";
  if (state.view === "character" && state.characterTab === "name-pools") return "/character/name-pools";
  if (state.view === "building" && state.detailKind === "outputCalculator") return "/building/output";
  if (state.view === "building" && state.detailKind === "industryPlanner") return "/building/planner";
  if (state.view === "goods" && state.goodsPanel === "prestige") {
    return "/goods/prestige";
  }
  if (state.view === "goods" && state.goodsPanel === "needs") {
    return state.needsTable === "wealth" ? "/goods/needs/wealth" : "/goods/needs/substitutes";
  }
  if (state.view === "pop") {
    if (state.popTab === "calculator") return "/qualifications/calculator";
    if (state.popTab === "modifiers") return "/qualifications/modifiers";
    return "";
  }
  if (state.view === "law" && state.lawTab === "amendments") return "/law/amendments";
  if (state.view === "military") return `/military/${state.militaryBranch || "army"}`;
  return "";
}

function syncTopbarNavigationGroups() {
  const activeTool = activeTopbarToolRoute();
  const activeToolPath = activeTool ? activeTool.split("?")[0] : "";
  const activeSub = activeTopbarSubroute();
  document.querySelectorAll(".topbar-nav-group").forEach((group) => {
    const current = activeToolPath
      ? ([...group.querySelectorAll("[data-nav-tool]")].some((button) => button.dataset.navTool === activeToolPath)
        || (Boolean(activeSub) && [...group.querySelectorAll("[data-nav-route]")].some((button) => button.dataset.navRoute === activeSub)))
      : ([...group.querySelectorAll("[data-nav-view]")].some((button) => button.dataset.navView === state.view)
        || (Boolean(activeSub) && [...group.querySelectorAll("[data-nav-route]")].some((button) => button.dataset.navRoute === activeSub)));
    group.classList.toggle("is-current", current);
  });
}

function isMapView(view) {
  return ["country", "culture", "region"].includes(view);
}

function isContentView(view) {
  return ["company", "ideology", "party", "law", "technology", "event", "journal", "decision", "character"].includes(view);
}

function routeHashParts() {
  if (typeof parseCurrentRoute === "function") {
    return parseCurrentRoute();
  }
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  return {
    parts: path.split("/").filter(Boolean),
    query: new URLSearchParams(query),
  };
}

function mapFullscreenRequested() {
  return routeHashParts().query.get("map") === "fullscreen";
}

const countryDetailTabKeys = ["variants", "society", "regions", "resources", "technology", "laws", "diplomacy", "interest-groups", "flavor", "characters"];
const countryInterestGroupTabKeys = ["ig_armed_forces", "ig_devout", "ig_industrialists", "ig_intelligentsia", "ig_landowners", "ig_petty_bourgeoisie", "ig_rural_folk", "ig_trade_unions"];
const countryFlavorTabKeys = ["journal", "event", "decision"];

function countryDetailRoute(tag, tab = "variants", subtab = "", flavorTab = "") {
  const params = new URLSearchParams();
  if (countryDetailTabKeys.includes(tab) && tab !== "variants") params.set("tab", tab);
  if (tab === "interest-groups" && countryInterestGroupTabKeys.includes(subtab)) params.set("ig", subtab);
  if (tab === "flavor" && countryFlavorTabKeys.includes(flavorTab)) params.set("flavor", flavorTab);
  const query = params.toString();
  return `/country/${encodeURIComponent(tag)}${query ? `?${query}` : ""}`;
}

function countryDetailTabFromQuery(query) {
  const tab = query?.get("tab") || "variants";
  return countryDetailTabKeys.includes(tab) ? tab : "variants";
}

function countryInterestGroupTabFromQuery(query) {
  const key = query?.get("ig") || "";
  return countryInterestGroupTabKeys.includes(key) ? key : "";
}

function countryFlavorTabFromQuery(query) {
  const key = query?.get("flavor") || "journal";
  return countryFlavorTabKeys.includes(key) ? key : "journal";
}

function openDetailRoute(view, key) {
  replaceHash(`/${view}/${encodeURIComponent(key)}`);
}

function returnToBoardRoute(view) {
  replaceHash(`/${view}`);
}

function syncMapFullscreenControls() {
  const enabled = isMapView(state.view);
  if (els.mapExportButton) els.mapExportButton.hidden = !enabled;
  if (els.mapFullscreenButton) els.mapFullscreenButton.hidden = !enabled || state.mapFullscreen;
  if (els.mapCollapseButton) els.mapCollapseButton.hidden = !state.mapFullscreen;
}

function currentNonFullscreenHashPath() {
  const { parts, query } = routeHashParts();
  const nextQuery = new URLSearchParams(query);
  nextQuery.delete("map");
  const basePath = parts.length ? `/${parts.join("/")}` : `/${state.view || "home"}`;
  const qs = nextQuery.toString();
  return `${basePath}${qs ? `?${qs}` : ""}`;
}

function createMapFullscreenSnapshot() {
  const filterKeys = [
    "flags", "tiers", "types", "strategicRegions", "heritageGroups", "heritages",
    "languageGroups", "languages", "resourceFilters", "stateTraitFilters", "companyKinds",
    "companyRecentUpdateVersions", "companyPrestigeGoods", "companyDlcs",
  ];
  return {
    view: state.view,
    detailKind: state.detailKind,
    returnHashPath: currentNonFullscreenHashPath(),
    selectedTag: state.selectedTag,
    countryDetailTab: state.countryDetailTab,
    countryDetailSubtab: state.countryDetailSubtab,
    countryDetailFlavorTab: state.countryDetailFlavorTab,
    selectedCulture: state.selectedCulture,
    selectedStateRegion: state.selectedStateRegion,
    mapSelectedStateRegion: state.mapSelectedStateRegion,
    selectedStrategicRegion: state.selectedStrategicRegion,
    selectedGeographicRegion: state.selectedGeographicRegion,
    selectedCompany: state.selectedCompany,
    listScrollTop: document.querySelector(".results")?.scrollTop || window.scrollY || 0,
    mapTransform: { ...mapRuntime.transform },
    filters: Object.fromEntries(filterKeys.map((key) => [key, [...state[key]]])),
    stateStatistics: {
      selected: [...(state.stateStatisticsCalculatorSelected || [])],
      applied: [...(state.stateStatisticsCalculatorApplied || [])],
      dirty: Boolean(state.stateStatisticsCalculatorDirty),
      countryTag: state.stateStatisticsCalculatorCountryTag || "",
      search: state.stateStatisticsCalculatorSearch || "",
      countrySearch: state.stateStatisticsCalculatorCountrySearch || "",
      batchTab: state.stateStatisticsCalculatorBatchTab || "country",
      batchSearch: state.stateStatisticsCalculatorBatchSearch || "",
      includeSplitResources: Boolean(state.stateStatisticsCalculatorIncludeSplitResources),
      highlightResource: state.stateStatisticsCalculatorHighlightResource || "",
      expandedResources: [...(state.stateStatisticsCalculatorExpandedResources || [])],
      regionSort: state.stateStatisticsCalculatorRegionSort || "population",
      selectedExpanded: Boolean(state.stateStatisticsCalculatorSelectedExpanded),
    },
    cultureIncorporation: {
      cultures: [...(state.incorporationCalculatorCultures || [])],
      applied: [...(state.incorporationCalculatorAppliedCultures || [])],
      homelandEffects: [...(state.incorporationCalculatorHomelandEffects || [])],
      appliedHomelandEffects: [...(state.incorporationCalculatorAppliedHomelandEffects || [])],
      traditionEffects: [...(state.incorporationCalculatorTraditionEffects || [])],
      appliedTraditionEffects: [...(state.incorporationCalculatorAppliedTraditionEffects || [])],
      manualTraditions: [...(state.incorporationCalculatorManualTraditions?.entries?.() || [])].map(([k, s]) => [k, [...s]]),
      appliedManualTraditions: [...(state.incorporationCalculatorAppliedManualTraditions?.entries?.() || [])].map(([k, s]) => [k, [...s]]),
      search: state.incorporationCalculatorSearch || "",
      countryTag: state.incorporationCalculatorCountryTag || "",
      countrySearch: state.incorporationCalculatorCountrySearch || "",
      effectSearch: state.incorporationCalculatorEffectSearch || "",
      yearFilter: state.incorporationCalculatorYearFilter ?? null,
      inspectedState: state.incorporationCalculatorInspectedState || "",
      candidates: state.incorporationCalculatorCandidateCultures
        ? new Map(state.incorporationCalculatorCandidateCultures)
        : null,
    },
  };
}

function restoreMapFullscreenSnapshot(snapshot) {
  if (!snapshot) return;
  for (const [key, values] of Object.entries(snapshot.filters || {})) state[key] = new Set(values);
  for (const key of [
    "selectedTag", "selectedCulture", "selectedStateRegion", "mapSelectedStateRegion",
    "selectedStrategicRegion", "selectedGeographicRegion", "selectedCompany",
    "countryDetailTab", "countryDetailSubtab", "countryDetailFlavorTab",
  ]) {
    if (key in snapshot) state[key] = snapshot[key] || "";
  }
  if (snapshot.detailKind) state.detailKind = snapshot.detailKind;
  if (snapshot.stateStatistics && snapshot.detailKind === "stateStatistics") {
    state.stateStatisticsCalculatorSelected = new Set(snapshot.stateStatistics.selected);
    state.stateStatisticsCalculatorApplied = new Set(snapshot.stateStatistics.applied);
    state.stateStatisticsCalculatorDirty = Boolean(snapshot.stateStatistics.dirty);
    state.stateStatisticsCalculatorCountryTag = snapshot.stateStatistics.countryTag || "";
    state.stateStatisticsCalculatorSearch = snapshot.stateStatistics.search || "";
    state.stateStatisticsCalculatorCountrySearch = snapshot.stateStatistics.countrySearch || "";
    state.stateStatisticsCalculatorBatchTab = snapshot.stateStatistics.batchTab || "country";
    state.stateStatisticsCalculatorBatchSearch = snapshot.stateStatistics.batchSearch || "";
    state.stateStatisticsCalculatorIncludeSplitResources = Boolean(snapshot.stateStatistics.includeSplitResources);
    state.stateStatisticsCalculatorHighlightResource = snapshot.stateStatistics.highlightResource || "";
    state.stateStatisticsCalculatorExpandedResources = new Set(snapshot.stateStatistics.expandedResources || []);
    state.stateStatisticsCalculatorRegionSort = snapshot.stateStatistics.regionSort || "population";
    state.stateStatisticsCalculatorSelectedExpanded = Boolean(snapshot.stateStatistics.selectedExpanded);
  }
  if (snapshot.cultureIncorporation && snapshot.detailKind === "cultureIncorporation") {
    state.incorporationCalculatorCultures = new Set(snapshot.cultureIncorporation.cultures);
    state.incorporationCalculatorAppliedCultures = new Set(snapshot.cultureIncorporation.applied);
    state.incorporationCalculatorHomelandEffects = new Set(snapshot.cultureIncorporation.homelandEffects);
    state.incorporationCalculatorAppliedHomelandEffects = new Set(snapshot.cultureIncorporation.appliedHomelandEffects);
    state.incorporationCalculatorTraditionEffects = new Set(snapshot.cultureIncorporation.traditionEffects || []);
    state.incorporationCalculatorAppliedTraditionEffects = new Set(snapshot.cultureIncorporation.appliedTraditionEffects || []);
    state.incorporationCalculatorManualTraditions = new Map((snapshot.cultureIncorporation.manualTraditions || []).map(([k, list]) => [k, new Set(list)]));
    state.incorporationCalculatorAppliedManualTraditions = new Map((snapshot.cultureIncorporation.appliedManualTraditions || []).map(([k, list]) => [k, new Set(list)]));
    state.incorporationCalculatorSearch = snapshot.cultureIncorporation.search || "";
    state.incorporationCalculatorCountryTag = snapshot.cultureIncorporation.countryTag || "";
    state.incorporationCalculatorCountrySearch = snapshot.cultureIncorporation.countrySearch || "";
    state.incorporationCalculatorEffectSearch = snapshot.cultureIncorporation.effectSearch || "";
    state.incorporationCalculatorYearFilter = snapshot.cultureIncorporation.yearFilter ?? null;
    state.incorporationCalculatorInspectedState = snapshot.cultureIncorporation.inspectedState || "";
    if (snapshot.cultureIncorporation.candidates) {
      state.incorporationCalculatorCandidateCultures = new Map(snapshot.cultureIncorporation.candidates);
    }
  }
  if (snapshot.mapTransform) mapRuntime.transform = { ...snapshot.mapTransform };
  requestAnimationFrame(() => {
    const results = document.querySelector(".results");
    if (results) results.scrollTop = snapshot.listScrollTop || 0;
    else window.scrollTo(0, snapshot.listScrollTop || 0);
    paintMapCanvas?.();
  });
}

function enterMapFullscreen() {
  if (!isMapView(state.view) || state.mapFullscreen) return;
  const snapshot = createMapFullscreenSnapshot();
  state.mapFullscreenSnapshot = snapshot;
  state.mapFullscreenReturn = { view: state.view, detailKind: state.detailKind, hashPath: snapshot.returnHashPath };
  const { parts, query } = routeHashParts();
  const nextQuery = new URLSearchParams(query);
  nextQuery.set("map", "fullscreen");
  const basePath = parts.length ? `/${parts.join("/")}` : `/${state.view}`;
  pushHash(`${basePath}?${nextQuery.toString()}`);
  void applyHash().then(render);
}

async function exitMapFullscreen() {
  if (!state.mapFullscreen) return;
  const snapshot = state.mapFullscreenSnapshot;
  const returnHashPath = state.mapFullscreenReturn?.hashPath
    || snapshot?.returnHashPath
    || currentNonFullscreenHashPath();
  state.mapFullscreen = false;
  replaceHash(returnHashPath);
  state.mapFullscreenSnapshot = null;
  state.mapFullscreenReturn = null;
  await applyHash();
  restoreMapFullscreenSnapshot(snapshot);
  render();
}

function updateBackToTopButton() {
  if (!els.backToTopButton) return;
  els.backToTopButton.hidden = state.resultsPanelMode === "collapsed" || window.scrollY < 160;
}

const composingSearchInputs = new WeakSet();

function bindSearchInput(root, apply, selector = "") {
  if (!root) return;
  let timer = 0;
  let pending = null;
  const inputFor = (event) => selector ? event.target.closest(selector) : root;
  const cancel = () => {
    clearTimeout(timer);
    timer = 0;
    pending = null;
  };
  const flush = () => {
    const commit = pending;
    cancel();
    commit?.();
  };
  const schedule = (event) => {
    const input = inputFor(event);
    if (!input) return;
    cancel();
    if (composingSearchInputs.has(input) || event.isComposing) return;
    const value = input.value;
    const route = location.href;
    pending = () => {
      if (input.isConnected === false || input.value !== value || location.href !== route) return;
      apply(event);
    };
    if (value === "") flush();
    else timer = setTimeout(flush, 120);
  };
  root.addEventListener("compositionstart", (event) => {
    const input = inputFor(event);
    if (!input) return;
    composingSearchInputs.add(input);
    cancel();
  });
  root.addEventListener("compositionend", (event) => {
    const input = inputFor(event);
    if (!input) return;
    composingSearchInputs.delete(input);
    schedule(event);
  });
  root.addEventListener("input", schedule);
  root.addEventListener("search", schedule);
  root.addEventListener("keydown", (event) => {
    const input = inputFor(event);
    if (!input) return;
    if (event.isComposing || event.keyCode === 229 || composingSearchInputs.has(input)) {
      // Let the IME commit, but never let that Enter submit/navigate the board.
      if (event.key === "Enter") event.stopImmediatePropagation();
      return;
    }
    if (["Enter", "ArrowDown", "ArrowUp"].includes(event.key)) flush();
  }, true);
}

function bindSearchSubmitOnEnter(input, submit) {
  if (!input) return;
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229 || composingSearchInputs.has(input)) return;
    event.preventDefault();
    event.stopPropagation();
    submit(input.value);
  });
}

function syncChromeHeight() {
  const header = document.querySelector(".topbar");
  if (!header) return;
  const headerHeight = Math.ceil(header.getBoundingClientRect().height);
  const subbarHosts = [
    els.characterSubbar || document.querySelector("#characterSubbar"),
    els.lawBoardSubnav || document.querySelector("#lawBoardSubnav"),
    els.boardSubnav || document.querySelector("#boardSubnav"),
  ].filter(Boolean);
  let subbarHeight = 0;
  for (const host of subbarHosts) {
    if (!host.hidden) {
      subbarHeight += Math.ceil(host.getBoundingClientRect().height);
    }
  }
  if (headerHeight > 0) {
    document.documentElement.style.setProperty("--header-height", `${headerHeight}px`);
    document.documentElement.style.setProperty("--subbar-height", `${subbarHeight}px`);
    document.documentElement.style.setProperty("--chrome-height", `${headerHeight + subbarHeight}px`);
  }
}

function bindHeaderHeight() {
  const header = document.querySelector(".topbar");
  if (!header) return;
  const subbar = els.characterSubbar || document.querySelector("#characterSubbar");
  const lawSubbar = els.lawBoardSubnav || document.querySelector("#lawBoardSubnav");
  const boardSubbar = els.boardSubnav || document.querySelector("#boardSubnav");
  syncChromeHeight();
  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(syncChromeHeight);
    observer.observe(header);
    if (subbar) observer.observe(subbar);
    if (lawSubbar) observer.observe(lawSubbar);
    if (boardSubbar) observer.observe(boardSubbar);
  }
  window.addEventListener("resize", syncChromeHeight, { passive: true });
  document.fonts?.ready.then(syncChromeHeight);
}

function bindEvents() {
  bindHeaderHeight();
  bindTopbarNavigationMenus();
  bindNavigationDrawer();
  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.metaKey) return;
    const target = event.target;
    if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']")) return;
    if (!((event.ctrlKey && event.key.toLowerCase() === "k") || (!event.ctrlKey && !event.shiftKey && event.key === "/"))) return;
    event.preventDefault();
    const drawer = document.querySelector("#navigationDrawer");
    if (drawer?.open) drawer.close();
    closeTopbarNavigationMenus();
    void openGlobalSearchDialog();
  });
  els.backToTopButton?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  window.addEventListener("scroll", updateBackToTopButton, { passive: true });
  updateBackToTopButton();
  els.languageMenuButton?.addEventListener("click", () => {
    const open = els.languageMenu?.hidden !== false;
    if (els.languageMenu) els.languageMenu.hidden = !open;
    els.languageMenuButton.setAttribute("aria-expanded", String(open));
  });
  els.languageMenu?.addEventListener("click", (event) => {
    const option = event.target.closest("[data-locale]");
    if (option) void switchLocale(option.dataset.locale);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeLanguageMenu();
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".language-menu")) closeLanguageMenu();
  });
  document.querySelectorAll(".topbar-nav [data-nav-view], .topbar-nav [data-nav-tool], .topbar-nav [data-nav-route], .topbar-brand[data-nav-view], #newsNavButton").forEach((button) => {
    button.addEventListener("click", () => { void navigateTopbarButton(button); });
  });
  els.settingsNavButton?.addEventListener("click", () => {
    openInfoDialog("settings");
  });
  els.aboutNavButton?.addEventListener("click", () => {
    openInfoDialog("about");
  });
  els.globalSearchButton?.addEventListener("click", openGlobalSearchDialog);
  els.globalSearchCloseButton?.addEventListener("click", closeGlobalSearchDialog);
  els.globalSearchDialog?.addEventListener("click", (event) => {
    if (event.target === els.globalSearchDialog) closeGlobalSearchDialog();
  });
  els.infoDialogCloseButton?.addEventListener("click", closeInfoDialog);
  els.infoDialog?.addEventListener("click", (event) => {
    if (event.target === els.infoDialog) closeInfoDialog();
  });
  const syncGlobalSearchQueryFromInput = () => {
    if (!els.globalSearchDialogInput) return "";
    const query = els.globalSearchDialogInput.value.trim().toLowerCase();
    if (query !== state.globalSearch) {
      state.globalSearch = query;
      state.globalSearchActiveIndex = 0;
      renderGlobalSearchDialogResults();
    }
    return query;
  };
  bindSearchInput(els.globalSearchDialogInput, syncGlobalSearchQueryFromInput);
  bindSearchSubmitOnEnter(els.globalSearchDialogInput, (value) => {
    const query = value.trim().toLowerCase();
    // Results for this exact query are already shown: Enter opens the highlighted one.
    if (query && query === state.globalSearch) {
      const items = els.globalSearchDialogResults?.querySelectorAll("[data-global-dialog-result]");
      if (items?.length) {
        items[Math.min(state.globalSearchActiveIndex, items.length - 1)].click();
        return;
      }
    }
    state.globalSearch = query;
    state.globalSearchActiveIndex = 0;
    renderGlobalSearchDialogResults();
  });
  els.globalSearchDetailedToggle?.addEventListener("change", async () => {
    state.globalSearchDetailed = els.globalSearchDetailedToggle.checked;
    if (els.globalSearchDialogInput) {
      state.globalSearch = els.globalSearchDialogInput.value.trim().toLowerCase();
    }
    state.globalSearchActiveIndex = 0;
    if (state.globalSearchDetailed) {
      await ensureGlobalSearchDetailedChunksLoaded();
      ensureGlobalSearchDetailCache();
    }
    renderGlobalSearchDialogResults();
  });
  els.globalSearchLegacyToggle?.addEventListener("change", () => {
    state.globalSearchIncludeLegacy = els.globalSearchLegacyToggle.checked;
    if (els.globalSearchDialogInput) {
      state.globalSearch = els.globalSearchDialogInput.value.trim().toLowerCase();
    }
    state.globalSearchActiveIndex = 0;
    renderGlobalSearchDialogResults();
  });
  document.addEventListener("keydown", handleGlobalSearchDialogKeydown);
  document.addEventListener("keydown", handleInfoDialogKeydown);
  document.addEventListener("click", async (event) => {
    const incorporationLink = event.target.closest("[data-incorporation-country]");
    if (incorporationLink) {
      event.preventDefault();
      replaceHash("/culture/incorporation");
      await applyHash();
      incorporationCalculatorInitializeFromCountry(incorporationLink.dataset.incorporationCountry);
      render();
      return;
    }
    const stateStatisticsCountryLink = event.target.closest("[data-state-statistics-country]");
    if (stateStatisticsCountryLink) {
      event.preventDefault();
      replaceHash(`/region/statistics?country=${encodeURIComponent(stateStatisticsCountryLink.dataset.stateStatisticsCountry)}`);
      await applyHash();
      render();
      return;
    }
    const button = event.target.closest("[data-detail-back]");
    if (!button) return;
    if (button.dataset.detailBack === "lawAmendment") {
      state.view = "law";
      state.lawTab = "amendments";
      state.selectedLawAmendment = "";
      state.detailKind = "law";
      replaceHash("/law/amendments");
      render();
      return;
    }
    if (button.matches("[data-country-mobile-detail-back]") && window.matchMedia("(max-aspect-ratio: 3 / 2)").matches) state.countryMobileRestoreScrollPending = true;
    if (button.matches("[data-culture-mobile-detail-back]") && window.matchMedia("(max-aspect-ratio: 3 / 2)").matches) state.cultureMobileRestoreScrollPending = true;
    await setView(button.dataset.detailBack || "country");
    render();
  });
  els.countryViewButton?.addEventListener("click", async () => {
    await setView("country");
    render();
  });
  els.cultureViewButton?.addEventListener("click", async () => {
    await setView("culture");
    render();
  });
  els.cultureIncorporationEntry?.addEventListener("click", async () => {
    replaceHash("/culture/incorporation");
    await applyHash();
    render();
  });
  els.stateStatisticsEntry?.addEventListener("click", async () => {
    replaceHash("/region/statistics");
    await applyHash();
    render();
  });
  els.regionViewButton?.addEventListener("click", async () => {
    await setView("region");
    render();
  });
  els.companyViewButton?.addEventListener("click", async () => {
    await setView("company");
    render();
  });
  els.ideologyViewButton?.addEventListener("click", async () => {
    await setView("ideology");
    render();
  });
  els.lawViewButton?.addEventListener("click", async () => {
    await setView("law");
    render();
  });
  els.viewSelect?.addEventListener("change", async () => {
    await setView(els.viewSelect.value);
    render();
  });
  els.librarySelect?.addEventListener("change", () => {
    hideTransientOverlays();
    const selected = els.librarySelect.value;
    if (!selected || selected === siteId()) {
      els.librarySelect.value = siteId();
      return;
    }
    const preservePlannerRoute = (selected === "vic3" || selected === "victorian-century")
      && state.view === "building"
      && ((state.detailKind === "industryPlanner" && typeof industryPlannerRoutePath === "function")
        || (state.detailKind === "outputCalculator" && typeof outputCalcRoutePath === "function"));
    const switchOptions = preservePlannerRoute
      ? { routePath: state.detailKind === "outputCalculator" ? outputCalcRoutePath() : industryPlannerRoutePath() }
      : undefined;
    const targetUrl = typeof buildLibrarySwitchUrl === "function"
      ? buildLibrarySwitchUrl(selected, localeRuntime.current, switchOptions)
      : (() => {
          const entry = libraryEntry(selected);
          if (!entry) return "";
          const rawHref = entry.staticHref || entry.rootHref || entry.href;
          const url = new URL(rawHref, window.location.href);
          url.searchParams.set("lang", localeRuntime.current);
          if (preservePlannerRoute && switchOptions?.routePath) {
            url.hash = `#${switchOptions.routePath}`;
          }
          return url.href;
        })();
    if (!targetUrl) {
      els.librarySelect.value = siteId();
      return;
    }
    location.assign(targetUrl);
  });
  els.standaloneLibrarySelect?.addEventListener("change", () => {
    const selected = els.standaloneLibrarySelect.value;
    hideTransientOverlays();
    if (!selected || selected === siteId()) return;
    const preservePlannerRoute = (selected === "vic3" || selected === "victorian-century")
      && state.view === "building"
      && ((state.detailKind === "industryPlanner" && typeof industryPlannerRoutePath === "function")
        || (state.detailKind === "outputCalculator" && typeof outputCalcRoutePath === "function"));
    const switchOptions = preservePlannerRoute
      ? { routePath: state.detailKind === "outputCalculator" ? outputCalcRoutePath() : industryPlannerRoutePath() }
      : undefined;
    const targetUrl = typeof buildLibrarySwitchUrl === "function"
      ? buildLibrarySwitchUrl(selected, localeRuntime.current, switchOptions)
      : (() => {
          let href;
          if (selected === "vic3") href = "../index.html";
          else if (selected === "victorian-century") href = "../vc/index.html";
          else if (selected === "real-world-resources") href = "../explorable-real-world-resources/index.html";
          else if (selected === "realism-ai") href = "../ra/index.html";
          else if (selected === "tr-rr-compat") href = "../tr-rr-compat/index.html";
          else return "";
          const url = new URL(href, window.location.href);
          url.searchParams.set("lang", localeRuntime.current);
          if (preservePlannerRoute && switchOptions?.routePath) {
            url.hash = `#${switchOptions.routePath}`;
          }
          return url.href;
        })();
    if (targetUrl) location.assign(targetUrl);
  });
  if (els.searchInput) {
    const applyBoardSearchInput = (value) => {
      const normalized = value.trim().toLowerCase();
      if (state.search === normalized) return;
      state.search = normalized;
      state.countryMobileSearchDraft = value;
      state.cultureMobileSearchDraft = value;
      state.globalSearchColorRestoreTag = "";
      render();
    };
    bindSearchInput(els.searchInput, () => applyBoardSearchInput(els.searchInput.value));
    bindSearchSubmitOnEnter(els.searchInput, applyBoardSearchInput);
  }
  bindSearchSubmitOnEnter(els.eventSearchInput, (value) => { state.search = value.trim().toLowerCase(); render(); });
  els.eventResetButton?.addEventListener("click", () => {
    state.search = "";
    state.eventTypes.clear();
    state.eventFlavorKinds.clear();
    state.eventChangeKinds.clear();
    if (els.eventSearchInput) els.eventSearchInput.value = "";
    render();
  });
  els.mobileCountryToolbar?.addEventListener("input", (event) => {
    const input = event.target.closest("[data-mobile-country-search]");
    if (!input) return;
    state.countryMobileSearchDraft = input.value;
  });
  els.mobileCountryToolbar?.addEventListener("keydown", (event) => {
    const input = event.target.closest("[data-mobile-country-search]");
    if (!input || event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    submitMobileCountrySearch(input);
  });
  els.mobileCountryToolbar?.addEventListener("focusin", (event) => {
    const input = event.target.closest("[data-mobile-country-search]");
    if (!input) return;
    input.closest(".mobile-country-search-input")?.scrollTo({ left: 99999 });
  });
  els.mobileCountryToolbar?.addEventListener("click", (event) => {
    if (event.target.closest("[data-mobile-country-search-submit]")) {
      const input = els.mobileCountryToolbar.querySelector("[data-mobile-country-search]");
      submitMobileCountrySearch(input);
      return;
    }
    if (event.target.closest("[data-mobile-country-filter-toggle]")) {
      state.countryMobileFiltersOpen = !state.countryMobileFiltersOpen;
      render();
      return;
    }
    if (event.target.closest("[data-mobile-country-map-toggle]")) {
      state.countryMobileMapOpen = !state.countryMobileMapOpen;
      render();
      return;
    }
    const clear = event.target.closest("[data-mobile-country-filter-clear]");
    if (clear) {
      clearCountryMobileFilter(clear.dataset.mobileCountryFilterClear);
      render();
    }
  });
  els.mobileCountryFilterPanel?.addEventListener("click", (event) => {
    const category = event.target.closest("[data-mobile-country-filter-category]");
    if (category) {
      state.countryMobileFilterCategory = category.dataset.mobileCountryFilterCategory;
      render();
      return;
    }
    const option = event.target.closest("[data-mobile-country-filter-option]");
    if (option) {
      selectCountryMobileFilter(state.countryMobileFilterCategory, option.dataset.mobileCountryFilterOption);
      render();
    }
  });
  els.mobileCultureToolbar?.addEventListener("input", (event) => {
    const input = event.target.closest("[data-mobile-culture-search]");
    if (input) state.cultureMobileSearchDraft = input.value;
  });
  els.mobileCultureToolbar?.addEventListener("keydown", (event) => {
    const input = event.target.closest("[data-mobile-culture-search]");
    if (!input || event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    submitMobileCultureSearch(input);
  });
  els.mobileCultureToolbar?.addEventListener("focusin", (event) => {
    const input = event.target.closest("[data-mobile-culture-search]");
    if (input) input.closest(".mobile-culture-search-input")?.scrollTo({ left: 99999 });
  });
  els.mobileCultureToolbar?.addEventListener("click", (event) => {
    if (event.target.closest("[data-mobile-culture-search-submit]")) {
      submitMobileCultureSearch(els.mobileCultureToolbar.querySelector("[data-mobile-culture-search]"));
      return;
    }
    if (event.target.closest("[data-mobile-culture-filter-toggle]")) {
      state.cultureMobileFiltersOpen = !state.cultureMobileFiltersOpen;
      render();
      return;
    }
    if (event.target.closest("[data-mobile-culture-map-toggle]")) {
      state.cultureMobileMapOpen = !state.cultureMobileMapOpen;
      render();
      return;
    }
    const clear = event.target.closest("[data-mobile-culture-filter-clear]");
    if (clear) {
      clearCultureMobileFilter(clear.dataset.mobileCultureFilterClear);
      render();
    }
  });
  els.mobileCultureFilterPanel?.addEventListener("click", (event) => {
    const heritageGroup = event.target.closest("[data-mobile-culture-expand-heritage-group]");
    if (heritageGroup) {
      const key = heritageGroup.dataset.mobileCultureExpandHeritageGroup;
      state.cultureMobileExpandedHeritageGroup = state.cultureMobileExpandedHeritageGroup === key ? "" : key;
      render();
      return;
    }
    const languageGroup = event.target.closest("[data-mobile-culture-expand-language-group]");
    if (languageGroup) {
      const key = languageGroup.dataset.mobileCultureExpandLanguageGroup;
      state.cultureMobileExpandedLanguageGroup = state.cultureMobileExpandedLanguageGroup === key ? "" : key;
      render();
      return;
    }
    const continent = event.target.closest("[data-mobile-culture-expand-strategic-region-continent]");
    if (continent) {
      const key = continent.dataset.mobileCultureExpandStrategicRegionContinent;
      state.cultureMobileExpandedStrategicRegionContinent = state.cultureMobileExpandedStrategicRegionContinent === key ? "" : key;
      render();
      return;
    }
    const clear = event.target.closest("[data-mobile-culture-filter-clear-option]");
    if (clear) {
      clearCultureMobileFilter(clear.dataset.mobileCultureFilterClearOption);
      render();
      return;
    }
    const option = event.target.closest("[data-mobile-culture-filter-option]");
    if (option) {
      selectCultureMobileFilter(option.dataset.mobileCultureFilterCategory, option.dataset.mobileCultureFilterOption);
      render();
      return;
    }
    const category = event.target.closest("[data-mobile-culture-filter-category]");
    if (category) {
      state.cultureMobileFilterCategory = category.dataset.mobileCultureFilterCategory;
      render();
    }
  });

  bindTokenSet("[data-filter]", state.flags, "filter");
  bindContainerTokenSet(els.tierFilters, state.tiers, "tier");
  bindContainerTokenSet(els.countryTypeFilters, state.types, "type");
  els.filteredCountryMapToggle?.addEventListener("click", () => {
    state.dimUnfilteredCountries = !state.dimUnfilteredCountries;
    render();
  });
  bindContainerTokenSet(els.strategicRegionFilters, state.strategicRegions, "strategicRegion");
  els.strategicRegionFilters?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-company-cross-strategic-region]");
    if (!button || !els.strategicRegionFilters.contains(button)) return;
    state.companyCrossStrategicRegion = !state.companyCrossStrategicRegion;
    render();
  });
  els.geographicRegionFilters?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-geographic-region-filter]");
    if (!button || !els.geographicRegionFilters.contains(button)) return;
    const value = button.dataset.geographicRegionFilter;
    state.selectedGeographicRegion = state.selectedGeographicRegion === value ? "" : value;
    render();
  });
  bindResourceFilterTokens();
  bindFilterIconTooltips();
  bindStateTraitFilterTokens();
  bindTokenChoice(els.industryCharterFilters, "industryCharter", () => {
    state.includeIndustryCharter = !state.includeIndustryCharter;
    renderCompanyFilterOptions();
    render();
  });
  bindContainerTokenSet(els.companyKindFilters, state.companyKinds, "companyKind", null, { exclusive: true });
  if (els.companyCategoryFilters) bindContainerTokenSet(els.companyCategoryFilters, state.companyCategories, "companyCategory");
  if (els.companyRecentUpdateFilters) {
    bindContainerTokenSet(els.companyRecentUpdateFilters, state.companyRecentUpdateVersions, "companyRecentVersion");
  }
  els.companyConditionFilters?.addEventListener("click", (event) => {
    const restBtn = event.target.closest("[data-company-restriction]");
    if (restBtn) {
      const val = restBtn.dataset.companyRestriction;
      state.companyRestrictionFilter = state.companyRestrictionFilter === val ? "" : val;
      renderCompanyFilterOptions();
      render();
      return;
    }
    const unincBtn = event.target.closest("[data-company-unincorporated]");
    if (unincBtn) {
      state.companyUnincorporatedOnly = !state.companyUnincorporatedOnly;
      renderCompanyFilterOptions();
      render();
    }
  });
  els.companyFilterCollapseButton?.addEventListener("click", () => {
    state.companyFiltersCollapsed = !state.companyFiltersCollapsed;
    render();
  });
  els.companyViewModeSwitch?.addEventListener("click", (event) => {
    const modeBtn = event.target.closest("[data-company-view-mode]");
    if (!modeBtn) return;
    state.companyViewMode = modeBtn.dataset.companyViewMode;
    render();
  });
  document.addEventListener("click", (event) => {
    const pill = event.target.closest("[data-company-ownership-filter]");
    if (!pill || state.view !== "company") return;
    event.preventDefault();
    event.stopPropagation();
    const key = pill.dataset.companyOwnershipFilter;
    if (state.companyCategories.has(key)) state.companyCategories.delete(key);
    else state.companyCategories.add(key);
    renderCompanyFilterOptions();
    render();
  });
  bindContainerTokenSet(els.companyPrestigeFilters, state.companyPrestigeGoods, "companyPrestige", null, { exclusive: true });
  bindContainerTokenSet(els.companyDlcFilters, state.companyDlcs, "companyDlc");
  bindContainerTokenSet(els.ideologyTypeFilters, state.ideologyTypes, "ideologyType");
  bindContainerTokenSet(els.ideologyGroupFilters, state.ideologyGroups, "ideologyGroup");
  bindContainerTokenSet(els.ideologyOccurrenceFilters, state.ideologyOccurrences, "ideologyOccurrence");
  bindContainerTokenSet(els.ideologyLawGroupFilters, state.ideologyLawGroups, "ideologyLawGroup");
  // presentation.js defines this; a script that failed to load must not stop the rest of the page from binding.
  globalThis.bindLawGroupFilterTokens?.();
  els.commonLawIdeologyFilter?.addEventListener("change", () => {
    state.commonLawIdeologyOnly = els.commonLawIdeologyFilter.checked;
    render();
  });
  els.victorianCenturyAddedFilter?.addEventListener("click", () => {
    toggleVictorianCenturyChangeKind("added");
    render();
  });
  els.victorianCenturyAdjustedFilter?.addEventListener("click", () => {
    toggleVictorianCenturyChangeKind("adjusted");
    render();
  });
  bindContainerTokenSet(els.heritageGroupFilters, state.heritageGroups, "heritageGroup", () => {
    renderDependentFilterOptions();
  });
  bindContainerTokenSet(els.heritageGroupFilters, state.heritages, "heritage");
  bindContainerTokenSet(els.languageGroupFilters, state.languageGroups, "languageGroup", () => {
    renderDependentFilterOptions();
  });
  bindContainerTokenSet(els.languageGroupFilters, state.languages, "language");
  bindTokenChoice(els.traditionFilters, "tradition", (value) => {
    state.tradition = state.tradition === value ? "" : value;
    syncTokenGroup(els.traditionFilters, state.tradition);
    render();
  });

  els.sortSelect.addEventListener("change", () => {
    state.sort = els.sortSelect.value;
    render();
  });
  els.mapModeSelect.addEventListener("change", () => {
    state.mapMode = els.mapModeSelect.value;
    state.mapSubject = "";
    render();
  });
  els.mapSubjectSelect.addEventListener("change", () => {
    state.mapSubject = els.mapSubjectSelect.value;
    render();
  });
  els.countryIncorporationMapButton?.addEventListener("click", () => {
    if (state.view !== "country" || !state.selectedTag) return;
    state.countryIncorporationMapEnabled = !state.countryIncorporationMapEnabled;
    if (!state.countryIncorporationMapEnabled) state.incorporationCalculatorCultures.clear();
    render();
  });
  els.terrainMapViewButton?.addEventListener("click", () => {
    const enableTerrain = state.regionMapView !== "terrain";
    state.regionMapView = enableTerrain ? "terrain" : "default";
    if (enableTerrain) state.stateTraitFilters.clear();
    state.mapSubject = "";
    render();
  });
  els.mapiViewButton?.addEventListener("click", () => {
    const enableMapi = !state.stateTraitFilters.has("mapi");
    state.stateTraitFilters.clear();
    if (enableMapi) state.stateTraitFilters.add("mapi");
    state.regionMapView = "default";
    state.mapSubject = "";
    render();
  });
  els.mapFitWidthButton?.addEventListener("click", () => {
    if (state.view === "region") {
      resetRegionMapFocus();
      return;
    }
    fitMapToWidth();
  });
  els.mapExportButton?.addEventListener("click", exportHighResolutionMap);
  els.mapFullscreenButton?.addEventListener("click", enterMapFullscreen);
  els.mapCollapseButton?.addEventListener("click", exitMapFullscreen);
  els.leftPanelToggle?.addEventListener("click", () => {
    document.body.classList.toggle("filters-collapsed");
    updatePanelToggleState();
    if (mapRuntime.ready) paintMapCanvas();
  });
  els.bottomPanelToggle?.addEventListener("click", () => {
    cycleResultsPanelMode();
  });
  bindPrimaryListEvents();
  bindMapEvents();
  bindConceptEvents();
  els.resetButton.addEventListener("click", () => {
    hideTransientOverlays();
    if (state.view === "company" && state.detailKind === "companySolver" && typeof resetCompanySolverAll === "function") {
      resetCompanySolverAll();
      return;
    }
    state.search = "";
    state.globalSearch = "";
    state.flags.clear();
    state.tiers.clear();
    state.types.clear();
    state.strategicRegions.clear();
    state.heritageGroups.clear();
    state.heritages.clear();
    state.languageGroups.clear();
    state.languages.clear();
    state.resourceFilters.clear();
    state.stateTraitFilters.clear();
    state.companyKinds.clear();
    state.companyCategories.clear();
    state.companyRestrictionFilter = "";
    state.companyUnincorporatedOnly = false;
    state.companyRecentUpdateVersions.clear();
    state.companyCrossStrategicRegion = false;
    state.includeIndustryCharter = false;
    state.companyPrestigeGoods.clear();
    state.companyDlcs.clear();
    state.companyComposer.selectedCountryTag = "";
    state.companyComposer.countrySearch = "";
    if (state.view === "company" && state.detailKind === "companyComposer" && typeof syncCompanyComposerRoute === "function") {
      syncCompanyComposerRoute();
    }
    state.ideologyTypes.clear();
    state.ideologyGroups.clear();
    state.ideologyOccurrences.clear();
    state.ideologyLawGroups.clear();
    state.lawGroups.clear();
    state.lawAmendmentFeatures.clear();
    state.commonLawIdeologyOnly = false;
    state.victorianCenturyChangeKinds.clear();
    state.dimUnfilteredCountries = false;
    state.regionMapView = "default";
    state.tradition = "";
    state.mapSubject = "";
    state.countryMobileFiltersOpen = false;
    state.countryMobileMapOpen = true;
    state.countryMobileSearchDraft = "";
    state.countryMobileFilterCategory = "type";
    state.countryMobileListScrollTop = 0;
    state.countryMobileRestoreScrollPending = false;
    state.cultureMobileFiltersOpen = false;
    state.cultureMobileMapOpen = true;
    state.cultureMobileListScrollTop = 0;
    state.cultureMobileSearchDraft = "";
    state.cultureMobileFilterCategory = "heritage";
    state.cultureMobileExpandedHeritageGroup = "";
    state.cultureMobileExpandedLanguageGroup = "";
    state.cultureMobileExpandedStrategicRegionContinent = "";
    state.cultureMobileRestoreScrollPending = false;
    state.selectedGlobalResult = "";
    els.searchInput.value = "";
    if (els.commonLawIdeologyFilter) els.commonLawIdeologyFilter.checked = false;
    if (els.globalSearchDialogInput) els.globalSearchDialogInput.value = "";
    document.querySelectorAll("[data-filter-token]").forEach((button) => setTokenPressed(button, false));
    setTokenPressed(els.filteredCountryMapToggle, false);
    renderDependentFilterOptions();
    render();
  });
  lastNavigatedHref = location.href;
  window.addEventListener("hashchange", () => { void handleRouteNavigation(false); });
  window.addEventListener("popstate", () => { void handleRouteNavigation(false); });
}

async function handleRouteNavigation(force = true) {
  if (!force && location.href === lastNavigatedHref) return;
  lastNavigatedHref = location.href;
  const navToken = ++routeNavigationSeq;
  hideTransientOverlays();
  state.globalSearch = "";
  state.selectedGlobalResult = "";
  if (els.globalSearchDialogInput) els.globalSearchDialogInput.value = "";
  if (typeof isHistoryRoutingEnabled === "function" && isHistoryRoutingEnabled() && typeof parsePathnameSegments === "function") {
    const pathLocale = parsePathnameSegments().pathLocale;
    if (pathLocale && pathLocale !== localeRuntime.current && typeof switchLocale === "function") {
      const localeChanged = await switchLocale(pathLocale);
      if (navToken !== routeNavigationSeq || !localeChanged) return;
    }
  }
  const routeParts = routeHashParts().parts;
  const routeKey = routeParts.join("/");
  const returningToCountryList = routeKey === "country" && state.view === "country" && state.detailKind === "country";
  if (returningToCountryList && window.matchMedia("(max-aspect-ratio: 3 / 2)").matches) state.countryMobileRestoreScrollPending = true;
  const returningToCultureList = routeKey === "culture" && state.view === "culture" && state.detailKind === "culture";
  if (returningToCultureList && window.matchMedia("(max-aspect-ratio: 3 / 2)").matches) state.cultureMobileRestoreScrollPending = true;
  const wasFullscreen = state.mapFullscreen;
  const fullscreenSnapshot = state.mapFullscreenSnapshot;
  await applyHash();
  if (navToken !== routeNavigationSeq) return;
  if (wasFullscreen && !state.mapFullscreen && fullscreenSnapshot && state.view === fullscreenSnapshot.view) {
    restoreMapFullscreenSnapshot(fullscreenSnapshot);
  }
  render();
}


function bindPrimaryListEvents() {
  const selectRow = (row) => {
    if (row.dataset.country) selectCountryCard(row.dataset.country);
    else if (row.dataset.stateRegion) selectStateRegionCard(row.dataset.stateRegion);
  };
  els.countryList?.addEventListener("click", (event) => {
    const detailButton = event.target.closest("[data-country-detail], [data-map-enter-tag], [data-state-region-detail]");
    if (detailButton && els.countryList.contains(detailButton)) {
      event.preventDefault();
      if (detailButton.dataset.countryDetail || detailButton.dataset.mapEnterTag) openCountryDetail(detailButton.dataset.countryDetail || detailButton.dataset.mapEnterTag);
      else openStateRegionDetail(detailButton.dataset.stateRegionDetail);
      return;
    }
    if (event.target.closest("a, button, [data-concept-key]")) return;
    const row = event.target.closest("[data-country], [data-state-region]");
    if (row && els.countryList.contains(row)) {
      if (row.dataset.country) openCountryDetail(row.dataset.country);
      else selectRow(row);
    }
  });
  els.countryList?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (event.target.closest("a, button, [data-concept-key]")) return;
    const row = event.target.closest("[data-country], [data-state-region]");
    if (!row || !els.countryList.contains(row)) return;
    event.preventDefault();
    if (row.dataset.country) openCountryDetail(row.dataset.country);
    else selectRow(row);
  });
}

function resetRegionMapFocus() {
  state.selectedStateRegion = "";
  state.mapSelectedStateRegion = "";
  render();
  fitMapToWidth();
}

function initTheme() {
  setTheme("votp", false);
}

function initDisplaySettings() {
  const getStored = (key, fallback) => {
    try {
      const value = localStorage.getItem(key);
      if (value === null) return fallback;
      return value === "true";
    } catch {
      return fallback;
    }
  };
  state.whiteDecentralized = getStored("vicdata-white-decentralized", state.whiteDecentralized);
  state.subjectOverlordColors = getStored("vicdata-subject-overlord-colors", state.subjectOverlordColors);
  state.omitIndigenousLanguagesCultures = getStored("vicdata-omit-indigenous", state.omitIndigenousLanguagesCultures);
  state.omitDecentralizedTags = getStored("vicdata-omit-decentralized-tags", state.omitDecentralizedTags);
  if (getSiteManifest().settings?.mode === "characters-easter-egg") {
    state.hidePlayerEasterEggs = getStored("vicdata-ra-hide-player-easter-eggs", state.hidePlayerEasterEggs);
    if (typeof syncEffectiveCharacterDataset === "function" && allCharacterRecords.length) {
      syncEffectiveCharacterDataset();
    }
  }
}

function persistDisplaySetting(key, value) {
  try {
    localStorage.setItem(key, String(Boolean(value)));
  } catch {
    // 浏览器禁用本地存储时仅保留本次页面状态。
  }
}

function setTheme(theme, persist = true) {
  state.theme = "votp";
  document.body.dataset.theme = state.theme;
  if (persist && theme === "votp") {
    try {
      localStorage.setItem("vicdata-theme", state.theme);
    } catch {
      // 浏览器禁用本地存储时只保留本次页面状态。
    }
  }
}

function bindTokenSet(selector, set, datasetKey, afterChange) {
  document.querySelectorAll(selector).forEach((button) => {
    button.addEventListener("click", async () => {
      const pressed = button.getAttribute("aria-pressed") === "true";
      setTokenPressed(button, !pressed);
      toggleSet(set, button.dataset[datasetKey], !pressed);
      if (afterChange) afterChange();
      render();
    });
  });
}

function bindContainerTokenSet(container, set, datasetKey, afterChange, options = {}) {
  if (!container) return;
  const exclusive = Boolean(options?.exclusive);
  container.addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter-token]");
    if (!button || !container.contains(button)) return;
    const value = button.dataset[datasetKey];
    if (!value) return;
    const pressed = button.getAttribute("aria-pressed") === "true";
    if (exclusive) {
      set.clear();
      if (!pressed) set.add(value);
      for (const peer of container.querySelectorAll("[data-filter-token]")) {
        if (peer.dataset[datasetKey]) setTokenPressed(peer, set.has(peer.dataset[datasetKey]));
      }
    } else {
      setTokenPressed(button, !pressed);
      toggleSet(set, value, !pressed);
    }
    if (afterChange) afterChange();
    render();
  });
}

function bindResourceFilterTokens() {
  els.resourceFilters.addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter-token]");
    if (!button || !els.resourceFilters.contains(button)) return;
    const value = button.dataset.resourceFilter;
    if (!value) return;
    const pressed = button.getAttribute("aria-pressed") === "true";
    if (state.view === "region") {
      state.resourceFilters.clear();
      if (!pressed) state.resourceFilters.add(value);
      state.mapSubject = "";
      render();
      return;
    }
    setTokenPressed(button, !pressed);
    toggleSet(state.resourceFilters, value, !pressed);
    render();
  });
}

function bindStateTraitFilterTokens() {
  els.stateTraitFilters?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-state-trait-filter]");
    if (!button || !els.stateTraitFilters.contains(button)) return;
    const value = button.dataset.stateTraitFilter;
    const pressed = button.getAttribute("aria-pressed") === "true";
    if (value === "all") {
      state.stateTraitFilters.clear();
      if (!pressed) state.stateTraitFilters.add("all");
    } else if (value === "mapi") {
      state.stateTraitFilters.clear();
      if (!pressed) state.stateTraitFilters.add("mapi");
    } else {
      state.stateTraitFilters.delete("all");
      state.stateTraitFilters.delete("mapi");
      toggleSet(state.stateTraitFilters, value, !pressed);
    }
    if (state.stateTraitFilters.size > 0) state.regionMapView = "default";
    state.mapSubject = "";
    render();
  });
}

function bindTokenChoice(container, datasetKey, onChange) {
  container.addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter-token]");
    if (!button || !container.contains(button)) return;
    onChange(button.dataset[datasetKey]);
  });
}

function submitMobileCountrySearch(input) {
  const query = input?.value ?? state.countryMobileSearchDraft;
  state.countryMobileSearchDraft = query;
  if (query.trim().toLowerCase() === state.search) return;
  state.search = query.trim().toLowerCase();
  state.globalSearchColorRestoreTag = "";
  if (els.searchInput) els.searchInput.value = query;
  render();
}

function submitMobileCultureSearch(input) {
  const query = input?.value ?? state.cultureMobileSearchDraft;
  state.cultureMobileSearchDraft = query;
  if (query.trim().toLowerCase() === state.search) return;
  state.search = query.trim().toLowerCase();
  state.globalSearchColorRestoreTag = "";
  if (els.searchInput) els.searchInput.value = query;
  render();
}

function selectCultureMobileFilter(category, value) {
  const toggleSingleSet = (set) => {
    const selected = set.has(value);
    set.clear();
    if (!selected) set.add(value);
  };
  if (category === "heritage") toggleSingleSet(state.heritages);
  else if (category === "language") toggleSingleSet(state.languages);
  else if (category === "strategicRegion") toggleSingleSet(state.strategicRegions);
  else if (category === "tradition") state.tradition = state.tradition === value ? "" : value;
  else if (category === "vcChange") toggleSingleSet(state.victorianCenturyChangeKinds);
}

function clearCultureMobileFilter(category) {
  if (category === "heritage") state.heritages.clear();
  else if (category === "language") state.languages.clear();
  else if (category === "strategicRegion") state.strategicRegions.clear();
  else if (category === "tradition") state.tradition = "";
  else if (category === "vcChange") state.victorianCenturyChangeKinds.clear();
}

function selectCountryMobileFilter(category, value) {
  const toggleSingleSet = (set) => {
    const selected = set.has(value);
    set.clear();
    if (!selected) set.add(value);
  };
  if (category === "type") toggleSingleSet(state.flags);
  else if (category === "tier") toggleSingleSet(state.tiers);
  else if (category === "strategicRegion") toggleSingleSet(state.strategicRegions);
  else if (category === "heritage") toggleSingleSet(state.heritages);
  else if (category === "language") toggleSingleSet(state.languages);
  else if (category === "tradition") state.tradition = state.tradition === value ? "" : value;
  else if (category === "vcChange") toggleSingleSet(state.victorianCenturyChangeKinds);
}

function clearCountryMobileFilter(category) {
  if (category === "type") state.flags.clear();
  else if (category === "tier") state.tiers.clear();
  else if (category === "strategicRegion") state.strategicRegions.clear();
  else if (category === "heritage") state.heritages.clear();
  else if (category === "language") state.languages.clear();
  else if (category === "tradition") state.tradition = "";
  else if (category === "vcChange") state.victorianCenturyChangeKinds.clear();
}

const conceptTooltipLayers = [];

function getConceptTooltipLayer(depth, { create = false } = {}) {
  const maxDepth = typeof CONCEPT_TOOLTIP_MAX_NESTED !== "undefined" ? CONCEPT_TOOLTIP_MAX_NESTED : 4;
  if (depth < 0 || depth > maxDepth) return null;
  if (conceptTooltipLayers[depth]) {
    const existing = conceptTooltipLayers[depth];
    if (depth === 0 && els.conceptTooltip && existing.el !== els.conceptTooltip) {
      existing.el = els.conceptTooltip;
      existing.el.dataset.tooltipDepth = "0";
    }
    return existing;
  }
  if (depth === 0) {
    if (!els.conceptTooltip) return null;
    els.conceptTooltip.dataset.tooltipDepth = "0";
    els.conceptTooltip.style.zIndex = "260";
    conceptTooltipLayers[0] = {
      depth: 0,
      el: els.conceptTooltip,
      target: null,
      point: null,
      locked: false,
      lockTimer: 0,
      refreshSeq: 0,
    };
    return conceptTooltipLayers[0];
  }
  if (!create) return null;
  const el = document.createElement("div");
  el.className = "concept-tooltip concept-tooltip-nested";
  el.dataset.tooltipDepth = String(depth);
  el.setAttribute("role", "tooltip");
  el.style.zIndex = String(260 + depth);
  el.hidden = true;
  document.body.appendChild(el);
  conceptTooltipLayers[depth] = {
    depth,
    el,
    target: null,
    point: null,
    locked: false,
    lockTimer: 0,
    refreshSeq: 0,
  };
  return conceptTooltipLayers[depth];
}

function conceptTooltipDepthOfElement(node) {
  const container = node?.closest?.(".concept-tooltip[data-tooltip-depth]");
  if (!container) return -1;
  const depth = Number(container.dataset.tooltipDepth);
  return Number.isFinite(depth) ? depth : -1;
}

function visibleConceptTooltipLayers() {
  return conceptTooltipLayers.filter((layer) => layer?.el && !layer.el.hidden);
}

function topVisibleConceptTooltipLayer() {
  const visible = visibleConceptTooltipLayers();
  return visible.length ? visible[visible.length - 1] : null;
}

function bottomVisibleConceptTooltipLayer() {
  const visible = visibleConceptTooltipLayers();
  return visible.length ? visible[0] : null;
}

function isInsideAnyConceptTooltipTarget(node) {
  if (!node) return false;
  return conceptTooltipLayers.some((layer) => layer?.el && !layer.el.hidden && layer.target?.contains?.(node));
}

function clearConceptTooltipLayerLockTimer(layer) {
  if (layer?.lockTimer) {
    window.clearTimeout(layer.lockTimer);
    layer.lockTimer = 0;
  }
  if (layer?.depth === 0 && conceptTooltipLockTimer) {
    window.clearTimeout(conceptTooltipLockTimer);
    conceptTooltipLockTimer = 0;
  }
}

function closeConceptTooltipLayersFrom(fromDepth = 0, { preservePending = false } = {}) {
  if (fromDepth <= 0) {
    cancelConceptTooltipClose();
    clearConceptTooltipLockTimer();
    if (!preservePending || conceptTooltipDepthOfElement(pendingConceptTooltipTarget) >= 0) {
      clearConceptTooltipTimer();
    }
    conceptTooltipLocked = false;
    activeConceptTooltipTarget = null;
    activeConceptTooltipPoint = null;
  } else {
    if (pendingConceptTooltipTarget && (!preservePending || conceptTooltipDepthOfElement(pendingConceptTooltipTarget) >= fromDepth) && pendingConceptTooltipDepth >= fromDepth) {
      clearConceptTooltipTimer();
    }
    if (pendingCloseFromDepth >= fromDepth) {
      cancelConceptTooltipClose();
    }
  }
  for (let d = conceptTooltipLayers.length - 1; d >= Math.max(0, fromDepth); d -= 1) {
    const layer = conceptTooltipLayers[d];
    if (!layer) continue;
    clearConceptTooltipLayerLockTimer(layer);
    layer.refreshSeq += 1;
    layer.locked = false;
    layer.target = null;
    layer.point = null;
    if (layer.el) {
      layer.el.hidden = true;
      layer.el.classList.remove(
        "ideology-tooltip",
        "law-amendment-tooltip",
        "standard-tooltip",
        "tag-tooltip",
        "entity-tooltip",
        "is-locking",
        "is-locked",
        "is-max-depth",
      );
    }
  }
}

function closeConceptTooltipLayersBefore(minKeepDepth) {
  if (minKeepDepth <= 0) return;
  for (let d = 0; d < Math.min(minKeepDepth, conceptTooltipLayers.length); d += 1) {
    const layer = conceptTooltipLayers[d];
    if (!layer) continue;
    clearConceptTooltipLayerLockTimer(layer);
    layer.refreshSeq += 1;
    layer.locked = false;
    layer.target = null;
    layer.point = null;
    if (layer.el) {
      layer.el.hidden = true;
      layer.el.classList.remove(
        "ideology-tooltip",
        "law-amendment-tooltip",
        "standard-tooltip",
        "tag-tooltip",
        "entity-tooltip",
        "is-locking",
        "is-locked",
        "is-max-depth",
      );
    }
    if (d === 0) {
      conceptTooltipLocked = false;
      activeConceptTooltipTarget = null;
      activeConceptTooltipPoint = null;
    }
  }
}

function bindConceptEvents() {
  document.addEventListener("contextmenu", (event) => {
    const target = event.target.closest("[data-concept-key]");
    if (!target?.dataset.conceptSearch?.trim()) return;
    event.preventDefault();
    searchConcept(target);
    hideConceptTooltip();
  });
  const handleConceptHoverOver = (event) => {
    const containerDepth = conceptTooltipDepthOfElement(event.target);
    const maxDepth = typeof CONCEPT_TOOLTIP_MAX_NESTED !== "undefined" ? CONCEPT_TOOLTIP_MAX_NESTED : 4;
    if (containerDepth >= 0 && pendingCloseFromDepth >= 0 && pendingCloseFromDepth <= containerDepth) {
      cancelConceptTooltipClose();
    }
    const target = event.target.closest("[data-concept-key]");
    if (!target) {
      if (containerDepth >= 0) {
        if (pendingConceptTooltipTarget && pendingConceptTooltipDepth > containerDepth) {
          clearConceptTooltipTimer();
        }
        const childLayer = getConceptTooltipLayer(containerDepth + 1);
        if (childLayer?.el && !childLayer.el.hidden) {
          if (childLayer.locked) scheduleConceptTooltipCloseFrom(containerDepth + 1, CONCEPT_TOOLTIP_LEAVE_GRACE_MS);
          else closeConceptTooltipLayersFrom(containerDepth + 1, { preservePending: true });
        }
      }
      return;
    }
    const nextDepth = containerDepth + 1;
    if (nextDepth > maxDepth) {
      if (pendingConceptTooltipTarget && pendingConceptTooltipDepth >= maxDepth + 1) clearConceptTooltipTimer();
      return;
    }
    const topLayer = topVisibleConceptTooltipLayer();
    const currentLayer = getConceptTooltipLayer(nextDepth);
    if (currentLayer?.el && !currentLayer.el.hidden && currentLayer.target === target) {
      if (pendingCloseFromDepth >= 0 && pendingCloseFromDepth <= nextDepth) cancelConceptTooltipClose();
      if (topLayer && topLayer.depth > nextDepth) {
        const deeperChild = getConceptTooltipLayer(nextDepth + 1);
        if (deeperChild?.el && !deeperChild.el.hidden) {
          if (deeperChild.locked) scheduleConceptTooltipCloseFrom(nextDepth + 1, CONCEPT_TOOLTIP_LEAVE_GRACE_MS);
          else closeConceptTooltipLayersFrom(nextDepth + 1, { preservePending: true });
        }
      }
      return;
    }
    if (topLayer && containerDepth < topLayer.depth) {
      // 新悬停来自外层或祖先浮窗而非当前最深窗口：立即清理未锁定的更深旧层，已锁定旧分支按宽限期或新窗弹出即关
      const nextLayer = visibleConceptTooltipLayers().find((layer) => layer.depth >= nextDepth) || null;
      if (nextLayer?.el && !nextLayer.el.hidden) {
        if (!nextLayer.locked) {
          closeConceptTooltipLayersFrom(nextLayer.depth, { preservePending: true });
        } else if (nextLayer.depth > 0) {
          scheduleConceptTooltipCloseFrom(nextLayer.depth, CONCEPT_TOOLTIP_LEAVE_GRACE_MS);
        }
      }
    }
    scheduleConceptTooltip(target, event, nextDepth);
  };
  document.addEventListener("pointerover", handleConceptHoverOver);
  document.addEventListener("mouseover", handleConceptHoverOver);
  document.addEventListener("pointermove", (event) => {
    if (pendingConceptTooltipTarget) {
      pendingConceptTooltipPoint = conceptTooltipPoint(event);
    }
    const topLayer = topVisibleConceptTooltipLayer();
    if (!topLayer || topLayer.locked) return;
    const containerDepth = conceptTooltipDepthOfElement(event.target);
    if (containerDepth !== topLayer.depth - 1) return;
    moveConceptTooltipLayer(topLayer, event);
  });
  document.addEventListener("pointerout", (event) => {
    const nextTarget = event.relatedTarget;
    const stillInsideTooltip = conceptTooltipDepthOfElement(nextTarget) >= 0;
    const stillInsideTrigger = isInsideAnyConceptTooltipTarget(nextTarget);
    if (stillInsideTooltip || stillInsideTrigger) return;

    const fromDepth = conceptTooltipDepthOfElement(event.target);
    const leftTrigger = event.target.closest("[data-concept-key]");
    if (fromDepth < 0 && !leftTrigger) return;

    if (pendingConceptTooltipTarget) {
      if (leftTrigger === pendingConceptTooltipTarget || conceptTooltipDepthOfElement(pendingConceptTooltipTarget) >= 0) {
        clearConceptTooltipTimer();
      }
    }
    const baseLayer = bottomVisibleConceptTooltipLayer();
    if (!baseLayer) return;
    if (baseLayer.locked) {
      scheduleConceptTooltipCloseFrom(baseLayer.depth, CONCEPT_TOOLTIP_LEAVE_GRACE_MS);
    } else if (fromDepth < 0 && baseLayer.target === leftTrigger) {
      closeConceptTooltipLayersFrom(baseLayer.depth, { preservePending: true });
    }
  });
  document.addEventListener("mousedown", (event) => {
    if (event.button !== 1) return;
    const target = event.target.closest("[data-concept-key]");
    const containerDepth = conceptTooltipDepthOfElement(event.target);
    const baseLayer = bottomVisibleConceptTooltipLayer();
    if (!target && containerDepth < 0 && !baseLayer) return;
    event.preventDefault();
    if (target) {
      const nextDepth = containerDepth + 1;
      const maxDepth = typeof CONCEPT_TOOLTIP_MAX_NESTED !== "undefined" ? CONCEPT_TOOLTIP_MAX_NESTED : 4;
      if (nextDepth > maxDepth) return;
      const existing = getConceptTooltipLayer(nextDepth);
      if (existing?.locked && existing.el && !existing.el.hidden && existing.target === target) {
        closeConceptTooltipLayersFrom(nextDepth);
        return;
      }
      const point = conceptTooltipPoint(event);
      if (!existing?.el || existing.el.hidden || existing.target !== target) {
        showConceptTooltipAtDepth(nextDepth, target, point);
      }
      const layer = getConceptTooltipLayer(nextDepth);
      if (layer) lockConceptTooltipLayer(layer);
      return;
    }
    if (containerDepth < 0) closeConceptTooltipLayersFrom(0);
  });
  document.addEventListener("auxclick", (event) => {
    if (event.button !== 1) return;
    if (event.target.closest("[data-concept-key], .concept-tooltip")) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  document.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    if (event.target.closest('[data-concept-kind="stateTrait"][data-concept-key]')) return;
    const baseLayer = bottomVisibleConceptTooltipLayer();
    if (!baseLayer) return;
    const containerDepth = conceptTooltipDepthOfElement(event.target);
    if (containerDepth >= 0) {
      if (event.target.closest("a[href]")) return;
      const child = getConceptTooltipLayer(containerDepth + 1);
      if (child?.el && !child.el.hidden) closeConceptTooltipLayersFrom(containerDepth + 1);
      return;
    }
    const clickedConcept = event.target.closest("[data-concept-key]");
    if (clickedConcept && baseLayer.locked && clickedConcept === baseLayer.target) return;
    closeConceptTooltipLayersFrom(0);
  });
  document.addEventListener("click", (event) => {
    if (conceptTooltipDepthOfElement(event.target) >= 0 && event.target.closest("a[href]")) {
      window.setTimeout(() => closeConceptTooltipLayersFrom(0), 0);
      return;
    }
    const traitChip = event.target.closest('[data-concept-kind="stateTrait"][data-concept-key]');
    if (traitChip && (conceptTooltipDepthOfElement(traitChip) >= 0 || traitChip.closest("#mapTooltip")) && !traitChip.closest("a[href]")) {
      event.preventDefault();
      openStateTraitFilter(traitChip.dataset.conceptKey, traitChip.dataset.conceptLabel || traitChip.textContent?.trim() || "");
    }
  });
  document.addEventListener("scroll", (event) => {
    const baseLayer = bottomVisibleConceptTooltipLayer();
    if (!baseLayer) return;
    const scrollDepth = conceptTooltipDepthOfElement(event.target);
    if (scrollDepth >= 0) {
      const child = getConceptTooltipLayer(scrollDepth + 1);
      if (child?.el && !child.el.hidden && !child.locked) {
        closeConceptTooltipLayersFrom(scrollDepth + 1);
      }
      return;
    }
    if (!baseLayer.locked) closeConceptTooltipLayersFrom(0);
  }, true);
  document.addEventListener("focusin", (event) => {
    const containerDepth = conceptTooltipDepthOfElement(event.target);
    const target = event.target.closest("[data-concept-key]");
    if (!target) return;
    const maxDepth = typeof CONCEPT_TOOLTIP_MAX_NESTED !== "undefined" ? CONCEPT_TOOLTIP_MAX_NESTED : 4;
    const nextDepth = containerDepth + 1;
    if (nextDepth > maxDepth) return;
    const rect = target.getBoundingClientRect();
    showConceptTooltipAtDepth(nextDepth, target, { clientX: rect.right, clientY: rect.top });
  });
  document.addEventListener("focusout", (event) => {
    const target = event.target.closest("[data-concept-key]");
    if (!target) return;
    const containerDepth = conceptTooltipDepthOfElement(event.target);
    const nextDepth = containerDepth + 1;
    const layer = getConceptTooltipLayer(nextDepth);
    if (layer?.locked) return;
    if (nextDepth === 0) closeConceptTooltipLayersFrom(0);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const topLayer = topVisibleConceptTooltipLayer();
    if (topLayer) {
      closeConceptTooltipLayersFrom(topLayer.depth);
      return;
    }
    if (typeof mapRuntime !== "undefined" && mapRuntime.tooltipLocked && typeof hideMapTooltip === "function") {
      hideMapTooltip();
    }
  });
}

function scheduleConceptTooltip(target, event, depth = Math.max(0, conceptTooltipDepthOfElement(target) + 1)) {
  const maxDepth = typeof CONCEPT_TOOLTIP_MAX_NESTED !== "undefined" ? CONCEPT_TOOLTIP_MAX_NESTED : 4;
  if (!els.conceptTooltip || depth > maxDepth) return;
  if (document.body.classList.contains("results-collapsed") && !target?.closest?.("#mapTooltip") && conceptTooltipDepthOfElement(target) < 0) {
    hideConceptTooltip();
    return;
  }
  suppressNativeTooltip(target);
  if (pendingConceptTooltipTarget === target && pendingConceptTooltipDepth === depth && conceptTooltipTimer) {
    pendingConceptTooltipPoint = conceptTooltipPoint(event);
    return;
  }
  clearConceptTooltipTimer();
  pendingConceptTooltipTarget = target;
  pendingConceptTooltipPoint = conceptTooltipPoint(event);
  pendingConceptTooltipDepth = depth;
  conceptTooltipTimer = window.setTimeout(() => {
    const delayedTarget = pendingConceptTooltipTarget;
    const delayedPoint = pendingConceptTooltipPoint;
    const delayedDepth = pendingConceptTooltipDepth;
    clearConceptTooltipTimer();
    if (!delayedTarget?.isConnected || !delayedPoint) return;
    showConceptTooltipAtDepth(delayedDepth, delayedTarget, delayedPoint);
  }, CONCEPT_TOOLTIP_DELAY_MS);
}

function conceptTooltipPoint(event) {
  return { clientX: event.clientX, clientY: event.clientY };
}

function clearConceptTooltipTimer() {
  if (conceptTooltipTimer) {
    window.clearTimeout(conceptTooltipTimer);
    conceptTooltipTimer = 0;
  }
  pendingConceptTooltipTarget = null;
  pendingConceptTooltipPoint = null;
  pendingConceptTooltipDepth = 0;
}

function clearConceptTooltipLockTimer() {
  for (const layer of conceptTooltipLayers) clearConceptTooltipLayerLockTimer(layer);
  if (conceptTooltipLockTimer) {
    window.clearTimeout(conceptTooltipLockTimer);
    conceptTooltipLockTimer = 0;
  }
}

function cancelConceptTooltipClose() {
  if (conceptTooltipCloseTimer) {
    window.clearTimeout(conceptTooltipCloseTimer);
    conceptTooltipCloseTimer = 0;
  }
  pendingCloseFromDepth = -1;
}

function clearConceptTooltipTimers() {
  clearConceptTooltipTimer();
  clearConceptTooltipLockTimer();
  cancelConceptTooltipClose();
}

function scheduleConceptTooltipCloseFrom(fromDepth = 0, delay = CONCEPT_TOOLTIP_LEAVE_GRACE_MS) {
  if (conceptTooltipCloseTimer && pendingCloseFromDepth >= 0 && pendingCloseFromDepth <= fromDepth) return;
  cancelConceptTooltipClose();
  pendingCloseFromDepth = fromDepth;
  conceptTooltipCloseTimer = window.setTimeout(() => {
    const depth = pendingCloseFromDepth >= 0 ? pendingCloseFromDepth : 0;
    conceptTooltipCloseTimer = 0;
    pendingCloseFromDepth = -1;
    closeConceptTooltipLayersFrom(depth, { preservePending: true });
  }, delay);
}

function scheduleConceptTooltipClose(delay = CONCEPT_TOOLTIP_LEAVE_GRACE_MS) {
  scheduleConceptTooltipCloseFrom(0, delay);
}

function startConceptTooltipLockTimerForLayer(layer, target) {
  if (!layer?.el || !target) return;
  clearConceptTooltipLayerLockTimer(layer);
  const kind = normalizeConceptKind(target.dataset.conceptKind || "", target.dataset.conceptKey || "");
  if (kind === "tag") {
    layer.el.classList.remove("is-locking", "is-locked");
    return;
  }
  layer.el.classList.remove("is-locking", "is-locked");
  void layer.el.offsetWidth;
  layer.el.classList.add("is-locking");
  const timerId = window.setTimeout(() => {
    layer.lockTimer = 0;
    if (layer.depth === 0) conceptTooltipLockTimer = 0;
    if (!layer.el || layer.el.hidden || layer.target !== target) return;
    lockConceptTooltipLayer(layer);
  }, CONCEPT_TOOLTIP_LOCK_MS);
  layer.lockTimer = timerId;
  if (layer.depth === 0) conceptTooltipLockTimer = timerId;
}

function lockConceptTooltipLayer(layer) {
  if (!layer?.el || layer.el.hidden) return;
  clearConceptTooltipLayerLockTimer(layer);
  cancelConceptTooltipClose();
  layer.locked = true;
  if (layer.depth === 0) conceptTooltipLocked = true;
  layer.el.classList.remove("is-locking");
  layer.el.classList.add("is-locked");
}

function lockConceptTooltip() {
  const layer = topVisibleConceptTooltipLayer() || getConceptTooltipLayer(0);
  if (layer) lockConceptTooltipLayer(layer);
}

function normalizeConceptKind(rawKind, key = "") {
  const kind = String(rawKind || "").trim();
  const normalizedKey = String(key || "").trim();
  if (!kind) return "";
  if (kind === "good" || kind === "goods") {
    return normalizedKey.startsWith("prestige_good_") ? "prestigeGood" : "goods";
  }
  if (kind === "igTrait") return "interestGroupTrait";
  if (kind === "state") return "stateRegion";
  if (kind === "combat-unit") return "combatUnit";
  if (kind === "ship-type") return "shipType";
  if (kind === "mobilization-option") return "mobilizationOption";
  if (kind === "diplomatic-action") return "diplomaticAction";
  if (kind === "article") return "treatyArticle";
  if (kind === "production-method") return "productionMethod";
  if (kind === "trait") return "characterTrait";
  if (kind === "military") {
    if (normalizedKey.startsWith("ship_type_")) return "shipType";
    if (normalizedKey.startsWith("combat_unit_type_")) return "combatUnit";
    if (normalizedKey.startsWith("mobilization_option_")) return "mobilizationOption";
    return "military";
  }
  return kind;
}

const CONCEPT_KIND_REQUIRED_CHUNKS = {
  country: ["country", "culture", "region"],
  culture: ["culture", "country"],
  cultureTrait: ["culture"],
  cultureTraitGroup: ["culture"],
  stateRegion: ["region", "building"],
  strategicRegion: ["region", "country", "culture"],
  geographicRegion: ["region"],
  stateTrait: ["region", "technology"],
  company: ["company", "building", "goods", "technology"],
  building: ["building", "goods", "technology"],
  productionMethod: ["building", "goods", "technology"],
  productionMethodGroup: ["building"],
  goods: ["goods", "building", "culture", "religion"],
  prestigeGood: ["goods", "company"],
  law: ["law", "technology"],
  lawAmendment: ["law"],
  ideology: ["ideology", "law", "country"],
  interestGroup: ["ideology"],
  interestGroupTrait: ["ideology"],
  party: ["party", "technology"],
  religion: ["religion", "country", "goods"],
  technology: ["technology"],
  combatUnit: ["military", "technology"],
  shipType: ["military", "technology"],
  shipModification: ["military", "technology"],
  mobilizationOption: ["military", "technology"],
  diplomaticAction: ["military", "technology"],
  treatyArticle: ["military", "technology"],
  character: ["character", "country", "culture", "religion", "ideology"],
  characterTrait: ["character"],
  journal: ["content"],
  decision: ["content"],
  event: ["event", "content"],
  achievement: ["achievement"],
};

function pendingChunksForConcept(kind, key) {
  if (typeof isDataChunkPending !== "function") return [];
  const required = CONCEPT_KIND_REQUIRED_CHUNKS[kind] || [];
  const pending = required.filter((chunk) => isDataChunkPending(chunk));
  if (kind === "event" && pending.includes("event") && pending.includes("content")) {
    return pending.filter((chunk) => chunk !== "content");
  }
  return pending;
}

function prefetchConceptTooltipChunksForLayer(layer, target, kind, key) {
  if (!layer || typeof ensureDataChunks !== "function") return;
  const pending = pendingChunksForConcept(kind, key);
  if (!pending.length) return;
  const seq = ++layer.refreshSeq;
  ensureDataChunks(pending, { preserveState: true, silent: true }).then(() => {
    if (seq !== layer.refreshSeq) return;
    if (!layer.el || layer.el.hidden) return;
    if (layer.target !== target || !target?.isConnected) return;
    renderConceptTooltipContentForLayer(layer, target, layer.point || { clientX: 24, clientY: 24 }, { preserveLock: true });
  }).catch(() => {});
}

function showConceptTooltipAtDepth(depth, target, event) {
  const maxDepth = typeof CONCEPT_TOOLTIP_MAX_NESTED !== "undefined" ? CONCEPT_TOOLTIP_MAX_NESTED : 4;
  if (!els.conceptTooltip || !target || depth < 0 || depth > maxDepth) return;
  if (document.body.classList.contains("results-collapsed") && !target?.closest?.("#mapTooltip") && conceptTooltipDepthOfElement(target) < 0) {
    hideConceptTooltip();
    return;
  }
  const rawKind = target.dataset.conceptKind || "";
  const key = target.dataset.conceptKey || "";
  const kind = normalizeConceptKind(rawKind, key);
  if (depth > 0) {
    const parentLayer = getConceptTooltipLayer(depth - 1);
    const parentTarget = parentLayer?.target;
    if (parentTarget) {
      const parentKey = parentTarget.dataset.conceptKey || "";
      const parentKind = normalizeConceptKind(parentTarget.dataset.conceptKind || "", parentKey);
      if (parentKind === kind && parentKey === key) return;
    }
  }
  suppressNativeTooltip(target);
  clearConceptTooltipTimer();
  closeConceptTooltipLayersFrom(depth);
  if (depth >= 2) {
    closeConceptTooltipLayersBefore(depth - 1);
  }
  const layer = getConceptTooltipLayer(depth, { create: true });
  if (!layer) return;
  layer.locked = false;
  layer.target = target;
  layer.point = conceptTooltipPoint(event);
  if (depth === 0) {
    conceptTooltipLocked = false;
    activeConceptTooltipTarget = target;
    activeConceptTooltipPoint = layer.point;
  }
  renderConceptTooltipContentForLayer(layer, target, layer.point, { preserveLock: false });
  startConceptTooltipLockTimerForLayer(layer, target);
  prefetchConceptTooltipChunksForLayer(layer, target, kind, key);
}

function showConceptTooltip(target, event) {
  const depth = Math.max(0, conceptTooltipDepthOfElement(target) + 1);
  showConceptTooltipAtDepth(depth, target, event);
}

function renderConceptTooltipContentForLayer(layer, target, point, { preserveLock = false } = {}) {
  if (!layer?.el || !target) return;
  const maxDepth = typeof CONCEPT_TOOLTIP_MAX_NESTED !== "undefined" ? CONCEPT_TOOLTIP_MAX_NESTED : 4;
  const rawKind = target.dataset.conceptKind || "";
  const key = target.dataset.conceptKey || "";
  const kind = normalizeConceptKind(rawKind, key);
  const isIdeology = kind === "ideology";
  const isLawAmendment = kind === "lawAmendment";
  const isTag = kind === "tag";
  layer.el.classList.toggle("ideology-tooltip", isIdeology);
  layer.el.classList.toggle("law-amendment-tooltip", isLawAmendment);
  layer.el.classList.toggle("standard-tooltip", !isIdeology && !isLawAmendment);
  layer.el.classList.toggle("tag-tooltip", isTag);
  layer.el.classList.toggle("entity-tooltip", !isIdeology && !isLawAmendment && !isTag);
  layer.el.classList.toggle("is-max-depth", layer.depth >= maxDepth);
  layer.el.innerHTML = isIdeology
    ? ideologyTooltipRows(target)
    : isLawAmendment ? lawAmendmentTooltipRows(target)
    : conceptTooltipRows(target);
  layer.el.hidden = false;
  if (preserveLock && layer.locked) {
    clampLockedConceptTooltipLayerPosition(layer);
    return;
  }
  moveConceptTooltipLayer(layer, point, target);
}

function renderConceptTooltipContent(target, point, { preserveLock = false } = {}) {
  const layer = getConceptTooltipLayer(0);
  if (layer) renderConceptTooltipContentForLayer(layer, target, point, { preserveLock });
}

function clampLockedConceptTooltipLayerPosition(layer) {
  if (!layer?.el) return;
  const margin = 12;
  const rect = layer.el.getBoundingClientRect();
  const currentLeft = Number.parseFloat(layer.el.style.left) || rect.left || margin;
  const currentTop = Number.parseFloat(layer.el.style.top) || rect.top || margin;
  const left = Math.max(margin, Math.min(currentLeft, window.innerWidth - rect.width - margin));
  const top = Math.max(margin, Math.min(currentTop, window.innerHeight - rect.height - margin));
  layer.el.style.left = `${left}px`;
  layer.el.style.top = `${top}px`;
}

function conceptTooltipLockIndicatorHtml() {
  return `<span class="concept-tooltip-lock-ring" aria-hidden="true"><svg viewBox="0 0 18 18" width="16" height="16"><circle class="ring-track" cx="9" cy="9" r="7" fill="none" stroke-width="1.6"></circle><circle class="ring-fill" cx="9" cy="9" r="7" fill="none" stroke-width="1.8" stroke-dasharray="43.98" stroke-dashoffset="43.98" transform="rotate(-90 9 9)"></circle><path class="lock-icon" d="M6.4 8.2V6.9a2.6 2.6 0 0 1 5.2 0v1.3h.5c.45 0 .8.35.8.8v3.6c0 .45-.35.8-.8.8H5.9c-.45 0-.8-.35-.8-.8V9c0-.45.35-.8.8-.8h.5zm1.3 0h2.6V6.9a1.3 1.3 0 1 0-2.6 0v1.3z"></path></svg></span>`;
}

function lawAmendmentTooltipRows(target) {
  const key = target.dataset.conceptKey || "";
  const amendment = amendmentByKey.get(key) || (typeof lawAmendmentByKey === "function" ? lawAmendmentByKey(key) : null);
  const parentLaw = amendment?.parent_law ? lawByKey.get(amendment.parent_law) : null;
  const effects = conceptTooltipModifierListHtml(amendment?.modifiers);
  const sponsorEffects = conceptTooltipModifierListHtml(amendment?.sponsor_modifiers);
  const description = cleanDescriptionText(entityText(amendment, "description", ""));
  const explicit = target.dataset.conceptDescription || "";
  const iconHtml = parentLaw && typeof lawIconHtml === "function"
    ? lawIconHtml(parentLaw, "concept-tooltip-icon")
    : "";
  const title = target.dataset.conceptLabel || entityText(amendment) || key;
  const hasBodyAboveDesc = Boolean(parentLaw || effects || sponsorEffects);
  return `
    <div class="concept-tooltip-head${iconHtml ? " has-icon" : ""}">
      <div class="concept-tooltip-identity">
        ${iconHtml}
        <div class="concept-tooltip-title-wrap">
          <strong>${escapeHtml(title)}</strong>
          ${key ? `<div class="concept-tooltip-key">${escapeHtml(key)}</div>` : ""}
        </div>
      </div>
      <div class="concept-tooltip-type-row">
        <span class="concept-tooltip-type">${escapeHtml(t("board.law.amendmentTooltipType", "法律修正案"))}</span>
        ${conceptTooltipLockIndicatorHtml()}
      </div>
    </div>
    ${parentLaw ? `<div class="concept-tooltip-context">${escapeHtml(t("board.law.parentLaw", "上位法"))}${escapeHtml(t("ui.colon", "："))}${escapeHtml(entityText(parentLaw))}</div>` : ""}
    ${effects ? `<section class="law-amendment-tooltip-effects"><h4>${escapeHtml(t("board.law.effects", "效果"))}</h4>${effects}</section>` : ""}
    ${sponsorEffects ? `<section class="law-amendment-tooltip-effects"><h4>${escapeHtml(t("board.law.amendments.sponsorEffects", "发起方利益集团效果"))}</h4>${sponsorEffects}</section>` : ""}
    ${description ? `<p class="law-amendment-tooltip-description${hasBodyAboveDesc ? " has-top-rule" : ""}">${escapeHtml(description)}</p>` : ""}
    ${explicit && explicit !== description ? `<p class="law-amendment-tooltip-description${!description && hasBodyAboveDesc ? " has-top-rule" : ""}">${escapeHtml(explicit)}</p>` : ""}
  `;
}

function ideologyTooltipSourceLine(ideology) {
  const groups = ideologyInterestGroupRefs(ideology).map((group) => entityText(group)).filter(Boolean);
  const usage = relatedIdeologyUsage(ideology);
  const countriesMap = new Map();
  for (const country of [...(usage.activeCountries || []), ...(usage.addedCountries || [])]) {
    if (country?.tag && !countriesMap.has(country.tag)) {
      countriesMap.set(country.tag, entityText(country) || country.tag);
    }
  }
  const countryList = [...countriesMap.values()];
  const countrySummary = countryList.length > 4
    ? `${countryList.slice(0, 4).join(t("ui.listSeparator", "、"))} +${countryList.length - 4}`
    : countryList.join(t("ui.listSeparator", "、"));
  const parts = [
    groups.length ? groups.join(t("ui.listSeparator", "、")) : "",
    countrySummary,
  ].filter(Boolean);
  if (!parts.length) return "";
  return `<div class="ideology-tooltip-source">${escapeHtml(parts.join(" · "))}</div>`;
}

function ideologyTooltipRows(target) {
  const key = target.dataset.conceptKey || "";
  const ideology = ideologyByKey.get(key);
  if (!ideology) return conceptTooltipRows(target);
  return `
    <div class="ideology-tooltip-head">
      <div class="ideology-tooltip-identity">
        ${ideologyIconHtml(ideology, "ideology-tooltip-icon")}
        <div>
          <div class="ideology-tooltip-title">${escapeHtml(entityText(ideology))}</div>
          <div class="ideology-tooltip-id">${escapeHtml(ideology.key)}</div>
        </div>
      </div>
      <div class="concept-tooltip-type-row">
        <span class="ideology-tooltip-type">${escapeHtml(ideologyTypeLabel(ideologyTypeKey(ideology)))}</span>
        ${conceptTooltipLockIndicatorHtml()}
      </div>
    </div>
    ${ideologyTooltipSourceLine(ideology)}
    ${ideologyTooltipAttitudeGroups(ideology)}
    ${entityText(ideology, "description", "") ? `<p class="ideology-tooltip-desc">${escapeHtml(cleanIdeologyDescription(entityText(ideology, "description", "")))}</p>` : ""}
  `;
}

function ideologyTooltipAttitudeGroups(ideology) {
  return groupLawStances(ideology?.law_stances || []).map((group) => {
    const items = [...group.items].sort((left, right) => {
      const leftLaw = lawByKey.get(left.law_key) || left;
      const rightLaw = lawByKey.get(right.law_key) || right;
      return sortLaws(leftLaw, rightLaw);
    });
    return `
      <section class="ideology-tooltip-attitude-group">
        <h4>${escapeHtml(t("board.ideology.stanceToward", { group: group.name }))}</h4>
        ${ideologyTooltipAttitudeLines(items)}
      </section>
    `;
  }).join("");
}

function ideologyTooltipAttitudeLines(stances) {
  const grouped = new Map();
  for (const stance of stances || []) {
    const key = stance.stance || "neutral";
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(stance);
  }
  return lawStanceDisplayOrder.filter((stance) => grouped.has(stance)).map((stance) => {
    const names = grouped.get(stance).map((item) => {
      const law = lawByKey.get(item.law_key) || item;
      return lawDisplayName(law);
    }).filter(Boolean).join(t("ui.listSeparator", "、"));
    return `<div class="ideology-tooltip-attitude-line ${lawStanceClassName(stance)}"><span>${escapeHtml(lawStanceSentencePrefix(stance))}</span> ${escapeHtml(names)}</div>`;
  }).join("");
}

const CONCEPT_TOOLTIP_LIST_MAX_ITEMS = 30;

function cultureTooltipRelationSection(title, items, limit = CONCEPT_TOOLTIP_LIST_MAX_ITEMS, { kind = "text", omitWhenExceed = true } = {}) {
  if (!title) return "";
  const sorted = [...(items || [])]
    .filter((item) => Boolean(entityText(item) || item?.key || item?.tag))
    .sort((left, right) => localizedCompare(entityText(left) || left?.key || left?.tag || "", entityText(right) || right?.key || right?.tag || ""));
  if (!sorted.length) {
    return `<section class="concept-tooltip-relation"><h4>${escapeHtml(title)}</h4><p>${escapeHtml(t("ui.none", "无"))}</p></section>`;
  }
  if (omitWhenExceed && sorted.length > limit) return "";
  if (kind === "country") {
    const chipsHtml = ctChipList(sorted.map((item) => ctCountryTagChip(item)), limit, { omitWhenExceed: false });
    return chipsHtml ? `<section class="concept-tooltip-relation"><h4>${escapeHtml(title)}</h4>${chipsHtml}</section>` : "";
  }
  if (kind === "goods") {
    const chipsHtml = ctChipList(sorted.map((item) => {
      const gKey = item?.key || item;
      const gObj = goodByKey.get(gKey) || goodsByKey.get(gKey) || item;
      const gLabel = entityText(gObj) || gKey;
      return ctChip(gLabel, ctEntityIconPath("goods", gKey, gObj), "", gKey ? { kind: "goods", key: gKey } : null);
    }), limit, { omitWhenExceed: false });
    return chipsHtml ? `<section class="concept-tooltip-relation"><h4>${escapeHtml(title)}</h4>${chipsHtml}</section>` : "";
  }
  const labels = sorted.map((item) => entityText(item) || item?.key || "").filter(Boolean);
  const text = formatTooltipBoundedList(labels, limit, { omitWhenExceed: false });
  return text ? `<section class="concept-tooltip-relation"><h4>${escapeHtml(title)}</h4><p>${escapeHtml(text)}</p></section>` : "";
}

function formatTooltipBoundedList(labels, limit = CONCEPT_TOOLTIP_LIST_MAX_ITEMS, { omitWhenExceed = true } = {}) {
  const list = (labels || []).filter(Boolean);
  if (!list.length) return "";
  if (omitWhenExceed && list.length > limit) return "";
  const sep = t("ui.listSeparator", "、");
  if (list.length <= limit) return list.join(sep);
  return `${list.slice(0, limit).join(sep)} ${t("tooltip.moreCount", { count: localizedNumber(list.length - limit) })}`;
}

function cultureTooltipRelationSections(kind, key) {
  const labels = TAG_TOOLTIP_DEFAULTS.cultureRelations || {};
  if (kind === "cultureTraitGroup") {
    const group = cultureTraitGroupByKey.get(key);
    if (!group || !["heritage", "language"].includes(group.type)) return "";
    const title = t(group.type === "heritage" ? labels.heritageGroup : labels.languageGroup);
    const items = cultureTraits.filter((trait) => trait.group_key === key && trait.type === group.type);
    return cultureTooltipRelationSection(title, items);
  }
  if (kind === "cultureTrait") {
    const trait = cultureTraitByKey.get(key);
    if (!trait) return "";
    if (trait.type === "heritage") {
      return cultureTooltipRelationSection(
        t(labels.heritage),
        cultures.filter((culture) => culture.heritage?.key === key),
      );
    }
    if (trait.type === "language") {
      return cultureTooltipRelationSection(
        t(labels.language),
        cultures.filter((culture) => culture.language?.key === key),
      );
    }
    if (trait.type === "tradition") {
      return cultureTooltipRelationSection(
        t(labels.tradition),
        cultures.filter((culture) => (culture.traditions || []).some((item) => item.key === key)),
      );
    }
    return "";
  }
  if (kind === "culture") {
    const culture = byCulture.get(key);
    if (!culture) return "";
    return [
      cultureTooltipRelationSection(t(labels.primaryCultureCountries), culture.related_countries, CONCEPT_TOOLTIP_LIST_MAX_ITEMS, { kind: "country" }),
      cultureTooltipRelationSection(t(labels.obsessions), culture.obsessions, CONCEPT_TOOLTIP_LIST_MAX_ITEMS, { kind: "goods" }),
      cultureTooltipRelationSection(t(labels.taboos), culture.taboos, CONCEPT_TOOLTIP_LIST_MAX_ITEMS, { kind: "goods" }),
    ].filter(Boolean).join("");
  }
  return "";
}

function conceptTooltipIconHtml(kind, key, entity) {
  if (!kind || kind === "tag") return "";
  const img = (src, extraClass = "") => (
    src ? `<img class="concept-tooltip-icon${extraClass ? ` ${extraClass}` : ""}" src="${escapeHtml(src)}" alt="" aria-hidden="true" loading="lazy" decoding="async" onerror="this.remove()">` : ""
  );
  if (kind === "country") {
    return entity && typeof countryFlagIconHtml === "function"
      ? countryFlagIconHtml(entity, "concept-tooltip-icon concept-tooltip-flag")
      : "";
  }
  if (kind === "stateRegion") return img("assets/concept-icons/state.png");
  if (kind === "strategicRegion") return img("assets/concept-icons/active_interest.png");
  if (kind === "geographicRegion") return img("assets/concept-icons/maplist_btn.png");
  if (kind === "institution") return img("assets/concept-icons/schools.png");
  if (kind === "powerBloc") return img("assets/concept-icons/all_powerblocs.png");
  if (kind === "treaty") return img("assets/concept-icons/diplomatic_treaties.png");
  if (kind === "culture") return img("assets/concept-icons/state_homelands.png");
  if (kind === "cultureTrait" || kind === "cultureTraitGroup") return img("assets/concept-icons/culture_icon.png");
  if (kind === "stateTrait") {
    const file = String(entity?.icon || "").split(/[\\/]/).pop().replace(/\.dds$/i, ".png")
      || `${String(key || "").replace(/^state_trait_/, "")}.png`;
    return file && file !== ".png" ? img(`assets/state-traits/${encodeURIComponent(file)}`) : "";
  }
  if (kind === "building") {
    const path = entity?.icon?.site_path
      || (typeof buildingIconFileByKey !== "undefined" && buildingIconFileByKey[key] ? `assets/buildings/${encodeURIComponent(buildingIconFileByKey[key])}` : "");
    return img(path);
  }
  if (kind === "goods") {
    const path = entity?.icon?.site_path || (key ? `assets/goods/${encodeURIComponent(key)}.webp` : "");
    return img(path);
  }
  if (kind === "prestigeGood") {
    const path = entity?.icon?.site_path || (typeof prestigeGoodIconPath === "function" ? prestigeGoodIconPath(key) : "");
    return img(path);
  }
  if (kind === "company") {
    return entity && typeof companyIconPath === "function" ? img(companyIconPath(entity.icon)) : "";
  }
  if (kind === "productionMethod") {
    const rawIcon = entity?.icon;
    if (rawIcon && typeof rawIcon === "object" && rawIcon.site_path) {
      return img(rawIcon.site_path);
    }
    const file = String(typeof rawIcon === "string" ? rawIcon : rawIcon?.source || "").split(/[\\/]/).pop().replace(/\.(dds|png|webp)$/i, ".webp");
    if (file) return img(`assets/production-methods/${encodeURIComponent(file)}`);
    return key ? img(`assets/production-methods/${encodeURIComponent(key)}.webp`) : "";
  }
  if (kind === "law") {
    return entity && typeof lawIconHtml === "function" ? lawIconHtml(entity, "concept-tooltip-icon") : "";
  }
  if (kind === "technology") {
    return entity && typeof technologyIconHtml === "function" ? technologyIconHtml(entity, "concept-tooltip-icon") : "";
  }
  if (kind === "interestGroup") {
    return entity && typeof interestGroupIconHtml === "function" ? interestGroupIconHtml(entity, "concept-tooltip-icon") : "";
  }
  if (kind === "interestGroupTrait") {
    const file = String(entity?.icon || "").split(/[\\/]/).pop().replace(/\.dds$/i, ".png")
      || `${String(key || "").replace(/^ig_trait_/, "")}.png`;
    return file && file !== ".png" ? img(`assets/interest-group-traits/${encodeURIComponent(file)}`) : "";
  }
  if (kind === "party") {
    const partyKey = /_party$/.test(key) ? key : `${key}_party`;
    return img(`assets/political-parties/${encodeURIComponent(partyKey)}.webp`);
  }
  if (kind === "religion") {
    return entity && typeof religionIconHtml === "function" ? religionIconHtml(entity, "concept-tooltip-icon") : "";
  }
  if (kind === "character") {
    const portrait = entity && typeof characterPortraitRecord === "function" ? characterPortraitRecord(entity) : null;
    if (portrait?.portrait) return img(portrait.portrait, "concept-tooltip-portrait");
    return img("assets/concept-icons/character.png");
  }
  if (kind === "characterTrait") {
    return img(entity?.icon || `assets/character-traits/${encodeURIComponent(key)}.webp`);
  }
  if (kind === "characterRole") {
    const path = typeof characterRoleIconPath === "function" ? characterRoleIconPath(key) : `assets/character-roles/${encodeURIComponent(key)}.webp`;
    return img(path);
  }
  if (kind === "combatUnit") return img(`assets/combat-units/${encodeURIComponent(key)}.webp`);
  if (kind === "shipType") return img(`assets/ship-types/${encodeURIComponent(key)}.webp`, "is-wide");
  if (kind === "shipModification") return entity?.icon?.site_path ? img(entity.icon.site_path) : "";
  if (kind === "mobilizationOption") return img(`assets/mobilization-options/${encodeURIComponent(key)}.webp`);
  if (kind === "diplomaticAction") return img(`assets/diplomatic-actions/${encodeURIComponent(key)}.webp`);
  if (kind === "treatyArticle") return img(`assets/treaty-articles/${encodeURIComponent(key)}.webp`);
  if (kind === "event") {
    const url = entity && typeof eventIconUrl === "function" ? eventIconUrl(entity) : "";
    return img(url);
  }
  if (kind === "journal") {
    const path = typeof window !== "undefined" ? window.PDX_JOURNAL_ICONS?.[key] : "";
    return img(path);
  }
  if (kind === "achievement") return img(`assets/achievements/${encodeURIComponent(key)}.webp`);
  if (kind === "modifier") {
    const file = typeof window !== "undefined" ? window.PDX_MODIFIER_ICONS?.[key] : "";
    return file ? img(`assets/modifier-icons/${encodeURIComponent(file)}.png`) : "";
  }
  if (kind === "dlc") {
    const list = typeof characterDlcOptions !== "undefined" ? characterDlcOptions : (typeof companyDlcOptions !== "undefined" ? companyDlcOptions : []);
    const option = list.find((item) => item.key === key);
    return option?.icon ? img(`assets/dlc/${encodeURIComponent(option.icon)}`) : "";
  }
  return "";
}

function conceptTooltipResolvedLabel(target, kind, key, entity) {
  if (kind === "building" && entity) return entityText(entity) || target.dataset.conceptLabel || key;
  const rawDatasetLabel = (target.dataset.conceptLabel || "").trim();
  if (rawDatasetLabel && rawDatasetLabel !== key) return rawDatasetLabel;
  if (entity) {
    if (kind === "character" && typeof characterDisplayName === "function") return characterDisplayName(entity) || key;
    if (kind === "event" && typeof eventText === "function") return eventText(entity, "title", key) || key;
    if (kind === "journal" && typeof journalText === "function") return journalText(entity, "name", key) || key;
    if (kind === "decision" && typeof decisionText === "function") return decisionText(entity, "name", key) || key;
    if (kind === "religion" && typeof religionName === "function") return religionName(entity) || key;
    const resolved = entityText(entity);
    if (resolved && resolved !== key) return resolved;
  }
  const textLabel = (target.textContent || "").trim();
  if (textLabel && textLabel !== key) return textLabel;
  return rawDatasetLabel || key;
}

function conceptTooltipHeader(target) {
  const key = target.dataset.conceptKey || "";
  const kind = normalizeConceptKind(target.dataset.conceptKind || "", key);
  const entity = conceptTooltipEntity(kind, key);
  const label = conceptTooltipResolvedLabel(target, kind, key, entity);
  const type = conceptTooltipType(target, kind, key);
  const iconHtml = conceptTooltipIconHtml(kind, key, entity);
  const showKey = Boolean(key) && kind !== "tag";
  const partySwatch = kind === "party" && entity?.color?.hex
    ? `<i class="ct-party-swatch" style="background:${escapeHtml(entity.color.hex)}" aria-hidden="true"></i>`
    : "";
  return `
    <div class="concept-tooltip-head${iconHtml ? " has-icon" : ""}">
      <div class="concept-tooltip-identity">
        ${iconHtml}
        <div class="concept-tooltip-title-wrap">
          <strong>${partySwatch}${escapeHtml(label || key)}</strong>
          ${showKey ? `<div class="concept-tooltip-key">${escapeHtml(key)}</div>` : ""}
        </div>
      </div>
      <div class="concept-tooltip-type-row">
        <span class="concept-tooltip-type">${escapeHtml(type)}</span>
        ${kind === "tag" ? "" : conceptTooltipLockIndicatorHtml()}
      </div>
    </div>
  `;
}

function conceptTooltipType(target, normalizedKind = "", resolvedKey = "") {
  const key = resolvedKey || target.dataset.conceptKey || "";
  const kind = normalizedKind || normalizeConceptKind(target.dataset.conceptKind || "", key);
  if (kind === "cultureTraitGroup") {
    const group = cultureTraitGroupByKey.get(key);
    return t("tooltip.cultureTraitGroupType", { type: t(`enum.cultureTraitType.${group?.type || "unknown"}`) });
  }
  if (kind === "cultureTrait") {
    const trait = cultureTraitByKey.get(key);
    return t("tooltip.cultureTraitType", { type: t(`enum.cultureTraitType.${trait?.type || "unknown"}`) });
  }
  return target.dataset.conceptCategory || conceptKindLabel(kind);
}

function conceptTooltipModifierHtml(modifier) {
  if (modifier?.loc?.value && typeof modifierEffectHtml === "function") {
    return modifierEffectHtml(modifier);
  }
  const label = typeof modifierNameLabel === "function" ? modifierNameLabel(modifier) : (entityText(modifier) || modifier?.key || "");
  const value = typeof modifierValueLabel === "function" ? modifierValueLabel(modifier) : "";
  const tone = typeof modifierEffectTone === "function" ? modifierEffectTone(modifier) : "neutral";
  return `<span class="modifier-effect-label">${escapeHtml(label)}</span>${value ? ` <strong class="modifier-value modifier-effect-${escapeHtml(tone)}">${escapeHtml(value)}</strong>` : ""}`;
}

function conceptTooltipModifierListHtml(modifiers, limit = CONCEPT_TOOLTIP_LIST_MAX_ITEMS) {
  const list = (Array.isArray(modifiers) ? modifiers : []).filter(Boolean);
  if (!list.length) return "";
  const items = list.slice(0, limit).map((modifier) => `<li>${conceptTooltipModifierHtml(modifier)}</li>`).join("");
  const more = list.length > limit
    ? `<li class="concept-tooltip-more">${escapeHtml(t("tooltip.moreCount", { count: localizedNumber(list.length - limit) }))}</li>`
    : "";
  return `<ul class="concept-tooltip-modifiers">${items}${more}</ul>`;
}

function conceptTooltipSectionHtml(title, bodyHtml, { raw = false } = {}) {
  if (!title || !bodyHtml) return "";
  const content = raw ? bodyHtml : `<p>${escapeHtml(bodyHtml)}</p>`;
  return `<section class="concept-tooltip-section"><h4>${escapeHtml(title)}</h4>${content}</section>`;
}

function conceptTooltipKvRowHtml(title, value) {
  if (!title || !value) return "";
  return `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(title)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

const LAW_ICON_FILE_OVERRIDES = Object.freeze({
  law_hindu_caste_enforced: "social_hierarchy_enforced.png",
  law_hindu_caste_codified: "social_hierarchy_codified.png",
  law_strict_edo_system: "social_hierarchy_enforced.png",
  law_intermediate_edo_system: "social_hierarchy_codified.png",
  law_lax_edo_system: "social_hierarchy_not_enforced.png",
  law_subjecthood: "imperial_subjecthood.png",
});

function ctEntityIconPath(kind, key, entity = null) {
  if (!kind || (!key && !entity)) return "";
  const k = key || entity?.key || entity?.tag || "";
  if (kind === "country") {
    const obj = entity || (typeof byTag !== "undefined" ? byTag.get(k) : null);
    return obj && typeof countryDefaultFlagImage === "function" ? countryDefaultFlagImage(obj) : "";
  }
  if (kind === "culture") return "assets/concept-icons/state_homelands.png";
  if (kind === "stateRegion") return "assets/concept-icons/state.png";
  if (kind === "strategicRegion") return "assets/concept-icons/active_interest.png";
  if (kind === "geographicRegion") return "assets/concept-icons/maplist_btn.png";
  if (kind === "institution") return "assets/concept-icons/schools.png";
  if (kind === "religion") {
    const obj = entity || (typeof religionByKey !== "undefined" ? religionByKey.get(k) : null);
    const file = String(obj?.icon_source || "").split(/[\\/]/).at(-1).replace(/\.dds$/i, ".webp")
      || (typeof RELIGION_ICON_FILE_OVERRIDES !== "undefined" ? RELIGION_ICON_FILE_OVERRIDES[k] : "")
      || (k ? `${k}.webp` : "");
    return file ? `assets/event-icons/religion_icons/${encodeURIComponent(file)}` : "";
  }
  if (kind === "building") {
    const rec = entity || (typeof buildingRecordByKey !== "undefined" ? buildingRecordByKey.get(k) : null);
    return rec?.icon?.site_path
      || (typeof buildingIconFileByKey !== "undefined" && buildingIconFileByKey[k] ? `assets/buildings/${encodeURIComponent(buildingIconFileByKey[k])}` : "");
  }
  if (kind === "goods") {
    const obj = entity || (typeof goodByKey !== "undefined" ? goodByKey.get(k) : null);
    return obj?.icon?.site_path || (k ? `assets/goods/${encodeURIComponent(k)}.webp` : "");
  }
  if (kind === "prestigeGood") {
    const obj = entity || (typeof prestigeGoodByKey !== "undefined" ? prestigeGoodByKey.get(k) : null);
    return obj?.icon?.site_path || (typeof prestigeGoodIconPath === "function" ? prestigeGoodIconPath(k) : "");
  }
  if (kind === "company") {
    const obj = entity || (typeof byCompany !== "undefined" ? byCompany.get(k) : null);
    return obj && typeof companyIconPath === "function" ? companyIconPath(obj.icon) : "";
  }
  if (kind === "technology") {
    const obj = entity || (typeof technologyByKey !== "undefined" ? technologyByKey.get(k) : null);
    const base = String(obj?.icon || "").split(/[\\/]/).pop().replace(/\.dds$/i, ".webp");
    return base ? `assets/technologies/${encodeURIComponent(base)}` : "";
  }
  if (kind === "law") {
    const obj = entity || (typeof lawByKey !== "undefined" ? lawByKey.get(k) : null);
    const base = String(obj?.icon || "").split(/[\\/]/).pop().replace(/\.(dds|png|webp)$/i, ".png");
    if (base) return `assets/laws/${encodeURIComponent(base)}`;
    const override = typeof LAW_ICON_FILE_OVERRIDES !== "undefined" ? LAW_ICON_FILE_OVERRIDES[k] : "";
    if (override) return `assets/laws/${encodeURIComponent(override)}`;
    return k.startsWith("law_") ? `assets/laws/${encodeURIComponent(k.replace(/^law_/, ""))}.png` : "";
  }
  if (kind === "ideology") {
    const obj = entity || (typeof ideologyByKey !== "undefined" ? ideologyByKey.get(k) : null);
    return obj && typeof ideologyIconPath === "function" ? ideologyIconPath(obj.icon) : "";
  }
  if (kind === "interestGroup") {
    const obj = entity || (typeof byInterestGroup !== "undefined" ? byInterestGroup.get(k) : null);
    if (obj?.texture && typeof interestGroupIconPath === "function") return interestGroupIconPath(obj.texture);
    return k ? `assets/interest-groups/${encodeURIComponent(k.replace(/^ig_/, ""))}.webp` : "";
  }
  if (kind === "interestGroupTrait") {
    const obj = entity || (typeof interestGroupTraitByKey !== "undefined" ? interestGroupTraitByKey.get(k) : null);
    const file = String(obj?.icon || "").split(/[\\/]/).pop().replace(/\.dds$/i, ".png") || `${k.replace(/^ig_trait_/, "")}.png`;
    return file && file !== ".png" ? `assets/interest-group-traits/${encodeURIComponent(file)}` : "";
  }
  if (kind === "characterTrait") {
    const obj = entity || (typeof characterTraitByKey !== "undefined" ? characterTraitByKey.get(k) : null);
    return obj?.icon || (k ? `assets/character-traits/${encodeURIComponent(k)}.webp` : "");
  }
  if (kind === "combatUnit") return k ? `assets/combat-units/${encodeURIComponent(k)}.webp` : "";
  if (kind === "shipType") return k ? `assets/ship-types/${encodeURIComponent(k)}.webp` : "";
  if (kind === "shipModification") {
    const obj = entity || (typeof shipModificationByKey !== "undefined" ? shipModificationByKey.get(k) : null);
    return obj?.icon?.site_path || "";
  }
  if (kind === "mobilizationOption") return k ? `assets/mobilization-options/${encodeURIComponent(k)}.webp` : "";
  if (kind === "productionMethod") {
    const obj = entity || (typeof productionMethodByKey !== "undefined" ? productionMethodByKey.get(k) : null);
    if (obj?.icon?.site_path) return obj.icon.site_path;
    const base = String(typeof obj?.icon === "string" ? obj.icon : obj?.icon?.source || "").split(/[\\/]/).pop().replace(/\.(dds|png|webp)$/i, ".webp");
    return base ? `assets/production-methods/${encodeURIComponent(base)}` : "";
  }
  if (kind === "stateTrait") {
    const obj = entity || (typeof stateTraitByKey !== "undefined" ? stateTraitByKey.get(k) : null);
    const file = String(obj?.icon || "").split(/[\\/]/).pop().replace(/\.dds$/i, ".png")
      || `${String(k || "").replace(/^state_trait_/, "")}.png`;
    return file && file !== ".png" ? `assets/state-traits/${encodeURIComponent(file)}` : "";
  }
  if (kind === "party") {
    const partyKey = /_party$/.test(k) ? k : `${k}_party`;
    return `assets/political-parties/${encodeURIComponent(partyKey)}.webp`;
  }
  if (kind === "pop") return k ? `assets/pops/${encodeURIComponent(k)}.webp` : "";
  return "";
}

function ctConceptAttrs(concept, label = "") {
  if (!concept || !concept.kind || !concept.key) return { attrs: "", href: "", interactive: false };
  const normKind = normalizeConceptKind(concept.kind, concept.key);
  const key = String(concept.key);
  const href = typeof conceptHref === "function" ? (conceptHref(normKind, key) || "") : "";
  const resolvedLabel = label || concept.label || key;
  const attrs = `data-concept-kind="${escapeHtml(normKind)}" data-concept-key="${escapeHtml(key)}" data-concept-label="${escapeHtml(resolvedLabel)}"`;
  return { attrs, href, interactive: true };
}

function ctChip(label, iconPath = "", extraClass = "", concept = null) {
  if (!label && !iconPath) return "";
  const icon = iconPath
    ? `<img class="ct-chip-icon" src="${escapeHtml(iconPath)}" alt="" aria-hidden="true" loading="lazy" decoding="async" onerror="this.remove()">`
    : "";
  const text = label ? `<span>${escapeHtml(label)}</span>` : "";
  const { attrs, href, interactive } = ctConceptAttrs(concept, label);
  const cls = `ct-chip${interactive ? " is-interactive" : ""}${extraClass ? ` ${extraClass}` : ""}`;
  if (href) {
    return `<a class="${cls}" href="${escapeHtml(href)}" ${attrs}>${icon}${text}</a>`;
  }
  return `<span class="${cls}"${attrs ? ` ${attrs}` : ""}>${icon}${text}</span>`;
}

function ctCountryTagChip(itemOrTag) {
  const tag = typeof itemOrTag === "string"
    ? itemOrTag
    : (itemOrTag?.tag || itemOrTag?.key || "");
  if (!tag) return "";
  const country = byTag.get(tag) || (typeof itemOrTag === "object" ? itemOrTag : null);
  const name = (country ? entityText(country) : "") || tag;
  const tagHtml = `<span class="pill-tag-code">${escapeHtml(tag)}</span>`;
  const textHtml = name && name !== tag ? `<span>${escapeHtml(name)}</span>` : "";
  const { attrs, href } = ctConceptAttrs({ kind: "country", key: tag }, name);
  if (href) {
    return `<a class="ct-chip ct-country-chip is-interactive" href="${escapeHtml(href)}" ${attrs}>${tagHtml}${textHtml}</a>`;
  }
  return `<span class="ct-chip ct-country-chip is-interactive" ${attrs}>${tagHtml}${textHtml}</span>`;
}

function ctChipList(chips, limit = CONCEPT_TOOLTIP_LIST_MAX_ITEMS, { omitWhenExceed = true } = {}) {
  const list = (chips || []).filter(Boolean);
  if (!list.length) return "";
  if (omitWhenExceed && list.length > limit) return "";
  const visible = list.slice(0, limit);
  const more = list.length > limit
    ? `<span class="ct-chip is-more">${escapeHtml(t("tooltip.moreCount", { count: localizedNumber(list.length - limit) }))}</span>`
    : "";
  return `<div class="ct-chip-list">${visible.join("")}${more}</div>`;
}

const POP_NEED_WEALTH_RANGE = {
  popneed_simple_clothing: "1-14",
  popneed_basic_food: "1-29",
  popneed_heating: "1+",
  popneed_intoxicants: "1+",
  popneed_crude_items: "5-14",
  popneed_stimulants: "6-30",
  popneed_household_items: "10-44",
  popneed_standard_clothing: "10-39",
  popneed_services: "10+",
  popneed_free_movement: "10+",
  popneed_luxury_drinks: "15+",
  popneed_luxury_items: "15+",
  popneed_communication: "20+",
  popneed_luxury_food: "20+",
  popneed_leisure: "20+",
};

const PRESTIGE_GOOD_PROFILES = {
  small_arms: { military: true, building: true, needs: [["popneed_leisure", 20]] },
  artillery: { military: true, building: true, needs: [] },
  aeroplanes: { military: true, needs: [["popneed_leisure", 20]] },
  automobiles: { building: true, needs: [["popneed_free_movement", 10], ["popneed_leisure", 20]] },
  radios: { building: true, needs: [["popneed_luxury_items", 15], ["popneed_leisure", 20]] },
  engines: { building: true, needs: [] },
  tools: { building: true, needs: [] },
  iron: { building: true, needs: [] },
  steel: { building: true, needs: [] },
  hardwood: { building: true, needs: [] },
  oil: { building: true, needs: [["popneed_heating", 1]] },
  fertilizer: { building: true, needs: [] },
  fabric: { building: true, needs: [["popneed_simple_clothing", 1], ["popneed_heating", 1]] },
  grain: { building: true, needs: [["popneed_basic_food", 1]] },
  groceries: { needs: [["popneed_basic_food", 1], ["popneed_luxury_food", 20]] },
  meat: { building: true, needs: [["popneed_basic_food", 1], ["popneed_luxury_food", 20]] },
  sugar: { building: true, needs: [["popneed_stimulants", 6], ["popneed_luxury_food", 20]] },
  liquor: { needs: [["popneed_intoxicants", 1]] },
  wine: { needs: [["popneed_intoxicants", 1], ["popneed_luxury_drinks", 15]] },
  tobacco: { needs: [["popneed_intoxicants", 1], ["popneed_stimulants", 6]] },
  opium: { needs: [["popneed_intoxicants", 1], ["popneed_leisure", 20]] },
  glass: { building: true, needs: [["popneed_household_items", 10]] },
  paper: { building: true, needs: [["popneed_household_items", 10]] },
  silk: { building: true, needs: [["popneed_luxury_items", 15]] },
  telephones: { building: true, needs: [["popneed_communication", 20]] },
  steamers: { building: true, needs: [["popneed_leisure", 20]] },
  merchant_marine: { building: true, tradeAdvantage: true, needs: [] },
  fish: { building: true, needs: [["popneed_basic_food", 1]] },
  dye: { building: true, needs: [] },
  explosives: { building: true, needs: [] },
  sulfur: { building: true, needs: [] },
  clothes: { needs: [["popneed_simple_clothing", 1], ["popneed_standard_clothing", 10]] },
  luxury_clothes: { needs: [["popneed_luxury_items", 15]] },
  furniture: { needs: [["popneed_crude_items", 5], ["popneed_household_items", 10]] },
  luxury_furniture: { needs: [["popneed_luxury_items", 15]] },
  porcelain: { needs: [["popneed_luxury_items", 15]] },
  fine_art: { needs: [["popneed_leisure", 20]] },
  fruit: { needs: [["popneed_basic_food", 1], ["popneed_luxury_food", 20]] },
  coffee: { needs: [["popneed_stimulants", 6], ["popneed_luxury_drinks", 15]] },
  tea: { needs: [["popneed_stimulants", 6], ["popneed_luxury_drinks", 15]] },
  coal: { building: true, needs: [["popneed_heating", 1]] },
  ammunition: { military: true, building: true, needs: [] },
  wood: { building: true, needs: [["popneed_crude_items", 5], ["popneed_heating", 1]] },
  ironclads: { deprecated: true, needs: [] },
};

function productionMethodOwners(pmKey) {
  if (!pmKey || typeof productionMethodGroups === "undefined") return { groups: [], buildings: [] };
  const groupKeys = new Set();
  const groupNames = [];
  for (const g of productionMethodGroups || []) {
    if ((g?.production_method_keys || []).includes(pmKey)) {
      groupKeys.add(g.key);
      const label = entityText(g) || g.key;
      if (label && !groupNames.includes(label)) groupNames.push(label);
    }
  }
  const ownerBuildings = [];
  const seenB = new Set();
  if (groupKeys.size && typeof buildings !== "undefined") {
    for (const b of buildings || []) {
      if ((b?.production_method_group_keys || []).some((gk) => groupKeys.has(gk)) && !seenB.has(b.key)) {
        seenB.add(b.key);
        ownerBuildings.push(b);
      }
    }
  }
  return { groups: groupNames, buildings: ownerBuildings };
}

function partyPositiveTendencies(party) {
  const igMap = new Map();
  const ideoMap = new Map();
  for (const ref of party?.available_for_interest_group?.interest_groups || []) {
    const k = ref?.key || ref;
    if (k && !igMap.has(k)) igMap.set(k, byInterestGroup.get(k) || ref);
  }
  const raw = String(party?.join_weight?.raw || "");
  if (raw) {
    const modMatches = raw.matchAll(/modifier\s*=\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g);
    for (const m of modMatches) {
      const body = m[1] || "";
      const valMatch = body.match(/\b(?:add|value)\s*=\s*(-?\d+(?:\.\d+)?)/);
      if (valMatch && Number(valMatch[1]) > 0) {
        for (const igM of body.matchAll(/is_interest_group_type\s*=\s*(ig_[a-z0-9_]+)/g)) {
          const igKey = igM[1];
          if (!igMap.has(igKey)) igMap.set(igKey, byInterestGroup.get(igKey) || { key: igKey });
        }
        for (const idM of body.matchAll(/has_ideology\s*=\s*(?:i:)?(ideology_[a-z0-9_]+)/g)) {
          const idKey = idM[1];
          if (!ideoMap.has(idKey)) ideoMap.set(idKey, ideologyByKey.get(idKey) || { key: idKey });
        }
      }
    }
  }
  return {
    interestGroups: [...igMap.values()],
    ideologies: [...ideoMap.values()],
  };
}

function conceptTooltipStructuredSections(kind, key, entity) {
  if (!entity) return "";
  if (kind === "country") {
    const cultureChips = (entity.primaryCultures || []).map((cKey) => {
      const c = byCulture.get(cKey);
      return ctChip(c ? entityText(c) : cKey, ctEntityIconPath("culture", cKey), "", cKey ? { kind: "culture", key: cKey } : null);
    });
    const relObj = entity.religion ? religionByKey.get(entity.religion) : null;
    const relLabel = entity.religion ? localizedReligionName(entity.religion) : "";
    const capitalObj = entity.capital ? byStateRegion.get(entity.capital) : null;
    const capitalLabel = capitalObj ? entityText(capitalObj) : (entity.capital || "");
    const scaleText = entity.startingStateCount
      ? [
          t("tooltip.meta.statesCount", { count: localizedNumber(entity.startingStateCount) }),
          entity.startingPopulation ? t("tooltip.meta.population", { value: localizedNumber(entity.startingPopulation) }) : "",
        ].filter(Boolean).join(" · ")
      : "";
    const rows = [
      cultureChips.length ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.primaryCultures", "主流文化"))}</dt><dd>${ctChipList(cultureChips)}</dd></div>` : "",
      relLabel ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.religion", "国教"))}</dt><dd>${ctChip(relLabel, ctEntityIconPath("religion", entity.religion, relObj), "", entity.religion ? { kind: "religion", key: entity.religion } : null)}</dd></div>` : "",
      capitalLabel ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.capital", "首都"))}</dt><dd>${ctChip(capitalLabel, ctEntityIconPath("stateRegion", entity.capital), "", entity.capital ? { kind: "stateRegion", key: entity.capital } : null)}</dd></div>` : "",
      scaleText ? conceptTooltipKvRowHtml(t("tooltip.section.startingStates", "开局规模"), scaleText) : "",
    ].filter(Boolean).join("");
    return rows ? `<dl class="concept-tooltip-kv">${rows}</dl>` : "";
  }
  if (kind === "stateRegion") {
    const owners = (entity.starting_owners || []).map((item) => ctCountryTagChip(item));
    const homelands = (entity.homeland_cultures || []).map((item) => {
      const cKey = item?.key || item;
      return ctChip(entityText(item) || cKey, ctEntityIconPath("culture", cKey), "", cKey ? { kind: "culture", key: cKey } : null);
    });
    const traits = (entity.traits || []).map((item) => {
      const trKey = item?.key || item;
      const trObj = (typeof stateTraitByKey !== "undefined" ? stateTraitByKey.get(trKey) : null) || item;
      return ctChip(entityText(trObj) || trKey, ctEntityIconPath("stateTrait", trKey, trObj), "", trKey ? { kind: "stateTrait", key: trKey } : null);
    });
    const ownersHtml = ctChipList(owners);
    const homelandsHtml = ctChipList(homelands);
    const traitsHtml = ctChipList(traits);
    const rows = [
      ownersHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.startingOwners", "开局拥有国"))}</dt><dd>${ownersHtml}</dd></div>` : "",
      homelandsHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.homelandCultures", "本土文化"))}</dt><dd>${homelandsHtml}</dd></div>` : "",
      traitsHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.stateTraits", "地区特质"))}</dt><dd>${traitsHtml}</dd></div>` : "",
    ].filter(Boolean).join("");
    return rows ? `<dl class="concept-tooltip-kv">${rows}</dl>` : "";
  }
  if (kind === "strategicRegion") {
    const owners = (entity.starting_owners || []).map((item) => ctCountryTagChip(item));
    const homelands = (entity.homeland_cultures || []).map((item) => {
      const cKey = item?.key || item;
      return ctChip(entityText(item) || cKey, ctEntityIconPath("culture", cKey), "", cKey ? { kind: "culture", key: cKey } : null);
    });
    const ownersHtml = ctChipList(owners);
    const homelandsHtml = ctChipList(homelands);
    const rows = [
      ownersHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.startingOwners", "开局拥有国"))}</dt><dd>${ownersHtml}</dd></div>` : "",
      homelandsHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.homelandCultures", "本土文化"))}</dt><dd>${homelandsHtml}</dd></div>` : "",
    ].filter(Boolean).join("");
    return rows ? `<dl class="concept-tooltip-kv">${rows}</dl>` : "";
  }
  if (kind === "geographicRegion") {
    const list = (entity.strategic_regions || []).map((item) => {
      const srKey = item?.key || item;
      const label = strategicRegionName(byStrategicRegion.get(srKey) || item);
      return ctChip(label, ctEntityIconPath("strategicRegion", srKey), "", srKey ? { kind: "strategicRegion", key: srKey } : null);
    });
    const listHtml = ctChipList(list);
    return listHtml ? conceptTooltipSectionHtml(t("tooltip.section.strategicRegions", "包含战略区域"), listHtml, { raw: true }) : "";
  }
  if (kind === "stateTrait") {
    const mods = conceptTooltipModifierListHtml(entity.modifiers);
    const techParts = [
      (entity.required_techs_for_colonization || []).length ? `${t("tooltip.section.colonizeTech", "殖民所需科技")}${t("ui.colon", "：")}${technologyRefNames(entity.required_techs_for_colonization)}` : "",
      (entity.disabling_technologies || []).length ? `${t("tooltip.section.disablingTech", "失效科技")}${t("ui.colon", "：")}${technologyRefNames(entity.disabling_technologies)}` : "",
    ].filter(Boolean).join("\n");
    const techModSections = (entity.technology_modifiers || []).map((entry) => {
      const techNames = technologyRefNames(entry?.technologies);
      const tmMods = conceptTooltipModifierListHtml(entry?.modifiers);
      if (!techNames || !tmMods) return "";
      return conceptTooltipSectionHtml(
        t("tooltip.section.techModifiersWithTech", { tech: techNames }),
        tmMods,
        { raw: true },
      );
    }).filter(Boolean);
    return [
      mods ? conceptTooltipSectionHtml(t("tooltip.section.effects", "效果修正"), mods, { raw: true }) : "",
      ...techModSections,
      techParts ? `<div class="concept-tooltip-subline">${escapeHtml(techParts)}</div>` : "",
    ].filter(Boolean).join("");
  }
  if (kind === "building") {
    const unlockChips = (entity.unlocking_technologies || []).map((item) => {
      const tKey = item?.key || item;
      const tObj = technologyByKey.get(tKey) || item;
      return ctChip(entityText(tObj) || tKey, ctEntityIconPath("technology", tKey, tObj), "", tKey ? { kind: "technology", key: tKey } : null);
    });
    const unlockHtml = ctChipList(unlockChips);
    const rows = [
      unlockHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.unlockTech", "解锁科技"))}</dt><dd>${unlockHtml}</dd></div>` : "",
    ].filter(Boolean).join("");
    return rows ? `<dl class="concept-tooltip-kv">${rows}</dl>` : "";
  }
  if (kind === "goods") {
    const prestigeChips = (entity.prestige_good_keys || []).map((pKey) => ctChip(entityText(prestigeGoodByKey.get(pKey)) || pKey, ctEntityIconPath("prestigeGood", pKey), "", pKey ? { kind: "prestigeGood", key: pKey } : null));
    const prestigeHtml = ctChipList(prestigeChips);
    const needsList = formatTooltipBoundedList((entity.pop_needs || []).map((item) => entityText(item) || item?.key).filter(Boolean));
    const obsessed = formatTooltipBoundedList((entity.obsessed_cultures || []).map((item) => entityText(item) || item?.key).filter(Boolean));
    const tabooReligions = (entity.taboo_religions || []).map((item) => {
      const rKey = item?.key || item;
      return ctChip(entityText(item) || localizedReligionName(rKey), ctEntityIconPath("religion", rKey), "", rKey ? { kind: "religion", key: rKey } : null);
    });
    const tabooHtml = ctChipList(tabooReligions);
    const rows = [
      prestigeHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.prestigeGoods", "名贵商品"))}</dt><dd>${prestigeHtml}</dd></div>` : "",
      needsList ? conceptTooltipKvRowHtml(t("tooltip.section.popNeeds", "人口需求"), needsList) : "",
      obsessed ? conceptTooltipKvRowHtml(t("tooltip.section.obsessedCultures", "痴迷文化"), obsessed) : "",
      tabooHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.tabooReligions", "禁忌宗教"))}</dt><dd>${tabooHtml}</dd></div>` : "",
    ].filter(Boolean).join("");
    return rows ? `<dl class="concept-tooltip-kv">${rows}</dl>` : "";
  }
  if (kind === "prestigeGood") {
    const baseKey = entity.base_good_key || "";
    const baseGood = baseKey ? (goodByKey.get(baseKey) || goodsByKey.get(baseKey)) : null;
    const baseLabel = baseGood ? (entityText(baseGood) || baseKey) : baseKey;
    const profile = baseKey ? PRESTIGE_GOOD_PROFILES[baseKey] : null;
    const effectChips = [];
    if (profile?.deprecated) {
      effectChips.push(`<span class="ct-chip is-prestige-deprecated"><span>${escapeHtml(t("tooltip.prestigeEffect.deprecated", "旧版遗留：基础商品已弃用"))}</span></span>`);
    } else if (profile) {
      if (profile.military) effectChips.push(`<span class="ct-chip is-prestige-military"><span>${escapeHtml(t("tooltip.prestigeEffect.military", "军事"))}</span></span>`);
      if (profile.building) effectChips.push(`<span class="ct-chip is-prestige-building"><span>${escapeHtml(t("tooltip.prestigeEffect.building", "建筑"))}</span></span>`);
      if (profile.tradeAdvantage) effectChips.push(`<span class="ct-chip is-prestige-trade"><span>${escapeHtml(t("tooltip.prestigeEffect.tradeAdvantage", "贸易优势"))}</span></span>`);
    }
    const needChips = (profile?.needs || []).map(([needKey, tier]) => {
      const rangeText = POP_NEED_WEALTH_RANGE[needKey] || localizedNumber(tier);
      return `<span class="ct-chip is-prestige-need"><span>${escapeHtml(t(`tooltip.popNeed.${needKey}`, needKey))}</span><em class="ct-need-tier">${escapeHtml(rangeText)}</em></span>`;
    });
    const compChips = (entity.companies || []).map((item) => {
      const cKey = item?.key || item;
      const cObj = byCompany.get(cKey) || item;
      return ctChip(entityText(cObj) || cKey, ctEntityIconPath("company", cKey, cObj), "", cKey ? { kind: "company", key: cKey } : null);
    });
    const effectsHtml = ctChipList(effectChips);
    const needsHtml = ctChipList(needChips);
    const compHtml = ctChipList(compChips);
    const rows = [
      baseLabel ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.baseGood", "基础商品"))}</dt><dd>${ctChip(baseLabel, ctEntityIconPath("goods", baseKey, baseGood), "", baseKey ? { kind: "goods", key: baseKey } : null)}</dd></div>` : "",
      effectsHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.prestigeEffects", "名贵加成"))}</dt><dd>${effectsHtml}</dd></div>` : "",
      needsHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.prestigeNeeds", "消费需求"))}</dt><dd>${needsHtml}</dd></div>` : "",
      compHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.companies", "所属公司"))}</dt><dd>${compHtml}</dd></div>` : "",
    ].filter(Boolean).join("");
    const tradeNote = profile?.tradeAdvantage
      ? `<div class="concept-tooltip-subline">${escapeHtml(t("tooltip.prestigeEffect.tradeAdvantageNote", "贸易中心商船投入全为名贵商船时，贸易优势乘数最高 +25%"))}</div>`
      : "";
    return [
      rows ? `<dl class="concept-tooltip-kv">${rows}</dl>` : "",
      tradeNote,
    ].filter(Boolean).join("");
  }
  if (kind === "company") {
    const mainB = (entity.building_types || []).map((item) => ctChip(entityText(item), ctEntityIconPath("building", item?.key), "", item?.key ? { kind: "building", key: item.key } : null));
    const extB = (entity.extension_building_types || []).map((item) => ctChip(entityText(item), ctEntityIconPath("building", item?.key), "", item?.key ? { kind: "building", key: item.key } : null));
    const prestige = (entity.possible_prestige_goods || []).map((item) => ctChip(entityText(item), ctEntityIconPath("prestigeGood", item?.key), "", item?.key ? { kind: "prestigeGood", key: item.key } : null));
    const reqTech = (entity.required_technologies || []).map((item) => ctChip(entityText(item), ctEntityIconPath("technology", item?.key, technologyByKey.get(item?.key)), "", item?.key ? { kind: "technology", key: item.key } : null));
    const mainBHtml = ctChipList(mainB);
    const extBHtml = ctChipList(extB);
    const prestigeHtml = ctChipList(prestige);
    const reqTechHtml = ctChipList(reqTech);
    const prosperity = conceptTooltipModifierListHtml(entity.prosperity_modifiers);
    const kvRows = [
      mainBHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.mainBuildings", "核心建筑"))}</dt><dd>${mainBHtml}</dd></div>` : "",
      extBHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.extensionBuildings", "扩展建筑"))}</dt><dd>${extBHtml}</dd></div>` : "",
      prestigeHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.prestigeGoods", "名贵商品"))}</dt><dd>${prestigeHtml}</dd></div>` : "",
      reqTechHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.requiredTech", "所需科技"))}</dt><dd>${reqTechHtml}</dd></div>` : "",
    ].filter(Boolean).join("");
    return [
      kvRows ? `<dl class="concept-tooltip-kv">${kvRows}</dl>` : "",
      prosperity ? conceptTooltipSectionHtml(t("tooltip.section.prosperity", "繁荣度加成"), prosperity, { raw: true }) : "",
    ].filter(Boolean).join("");
  }
  if (kind === "productionMethod") {
    const owners = productionMethodOwners(key);
    const buildingChips = owners.buildings.map((b) => ctChip(entityText(b) || b.key, ctEntityIconPath("building", b.key, b), "", b.key ? { kind: "building", key: b.key } : null));
    const unlockChips = (entity.unlocking_technologies || []).map((item) => {
      const tKey = item?.key || item;
      const tObj = technologyByKey.get(tKey) || item;
      return ctChip(entityText(tObj) || tKey, ctEntityIconPath("technology", tKey, tObj), "", tKey ? { kind: "technology", key: tKey } : null);
    });
    const inputs = [];
    const outputs = [];
    const workforce = [];
    const others = [];
    for (const eff of entity.effects || []) {
      const eKey = String(eff?.key || "");
      const inM = eKey.match(/^goods_input_([a-z0-9_]+)_add$/);
      if (inM) { inputs.push({ eff, goodKey: inM[1] }); continue; }
      const outM = eKey.match(/^goods_output_([a-z0-9_]+)_add$/);
      if (outM) { outputs.push({ eff, goodKey: outM[1] }); continue; }
      const empM = eKey.match(/^building_employment_(.+)_add$/);
      if (empM) { workforce.push({ eff, popKey: empM[1] }); continue; }
      others.push(eff);
    }
    const pmGoodToken = ({ eff, goodKey }, dir) => {
      const good = goodByKey.get(goodKey) || goodsByKey.get(goodKey);
      const val = Number(eff?.value || 0);
      const absText = safeTooltipNumber(Math.abs(val)) || String(Math.abs(val));
      const sign = dir === "input" ? (val < 0 ? "+" : "−") : (val < 0 ? "−" : "+");
      const netGood = (dir === "input" ? -1 : 1) * val;
      const tone = dir === "input" ? (netGood > 0 ? "is-positive" : "is-input") : (netGood < 0 ? "is-negative" : "is-positive");
      const name = (good ? entityText(good) : "") || goodKey;
      const { attrs } = ctConceptAttrs(goodKey ? { kind: "goods", key: goodKey } : null, name);
      return `<span class="ct-pm-chip ${tone}"${attrs ? ` ${attrs}` : ""}><img class="ct-pm-icon" src="${escapeHtml(ctEntityIconPath("goods", goodKey, good))}" alt="" onerror="this.remove()"><b>${escapeHtml(`${sign}${absText}`)}</b></span>`;
    };
    const goodsFlowHtml = (inputs.length || outputs.length)
      ? `<div class="ct-pm-flow">${inputs.length ? `<div class="ct-pm-side">${inputs.map((x) => pmGoodToken(x, "input")).join("")}</div>` : ""}${inputs.length && outputs.length ? `<span class="ct-pm-arrow" aria-hidden="true">→</span>` : ""}${outputs.length ? `<div class="ct-pm-side">${outputs.map((x) => pmGoodToken(x, "output")).join("")}</div>` : ""}</div>`
      : "";
    const workforceHtml = workforce.length
      ? `<div class="ct-pm-workforce">${workforce.map(({ eff, popKey }) => {
          const val = Number(eff?.value || 0);
          const sign = val > 0 ? "+" : val < 0 ? "−" : "";
          const absText = safeTooltipNumber(Math.abs(val)) || String(Math.abs(val));
          const tone = val < 0 ? "is-negative" : "is-workforce";
          const label = entityText(eff) || popKey;
          return `<span class="ct-pm-chip ${tone}" title="${escapeHtml(label)}"><img class="ct-pm-icon" src="${escapeHtml(ctEntityIconPath("pop", popKey))}" alt="" onerror="this.remove()"><span>${escapeHtml(`${sign}${absText}`)}</span></span>`;
        }).join("")}</div>`
      : "";
    const othersHtml = others.length ? conceptTooltipModifierListHtml(others) : "";
    const buildingHtml = ctChipList(buildingChips);
    const unlockHtml = ctChipList(unlockChips);
    const kvRows = [
      buildingHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.pmBuildings", "适用建筑"))}</dt><dd>${buildingHtml}</dd></div>` : "",
      unlockHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.unlockTech", "解锁科技"))}</dt><dd>${unlockHtml}</dd></div>` : "",
    ].filter(Boolean).join("");
    return [
      kvRows ? `<dl class="concept-tooltip-kv">${kvRows}</dl>` : "",
      goodsFlowHtml ? conceptTooltipSectionHtml(t("tooltip.section.pmGoods", "生产流转"), goodsFlowHtml, { raw: true }) : "",
      workforceHtml ? conceptTooltipSectionHtml(t("tooltip.section.pmWorkforce", "雇佣配置"), workforceHtml, { raw: true }) : "",
      othersHtml ? conceptTooltipSectionHtml(t("tooltip.section.effects", "效果修正"), othersHtml, { raw: true }) : "",
    ].filter(Boolean).join("");
  }
  if (kind === "law") {
    const mods = conceptTooltipModifierListHtml(entity.modifiers);
    const instMods = conceptTooltipModifierListHtml(entity.institution_modifiers);
    const enactList = (entity.enactment_effects || []).map((eff) => (
      typeof lawEnactmentEffectLabel === "function"
        ? lawEnactmentEffectLabel(eff)
        : (typeof eff === "string" ? t(`enum.lawEnactmentEffect.${eff}`, eff) : (entityText(eff, "text", "") || entityText(eff) || eff?.key || ""))
    )).filter(Boolean);
    const unlockChips = (entity.unlocking_technologies || []).map((item) => {
      const tKey = item?.key || item;
      const tObj = technologyByKey.get(tKey) || item;
      return ctChip(entityText(tObj) || tKey, ctEntityIconPath("technology", tKey, tObj), "", tKey ? { kind: "technology", key: tKey } : null);
    });
    const instKey = entity.institution?.key || "";
    const instName = entity.institution ? (entityText(entity.institution) || instKey) : "";
    const unlockHtml = ctChipList(unlockChips);
    const enactText = formatTooltipBoundedList(enactList);
    const kvRows = [
      unlockHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.unlockTech", "解锁科技"))}</dt><dd>${unlockHtml}</dd></div>` : "",
      instName ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.category.institution", "机构"))}</dt><dd>${ctChip(instName, ctEntityIconPath("institution", instKey), "", instKey ? { kind: "institution", key: instKey } : null)}</dd></div>` : "",
      enactText ? conceptTooltipKvRowHtml(t("tooltip.section.enactmentEffects", "立法效果"), enactText) : "",
    ].filter(Boolean).join("");
    return [
      kvRows ? `<dl class="concept-tooltip-kv">${kvRows}</dl>` : "",
      mods ? conceptTooltipSectionHtml(t("tooltip.section.effects", "效果修正"), mods, { raw: true }) : "",
      instMods ? conceptTooltipSectionHtml(t("tooltip.section.institutionEffects", "机构效果"), instMods, { raw: true }) : "",
    ].filter(Boolean).join("");
  }
  if (kind === "interestGroup") {
    const ideoChips = (entity.ideologies || []).map((item) => {
      const iKey = item?.key || item;
      const iObj = ideologyByKey.get(iKey) || item;
      return ctChip(entityText(iObj) || iKey, ctEntityIconPath("ideology", iKey, iObj), "", iKey ? { kind: "ideology", key: iKey } : null);
    });
    const ideoHtml = ctChipList(ideoChips);
    const traitHtml = (entity.base_traits || []).map((trait) => {
      const approval = typeof interestGroupTraitApprovalText === "function" ? interestGroupTraitApprovalText(trait) : "";
      const modList = conceptTooltipModifierListHtml(trait?.modifiers);
      const toneClass = trait?.max_approval && !trait?.min_approval
        ? "is-negative"
        : trait?.min_approval === "happy" ? "is-strong-positive" : "is-positive";
      const traitIcon = ctEntityIconPath("interestGroupTrait", trait?.key, trait);
      return `<div class="concept-tooltip-ig-trait ${toneClass}"><div class="ct-ig-trait-head">${traitIcon ? `<img class="ct-ig-trait-icon" src="${escapeHtml(traitIcon)}" alt="" onerror="this.remove()">` : ""}<strong>${escapeHtml(entityText(trait) || trait.key)}</strong>${approval ? `<span>${escapeHtml(approval)}</span>` : ""}</div>${modList}</div>`;
    }).join("");
    return [
      ideoHtml ? conceptTooltipSectionHtml(t("tooltip.section.defaultIdeologies", "默认意识形态"), ideoHtml, { raw: true }) : "",
      traitHtml ? conceptTooltipSectionHtml(t("tooltip.section.baseTraits", "基础特质"), traitHtml, { raw: true }) : "",
    ].filter(Boolean).join("");
  }
  if (kind === "interestGroupTrait") {
    const mods = conceptTooltipModifierListHtml(entity.modifiers);
    return mods ? conceptTooltipSectionHtml(t("tooltip.section.effects", "效果修正"), mods, { raw: true }) : "";
  }
  if (kind === "party") {
    const tendencies = partyPositiveTendencies(entity);
    const tendencyChips = [
      ...tendencies.interestGroups.map((ig) => ctChip(entityText(ig) || ig.key, ctEntityIconPath("interestGroup", ig.key, ig), "", ig?.key ? { kind: "interestGroup", key: ig.key } : null)),
      ...tendencies.ideologies.map((id) => ctChip(entityText(id) || id.key, ctEntityIconPath("ideology", id.key, id), "", id?.key ? { kind: "ideology", key: id.key } : null)),
    ];
    const unlockChips = (entity.unlocking_technologies || []).map((item) => {
      const tKey = item?.key || item;
      const tObj = technologyByKey.get(tKey) || item;
      return ctChip(entityText(tObj) || tKey, ctEntityIconPath("technology", tKey, tObj), "", tKey ? { kind: "technology", key: tKey } : null);
    });
    const variantSeen = new Set();
    const variantNames = [];
    for (const v of entity.name_variants || []) {
      const vLabel = typeof partyVariantName === "function" ? partyVariantName(v) : (entityText(v) || v?.key || "");
      if (vLabel && !variantSeen.has(vLabel)) {
        variantSeen.add(vLabel);
        variantNames.push(vLabel);
      }
    }
    const tendencyHtml = ctChipList(tendencyChips);
    const unlockHtml = ctChipList(unlockChips);
    const variantsText = formatTooltipBoundedList(variantNames);
    const kvRows = [
      tendencyHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.tendencyIgs", "倾向群体"))}</dt><dd>${tendencyHtml}</dd></div>` : "",
      unlockHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.unlockTech", "解锁科技"))}</dt><dd>${unlockHtml}</dd></div>` : "",
      variantsText ? conceptTooltipKvRowHtml(t("tooltip.section.sampleFlavors", "代表风味"), variantsText) : "",
    ].filter(Boolean).join("");
    return kvRows ? `<dl class="concept-tooltip-kv">${kvRows}</dl>` : "";
  }
  if (kind === "technology") {
    const prereqChips = (Array.isArray(entity.prerequisites) ? entity.prerequisites : []).map((item) => {
      const refKey = typeof item === "string" ? item : item?.key;
      const obj = refKey ? technologyByKey.get(refKey) : null;
      const label = obj ? entityText(obj) : (typeof item === "object" ? entityText(item) : refKey);
      return ctChip(label, ctEntityIconPath("technology", refKey, obj), "", refKey ? { kind: "technology", key: refKey } : null);
    });
    const mods = conceptTooltipModifierListHtml(entity.modifiers);
    const refs = entity.references && typeof entity.references === "object" ? entity.references : {};
    const typedBuckets = Array.isArray(refs)
      ? refs.map((item) => ({ item, refKind: "" }))
      : [
          ...(Array.isArray(refs.buildings) ? refs.buildings.map((item) => ({ item, refKind: "building" })) : []),
          ...(Array.isArray(refs.laws) ? refs.laws.map((item) => ({ item, refKind: "law" })) : []),
          ...(Array.isArray(refs.companies) ? refs.companies.map((item) => ({ item, refKind: "company" })) : []),
          ...(Array.isArray(refs.parties) ? refs.parties.map((item) => ({ item, refKind: "party" })) : []),
          ...(Array.isArray(refs.combat_units) ? refs.combat_units.map((item) => ({ item, refKind: "combatUnit" })) : []),
          ...(Array.isArray(refs.ship_types) ? refs.ship_types.map((item) => ({ item, refKind: "shipType" })) : []),
          ...(Array.isArray(refs.mobilization_options) ? refs.mobilization_options.map((item) => ({ item, refKind: "mobilizationOption" })) : []),
          ...(Array.isArray(refs.production_methods) ? refs.production_methods.map((item) => ({ item, refKind: "productionMethod" })) : []),
        ];
    const unlockChips = [];
    const seenUnlock = new Set();
    for (const { item, refKind } of typedBuckets) {
      const label = (typeof item === "object" ? entityText(item) : "") || item?.key || (typeof item === "string" ? item : "");
      if (label && !seenUnlock.has(label)) {
        seenUnlock.add(label);
        const rKey = item?.key || (typeof item === "string" ? item : "");
        const iconPath = item?.icon_path || ctEntityIconPath(refKind, rKey, typeof item === "object" ? item : null);
        unlockChips.push(ctChip(label, iconPath, "", refKind && rKey ? { kind: refKind, key: rKey } : null));
      }
    }
    const prereqHtml = ctChipList(prereqChips);
    const unlockHtml = ctChipList(unlockChips);
    const kvRows = [
      prereqHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.prerequisites", "前置科技"))}</dt><dd>${prereqHtml}</dd></div>` : "",
      unlockHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.unlocks", "解锁内容"))}</dt><dd>${unlockHtml}</dd></div>` : "",
    ].filter(Boolean).join("");
    return [
      kvRows ? `<dl class="concept-tooltip-kv">${kvRows}</dl>` : "",
      mods ? conceptTooltipSectionHtml(t("tooltip.section.effects", "效果修正"), mods, { raw: true }) : "",
    ].filter(Boolean).join("");
  }
  if (["combatUnit", "shipType", "shipModification", "mobilizationOption", "diplomaticAction", "treatyArticle"].includes(kind)) {
    const unlockChips = (entity.unlocking_technologies || []).map((item) => {
      const tKey = item?.key || item;
      const tObj = technologyByKey.get(tKey) || item;
      return ctChip(entityText(tObj) || tKey, ctEntityIconPath("technology", tKey, tObj), "", tKey ? { kind: "technology", key: tKey } : null);
    });
    const upkeepGoodChips = (modifiers) => (modifiers || []).map((mod) => {
      if (!mod?.good_key) return "";
      const gObj = goodByKey.get(mod.good_key);
      const gName = (gObj ? entityText(gObj) : "") || mod.good_key;
      const amount = mod.value !== undefined && mod.value !== null
        ? (mod.is_percent ? formatSignedPercent(mod.value) : localizedNumber(mod.value))
        : "";
      const label = amount ? `${gName} ${amount}` : gName;
      return ctChip(label, ctEntityIconPath("goods", mod.good_key, gObj), "", { kind: "goods", key: mod.good_key });
    }).filter(Boolean);
    const statRows = [];
    const extraBlocks = [];
    if (kind === "combatUnit") {
      const groupObj = entity.group ? combatUnitGroupByKey.get(entity.group) : null;
      if (groupObj) statRows.push(conceptTooltipKvRowHtml(t("tooltip.section.unitGroup", "分组"), entityText(groupObj)));
      const off = (entity.battle_modifiers || []).find((m) => m.key === "unit_offense_add");
      const def = (entity.battle_modifiers || []).find((m) => m.key === "unit_defense_add");
      if (off || def) statRows.push(conceptTooltipKvRowHtml(t("tooltip.section.offDef", "攻 / 防"), `${off ? off.value : 0} / ${def ? def.value : 0}`));
      const upkeepHtml = ctChipList(upkeepGoodChips(entity.upkeep_modifiers));
      if (upkeepHtml) statRows.push(`<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.upkeepGoods", "维持消耗"))}</dt><dd>${upkeepHtml}</dd></div>`);
      const upgradeChips = (entity.upgrades || []).map((uKey) => {
        const uObj = combatUnitByKey.get(uKey);
        return ctChip((uObj ? entityText(uObj) : "") || uKey, ctEntityIconPath("combatUnit", uKey, uObj), "", uKey ? { kind: "combatUnit", key: uKey } : null);
      });
      const upgradeHtml = ctChipList(upgradeChips);
      if (upgradeHtml) statRows.push(`<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.upgradesTo", "可升级为"))}</dt><dd>${upgradeHtml}</dd></div>`);
      const battleMods = (entity.battle_modifiers || []).filter((m) => m.key !== "unit_offense_add" && m.key !== "unit_defense_add");
      const allMods = [...battleMods, ...(entity.formation_modifiers || [])];
      const modsHtml = conceptTooltipModifierListHtml(allMods, allMods.length);
      if (modsHtml) extraBlocks.push(conceptTooltipSectionHtml(t("tooltip.section.effects", "效果修正"), modsHtml, { raw: true }));
    } else if (kind === "shipType") {
      const groupObj = entity.ship_group ? shipGroupByKey.get(entity.ship_group) : null;
      if (groupObj) statRows.push(conceptTooltipKvRowHtml(t("tooltip.section.unitGroup", "分组"), entityText(groupObj)));
      const stats = entity.stats || {};
      const defaultEval = (typeof evaluateShipStatsRaw === "function" && typeof getShipDefaultSlots === "function")
        ? evaluateShipStatsRaw(entity, { slots: getShipDefaultSlots(entity), utilities: [] })
        : null;
      const effByKey = new Map((defaultEval?.effectiveModifiers || []).map((m) => [m.key, m]));
      const shipStatVal = (statKey) => {
        const mod = effByKey.get(statKey);
        if (mod) {
          if (typeof militaryFormatAbsoluteValue === "function") {
            return militaryFormatAbsoluteValue(mod, mod.final_value);
          }
          return localizedNumber(Math.round(Number(mod.final_value || 0) * 100) / 100);
        }
        return localizedNumber(stats[statKey] !== undefined ? stats[statKey] : 0);
      };
      if (effByKey.has("ship_hit_points_max_add") || stats.ship_hit_points_max_add !== undefined) {
        statRows.push(conceptTooltipKvRowHtml(t("tooltip.section.hullArmor", "生命 / 装甲"), `${shipStatVal("ship_hit_points_max_add")} / ${shipStatVal("ship_armor_add")}`));
      }
      if (effByKey.has("ship_hull_damage_add") || effByKey.has("ship_crew_damage_add") || stats.ship_hull_damage_add !== undefined || stats.ship_crew_damage_add !== undefined) {
        statRows.push(conceptTooltipKvRowHtml(t("tooltip.section.firepower", "船体 / 船员伤害"), `${shipStatVal("ship_hull_damage_add")} / ${shipStatVal("ship_crew_damage_add")}`));
      }
      if (effByKey.has("ship_power_projection_add") || effByKey.has("ship_movement_speed_add") || stats.ship_power_projection_add !== undefined || stats.ship_movement_speed_add !== undefined) {
        statRows.push(conceptTooltipKvRowHtml(t("tooltip.section.navalStats", "力量投射 / 航速"), `${shipStatVal("ship_power_projection_add")} / ${shipStatVal("ship_movement_speed_add")}`));
      }
    } else if (kind === "shipModification") {
      const slotLabel = entity.is_utility
        ? t("tooltip.section.utilityMod", "实用槽")
        : ((entity.type && shipModificationSlotByKey.get(entity.type) ? entityText(shipModificationSlotByKey.get(entity.type)) : "") || entity.type || "");
      if (slotLabel) statRows.push(conceptTooltipKvRowHtml(t("tooltip.section.modSlot", "改装槽位"), slotLabel));
      const modsHtml = conceptTooltipModifierListHtml(entity.modifiers, (entity.modifiers || []).length);
      if (modsHtml) extraBlocks.push(conceptTooltipSectionHtml(t("tooltip.section.effects", "效果修正"), modsHtml, { raw: true }));
    } else if (kind === "mobilizationOption") {
      const groupObj = entity.group ? mobilizationOptionGroupByKey.get(entity.group) : null;
      if (groupObj) statRows.push(conceptTooltipKvRowHtml(t("tooltip.section.unitGroup", "分组"), entityText(groupObj)));
      const upkeepHtml = ctChipList(upkeepGoodChips(entity.upkeep_modifiers));
      if (upkeepHtml) statRows.push(`<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.upkeepGoods", "维持消耗"))}</dt><dd>${upkeepHtml}</dd></div>`);
      const unitModsHtml = conceptTooltipModifierListHtml(entity.unit_modifiers, (entity.unit_modifiers || []).length);
      if (unitModsHtml) extraBlocks.push(conceptTooltipSectionHtml(t("tooltip.section.effects", "效果修正"), unitModsHtml, { raw: true }));
      const extraUpkeepHtml = conceptTooltipModifierListHtml(entity.upkeep_modifiers_unscaled, (entity.upkeep_modifiers_unscaled || []).length);
      if (extraUpkeepHtml) extraBlocks.push(conceptTooltipSectionHtml(t("tooltip.section.extraUpkeep", "附加消耗"), extraUpkeepHtml, { raw: true }));
    }
    const unlockHtml = ctChipList(unlockChips);
    if (unlockHtml) statRows.push(`<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.unlockTech", "解锁科技"))}</dt><dd>${unlockHtml}</dd></div>`);
    return [
      statRows.length ? `<dl class="concept-tooltip-kv">${statRows.join("")}</dl>` : "",
      ...extraBlocks,
    ].filter(Boolean).join("");
  }
  if (kind === "character") {
    const ig = entity.interest_group_key ? byInterestGroup.get(entity.interest_group_key) : null;
    const ideo = entity.ideology_key ? ideologyByKey.get(entity.ideology_key) : null;
    const cul = entity.culture_key ? byCulture.get(entity.culture_key) : null;
    const rel = entity.religion_key ? religionByKey.get(entity.religion_key) : null;
    const traitChips = (entity.traits || []).map((tKey) => {
      const label = typeof characterTraitName === "function" ? characterTraitName(tKey) : tKey;
      return ctChip(label, ctEntityIconPath("characterTrait", tKey), "", tKey ? { kind: "characterTrait", key: tKey } : null);
    });
    const culRelChips = [
      cul ? ctChip(entityText(cul), ctEntityIconPath("culture", entity.culture_key), "", entity.culture_key ? { kind: "culture", key: entity.culture_key } : null) : "",
      rel ? ctChip(typeof religionName === "function" ? religionName(rel) : localizedReligionName(rel.key), ctEntityIconPath("religion", entity.religion_key, rel), "", entity.religion_key ? { kind: "religion", key: entity.religion_key } : null) : "",
    ].filter(Boolean);
    const culRelHtml = ctChipList(culRelChips);
    const traitHtml = ctChipList(traitChips);
    const kvRows = [
      (ig || entity.interest_group_key) ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.category.interestGroup", "利益集团"))}</dt><dd>${ctChip(ig ? entityText(ig) : entity.interest_group_key, ctEntityIconPath("interestGroup", entity.interest_group_key, ig), "", entity.interest_group_key ? { kind: "interestGroup", key: entity.interest_group_key } : null)}</dd></div>` : "",
      (ideo || entity.ideology_key) ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.category.ideology", "意识形态"))}</dt><dd>${ctChip(ideo ? entityText(ideo) : entity.ideology_key, ctEntityIconPath("ideology", entity.ideology_key, ideo), "", entity.ideology_key ? { kind: "ideology", key: entity.ideology_key } : null)}</dd></div>` : "",
      culRelHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.category.culture", "文化"))}</dt><dd>${culRelHtml}</dd></div>` : "",
      traitHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.traits", "人物特质"))}</dt><dd>${traitHtml}</dd></div>` : "",
    ].filter(Boolean).join("");
    return kvRows ? `<dl class="concept-tooltip-kv">${kvRows}</dl>` : "";
  }
  if (kind === "characterTrait") {
    if (Array.isArray(entity.modifiers)) {
      const mods = conceptTooltipModifierListHtml(entity.modifiers);
      return mods ? conceptTooltipSectionHtml(t("tooltip.section.effects", "效果修正"), mods, { raw: true }) : "";
    }
    if (entity.modifiers && typeof entity.modifiers === "object") {
      const scopes = typeof CHARACTER_TRAIT_MODIFIER_SCOPES !== "undefined"
        ? CHARACTER_TRAIT_MODIFIER_SCOPES.map(([scopeKey, msgKey, fallback]) => [scopeKey, t(msgKey, fallback)])
        : Object.keys(entity.modifiers).map((scopeKey) => [scopeKey, scopeKey]);
      const sections = [];
      for (const [scopeKey, scopeTitle] of scopes) {
        const listHtml = conceptTooltipModifierListHtml(entity.modifiers[scopeKey]);
        if (listHtml) sections.push(conceptTooltipSectionHtml(scopeTitle, listHtml, { raw: true }));
      }
      return sections.join("");
    }
    return "";
  }
  if (kind === "religion") {
    const countriesChips = (entity.country_tags || []).map((tag) => ctCountryTagChip(tag));
    const tabooChips = (entity.taboos || []).map((item) => {
      const gKey = item?.key || item;
      const gObj = goodByKey.get(gKey) || goodsByKey.get(gKey) || item;
      return ctChip(entityText(gObj) || gKey, ctEntityIconPath("goods", gKey, gObj), "", gKey ? { kind: "goods", key: gKey } : null);
    });
    const countriesHtml = ctChipList(countriesChips);
    const tabooHtml = ctChipList(tabooChips);
    const kvRows = [
      countriesHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.believingCountries", "信奉国家"))}</dt><dd>${countriesHtml}</dd></div>` : "",
      tabooHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.tabooGoods", "宗教禁忌"))}</dt><dd>${tabooHtml}</dd></div>` : "",
    ].filter(Boolean).join("");
    return kvRows ? `<dl class="concept-tooltip-kv">${kvRows}</dl>` : "";
  }
  if (kind === "achievement") {
    const conds = (entity.details || []).slice(0, CONCEPT_TOOLTIP_LIST_MAX_ITEMS).map((d) => cleanDescriptionText(renderTextSpec({ message: d.loc?.text, fallback: d.key }))).filter(Boolean);
    const relChips = (entity.related_countries || []).map((c) => ctCountryTagChip(c));
    const relHtml = ctChipList(relChips);
    const kvRows = [
      relHtml ? `<div class="concept-tooltip-kv-row"><dt>${escapeHtml(t("tooltip.section.relatedCountries", "关联国家"))}</dt><dd>${relHtml}</dd></div>` : "",
    ].filter(Boolean).join("");
    return [
      kvRows ? `<dl class="concept-tooltip-kv">${kvRows}</dl>` : "",
      conds.length ? conceptTooltipSectionHtml(t("board.achievement.conditions", "达成条件"), conds.join("\n")) : "",
    ].filter(Boolean).join("");
  }
  return "";
}

function conceptTooltipContent(target, relationSections = "") {
  const key = target.dataset.conceptKey || "";
  const kind = normalizeConceptKind(target.dataset.conceptKind || "", key);
  const entity = conceptTooltipEntity(kind, key);
  const label = conceptTooltipResolvedLabel(target, kind, key, entity);
  const relations = relationSections || cultureTooltipRelationSections(kind, key);
  const context = conceptTooltipContextLine(kind, key);
  const resourceSummary = relations || kind !== "stateRegion" ? "" : stateRegionTooltipResourceHtml(entity);
  const structured = relations ? "" : conceptTooltipStructuredSections(kind, key, entity);
  const description = relations ? "" : conceptTooltipDescription(target, kind, key, label);
  const secondaryDescription = relations ? "" : target.dataset.conceptSecondaryDescription || "";
  const pendingLoading = !entity && pendingChunksForConcept(kind, key).length
    ? `<div class="concept-tooltip-loading">${escapeHtml(t("tooltip.loadingMore", "正在加载详细信息…"))}</div>`
    : "";
  const hasContentAboveDesc = Boolean(context || resourceSummary || structured);
  const rows = [
    context ? `<div class="concept-tooltip-context">${escapeHtml(context)}</div>` : "",
    resourceSummary,
    structured,
    description ? `<span class="concept-tooltip-description${hasContentAboveDesc ? " has-top-rule" : ""}">${escapeHtml(description)}</span>` : "",
    description && secondaryDescription ? `<div class="concept-tooltip-divider"></div>` : "",
    secondaryDescription ? `<span class="concept-tooltip-description">${escapeHtml(secondaryDescription)}</span>` : "",
    relations ? `<div class="concept-tooltip-relations">${relations}</div>` : "",
    pendingLoading,
  ].filter(Boolean).join("");
  return rows ? `<div class="concept-tooltip-content">${rows}</div>` : "";
}

function conceptTooltipActionHints(target) {
  return [
    target.matches("a[href]") ? t("tooltip.openDetail") : "",
    target.dataset.conceptSearch?.trim() ? t("tooltip.filter") : "",
  ].filter(Boolean).join(t("ui.actionSeparator"));
}

function conceptTooltipRows(target, relationSections = "") {
  const content = conceptTooltipContent(target, relationSections);
  return [
    conceptTooltipHeader(target),
    content,
  ].filter(Boolean).join("");
}

function suppressNativeTooltip(target) {
  if (!target) return;
  target.removeAttribute("title");
  target.querySelectorAll("[title]").forEach((node) => node.removeAttribute("title"));
}

function conceptTooltipDescription(target, kind, key, label) {
  const normalizedKind = normalizeConceptKind(kind, key);
  const explicit = target.dataset.conceptDescription || "";
  const entity = conceptTooltipEntity(normalizedKind, key);
  if (normalizedKind === "country") {
    return entity ? explicit : [countryTooltipMainInfo(entity), explicit].filter(Boolean).join("\n");
  }
  if (normalizedKind === "stateTrait" && entity) return "";
  if (normalizedKind === "prestigeGood" && entity) return "";
  if (explicit) return explicit;
  if (normalizedKind === "journal" && entity && typeof journalText === "function") {
    return String(cleanDescriptionText(journalText(entity, "reason", ""))).trim();
  }
  if (normalizedKind === "decision" && entity && typeof decisionText === "function") {
    return String(cleanDescriptionText(decisionText(entity, "desc", ""))).trim();
  }
  if (normalizedKind === "event" && entity && typeof eventText === "function") {
    return String(cleanDescriptionText(eventText(entity, "desc", ""))).trim();
  }
  if (normalizedKind === "company" && entity) {
    return String(cleanDescriptionText(entityText(entity, "background", "") || entityText(entity, "description", ""))).trim();
  }
  if (normalizedKind === "stateRegion" || normalizedKind === "strategicRegion" || normalizedKind === "geographicRegion" || normalizedKind === "goods" || normalizedKind === "prestigeGood" || normalizedKind === "religion") {
    return "";
  }
  const rawDesc = entityText(entity, "description", "")
    || (["interestGroupTrait", "characterTrait", "stateTrait", "modifier"].includes(normalizedKind) ? entityText(entity, "modifierSummary", "") : "");
  const description = String(cleanDescriptionText(rawDesc)).replace(/\s+/g, " ").trim();
  if (description) return description;
  if (normalizedKind === "tag") {
    const category = target.dataset.conceptCategory || conceptKindLabel(normalizedKind);
    const defaults = TAG_TOOLTIP_DEFAULTS.concept || {};
    return formatTooltipDescription(defaults.description, { label: label || key, key, category });
  }
  return "";
}

function countryTooltipMainInfo(country) {
  if (!country) return "";
  const primaryCultures = (country.primaryCultures || []).map((key) => entityText(byCulture.get(key)) || key).filter(Boolean).join(t("ui.listSeparator"));
  const religion = localizedReligionName(country.religion);
  const capital = entityText(byStateRegion.get(country.capital)) || country.capital || "";
  return [
    primaryCultures ? t("tooltip.country.primaryCultures", { value: primaryCultures }) : "",
    religion ? t("tooltip.country.religion", { value: religion }) : "",
    capital ? t("tooltip.country.capital", { value: capital }) : "",
  ].filter(Boolean).join("\n");
}

function localizedReligionName(key) {
  if (!key) return "";
  return translateMessage(`religion:${key}.name`, key);
}

function conceptTooltipEntity(rawKind, key) {
  const kind = normalizeConceptKind(rawKind, key);
  if (!key) return null;
  if (kind === "country") return byTag.get(key);
  if (kind === "culture") return byCulture.get(key);
  if (kind === "stateRegion") return byStateRegion.get(key);
  if (kind === "strategicRegion") return byStrategicRegion.get(key);
  if (kind === "geographicRegion") return byGeographicRegion.get(key);
  if (kind === "company") return byCompany.get(key);
  if (kind === "ideology") return ideologyByKey.get(key);
  if (kind === "law") return lawByKey.get(key);
  if (kind === "lawAmendment") return amendmentByKey.get(key) || (typeof lawAmendmentByKey === "function" ? lawAmendmentByKey(key) : null);
  if (kind === "interestGroup") return byInterestGroup.get(key);
  if (kind === "interestGroupTrait") return interestGroupTraitByKey.get(key);
  if (kind === "cultureTrait") return cultureTraitByKey.get(key);
  if (kind === "cultureTraitGroup") return cultureTraitGroupByKey.get(key);
  if (kind === "stateTrait") return stateTraitByKey.get(key);
  if (kind === "building") return buildingRecordByKey.get(key) || buildingByKey.get(key);
  if (kind === "goods") return goodByKey.get(key) || prestigeGoodByKey.get(key) || goodsByKey.get(key);
  if (kind === "prestigeGood") return prestigeGoodByKey.get(key) || goodByKey.get(key);
  if (kind === "productionMethod") return productionMethodByKey.get(key);
  if (kind === "productionMethodGroup") return productionMethodGroupByKey.get(key);
  if (kind === "technology") return technologyByKey.get(key);
  if (kind === "party") return byParty.get(key) || byParty.get(`${key}_party`);
  if (kind === "religion") return religionByKey.get(key);
  if (kind === "character") return byCharacter.get(key);
  if (kind === "characterTrait") return characterTraitByKey.get(key);
  if (kind === "combatUnit") return combatUnitByKey.get(key);
  if (kind === "shipType") return shipTypeByKey.get(key);
  if (kind === "shipModification") return shipModificationByKey.get(key);
  if (kind === "mobilizationOption") return mobilizationOptionByKey.get(key);
  if (kind === "diplomaticAction") return diplomaticActionByKey.get(key);
  if (kind === "treatyArticle") return treatyArticleByKey.get(key);
  if (kind === "journal") return journalByKey.get(key);
  if (kind === "decision") return decisionByKey.get(key);
  if (kind === "event") return eventByKey.get(key);
  if (kind === "achievement") return achievementByKey.get(key);
  return null;
}

function safeTooltipNumber(value) {
  if (value === null || value === undefined || value === "") return "";
  const num = Number(value);
  return Number.isFinite(num) ? localizedNumber(num) : "";
}

const BUILDING_CONSTRUCTION_COST_VALUES = {
  construction_sector: 25,
  very_low: 100,
  low: 200,
  medium: 400,
  high: 600,
  very_high: 800,
  monument: 2500,
  canal: 5000,
  sagrada_familia: 6000,
};

function buildingConstructionLabel(raw) {
  const val = String(raw || "").trim();
  if (!val) return "";
  const num = safeTooltipNumber(val);
  if (num) return num;
  const suffix = val.replace(/^construction_cost_/, "");
  if (Object.prototype.hasOwnProperty.call(BUILDING_CONSTRUCTION_COST_VALUES, suffix)) {
    return localizedNumber(BUILDING_CONSTRUCTION_COST_VALUES[suffix]);
  }
  return t(`tooltip.constructionCost.${suffix}`, suffix.replace(/_/g, " "));
}

function conceptTooltipContextLine(rawKind, key) {
  const kind = normalizeConceptKind(rawKind, key);
  if (!key || kind === "tag") return "";
  if (kind === "country") {
    const country = byTag.get(key);
    if (!country) return "";
    const statusParts = [];
    if (country.existsAtStart === "是") statusParts.push(t("board.country.status.startsInPlay", "开局"));
    if (country.isMajorFormable === "是") statusParts.push(t("board.country.status.majorFormable", "重大统一"));
    else if (country.isMinorFormable === "是") statusParts.push(t("board.country.status.minorFormable", "次要统一"));
    if (country.isReleasable === "是") statusParts.push(t("board.country.status.releasable", "可释放"));
    return [countryTypeTagLabel(country), t(`enum.tier.${country.tier}`), ...statusParts].filter(Boolean).join(" · ");
  }
  if (kind === "culture") {
    const culture = byCulture.get(key);
    if (!culture) return "";
    const traditions = (culture.traditions || []).map((item) => entityText(item)).filter(Boolean).join(t("ui.listSeparator", "、"));
    return [
      entityText(culture.heritage),
      entityText(culture.language),
      traditions,
      culture.starting_population ? t("tooltip.meta.population", { value: localizedNumber(culture.starting_population) }) : "",
    ].filter(Boolean).join(" · ");
  }
  if (kind === "stateRegion") {
    const stateRegion = byStateRegion.get(key);
    if (!stateRegion) return "";
    return [
      refNames(stateRegion.strategic_regions),
      stateRegion.arable_land ? t("tooltip.meta.arableLand", { value: localizedNumber(stateRegion.arable_land) }) : "",
      stateRegion.starting_population ? t("tooltip.meta.population", { value: localizedNumber(stateRegion.starting_population) }) : "",
    ].filter(Boolean).join(" · ");
  }
  if (kind === "strategicRegion") {
    const region = byStrategicRegion.get(key);
    if (!region) return "";
    const count = (region.states || []).length;
    return [
      count ? t("tooltip.stateRegionCount", { count: localizedNumber(count) }) : "",
      region.starting_population ? t("tooltip.meta.population", { value: localizedNumber(region.starting_population) }) : "",
    ].filter(Boolean).join(" · ");
  }
  if (kind === "geographicRegion") {
    const region = byGeographicRegion.get(key);
    if (!region) return "";
    const count = geographicRegionStateRegions(region).length;
    return [
      count ? t("tooltip.stateRegionCount", { count: localizedNumber(count) }) : "",
      region.starting_population ? t("tooltip.meta.population", { value: localizedNumber(region.starting_population) }) : "",
    ].filter(Boolean).join(" · ");
  }
  if (kind === "company") {
    const company = byCompany.get(key);
    if (!company) return "";
    const dlc = company.dlc_key && company.dlc_key !== "base" ? t(`enum.companyDlc.${company.dlc_key}`, "") : "";
    return [companyKindText(company), entityText(company, "category", "") || company.category, dlc].filter(Boolean).join(" · ");
  }
  if (kind === "building") {
    const building = buildingRecordByKey.get(key) || buildingByKey.get(key);
    if (!building) return "";
    const groupName = entityText(building.building_group) || entityText(building, "category", "");
    const costValue = buildingConstructionLabel(building.required_construction);
    const cost = costValue ? t("tooltip.meta.construction", { value: costValue }) : "";
    return [groupName, cost].filter(Boolean).join(" · ");
  }
  if (kind === "goods") {
    const good = goodByKey.get(key) || goodsByKey.get(key);
    if (!good) return "";
    const cat = typeof goodCategoryName === "function" && good.category ? goodCategoryName(good.category) : (entityText(good, "category", "") || "");
    const price = good.price !== undefined && good.price !== null ? t("tooltip.meta.basePrice", { value: localizedNumber(good.price) }) : "";
    const tax = good.consumption_tax_cost ? t("tooltip.meta.taxCost", { value: localizedNumber(good.consumption_tax_cost) }) : "";
    const local = good.is_local ? t("tooltip.meta.localGood", "本地商品") : "";
    return [cat, price, tax, local].filter(Boolean).join(" · ");
  }
  if (kind === "law") {
    const law = lawByKey.get(key);
    if (!law) return "";
    const group = law.group_key ? lawGroupByKey.get(law.group_key) : null;
    const prog = law.progressiveness !== undefined && law.progressiveness !== null && law.progressiveness !== ""
      ? t("tooltip.meta.progressiveness", { value: localizedNumber(law.progressiveness) })
      : "";
    return [group ? entityText(group) : "", prog].filter(Boolean).join(" · ");
  }
  if (kind === "interestGroupTrait") {
    const trait = interestGroupTraitByKey.get(key);
    return trait && typeof interestGroupTraitApprovalText === "function" ? interestGroupTraitApprovalText(trait) : "";
  }
  if (kind === "productionMethod") {
    return "";
  }
  if (kind === "party") {
    const party = byParty.get(key) || byParty.get(`${key}_party`);
    if (!party) return "";
    const baseWeight = party.join_weight?.base;
    const variantsCount = (party.name_variants || []).length;
    return [
      baseWeight !== undefined && baseWeight !== null ? t("tooltip.meta.baseWeight", { value: localizedNumber(baseWeight) }) : "",
      variantsCount ? t("tooltip.meta.flavorVariants", { count: localizedNumber(variantsCount) }) : "",
    ].filter(Boolean).join(" · ");
  }
  if (kind === "religion") {
    const rel = religionByKey.get(key);
    if (!rel) return "";
    const heritage = rel.heritage_key ? (typeof religionHeritageName === "function" ? religionHeritageName(rel.heritage_key, rel) : rel.heritage_key) : "";
    return [
      heritage,
      rel.country_count ? t("tooltip.meta.believingCount", { count: localizedNumber(rel.country_count) }) : "",
      rel.starting_population ? t("tooltip.meta.population", { value: localizedNumber(rel.starting_population) }) : "",
    ].filter(Boolean).join(" · ");
  }
  if (kind === "character") {
    const ch = byCharacter.get(key);
    if (!ch) return "";
    const tags = (ch.country_tags || []).slice(0, 2).map((tag) => entityText(byTag.get(tag)) || tag).filter(Boolean).join(t("ui.listSeparator", "、"));
    const role = ch.primary_role && typeof characterRoleLabel === "function" ? characterRoleLabel(ch.primary_role) : "";
    return [tags, role, ch.birth_date || ""].filter(Boolean).join(" · ");
  }
  if (kind === "characterTrait") {
    const trait = characterTraitByKey.get(key);
    return trait?.type ? t(`enum.characterTraitType.${trait.type}`, trait.type) : "";
  }
  if (kind === "ideology") {
    const ideology = ideologyByKey.get(key);
    return [
      ideologyTypeLabel(ideologyTypeKey(ideology || {})),
      refNames(ideologyInterestGroupRefs(ideology || {})),
      conceptTooltipIdeologyLawStance(ideology),
    ].filter(Boolean).join(" · ");
  }
  if (kind === "stateTrait") {
    return (stateTraitByKey.get(key)?.categories || []).map((category) => (
      typeof stateTraitCategoryLabel === "function" ? stateTraitCategoryLabel(category) : (entityText(category) || category.key)
    )).filter(Boolean).join(" · ");
  }
  if (kind === "technology") {
    const technology = technologyByKey.get(key);
    if (!technology) return "";
    const cat = entityText(technology, "category", "") || (technology.category ? t(`enum.technology.${technology.category}`, technology.category) : "");
    const era = entityText(technology, "eraLabel", "") || (technology.era ? t(`enum.technologyEra.${technology.era}`, technology.era) : "");
    const cost = safeTooltipNumber(technology.era_cost);
    return [
      cat,
      era,
      cost ? t("tooltip.meta.cost", { value: cost }) : "",
    ].filter(Boolean).join(" · ");
  }
  if (kind === "cultureTrait" || kind === "cultureTraitGroup") {
    const item = cultureTraitByKey.get(key) || cultureTraitGroupByKey.get(key);
    const parentGroup = item?.group_key ? cultureTraitGroupByKey.get(item.group_key) : null;
    return parentGroup ? entityText(parentGroup) : "";
  }
  if (kind === "journal") {
    const row = journalByKey.get(key);
    if (!row) return "";
    const groupName = row.group && typeof journalGroupName === "function" ? journalGroupName(row.group) : "";
    const timeout = row.timeout ? t("tooltip.meta.timeout", { value: localizedNumber(row.timeout) }) : "";
    return [groupName, timeout].filter(Boolean).join(" · ");
  }
  if (kind === "event") {
    const ev = eventByKey.get(key);
    if (!ev) return "";
    return [ev.event_type || "", ev.hidden ? t("tooltip.meta.hiddenEvent", "隐藏事件") : ""].filter(Boolean).join(" · ");
  }
  if (kind === "decision") {
    const dec = decisionByKey.get(key);
    return dec && typeof decisionGroupLabel === "function" ? decisionGroupLabel(dec) : "";
  }
  if (kind === "achievement") {
    const ach = achievementByKey.get(key);
    return ach ? (entityText(ach, "groupName", t(`enum.achievementGroup.${ach.group_key}`, ach.group_key)) || "") : "";
  }
  return "";
}

function conceptTooltipIdeologyLawStance(ideology) {
  const law = state.detailKind === "law" ? lawByKey.get(state.selectedLaw) : null;
  const stanceLaw = law ? lawByKey.get(lawStanceSourceKey(law)) || law : null;
  const stance = stanceLaw && (ideology?.law_stances || []).find((item) => item.law_key === stanceLaw.key);
  return stance ? t("tooltip.ideologyLawStance", { law: lawDisplayName(law), stance: lawStanceLabel(stance.stance) }) : "";
}

function moveConceptTooltipLayer(layer, event, target = layer?.target) {
  if (!layer?.el || layer.el.hidden || layer.locked) return;
  const point = conceptTooltipPoint(event);
  layer.point = point;
  if (layer.depth === 0) activeConceptTooltipPoint = point;
  const margin = 12;
  const offset = 14;
  const rect = layer.el.getBoundingClientRect();
  const width = rect.width || layer.el.offsetWidth || 300;
  const height = rect.height || layer.el.offsetHeight || 120;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let x = point.clientX + offset;
  if (x + width > vw - margin) {
    const flippedLeft = point.clientX - offset - width;
    x = flippedLeft >= margin ? flippedLeft : vw - width - margin;
  }
  x = Math.max(margin, Math.min(x, vw - width - margin));

  let y = point.clientY + offset;
  if (y + height > vh - margin) {
    const flippedTop = point.clientY - offset - height;
    if (flippedTop >= margin) {
      y = flippedTop;
    } else if (target?.getBoundingClientRect) {
      const targetRect = target.getBoundingClientRect();
      const aboveTarget = targetRect.top - 8 - height;
      const belowTarget = targetRect.bottom + 8;
      if (aboveTarget >= margin) y = aboveTarget;
      else if (belowTarget + height <= vh - margin) y = belowTarget;
      else y = vh - height - margin;
    } else {
      y = vh - height - margin;
    }
  }
  y = Math.max(margin, Math.min(y, vh - height - margin));

  layer.el.style.left = `${Math.round(x)}px`;
  layer.el.style.top = `${Math.round(y)}px`;
}

function moveConceptTooltip(event, target = activeConceptTooltipTarget) {
  const layer = getConceptTooltipLayer(0);
  if (layer) moveConceptTooltipLayer(layer, event, target);
}

function hideConceptTooltip() {
  closeConceptTooltipLayersFrom(0);
}

function searchConcept(target) {
  const text = target.dataset.conceptSearch || target.dataset.conceptLabel || target.dataset.conceptKey || "";
  const query = text.trim();
  state.globalSearch = "";
  state.selectedGlobalResult = "";
  if (els.globalSearchDialogInput) els.globalSearchDialogInput.value = "";
  if (typeof charactersOnlySite !== "undefined" && charactersOnlySite) {
    state.characterTab = "characters";
    state.selectedCharacter = "";
    state.selectedCharacterTrait = "";
    state.characterPage = 1;
    state.characterSearch = query;
    changeBoard("character", "character");
    pushHash(typeof characterListHash === "function" ? characterListHash() : "/character");
    render();
    return;
  }
  state.search = query.toLowerCase();
  if (els.searchInput) els.searchInput.value = query;
  render();
}

async function openStateTraitFilter(traitKey, fallbackLabel = "") {
  const trait = typeof stateTraitByKey !== "undefined" ? stateTraitByKey.get(traitKey) : null;
  const query = ((trait ? entityText(trait) : "") || fallbackLabel || traitKey || "").trim();
  if (!query) return;
  closeConceptTooltipLayersFrom(0);
  if (typeof hideMapTooltip === "function") hideMapTooltip();
  state.globalSearch = "";
  state.selectedGlobalResult = "";
  if (els.globalSearchDialogInput) els.globalSearchDialogInput.value = "";
  state.selectedStateRegion = "";
  state.regionDetailTab = "";
  if (state.view !== "region" || isDetailPageRoute()) {
    pushHash("/region");
    await applyHash();
  }
  state.search = query.toLowerCase();
  if (els.searchInput) els.searchInput.value = query;
  render();
}

function conceptKindLabel(kind) {
  return t(`tooltip.kind.${kind || "concept"}`);
}

const GLOBAL_SEARCH_BADGE_CHUNKS = ["company", "building", "goods", "law", "technology", "military", "ideology", "achievement"];

async function ensureGlobalSearchDetailedChunksLoaded() {
  if (resourcesOnlySite || !isDataChunkPending("content")) return;
  state.globalSearchLoading = true;
  renderGlobalSearchDialogResults();
  try {
    await ensureDataChunks(["content"], { preserveState: true });
    globalSearchDetailCache = null;
  } finally {
    state.globalSearchLoading = false;
  }
}

async function warmGlobalSearchBadgeChunks() {
  const startNavSeq = routeNavigationSeq;
  const targetKeys = (resourcesOnlySite
    ? ["company", "building", "technology"]
    : GLOBAL_SEARCH_BADGE_CHUNKS
  ).filter((key) => isDataChunkPending(key));
  if (!targetKeys.length) return;
  for (const key of targetKeys) {
    if (!state.globalSearchDialogOpen || routeNavigationSeq !== startNavSeq) return;
    if (!isDataChunkPending(key)) continue;
    try {
      await ensureDataChunks([key], { preserveState: true, silent: true });
    } catch {
      return;
    }
    if (state.globalSearchDialogOpen && state.globalSearch && !state.globalSearchLoading) {
      renderGlobalSearchDialogResults();
    }
  }
}

async function openGlobalSearchDialog() {
  if (state.infoDialog) {
    state.infoDialog = "";
    syncInfoDialogVisibility();
  }
  if (state.globalSearchDialogOpen) return;
  state.globalSearchLoading = false;
  state.globalSearchDialogOpen = true;
  state.globalSearchActiveIndex = 0;
  if (!els.globalSearchDialog) return;
  els.globalSearchDialog.hidden = false;
  document.body.classList.add("global-search-dialog-open");
  if (els.globalSearchDialogInput) els.globalSearchDialogInput.value = state.globalSearch || "";
  if (els.globalSearchDetailedToggle) els.globalSearchDetailedToggle.checked = state.globalSearchDetailed;
  if (els.globalSearchLegacyToggle) els.globalSearchLegacyToggle.checked = state.globalSearchIncludeLegacy;
  renderGlobalSearchDialogResults();
  requestAnimationFrame(() => els.globalSearchDialogInput?.focus());
  void warmGlobalSearchBadgeChunks();
  if (state.globalSearchDetailed) {
    await ensureGlobalSearchDetailedChunksLoaded();
    ensureGlobalSearchDetailCache();
    if (state.globalSearchDialogOpen) renderGlobalSearchDialogResults();
  }
}

function closeGlobalSearchDialog() {
  state.globalSearchDialogOpen = false;
  state.globalSearch = "";
  state.selectedGlobalResult = "";
  if (els.globalSearchDialogInput) els.globalSearchDialogInput.value = "";
  if (els.globalSearchDialog) els.globalSearchDialog.hidden = true;
  document.body.classList.remove("global-search-dialog-open", "global-search-active");
  els.globalSearchButton?.focus();
}

function openInfoDialog(kind) {
  if (state.globalSearchDialogOpen) closeGlobalSearchDialog();
  state.infoDialog = kind === "settings" ? "settings" : "about";
  syncInfoDialogVisibility();
  requestAnimationFrame(() => els.infoDialogCloseButton?.focus());
  // The about page counts land regions, which needs the region chunk; load it silently without resetting page state.
  if (state.infoDialog === "about" && isDataChunkPending("region")) {
    ensureDataChunks(["region"], { preserveState: true, silent: true }).then(() => {
      if (state.infoDialog !== "about") return;
      const regionStatValue = els.infoDialogBody?.querySelector('[data-about-stat="region"] strong');
      if (regionStatValue) {
        regionStatValue.textContent = localizedNumber(typeof landStateRegionCount === "function" ? landStateRegionCount() : landStateRegions.length);
      } else {
        renderInfoDialog();
      }
    });
  }
}

function closeInfoDialog() {
  const previous = state.infoDialog;
  state.infoDialog = "";
  if (els.infoDialog) els.infoDialog.hidden = true;
  if (els.infoDialogTitle) els.infoDialogTitle.textContent = "";
  if (els.infoDialogBody) els.infoDialogBody.innerHTML = "";
  document.body.classList.remove("info-dialog-open");
  if (previous === "settings") els.settingsNavButton?.focus();
  else els.aboutNavButton?.focus();
}

function renderInfoDialog() {
  if (!els.infoDialogTitle || !els.infoDialogBody || !state.infoDialog) return;
  if (state.infoDialog === "settings") {
    els.infoDialogTitle.textContent = t("ui.settings");
    els.infoDialogBody.innerHTML = renderSettingsDialogContent();
    bindSettingsControls(els.infoDialogBody);
    return;
  }
  els.infoDialogTitle.textContent = t("ui.about");
  els.infoDialogBody.innerHTML = renderAboutDialogContent();
}

function syncInfoDialogVisibility() {
  if (!els.infoDialog) return;
  els.infoDialog.querySelector(".info-dialog")?.classList.toggle("info-dialog-about", state.infoDialog === "about");
  if (!state.infoDialog) {
    els.infoDialog.hidden = true;
    document.body.classList.remove("info-dialog-open");
    return;
  }
  renderInfoDialog();
  els.infoDialog.hidden = false;
  document.body.classList.add("info-dialog-open");
}

function handleGlobalSearchDialogKeydown(event) {
  if (!state.globalSearchDialogOpen) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeGlobalSearchDialog();
    return;
  }
  const items = [...(els.globalSearchDialogResults?.querySelectorAll("[data-global-dialog-result]") || [])];
  if (!items.length) return;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    state.globalSearchActiveIndex = Math.min(items.length - 1, state.globalSearchActiveIndex + 1);
    updateGlobalSearchActiveDescendant();
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    state.globalSearchActiveIndex = Math.max(0, state.globalSearchActiveIndex - 1);
    updateGlobalSearchActiveDescendant();
  } else if (event.key === "Enter") {
    event.preventDefault();
    items[state.globalSearchActiveIndex]?.click();
  }
}

function handleInfoDialogKeydown(event) {
  if (!state.infoDialog) return;
  if (event.key !== "Escape") return;
  event.preventDefault();
  closeInfoDialog();
}

async function applyHash() {
  if (routeHashParts().parts[0] === "search") {
    // There is no search page; send people home and open the search dialog instead of leaving a dead URL.
    replaceHash("/home");
    changeBoard("home", "home");
    void openGlobalSearchDialog();
    return;
  }
  if (!siteRouteAvailable(routeHashParts().parts[0] || "")) {
    const message = siteDatasetUnavailableMessage(routeHashParts().parts[0] || "");
    if (message) window.alert(message);
    replaceHash("/home");
    changeBoard("home", "home");
    return;
  }
  if (routeHashParts().parts[0] === "character" && (typeof characterBoardAvailable !== "function" || !characterBoardAvailable())) {
    replaceHash("/home");
    changeBoard("home", "home");
    return;
  }
  preApplyRouteForLoading(routeHashParts().parts);
  await ensureDataChunksForRoute();
  if (routeView() === "religion" && !loadedDataChunks.has("religion")) await ensureDataChunks(["religion"]);
  if (routeView() === "party" && (typeof partyBoardAvailable !== "function" || !partyBoardAvailable())) {
    replaceHash("/home");
    changeBoard("home", "home");
    return;
  }
  const { parts, query } = routeHashParts();
  state.mapFullscreen = false;
  if (query.get("map") !== "fullscreen") {
    state.mapFullscreenReturn = null;
    state.mapFullscreenSnapshot = null;
  }
  state.infoDialog = "";
  if ((standaloneSiteConfig && parts[0] === "changelog") || (!getSiteManifest().modules.showNews && parts[0] === "news")) {
    changeBoard("home", "home");
    return;
  }
  if (parts[0] === "achievement" && !achievementBoardAvailable()) {
    changeBoard("home", "home");
    return;
  }
  if (parts[0] === "building" && !economyBoardAvailable("building")) {
    changeBoard("home", "home");
    return;
  }
  if (parts[0] === "goods" && !economyBoardAvailable("goods")) {
    changeBoard("home", "home");
    return;
  }
  if (parts[0] === "military") {
    const available = typeof militaryBoardAvailable === "function" ? militaryBoardAvailable() : false;
    if (!available) {
      changeBoard("home", "home");
      return;
    }
    changeBoard("military", "military");
    const branch = parts[1];
    state.selectedCombatUnit = "";
    state.selectedMobilizationOption = "";
    state.selectedShipType = "";
    state.selectedShipModification = "";
    if (branch === "navy") {
      state.militaryBranch = "navy";
      if (parts[2] === "modifications") {
        state.militaryTopic = "modifications";
        const candidate = parts[3] ? decodeURIComponent(parts[3]) : "";
        state.selectedShipModification = candidate && shipModificationByKey.has(candidate) ? candidate : "";
      } else {
        state.militaryTopic = "ships";
        const candidate = parts[2] === "ships" ? (parts[3] ? decodeURIComponent(parts[3]) : "") : (parts[2] ? decodeURIComponent(parts[2]) : "");
        state.selectedShipType = candidate && shipTypeByKey.has(candidate) ? candidate : "";
      }
    } else if (branch === "general") {
      state.militaryBranch = "general";
      state.militaryTopic = "overview";
    } else {
      state.militaryBranch = "army";
      if (parts[2] === "mobilization") {
        state.militaryTopic = "mobilization";
        const candidate = parts[3] ? decodeURIComponent(parts[3]) : "";
        state.selectedMobilizationOption = candidate && mobilizationOptionByKey.has(candidate) ? candidate : "";
      } else {
        state.militaryTopic = "units";
        const candidate = parts[2] === "units" ? (parts[3] ? decodeURIComponent(parts[3]) : "") : (parts[2] ? decodeURIComponent(parts[2]) : "");
        state.selectedCombatUnit = candidate && combatUnitByKey.has(candidate) ? candidate : "";
      }
    }
    return;
  }
  if (!parts.length || parts[0] === "home") {
    changeBoard("home", "home");
    return;
  }
  if (parts[0] === "settings") {
    state.infoDialog = "settings";
    return;
  }
  if (parts[0] === "news") {
    changeBoard("news", "news");
    state.newsSelected = parts[1] ? decodeURIComponent(parts[1]) : "";
    if (state.newsSelected && typeof newsRevealSelected === "function" && !newsRevealSelected()) replaceHash("/news");
    if (!Number.isInteger(state.newsPage) || state.newsPage < 1) state.newsPage = 1;
    return;
  }
  if (parts[0] === "changelog") {
    changeBoard("changelog", "changelog");
    return;
  }
  if (parts[0] === "about") {
    state.infoDialog = "about";
    return;
  }
  if (parts[0] === "country" && !parts[1]) {
    changeBoard("country", "country");
    state.mapFullscreen = mapFullscreenRequested();
    return;
  }
  if (parts[0] === "country" && parts[1] && byTag.has(parts[1].toUpperCase())) {
    changeBoard("country", "country");
    state.selectedTag = parts[1].toUpperCase();
    state.countryDetailTab = countryDetailTabFromQuery(query);
    state.countryDetailSubtab = countryInterestGroupTabFromQuery(query);
    state.countryDetailFlavorTab = countryFlavorTabFromQuery(query);
    state.mapFullscreen = mapFullscreenRequested();
    return;
  }
  if (parts[0] === "culture" && !parts[1]) {
    changeBoard("culture", "culture");
    state.mapFullscreen = mapFullscreenRequested();
    return;
  }
  if (parts[0] === "culture" && parts[1] === "incorporation") {
    const alreadyActive = state.view === "culture" && state.detailKind === "cultureIncorporation";
    const hasQuery = query.has("country") || query.has("cultures") || query.has("effects");
    changeBoard("culture", "cultureIncorporation");
    state.mapFullscreen = mapFullscreenRequested();
    if (hasQuery && typeof applyCultureIncorporationQuery === "function") {
      applyCultureIncorporationQuery(query);
    } else if (!alreadyActive) {
      clearCultureIncorporationCalculatorState();
    }
    return;
  }
  if (parts[0] === "region" && parts[1] === "statistics") {
    const alreadyActive = state.view === "region" && state.detailKind === "stateStatistics";
    const countryTag = query.get("country") || "";
    const hasStatesQuery = query.has("states");
    const countryChanged = countryTag !== (state.stateStatisticsCalculatorCountryTag || "");
    changeBoard("region", "stateStatistics");
    state.regionMapView = "default";
    state.mapFullscreen = mapFullscreenRequested();
    if (hasStatesQuery && typeof applyStateStatisticsQuery === "function") {
      applyStateStatisticsQuery(query);
    } else if (!alreadyActive || (countryChanged && query.get("map") !== "fullscreen")) {
      clearStateStatisticsCalculatorState();
      if (countryTag) stateStatisticsCalculatorInitializeFromCountry(countryTag);
    }
    return;
  }
  if (parts[0] === "culture" && parts[1] && byCulture.has(decodeURIComponent(parts[1]))) {
    changeBoard("culture", "culture");
    state.selectedCulture = decodeURIComponent(parts[1]);
    return;
  }
  if (parts[0] === "region") {
    changeBoard("region", "stateRegion");
    state.mapFullscreen = mapFullscreenRequested();
    if (parts[1] === "resource" && parts[2] && resourceFilterByKey.has(decodeURIComponent(parts[2]))) {
      state.resourceFilters = new Set([decodeURIComponent(parts[2])]);
      state.regionMapView = "default";
    }
    return;
  }
  if (parts[0] === "state-region" && parts[1] && byStateRegion.has(decodeURIComponent(parts[1]))) {
    changeBoard("region", "stateRegion");
    state.selectedStateRegion = decodeURIComponent(parts[1]);
    return;
  }
  if (parts[0] === "strategic-region" && parts[1] && byStrategicRegion.has(decodeURIComponent(parts[1]))) {
    changeBoard("region", "strategicRegion");
    state.regionListMode = "strategic";
    state.selectedStrategicRegion = decodeURIComponent(parts[1]);
    return;
  }
  if (parts[0] === "geographic-region" && parts[1] && byGeographicRegion.has(decodeURIComponent(parts[1]))) {
    changeBoard("region", "geographicRegion");
    state.regionListMode = "geographic";
    state.selectedGeographicRegion = decodeURIComponent(parts[1]);
    return;
  }
  if (parts[0] === "company" && !parts[1]) {
    changeBoard("company", "company");
    return;
  }
  if (parts[0] === "company" && parts[1] === "solver" && typeof companySolverAvailable === "function" && companySolverAvailable()) {
    changeBoard("company", "companySolver");
    state.selectedCompany = "";
    const shouldAutoRun = typeof applyCompanySolverQuery === "function" ? applyCompanySolverQuery(query) : false;
    if (shouldAutoRun && typeof runCompanySolver === "function") {
      runCompanySolver();
    } else {
      renderCompanySolverBoard();
    }
    return;
  }
  if (parts[0] === "company" && parts[1] === "solver") {
    changeBoard("company", "company");
    replaceHash("/company");
    return;
  }
  if (parts[0] === "company" && parts[1] === "composer" && typeof companyComposerAvailable === "function" && companyComposerAvailable()) {
    changeBoard("company", "companyComposer");
    state.selectedCompany = "";
    if (typeof applyCompanyComposerQuery === "function") applyCompanyComposerQuery(query);
    render();
    return;
  }
  if (parts[0] === "company" && parts[1] === "composer") {
    changeBoard("company", "company");
    replaceHash("/company");
    return;
  }
  if (parts[0] === "company" && parts[1] && byCompany.has(decodeURIComponent(parts[1]))) {
    changeBoard("company", "company");
    state.selectedCompany = decodeURIComponent(parts[1]);
    return;
  }
  if (parts[0] === "ideology" && !parts[1]) {
    changeBoard("ideology", "ideology");
    return;
  }
  if (parts[0] === "ideology" && parts[1] && ideologyByKey.has(decodeURIComponent(parts[1]))) {
    changeBoard("ideology", "ideology");
    state.selectedIdeology = decodeURIComponent(parts[1]);
    return;
  }
  if (parts[0] === "religion" && !parts[1]) {
    changeBoard("religion", "religion");
    state.selectedReligion = "";
    return;
  }
  if (parts[0] === "religion" && parts[1] && religionByKey.has(decodeURIComponent(parts[1]))) {
    changeBoard("religion", "religion");
    state.selectedReligion = decodeURIComponent(parts[1]);
    return;
  }
  if (parts[0] === "interest-group" && !parts[1]) {
    changeBoard("interest-group", "interestGroup");
    state.selectedInterestGroup = "";
    state.selectedInterestGroupFlavor = "";
    return;
  }
  if (parts[0] === "event" && !eventBoardAvailable()) {
    changeBoard("home", "home");
    return;
  }
  if (parts[0] === "interest-group" && parts[1] && parts[2] === "flavor" && parts[3] && byInterestGroup.has(decodeURIComponent(parts[1]))) {
    changeBoard("interest-group", "interestGroup");
    const group = byInterestGroup.get(decodeURIComponent(parts[1]));
    const flavor = interestGroupVariants(group).find((item) => item.key === decodeURIComponent(parts[3]));
    if (flavor) {
      state.selectedInterestGroup = group.key;
      state.selectedInterestGroupFlavor = flavor.key;
      return;
    }
  }
  if (parts[0] === "interest-group" && parts[1] && byInterestGroup.has(decodeURIComponent(parts[1]))) {
    changeBoard("interest-group", "interestGroup");
    state.selectedInterestGroup = decodeURIComponent(parts[1]);
    state.selectedInterestGroupFlavor = "";
    return;
  }
  if (parts[0] === "law" && parts[1] === "amendments") {
    changeBoard("law", "law");
    state.lawTab = "amendments";
    state.selectedLaw = "";
    const amendmentKey = parts[2] ? decodeURIComponent(parts[2]) : "";
    if (amendmentKey && amendmentByKey.has(amendmentKey)) {
      state.selectedLawAmendment = amendmentKey;
      state.detailKind = "lawAmendment";
    } else {
      state.selectedLawAmendment = "";
      if (amendmentKey) replaceHash("/law/amendments");
    }
    return;
  }
  if (parts[0] === "law" && !parts[1]) {
    changeBoard("law", "law");
    state.lawTab = "laws";
    state.selectedLawAmendment = "";
    return;
  }
  if (parts[0] === "party" && !parts[1]) {
    changeBoard("party", "party");
    state.selectedParty = "";
    return;
  }
  if (parts[0] === "party" && parts[1] && parts[2] === "flavor" && parts[3] && byParty.has(decodeURIComponent(parts[1]))) {
    const party = byParty.get(decodeURIComponent(parts[1]));
    const flavor = party.name_variants?.find((variant) => variant.key === decodeURIComponent(parts[3]));
    if (flavor) {
      changeBoard("party", "party");
      state.selectedParty = party.key;
      state.selectedPartyFlavor = flavor.key;
      return;
    }
  }
  if (parts[0] === "party" && parts[1] && byParty.has(decodeURIComponent(parts[1]))) {
    changeBoard("party", "party");
    state.selectedParty = decodeURIComponent(parts[1]);
    state.selectedPartyFlavor = "";
    return;
  }
  if (parts[0] === "party" && parts[1]) {
    changeBoard("party", "party");
    state.selectedParty = "";
    replaceHash("/party");
    return;
  }
  if (parts[0] === "law" && parts[1] && lawByKey.has(decodeURIComponent(parts[1]))) {
    changeBoard("law", "law");
    state.lawTab = "laws";
    state.selectedLaw = decodeURIComponent(parts[1]);
    state.selectedLawAmendment = query.get("amendment") || "";
    return;
  }
  if (parts[0] === "technology" && !parts[1]) {
    changeBoard("technology", "technology");
    state.technologyMode = "home";
    state.selectedTechnology = "";
    return;
  }
  if (parts[0] === "technology" && ["list", "tree"].includes(parts[1]) && ["production", "military", "society"].includes(parts[2])) {
    changeBoard("technology", "technology");
    state.technologyMode = parts[1];
    state.technologyCategory = parts[2];
    state.selectedTechnology = "";
    state.technologySearch = "";
    state.technologyEraFilter = "";
    state.technologyListChangeKinds.clear();
    state.technologyViewport = { x: 0, y: 0, scale: 1 };
    return;
  }
  if (parts[0] === "technology" && parts[1] && technologyByKey.has(decodeURIComponent(parts[1]))) {
    changeBoard("technology", "technology");
    state.selectedTechnology = decodeURIComponent(parts[1]);
    state.technologyCategory = technologyByKey.get(state.selectedTechnology).category;
    state.technologyMode = query.get("from") === "list" ? "list" : "tree";
    return;
  }
  if (parts[0] === "achievement" && achievementBoardAvailable()) {
    changeBoard("achievement", "achievement");
    const candidate = parts[1] ? decodeURIComponent(parts[1]) : "";
    if (candidate && achievementByKey.has(candidate)) {
      state.selectedAchievement = candidate;
    } else {
      state.selectedAchievement = "";
      if (candidate) replaceHash("/achievement");
    }
    return;
  }
  if (parts[0] === "building" && economyBoardAvailable("building") && parts[1] === "output") {
    changeBoard("building", "outputCalculator");
    state.selectedBuilding = "";
    if ([...query.keys()].length && typeof applyOutputCalcQuery === "function") {
      applyOutputCalcQuery(query);
    } else if (typeof outputCalcEnsureInitialized === "function") {
      outputCalcEnsureInitialized();
    }
    return;
  }
  if (parts[0] === "building" && economyBoardAvailable("building") && parts[1] === "planner") {
    changeBoard("building", "industryPlanner");
    state.selectedBuilding = "";
    if ([...query.keys()].length && typeof applyIndustryPlannerQuery === "function") {
      applyIndustryPlannerQuery(query);
    } else if (typeof plannerEnsureInitialized === "function") {
      plannerEnsureInitialized();
    }
    return;
  }
  if (parts[0] === "building" && economyBoardAvailable("building") && !parts[1]) {
    changeBoard("building", "building");
    state.selectedBuilding = "";
    return;
  }
  if (parts[0] === "building" && parts[1] && buildingRecordByKey.has(decodeURIComponent(parts[1]))) {
    changeBoard("building", "building");
    state.selectedBuilding = decodeURIComponent(parts[1]);
    return;
  }
  if (parts[0] === "event" && eventBoardAvailable()) {
    changeBoard("event", "event");
    const candidate = parts[1] ? decodeURIComponent(parts[1]) : "";
    if (!candidate) {
      state.selectedEvent = "";
      return;
    }
    if (eventByKey.has(decodeURIComponent(parts[1])) || (typeof isDataChunkPending === "function" && isDataChunkPending(standaloneSiteConfig ? "content" : "event"))) {
      state.selectedEvent = candidate;
    } else {
      state.selectedEvent = "";
      replaceHash("/event");
    }
    return;
  }
  if (parts[0] === "journal" && journalBoardAvailable()) {
    changeBoard("journal", "journal");
    const candidate = parts[1] ? decodeURIComponent(parts[1]) : "";
    const pending = typeof isDataChunkPending === "function" && isDataChunkPending("content");
    if (!candidate || journalByKey.has(candidate) || pending) {
      state.selectedJournal = candidate;
    } else {
      state.selectedJournal = "";
      replaceHash("/journal");
    }
    return;
  }
  if (parts[0] === "decision" && decisionBoardAvailable()) {
    changeBoard("decision", "decision");
    const candidate = parts[1] ? decodeURIComponent(parts[1]) : "";
    const pending = typeof isDataChunkPending === "function" && isDataChunkPending("content");
    if (!candidate || decisionByKey.has(candidate) || pending) {
      state.selectedDecision = candidate;
    } else {
      state.selectedDecision = "";
      replaceHash("/decision");
    }
    return;
  }
  if (parts[0] === "content") {
    const kind = ["journal", "event", "decision"].includes(parts[1]) ? parts[1] : "journal";
    replaceHash(`/${kind}${parts[2] ? `/${encodeURIComponent(decodeURIComponent(parts[2]))}` : ""}`);
    changeBoard(kind, kind);
    if (kind === "journal") state.selectedJournal = parts[2] ? decodeURIComponent(parts[2]) : "";
    if (kind === "decision") state.selectedDecision = parts[2] ? decodeURIComponent(parts[2]) : "";
    if (kind === "event") state.selectedEvent = parts[2] ? decodeURIComponent(parts[2]) : "";
    return;
  }
  if (parts[0] === "goods" && parts[1] === "needs") {
    const nextTable = parts[2] === "wealth" ? "wealth" : "substitutes";
    changeBoard("goods", "goods");
    state.goodsPanel = "needs";
    state.needsTable = nextTable;
    state.selectedGood = "";
    state.selectedPrestigeGood = "";
    if (!["substitutes", "wealth"].includes(parts[2])) replaceHash("/goods/needs/substitutes");
    return;
  }
  if (parts[0] === "pop" && parts[1] === "needs") {
    const nextTable = parts[2] === "wealth" ? "wealth" : "substitutes";
    replaceHash(`/goods/needs/${nextTable}`);
    changeBoard("goods", "goods");
    state.goodsPanel = "needs";
    state.needsTable = nextTable;
    state.selectedGood = "";
    state.selectedPrestigeGood = "";
    return;
  }
  if ((parts[0] === "qualifications" || parts[0] === "pop") && (typeof popBoardAvailable !== "function" || popBoardAvailable())) {
    changeBoard("pop", "pop");
    if (parts[1] === "calculator") {
      state.popTab = "calculator";
      state.selectedPopType = "";
      if ([...query.keys()].length > 0 && typeof applyPopCalcFromQuery === "function") {
        applyPopCalcFromQuery(query);
      }
      if (parts[0] !== "qualifications") {
        const qs = query.toString();
        replaceHash(qs ? `/qualifications/calculator?${qs}` : "/qualifications/calculator");
      }
      return;
    }
    if (parts[1] === "modifiers") {
      state.popTab = "modifiers";
      state.selectedPopType = "";
      const targetMod = parts[2] ? decodeURIComponent(parts[2]) : "";
      if (targetMod && (!popsData?.modifiers?.length || popsData.modifiers.some((m) => m.id === targetMod))) {
        state.selectedPopModifier = targetMod;
      } else {
        state.selectedPopModifier = "";
        if (targetMod) replaceHash("/qualifications/modifiers");
      }
      if (parts[0] !== "qualifications") {
        replaceHash(state.selectedPopModifier ? `/qualifications/modifiers/${encodeURIComponent(state.selectedPopModifier)}` : "/qualifications/modifiers");
      }
      return;
    }
    state.popTab = "professions";
    const targetPop = (parts[1] === "professions" || parts[1] === "qualifications") && parts[2] ? decodeURIComponent(parts[2]) : "";
    if (targetPop && (!popsData?.popTypes?.length || popTypeByKey.has(targetPop))) {
      state.selectedPopType = targetPop;
      state.popQualExpandedKeys.add(targetPop);
      if (parts[0] !== "qualifications" || parts[1] !== "professions") {
        replaceHash(`/qualifications/professions/${encodeURIComponent(targetPop)}`);
      }
    } else {
      state.selectedPopType = "";
      if (parts[0] !== "qualifications" || (parts[1] && parts[1] !== "professions") || targetPop) {
        replaceHash("/qualifications/professions");
      }
    }
    return;
  }
  if (parts[0] === "goods" && parts[1] === "prestige") {
    changeBoard("goods", "goods");
    state.goodsPanel = "prestige";
    state.selectedGood = "";
    const targetKey = parts[2] ? decodeURIComponent(parts[2]) : "";
    const targetItem = targetKey ? prestigeGoodByKey.get(targetKey) : null;
    const visibleTarget = Boolean(targetItem && (typeof prestigeGoodIsHidden !== "function" || !prestigeGoodIsHidden(targetItem)));
    state.selectedPrestigeGood = visibleTarget ? targetKey : "";
    if (targetKey && !state.selectedPrestigeGood) replaceHash("/goods/prestige");
    return;
  }
  if (parts[0] === "goods" && economyBoardAvailable("goods") && !parts[1]) {
    changeBoard("goods", "goods");
    state.goodsPanel = "list";
    state.selectedGood = "";
    state.selectedPrestigeGood = "";
    return;
  }
  if (parts[0] === "goods" && parts[1]) {
    const goodsKey = decodeURIComponent(parts[1]);
    if (goodByKey.has(goodsKey)) {
      changeBoard("goods", "goods");
      state.goodsPanel = "list";
      state.selectedGood = goodsKey;
      state.selectedPrestigeGood = "";
      return;
    }
    if (prestigeGoodByKey.has(goodsKey)) {
      const legacyItem = prestigeGoodByKey.get(goodsKey);
      if (typeof prestigeGoodIsHidden === "function" && prestigeGoodIsHidden(legacyItem)) {
        changeBoard("goods", "goods");
        state.goodsPanel = "prestige";
        state.selectedGood = "";
        state.selectedPrestigeGood = "";
        replaceHash("/goods/prestige");
        return;
      }
      if (dataIndex?.chunks?.military && !loadedDataChunks.has("military")) {
        await ensureDataChunks(["military"], { silent: true });
      }
      changeBoard("goods", "goods");
      state.goodsPanel = "prestige";
      state.selectedGood = "";
      state.selectedPrestigeGood = goodsKey;
      return;
    }
  }
  if (parts[0] === "name-pool") {
    const available = typeof characterBoardAvailable === "function" ? characterBoardAvailable() : false;
    const namePoolsAllowed = typeof siteCharacterTabAvailable === "function" ? siteCharacterTabAvailable("name-pools") : !charactersOnlySite;
    if (!available || !namePoolsAllowed) {
      replaceHash("/home");
      changeBoard("home", "home");
      return;
    }
    const targetKey = parts[1] ? decodeURIComponent(parts[1]) : "";
    const targetHash = targetKey ? `/character/name-pools/${encodeURIComponent(targetKey)}` : "/character/name-pools";
    replaceHash(targetHash);
    changeBoard("character", "character");
    state.characterTab = "name-pools";
    state.selectedCharacter = "";
    state.selectedCharacterTrait = "";
    state.selectedNamePool = targetKey;
    return;
  }
  if (parts[0] === "character") {
    const available = typeof characterBoardAvailable === "function" ? characterBoardAvailable() : false;
    if (!available) {
      replaceHash("/home");
      changeBoard("home", "home");
      return;
    }
    changeBoard("character", "character");
    if (parts[1] === "traits") {
      state.characterTab = "traits";
      state.selectedCharacter = "";
      state.selectedNamePool = "";
      state.selectedCharacterTrait = parts[2] ? decodeURIComponent(parts[2]) : "";
    } else if (parts[1] === "name-pools") {
      const namePoolsAllowed = typeof siteCharacterTabAvailable === "function" ? siteCharacterTabAvailable("name-pools") : !charactersOnlySite;
      if (!namePoolsAllowed) {
        state.characterTab = "characters";
        state.selectedCharacter = "";
        state.selectedCharacterTrait = "";
        state.selectedNamePool = "";
        replaceHash("/character");
        return;
      }
      const nextKey = parts[2] ? decodeURIComponent(parts[2]) : "";
      if (nextKey !== state.selectedNamePool) {
        state.namePoolDetailPool = "all";
        state.namePoolDetailSearch = nextKey ? (state.namePoolSearch || "") : "";
        if (state.namePoolGenerator) {
          state.namePoolGenerator.detailLockedFirst = null;
          state.namePoolGenerator.detailLockedLast = null;
          state.namePoolGenerator.detailResult = null;
        }
      }
      if (query.get("generator") === "1" && state.namePoolGenerator) {
        state.namePoolGenerator.open = true;
      }
      state.characterTab = "name-pools";
      state.selectedCharacter = "";
      state.selectedCharacterTrait = "";
      state.selectedNamePool = nextKey;
    } else {
      state.characterTab = "characters";
      state.selectedCharacterTrait = "";
      state.selectedNamePool = "";
      state.selectedCharacter = parts[1] ? decodeURIComponent(parts[1]) : "";
      const viewParam = query.get("view");
      if (viewParam === "gallery") state.characterViewMode = "gallery";
      else if (viewParam === "list" || viewParam === "compact") state.characterViewMode = "list";
    }
    return;
  }
  if (parts[0] === "religion" && parts[1]) {
    state.search = decodeURIComponent(parts[1]).toLowerCase();
    els.searchInput.value = state.search;
  }
}

async function setView(view) {
  if (!siteViewAvailable(view)) return;
  const navToken = ++routeNavigationSeq;
  hideTransientOverlays();
  closeTopbarNavigationMenus();
  if (!state.globalSearchDialogOpen) {
    state.globalSearch = "";
    state.selectedGlobalResult = "";
    if (els.globalSearchDialogInput) els.globalSearchDialogInput.value = "";
  }
  changeBoard(view, view === "region" ? "stateRegion" : view);
  if (view === "region") state.regionListMode = "state";
  if (view === "interest-group") {
    state.selectedInterestGroup = "";
    state.selectedInterestGroupFlavor = "";
  }
  if (view === "religion") state.selectedReligion = "";
  if (view === "law") {
    state.lawTab = "laws";
    state.selectedLaw = "";
    state.selectedLawAmendment = "";
  }
  if (view === "goods") {
    state.goodsPanel = "list";
    state.selectedGood = "";
    state.selectedPrestigeGood = "";
  }
  if (view === "pop") {
    state.popTab = "professions";
    state.selectedPopType = "";
    state.selectedPopModifier = "";
    state.popQualCalcFocusPop = "";
  }
  if (view === "military") {
    state.militaryBranch = "army";
    state.militaryTopic = "units";
    state.militarySearch = "";
    state.selectedCombatUnit = "";
    state.selectedMobilizationOption = "";
    state.selectedShipType = "";
    state.selectedShipModification = "";
  }
  if (view === "character") {
    state.characterTab = "characters";
    state.selectedCharacter = "";
    state.selectedCharacterTrait = "";
  }
  if (view === "news") state.newsSelected = "";
  pushHash(view === "pop" ? "/qualifications/professions" : `/${view}`);
  render();
  await ensureDataChunksForRoute();
  if (navToken !== routeNavigationSeq) return;
  await applyHash();
  if (navToken !== routeNavigationSeq) return;
  renderStrategicRegionFilterOptions();
  renderSortOptions();
  render();
}

function changeBoard(view, detailKind) {
  if (state.view !== view) {
    state.search = "";
    state.economySearch = "";
    state.militarySearch = "";
    state.achievementSearch = "";
    [els.searchInput, els.eventSearchInput, els.journalSearchInput, els.decisionSearchInput].forEach((input) => {
      if (input) input.value = "";
    });
    resetBoardView();
    // 跨顶层板块切换时清理共享筛选集合，避免切到「国家」「公司」后看到被静默预筛的列表。
    // 带参跳转（如 /region/resource/<key>「在地图打开」）由 applyHash 在 changeBoard 之后重新写入，不受影响。
    state.strategicRegions.clear();
    state.resourceFilters.clear();
    state.victorianCenturyChangeKinds.clear();
    clearCultureIncorporationCalculatorState();
    state.mapFullscreen = false;
    state.mapFullscreenReturn = null;
    state.mapFullscreenSnapshot = null;
  }
  if (view === "party") {
    state.selectedParty = "";
    state.selectedPartyFlavor = "";
  }
  if (view !== "region") state.regionMapView = "default";
  if (view !== "region" || detailKind !== "stateStatistics") clearStateStatisticsCalculatorState();
  if (!(view === "region" && detailKind === "stateStatistics") && !(view === "culture" && detailKind === "cultureIncorporation")) {
    if (typeof document !== "undefined" && document.body?.dataset) {
      delete document.body.dataset.mapToolMobileView;
    }
  }
  state.view = view;
  state.detailKind = detailKind;
}

function resetBoardView() {
  state.resultsPanelMode = "side";
  document.body.classList.remove("filters-collapsed");
  updatePanelToggleState();
}

function regionListModeDetailKind() {
  return "stateRegion";
}

function replaceHash(hashPath) {
  if (typeof navigateToRoute === "function") {
    navigateToRoute(hashPath, { replace: true });
    return;
  }
  const prefix = window.location.search || "";
  history.replaceState(null, "", `${prefix}#${hashPath}`);
  syncLastNavigatedHref();
}

function pushHash(hashPath) {
  if (typeof navigateToRoute === "function") {
    navigateToRoute(hashPath, { replace: false });
    return;
  }
  const prefix = window.location.search || "";
  history.pushState(null, "", `${prefix}#${hashPath}`);
  syncLastNavigatedHref();
}

let filterIconTooltipEl = null;
let activeFilterIconTooltipTarget = null;
let filterIconTooltipsBound = false;

function ensureFilterIconTooltip() {
  if (typeof document === "undefined" || !document.body) return null;
  if (!filterIconTooltipEl) {
    filterIconTooltipEl = document.getElementById("filterIconTooltip");
  }
  if (!filterIconTooltipEl) {
    filterIconTooltipEl = document.createElement("div");
    filterIconTooltipEl.id = "filterIconTooltip";
    filterIconTooltipEl.className = "filter-icon-tooltip";
    filterIconTooltipEl.setAttribute("role", "tooltip");
    filterIconTooltipEl.hidden = true;
    document.body.appendChild(filterIconTooltipEl);
  }
  return filterIconTooltipEl;
}

function showFilterIconTooltip(target) {
  if (!target || typeof window === "undefined") return;
  const label = String(
    target.getAttribute("data-filter-tooltip")
    || target.getAttribute("aria-label")
    || target.getAttribute("title")
    || ""
  ).trim();
  if (!label) {
    hideFilterIconTooltip();
    return;
  }
  const tip = ensureFilterIconTooltip();
  if (!tip) return;
  activeFilterIconTooltipTarget = target;
  tip.textContent = label;
  tip.hidden = false;
  tip.style.left = "0px";
  tip.style.top = "0px";
  const rect = target.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  const margin = 8;
  let top = rect.top - tipRect.height - margin;
  if (top < margin) {
    top = rect.bottom + margin;
  }
  if (top + tipRect.height > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - tipRect.height - margin);
  }
  const idealLeft = rect.left + rect.width / 2 - tipRect.width / 2;
  const maxLeft = Math.max(margin, window.innerWidth - tipRect.width - margin);
  const left = Math.min(maxLeft, Math.max(margin, idealLeft));
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

function hideFilterIconTooltip() {
  activeFilterIconTooltipTarget = null;
  if (filterIconTooltipEl) {
    filterIconTooltipEl.hidden = true;
  }
}

function bindFilterIconTooltips() {
  if (filterIconTooltipsBound || typeof document === "undefined") return;
  filterIconTooltipsBound = true;
  document.addEventListener("mouseover", (event) => {
    const btn = event.target?.closest?.("[data-filter-tooltip]");
    if (!btn) return;
    showFilterIconTooltip(btn);
  });
  document.addEventListener("mouseout", (event) => {
    if (!activeFilterIconTooltipTarget) return;
    const related = event.relatedTarget;
    if (related && activeFilterIconTooltipTarget.contains(related)) return;
    const nextBtn = related?.closest?.("[data-filter-tooltip]");
    if (nextBtn) {
      showFilterIconTooltip(nextBtn);
      return;
    }
    hideFilterIconTooltip();
  });
  document.addEventListener("focusin", (event) => {
    const btn = event.target?.closest?.("[data-filter-tooltip]");
    if (!btn) return;
    showFilterIconTooltip(btn);
  });
  document.addEventListener("focusout", (event) => {
    if (!activeFilterIconTooltipTarget) return;
    const related = event.relatedTarget;
    if (related && activeFilterIconTooltipTarget.contains(related)) return;
    hideFilterIconTooltip();
  });
  document.addEventListener("pointerdown", () => {
    hideFilterIconTooltip();
  });
  document.addEventListener("scroll", () => {
    hideFilterIconTooltip();
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideFilterIconTooltip();
  });
}

function hideTransientOverlays() {
  hideMapTooltip();
  hideConceptTooltip();
  hideFilterIconTooltip();
}

function updatePageChrome() {
  const manifest = getSiteManifest();
  const label = state.view === "culture" && state.detailKind === "cultureIncorporation"
    ? t("board.culture.incorporation.title", "整合时间计算器")
    : (state.view === "region" && state.detailKind === "stateStatistics"
      ? t("board.stateStatistics.title", "地域资源与人口统计")
      : (state.view === "building" && state.detailKind === "outputCalculator"
        ? t("nav.outputCalculator", "产值计算器")
        : (state.view === "building" && state.detailKind === "industryPlanner"
          ? t("nav.industryPlanner", "产业链规划器")
        : (state.view === "law" && state.lawTab === "amendments"
          ? t("board.law.tab.amendments", "修正案")
          : (state.view === "character" && state.characterTab === "traits"
            ? t("nav.characterTraits", "人物特质")
            : (state.view === "goods" && state.goodsPanel === "prestige"
              ? t("nav.prestigeGoods", "名贵商品")
              : (state.view === "goods" && state.goodsPanel === "needs"
                ? (state.needsTable === "wealth" ? t("nav.wealthNeedsTable", "财富等级需求表") : t("nav.populationNeeds", "人群需求"))
                : viewLabel(state.view))))))));
  const displaySiteTitle = siteDisplayTitle(localeRuntime.current);
  const title = t("template.documentTitle", { board: label, site: displaySiteTitle });
  setOptionalText(els.pageTitle, title);
  document.title = title;
  const achievementAvailable = achievementBoardAvailable();
  const eventAvailable = eventBoardAvailable();
  const buildingAvailable = economyBoardAvailable("building");
  const goodsAvailable = economyBoardAvailable("goods");
  const militaryAvailable = typeof militaryBoardAvailable === "function" ? militaryBoardAvailable() : false;
  document.querySelectorAll('[data-nav-view="achievement"]').forEach((button) => { button.hidden = !achievementAvailable; });
  document.querySelector('#viewSelect option[value="achievement"]')?.toggleAttribute("hidden", !achievementAvailable);
  document.querySelectorAll('[data-nav-view="event"]').forEach((button) => { button.hidden = !eventAvailable; });
  document.querySelector('#viewSelect option[value="event"]')?.toggleAttribute("hidden", !eventAvailable);
  const partyAvailable = typeof partyBoardAvailable === "function" ? partyBoardAvailable() : false;
  document.querySelectorAll('[data-nav-view="party"]').forEach((button) => { button.hidden = !partyAvailable; });
  document.querySelectorAll('[data-nav-view="news"]').forEach((button) => { button.hidden = !manifest.modules.showNews; });
  if (typeof updateNewsButton === "function") updateNewsButton();
  document.querySelector('#viewSelect option[value="party"]')?.toggleAttribute("hidden", !partyAvailable);
  document.querySelectorAll('[data-nav-view="journal"]').forEach((button) => { button.hidden = !journalBoardAvailable(); });
  document.querySelectorAll('[data-nav-view="decision"]').forEach((button) => { button.hidden = !decisionBoardAvailable(); });
  document.querySelector('#viewSelect option[value="journal"]')?.toggleAttribute("hidden", !journalBoardAvailable());
  document.querySelector('#viewSelect option[value="decision"]')?.toggleAttribute("hidden", !decisionBoardAvailable());
  document.querySelectorAll('[data-nav-view="building"]').forEach((button) => { button.hidden = !buildingAvailable; });
  document.querySelectorAll('[data-nav-view="goods"]').forEach((button) => { button.hidden = !goodsAvailable; });
  document.querySelectorAll('[data-nav-view="military"], [data-nav-parent-view="military"]').forEach((button) => { button.hidden = !militaryAvailable; });
  document.querySelector('#viewSelect option[value="building"]')?.toggleAttribute("hidden", !buildingAvailable);
  document.querySelector('#viewSelect option[value="goods"]')?.toggleAttribute("hidden", !goodsAvailable);
  document.querySelector('#viewSelect option[value="military"]')?.toggleAttribute("hidden", !militaryAvailable);
  const characterAvailable = typeof characterBoardAvailable === "function" ? characterBoardAvailable() : false;
  document.querySelectorAll('[data-nav-view="character"]').forEach((button) => { button.hidden = !characterAvailable; });
  document.querySelector('#viewSelect option[value="character"]')?.toggleAttribute("hidden", !characterAvailable);
  const popAvailable = typeof popBoardAvailable === "function" ? popBoardAvailable() : false;
  document.querySelectorAll('[data-nav-view="pop"], [data-nav-parent-view="pop"]').forEach((button) => { button.hidden = !popAvailable; });
  document.querySelector('#viewSelect option[value="pop"]')?.toggleAttribute("hidden", !popAvailable);
  const companyToolsAvailable = typeof companyToolsFeatureAvailable === "function"
    ? companyToolsFeatureAvailable()
    : Boolean(standaloneSiteConfig || companies.length > 0 || dataIndex?.chunks?.company);
  document.querySelectorAll(".topbar-nav [data-nav-tool]").forEach((button) => {
    const route = button.dataset.navTool;
    button.hidden = (route.startsWith("/company/") && !companyToolsAvailable)
      || (route.startsWith("/building/") && !buildingAvailable);
    button.disabled = !siteRouteAvailable(route.split("/")[1]);
    button.setAttribute("aria-disabled", String(button.disabled));
  });
  document.querySelectorAll(".topbar-nav [data-nav-route]").forEach((button) => {
    const parentView = button.dataset.navParentView || button.dataset.navRoute.replace(/^\/+/, "").split("/")[0];
    const parentButton = document.querySelector(`.topbar-nav [data-nav-view="${CSS.escape(parentView)}"]`);
    const parentHidden = parentView === "military" ? !militaryAvailable : Boolean(parentButton?.hidden);
    button.hidden = resourcesOnlySite ? false : parentHidden;
    button.disabled = !siteViewAvailable(parentView);
    button.setAttribute("aria-disabled", String(button.disabled));
  });
  document.querySelectorAll(".topbar-nav-group").forEach((group) => {
    group.hidden = [...group.querySelectorAll("[data-nav-view], [data-nav-tool], [data-nav-route]")].every((button) => button.hidden);
  });
  if (resourcesOnlySite) {
    document.querySelectorAll("[data-nav-view]").forEach((button) => {
      button.hidden = false;
      button.disabled = !siteViewAvailable(button.dataset.navView);
      button.setAttribute("aria-disabled", String(button.disabled));
    });
    document.querySelectorAll("[data-nav-route]").forEach((button) => {
      const parentView = button.dataset.navParentView || button.dataset.navRoute.replace(/^\/+/, "").split("/")[0];
      button.hidden = false;
      button.disabled = !siteViewAvailable(parentView);
      button.setAttribute("aria-disabled", String(button.disabled));
    });
    document.querySelectorAll("#viewSelect option").forEach((option) => {
      option.hidden = false;
      option.disabled = !siteViewAvailable(option.value);
    });
    document.querySelectorAll(".topbar-nav-group").forEach((group) => { group.hidden = false; });
  }
  // Keep unavailable indexed modules visible, with the same reason as direct routes.
  document.querySelectorAll('[data-nav-view="culture"], [data-nav-view="religion"], [data-nav-parent-view="culture"], [data-nav-tool^="/culture/"], #viewSelect option[value="culture"], #viewSelect option[value="religion"]').forEach((control) => {
    const view = control.dataset.navView || control.dataset.navParentView || control.dataset.navTool?.split("/")[1] || control.value;
    control.disabled = !siteViewAvailable(view);
    control.setAttribute("aria-disabled", String(control.disabled));
    const message = siteDatasetUnavailableMessage(view);
    if (message) control.title = message;
    else control.removeAttribute("title");
  });
  if (els.viewSelect) {
    els.viewSelect.value = state.view;
  }
}

function cycleResultsPanelMode() {
  const order = ["side", "collapsed"];
  const index = order.indexOf(state.resultsPanelMode);
  state.resultsPanelMode = order[(index + 1) % order.length];
  updateResultsPanelMode();
  if (state.resultsPanelMode === "collapsed") hideConceptTooltip();
  if (mapRuntime.ready) paintMapCanvas();
}

function updateResultsPanelMode() {
  const mode = state.resultsPanelMode || "side";
  document.body.dataset.resultsPanel = mode;
  document.body.classList.toggle("results-collapsed", mode === "collapsed");
  updatePanelToggleState();
  updateBackToTopButton();
}

function updatePanelToggleState() {
  if (els.leftPanelToggle) {
    const collapsed = document.body.classList.contains("filters-collapsed");
    els.leftPanelToggle.setAttribute("aria-pressed", String(collapsed));
    const label = t(collapsed ? "ui.expandFilters" : "ui.collapseFilters");
    els.leftPanelToggle.setAttribute("aria-label", label);
    els.leftPanelToggle.title = label;
  }
  if (els.bottomPanelToggle) {
    const collapsed = (state.resultsPanelMode || "side") === "collapsed";
    els.bottomPanelToggle.setAttribute("aria-pressed", String(collapsed));
    const label = t(collapsed ? "ui.expandList" : "ui.collapseList");
    els.bottomPanelToggle.setAttribute("aria-label", label);
    els.bottomPanelToggle.title = label;
  }
}

function toolPanelTitle() {
  if (state.view === "culture" && state.detailKind === "cultureIncorporation") return t("board.culture.incorporation.title", "整合时长计算器");
  if (state.view === "region" && state.detailKind === "stateStatistics") return t("board.stateStatistics.title", "地域资源与人口统计");
  if (state.view === "company" && state.detailKind === "companySolver") return t("board.company.solverTitle", "公司产业求解器");
  if (state.view === "company" && state.detailKind === "companyComposer") return t("board.company.composer.entry", "公司建筑组合器");
  if (state.view === "building" && state.detailKind === "outputCalculator") return t("nav.outputCalculator", "产值计算器");
  if (state.view === "building" && state.detailKind === "industryPlanner") return t("nav.industryPlanner", "产业链规划器");
  return t("ui.filters", "筛选");
}

function syncBoardOwnedToolPanels() {
  const cultureCalculator = state.view === "culture" && state.detailKind === "cultureIncorporation";
  if (els.cultureIncorporationEntry) els.cultureIncorporationEntry.hidden = true;
  if (els.cultureIncorporationPanel) {
    els.cultureIncorporationPanel.hidden = !cultureCalculator;
    els.cultureIncorporationPanel.style.display = cultureCalculator ? "" : "none";
    if (!cultureCalculator) els.cultureIncorporationPanel.replaceChildren();
  }
  const stateStatistics = state.view === "region" && state.detailKind === "stateStatistics";
  if (els.stateStatisticsEntry) els.stateStatisticsEntry.hidden = true;
  if (els.stateStatisticsPanel) {
    els.stateStatisticsPanel.hidden = !stateStatistics;
    els.stateStatisticsPanel.style.display = stateStatistics ? "" : "none";
    if (!stateStatistics) els.stateStatisticsPanel.replaceChildren();
  }

  const companyBoard = state.view === "company";
  const companySolverActive = companyBoard && state.detailKind === "companySolver";
  if (els.companySolverFilterPanel) {
    els.companySolverFilterPanel.hidden = !companySolverActive;
    els.companySolverFilterPanel.style.display = companySolverActive ? "" : "none";
    if (!companySolverActive) els.companySolverFilterPanel.replaceChildren();
  }
  if (els.companyToolbar) els.companyToolbar.hidden = true;
  for (const entry of [els.companySolverEntry, els.companyComposerEntry]) {
    if (!entry) continue;
    entry.hidden = true;
    entry.innerHTML = "";
  }
  if (els.companySolverDetailPane) {
    els.companySolverDetailPane.hidden = !companySolverActive;
    if (!companyBoard) els.companySolverDetailPane.innerHTML = "";
  }
}

let lastDetailScrollIdentity = "";

function activeDetailScrollIdentity() {
  if (state.view === "law") {
    if (state.lawTab === "amendments") {
      const key = state.selectedLawAmendment || (window.matchMedia("(min-width: 700px)").matches ? els.countryList?.querySelector("[data-law-amendment-item]")?.dataset.lawAmendmentItem || "" : "");
      return key ? `lawAmendment:${key}` : "";
    }
    const key = state.selectedLaw || (window.matchMedia("(min-width: 700px)").matches ? els.countryList?.querySelector("[data-law]")?.dataset.law || "" : "");
    return key ? `law:${key}` : "";
  }
  if (!isDetailPageRoute()) return "";
  if (state.detailKind === "ideology" && state.selectedIdeology) return `ideology:${state.selectedIdeology}`;
  if (state.detailKind === "law" && state.selectedLaw) return `law:${state.selectedLaw}`;
  if (state.detailKind === "lawAmendment" && state.selectedLawAmendment) return `lawAmendment:${state.selectedLawAmendment}`;
  if (state.detailKind === "company" && state.selectedCompany) return `company:${state.selectedCompany}`;
  if (state.detailKind === "culture" && state.selectedCulture) return `culture:${state.selectedCulture}`;
  if (state.detailKind === "stateRegion" && state.selectedStateRegion) return `stateRegion:${state.selectedStateRegion}`;
  if (state.detailKind === "strategicRegion" && state.selectedStrategicRegion) return `strategicRegion:${state.selectedStrategicRegion}`;
  if (state.detailKind === "geographicRegion" && state.selectedGeographicRegion) return `geographicRegion:${state.selectedGeographicRegion}`;
  if (state.detailKind === "country" && state.selectedTag) return `country:${state.selectedTag}`;
  return `${state.detailKind || state.view}:${detailRouteKey()}`;
}

function render() {
  hideTransientOverlays();
  document.body.dataset.view = state.view;
  document.body.dataset.pageMode = isMapView(state.view) ? "map" : isContentView(state.view) ? "content" : "special";
  document.body.dataset.detailOpen = String(isDetailPageRoute());
  document.body.dataset.mapFullscreen = String(state.mapFullscreen);
  document.body.dataset.companySolver = String(state.detailKind === "companySolver");
  document.body.dataset.companyComposer = String(state.detailKind === "companyComposer");
  document.body.dataset.outputCalculator = String(state.view === "building" && state.detailKind === "outputCalculator");
  document.body.dataset.industryPlanner = String(state.view === "building" && state.detailKind === "industryPlanner");
  document.body.dataset.companyFiltersCollapsed = String(Boolean(state.companyFiltersCollapsed));
  document.body.dataset.characterFiltersCollapsed = String(Boolean(state.characterFiltersCollapsed));
  const isCompanyListBoard = state.view === "company" && !["companySolver", "companyComposer"].includes(state.detailKind);
  const isCharacterListBoard = state.view === "character" && (state.characterTab || "characters") === "characters" && !isDetailPageRoute();
  const isNamePoolListBoard = state.view === "character" && state.characterTab === "name-pools" && !isDetailPageRoute();
  if (els.sortSelect) els.sortSelect.hidden = state.view === "company" || state.view === "law";
  if (els.companyViewModeSwitch) els.companyViewModeSwitch.hidden = !isCompanyListBoard;
  if (els.characterViewModeSwitch) {
    els.characterViewModeSwitch.hidden = !isCharacterListBoard;
    els.characterViewModeSwitch.querySelector('[data-character-view-mode="list"]')?.setAttribute("aria-pressed", String(state.characterViewMode !== "gallery"));
    els.characterViewModeSwitch.querySelector('[data-character-view-mode="gallery"]')?.setAttribute("aria-pressed", String(state.characterViewMode === "gallery"));
  }
  if (els.namePoolResultSearch) {
    els.namePoolResultSearch.hidden = !isNamePoolListBoard;
    if (els.namePoolSearchInput && els.namePoolSearchInput !== document.activeElement && els.namePoolSearchInput.value !== (state.namePoolSearch || "")) {
      els.namePoolSearchInput.value = state.namePoolSearch || "";
    }
    if (els.namePoolSearchInput) {
      els.namePoolSearchInput.placeholder = t("board.namePool.searchPlaceholder", "文化名、Key 或任意人名（中/英/原文字）");
    }
    if (els.namePoolClearSearch) {
      els.namePoolClearSearch.hidden = !state.namePoolSearch;
    }
  }
  if (els.companyFilterCollapseButton) {
    const isCollapsed = Boolean(state.companyFiltersCollapsed);
    els.companyFilterCollapseButton.setAttribute("aria-expanded", String(!isCollapsed));
    els.companyFilterCollapseButton.textContent = isCollapsed
      ? translateMessage("board.company.expandFilters", localeRuntime.current === "en" ? "Expand filters" : "展开筛选")
      : translateMessage("board.company.collapseFilters", localeRuntime.current === "en" ? "Collapse filters" : "收起筛选");
  }
  document.body.dataset.countryMobileMap = String(state.countryMobileMapOpen);
  document.body.dataset.countryMobileFilters = String(state.countryMobileFiltersOpen);
  document.body.dataset.countryMobileDetail = String(state.view === "country" && isDetailPageRoute() ? "open" : "closed");
  document.body.dataset.cultureMobileMap = String(state.cultureMobileMapOpen);
  document.body.dataset.cultureMobileFilters = String(state.cultureMobileFiltersOpen);
  document.body.dataset.cultureMobileDetail = String(state.view === "culture" && isDetailPageRoute() && state.detailKind !== "cultureIncorporation" ? "open" : "closed");
  document.body.dataset.cultureIncorporation = String(state.view === "culture" && state.detailKind === "cultureIncorporation");
  document.body.dataset.stateStatistics = String(state.view === "region" && state.detailKind === "stateStatistics");
  if (els.homeWelcome) els.homeWelcome.hidden = state.view !== "home";
  document.body.classList.toggle("detail-page", isDetailPageRoute() && state.detailKind !== "cultureIncorporation");
  document.body.classList.toggle("global-search-active", Boolean(state.globalSearch));
  updatePageChrome();
  syncMapFullscreenControls();
  if (els.filterPanelTitle) {
    const title = toolPanelTitle();
    els.filterPanelTitle.textContent = title;
    els.filterPanelTitle.closest(".filters")?.setAttribute("aria-label", title);
  }
  syncInfoDialogVisibility();
  updateResultsPanelMode();
  els.countryViewButton?.setAttribute("aria-pressed", String(state.view === "country"));
  els.cultureViewButton?.setAttribute("aria-pressed", String(state.view === "culture"));
  els.regionViewButton?.setAttribute("aria-pressed", String(state.view === "region"));
  els.companyViewButton?.setAttribute("aria-pressed", String(state.view === "company"));
  els.ideologyViewButton?.setAttribute("aria-pressed", String(state.view === "ideology"));
  els.lawViewButton?.setAttribute("aria-pressed", String(state.view === "law"));
  const activeSubroute = activeTopbarSubroute();
  document.querySelectorAll("[data-nav-view]").forEach((button) => {
    button.setAttribute("aria-current", String(button.dataset.navView === state.view && !activeSubroute));
  });
  document.querySelectorAll("[data-nav-route]").forEach((button) => {
    button.setAttribute("aria-current", String(Boolean(activeSubroute) && button.dataset.navRoute === activeSubroute));
  });
  document.body.dataset.lawSubtab = state.view === "law" ? (state.lawTab || "laws") : "";
  document.body.dataset.characterSubtab = state.view === "character" ? (state.characterTab || "characters") : "";
  if (els.lawBoardSubnav) els.lawBoardSubnav.hidden = state.view !== "law";
  if (els.characterSubbar) els.characterSubbar.hidden = state.view !== "character";
  if (els.boardSubnav) {
    if (["company", "culture", "region", "technology", "building"].includes(state.view) && typeof renderBoardSubnav === "function") {
      renderBoardSubnav();
    } else {
      els.boardSubnav.hidden = true;
      els.boardSubnav.innerHTML = "";
    }
  }
  if (typeof syncChromeHeight === "function") syncChromeHeight();
  syncTopbarNavigationGroups();
  setTokenPressed(els.filteredCountryMapToggle, state.dimUnfilteredCountries);
  els.strategicRegionFilterTitle.textContent = state.view === "culture"
    ? t("filter.homelandStrategicRegions")
    : state.view === "company"
      ? t("filter.relatedStrategicRegions")
      : t("filter.strategicRegions");
  els.resourceFilterTitle.textContent = state.view === "company" ? t("filter.relatedBuildings") : t("filter.resources");
  els.searchInput.placeholder = searchPlaceholder();
  if (els.eventSearchInput && state.view === "event" && els.eventSearchInput.value !== state.search) els.eventSearchInput.value = state.search;
  if (els.eventFilters) els.eventFilters.hidden = state.view !== "event";
  if (els.journalFilters) els.journalFilters.hidden = state.view !== "journal";
  if (els.decisionFilters) els.decisionFilters.hidden = state.view !== "decision";
  if (els.characterFilters) els.characterFilters.hidden = state.view !== "character" || state.characterTab === "name-pools";
  syncChromeHeight();
  renderSortOptions();
  if (!getSiteManifest().modules.skipNonCharacterFilters) {
    renderStrategicRegionFilterOptions();
    renderGeographicRegionFilterOptions();
    renderResourceFilterOptions();
    renderStateTraitFilterOptions();
    renderCompanyFilterOptions();
    renderIdeologyFilterOptions();
    renderLawFilterOptions();
    renderEventFilterOptions();
  }
  syncVictorianCenturyChangeFilter();
  syncFilterSectionOpenStates();
  renderMapControls();

  if (state.view === "home") {
    renderHomeBoard();
  } else if (state.view === "news") {
    renderNewsBoard();
  } else if (state.view === "changelog") {
    renderChangelogBoard();
  } else if (state.view === "culture") {
    renderCultureBoard();
  } else if (state.view === "region") {
    renderRegionBoard();
  } else if (state.view === "company") {
    renderCompanyBoard();
  } else if (state.view === "ideology") {
    renderIdeologyBoard();
  } else if (state.view === "religion") {
    renderReligionBoard();
  } else if (state.view === "interest-group") {
    renderInterestGroupBoard();
  } else if (state.view === "party") {
    renderPartyBoard();
  } else if (state.view === "law") {
    renderLawBoard();
  } else if (state.view === "technology") {
    if (state.technologyMode === "home") renderTechnologyHome();
    else if (state.technologyMode === "list") renderTechnologyList(state.technologyCategory);
    else renderTechnologyBoard(state.technologyCategory);
  } else if (state.view === "achievement") {
    renderAchievementBoard();
  } else if (state.view === "event") {
    renderEventBoard();
  } else if (state.view === "journal") {
    renderJournalBoard();
  } else if (state.view === "decision") {
    renderDecisionBoard();
  } else if (state.view === "building") {
    renderBuildingBoard();
  } else if (state.view === "goods") {
    renderGoodsBoard();
  } else if (state.view === "pop") {
    if (typeof renderPopBoard === "function") renderPopBoard();
  } else if (state.view === "military") {
    if (typeof renderMilitaryBoard === "function") renderMilitaryBoard();
  } else if (state.view === "character") {
    if (typeof renderCharacterBoard === "function") renderCharacterBoard();
  } else {
    renderCountryBoard();
  }
  syncBoardOwnedToolPanels();
  if (state.view === "region" && state.detailKind === "stateStatistics") renderStateStatisticsCalculator();
  const boardManagesDetail = state.view === "home" || state.view === "interest-group" || state.view === "party" || state.view === "religion" || state.view === "technology" || state.view === "achievement" || state.view === "event" || state.view === "journal" || state.view === "decision" || state.view === "building" || state.view === "goods" || state.view === "pop" || state.view === "military" || state.view === "character" || state.view === "news";
  if (!boardManagesDetail && state.view !== "changelog" && isDetailPageRoute()) {
    renderDetailForState();
  } else if (state.view === "law" && state.lawTab === "amendments" && window.matchMedia("(min-width: 700px)").matches) {
    const previewKey = state.selectedLawAmendment || els.countryList.querySelector("[data-law-amendment-item]")?.dataset.lawAmendmentItem || "";
    if (previewKey && amendmentByKey.has(previewKey)) renderLawAmendmentDetail(amendmentByKey.get(previewKey));
    else els.detail.innerHTML = `<p class="empty">${escapeHtml(t("board.law.amendments.empty", "没有匹配的修正案。"))}</p>`;
  } else if (state.view === "law" && state.lawTab !== "amendments" && window.matchMedia("(min-width: 700px)").matches) {
    const previewKey = state.selectedLaw || els.countryList.querySelector("[data-law]")?.dataset.law || "";
    if (previewKey && lawByKey.has(previewKey)) renderLawDetail(lawByKey.get(previewKey));
    else els.detail.innerHTML = `<p class="empty">${escapeHtml(t("board.law.empty", "没有匹配结果。"))}</p>`;
  } else if (!boardManagesDetail && state.detailKind !== "companyComposer") {
    els.detail.innerHTML = "";
  }
  const nextDetailScrollIdentity = activeDetailScrollIdentity();
  if (nextDetailScrollIdentity !== lastDetailScrollIdentity) {
    lastDetailScrollIdentity = nextDetailScrollIdentity;
    if (nextDetailScrollIdentity && !(state.detailKind === "law" && state.selectedLawAmendment) && els.detail) {
      els.detail.scrollTop = 0;
    }
  }
  if (getSiteManifest().entities.fallbackMode === "disable") document.querySelectorAll('a[href^="#/"]').forEach((link) => {
    const blocked = !siteRouteAvailable(link.hash.replace(/^#\/?/, "").split(/[/?]/)[0]);
    if (blocked) {
      link.setAttribute("aria-disabled", "true");
      link.tabIndex = -1;
    }
  });
}

function isDetailPageRoute() {
  return Boolean(detailRouteKey());
}

function detailRouteKey() {
  const { parts } = routeHashParts();
  const [route, key] = parts;
  if (!route || !key) return "";
  if (route === "law" && key === "amendments") return parts[2] ? decodeURIComponent(parts[2]) : "";
  if (route === "goods" && key === "needs") return "";
  if (route === "goods" && key === "prestige") return parts[2] ? decodeURIComponent(parts[2]) : "";
  if (route === "culture" && key === "incorporation") return "";
  if (route === "company" && ["solver", "composer"].includes(key)) return "";
  if (route === "building" && ["planner", "output"].includes(key)) return "";
  if (route === "technology") return technologyByKey.has(decodeURIComponent(key)) ? decodeURIComponent(key) : "";
  if (route === "achievement") return achievementByKey.has(decodeURIComponent(key)) ? decodeURIComponent(key) : "";
  if (route === "event") {
    const decoded = decodeURIComponent(key);
    const pending = typeof isDataChunkPending === "function" && isDataChunkPending(standaloneSiteConfig ? "content" : "event");
    return (eventByKey.has(decoded) || pending) ? decoded : "";
  }
  if (route === "journal") {
    const decoded = decodeURIComponent(key);
    const pending = typeof isDataChunkPending === "function" && isDataChunkPending("content");
    return (journalByKey.has(decoded) || pending) ? decoded : "";
  }
  if (route === "decision") {
    const decoded = decodeURIComponent(key);
    const pending = typeof isDataChunkPending === "function" && isDataChunkPending("content");
    return (decisionByKey.has(decoded) || pending) ? decoded : "";
  }
  if (route === "character") {
    if (key === "traits") return parts[2] ? decodeURIComponent(parts[2]) : "";
    if (key === "name-pools") return parts[2] ? decodeURIComponent(parts[2]) : "";
    return decodeURIComponent(key);
  }
  if (route === "military") {
    const candidate = parts[3] ? decodeURIComponent(parts[3]) : "";
    if (!candidate) return "";
    if (key === "army" && parts[2] === "units" && combatUnitByKey.has(candidate)) return candidate;
    if (key === "army" && parts[2] === "mobilization" && mobilizationOptionByKey.has(candidate)) return candidate;
    if (key === "navy" && parts[2] === "ships" && shipTypeByKey.has(candidate)) return candidate;
    return "";
  }
  return ["country", "culture", "state-region", "strategic-region", "geographic-region", "company", "ideology", "religion", "law", "achievement", "event", "journal", "decision", "building", "goods"].includes(route) ? key : "";
}

function syncFilterSectionOpenStates() {
  const hasPressedToken = (container) => Boolean(container?.querySelector('[data-filter-token][aria-pressed="true"]'));
  const setSection = (selector, open) => {
    document.querySelectorAll(selector).forEach((section) => {
      if (open) section.open = true;
    });
  };

  if (!hasInitializedFilterSections) initializeDefaultFilterSectionOpenStates();
  // On wide company/region pages the section headers cannot be clicked (filters.css), so they must always be open,
  // even when the first page of the session was another board that closed them.
  if (window.innerWidth >= 761 && (state.view === "company" || state.view === "region")) {
    document.querySelectorAll(".filter-section").forEach((section) => {
      if (!section.classList.contains("geographic-region-filter")) section.open = true;
    });
  }
  setSection(".filter-section:has(#resourceFilters)", state.resourceFilters.size > 0 || state.includeIndustryCharter);
  setSection(".filter-section:has(#stateTraitFilters)", state.stateTraitFilters.size > 0);
  setSection(".filter-section:has(#countryTypeFilters)", state.view === "country" || state.types.size > 0 || state.flags.size > 0);
  setSection(".filter-section:has(#tierFilters)", state.view === "country" || state.tiers.size > 0);
  setSection(".filter-section:has(#strategicRegionFilters)", state.view === "country" || state.strategicRegions.size > 0 || (state.view === "company" && Boolean(state.companyCrossStrategicRegion)));
  setSection(".filter-section:has(#geographicRegionFilters)", state.view === "company" && Boolean(state.selectedGeographicRegion));
  setSection(".filter-section:has(#companyKindFilters)", state.companyKinds.size > 0);
  setSection(".filter-section:has(#companyCategoryFilters)", state.companyCategories?.size > 0);
  setSection(".filter-section:has(#companyRecentUpdateFilters)", state.companyRecentUpdateVersions.size > 0);
  setSection(".filter-section:has(#companyConditionFilters)", Boolean(state.companyRestrictionFilter) || Boolean(state.companyUnincorporatedOnly));
  setSection(".filter-section:has(#companyPrestigeFilters)", state.companyPrestigeGoods.size > 0);
  setSection(".filter-section:has(#companyDlcFilters)", state.companyDlcs.size > 0);
  setSection(".filter-section:has(#ideologyTypeFilters)", state.ideologyTypes.size > 0);
  setSection(".filter-section:has(#ideologyGroupFilters)", state.ideologyGroups.size > 0);
  setSection(".filter-section:has(#ideologyOccurrenceFilters)", state.ideologyOccurrences.size > 0);
  setSection(".filter-section:has(#ideologyLawGroupFilters)", state.ideologyLawGroups.size > 0);
  setSection(".filter-section:has(#lawAmendmentFeatureFilters)", (state.view === "law" && state.lawTab === "amendments") || state.lawAmendmentFeatures.size > 0);
  setSection(".filter-section:has(#lawGroupFilters)", state.view === "law" || state.lawGroups.size > 0);
  setSection(".filter-section:has(#victorianCenturyAddedFilter)", state.victorianCenturyChangeKinds.size > 0);
  setSection(".filter-section:has(#heritageGroupFilters)", state.heritageGroups.size > 0 || state.heritages.size > 0);
  setSection(".filter-section:has(#languageGroupFilters)", state.languageGroups.size > 0 || state.languages.size > 0);
  setSection(".filter-section:has(#traditionFilters)", Boolean(state.tradition));
  document.querySelectorAll(".filter-section").forEach((section) => {
    if (!section.open && hasPressedToken(section)) section.open = true;
  });
  hasInitializedFilterSections = true;
}

function syncVictorianCenturyChangeFilter() {
  if (!els.victorianCenturyChangeFilterSection || !els.victorianCenturyAddedFilter || !els.victorianCenturyAdjustedFilter) return;
  const available = Boolean(standaloneSiteConfig) || [
    countries,
    cultures,
    cultureTraits,
    stateRegions,
    companies,
    interestGroups,
    interestGroupTraits,
    ideologies,
    laws,
    technologies,
  ].some((items) => (items || []).some(hasVictorianCenturyChange));
  if (!available) state.victorianCenturyChangeKinds.clear();
  els.victorianCenturyChangeFilterSection.hidden = !available;
  setTokenPressed(els.victorianCenturyAddedFilter, state.victorianCenturyChangeKinds.has("added"));
  setTokenPressed(els.victorianCenturyAdjustedFilter, state.victorianCenturyChangeKinds.has("adjusted"));
}

function initializeDefaultFilterSectionOpenStates() {
  const isWide = window.innerWidth >= 761;
  if (isWide && (state.view === "company" || state.view === "region")) {
    document.querySelectorAll(".filter-section").forEach((section) => {
      if (!section.classList.contains("geographic-region-filter")) section.open = true;
    });
    return;
  }
  const defaultOpenFilterIds = new Set([
    "resourceFilters",
    "terrainMapViewButton",
    "companyKindFilters",
    "companyRecentUpdateFilters",
    "companyPrestigeFilters",
    "companyDlcFilters",
    "strategicRegionFilters",
    "victorianCenturyAddedFilter",
  ]);
  document.querySelectorAll(".filter-section").forEach((section) => {
    section.open = [...defaultOpenFilterIds].some((filterId) => section.querySelector(`#${filterId}`));
  });
}
