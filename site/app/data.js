let appBootReady = false;

const DATA_SCRIPT_CACHE_TOKEN = (() => {
  const src = document.currentScript?.src || document.querySelector('script[src*="app/data.js"]')?.getAttribute("src") || "";
  const match = /[?&]v=([^&#]+)/.exec(src);
  return match ? match[1] : "";
})();

function appendDataCacheToken(url) {
  const text = String(url || "");
  if (!text || !DATA_SCRIPT_CACHE_TOKEN || text.includes("?")) return text;
  return `${text}?v=${encodeURIComponent(DATA_SCRIPT_CACHE_TOKEN)}`;
}

function setOptionalText(node, text) {
  if (!node) return;
  node.replaceChildren(document.createTextNode(text));
}

async function init() {
  const manifest = getSiteManifest();
  for (const cls of manifest.bodyClasses || []) {
    document.body.classList.add(cls);
  }
  if (manifest.entities.fallbackMode === "disable") {
    document.addEventListener("click", (event) => {
      const link = event.target.closest('a[href^="#/"]');
      if (link && !siteRouteAvailable(link.hash.replace(/^#\/?/, "").split(/[/?]/)[0])) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
  } else if (manifest.entities.fallbackMode === "filter-character") {
    document.addEventListener("click", (event) => {
      const filterEl = event.target.closest("[data-filter-route]");
      const link = filterEl || event.target.closest('a[href^="#/"]');
      if (!link) return;
      let route = "";
      let arg = "";
      if (link.dataset?.filterRoute) {
        route = link.dataset.filterRoute;
        arg = link.dataset.filterKey || "";
      } else {
        const raw = (link.hash || link.getAttribute("href") || "").replace(/^#\/?/, "");
        const parts = raw.split("?")[0].split("/").filter(Boolean);
        route = parts[0] || "";
        arg = parts[1] ? decodeURIComponent(parts[1]) : "";
      }
      if (siteRouteAvailable(route)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!arg || !(manifest.entities.filterRoutes || []).includes(route)) return;
      const jumpFilterCharacter = (applyFn) => {
        state.characterTab = "characters";
        state.selectedCharacter = "";
        state.selectedCharacterTrait = "";
        state.characterPage = 1;
        state.characterSearch = "";
        state.characterAppearances.clear();
        state.characterRoles.clear();
        state.characterCountries.clear();
        state.characterRegions.clear();
        state.characterCultures.clear();
        state.characterReligions.clear();
        state.characterInterestGroups.clear();
        state.characterIdeologies.clear();
        state.characterDlcs.clear();
        state.characterEra = "";
        state.characterYearStart = "";
        state.characterYearEnd = "";
        state.characterOnlyValidDna = false;
        state.characterOnlyPortrait = false;
        state.characterChangeKinds.clear();
        applyFn();
        if (typeof hideConceptTooltip === "function") hideConceptTooltip();
        changeBoard("character", "character");
        pushHash(typeof characterListHash === "function" ? characterListHash() : "/character");
        render();
      };
      if (route === "country") {
        jumpFilterCharacter(() => { state.characterCountries = new Set([arg.toUpperCase()]); });
      } else if (route === "culture") {
        jumpFilterCharacter(() => { state.characterCultures = new Set([arg]); });
      } else if (route === "religion") {
        jumpFilterCharacter(() => { state.characterReligions = new Set([arg]); });
      } else if (route === "ideology") {
        jumpFilterCharacter(() => { state.characterIdeologies = new Set([arg]); });
      } else if (route === "interest-group") {
        jumpFilterCharacter(() => { state.characterInterestGroups = new Set([arg]); });
      }
    }, true);
  }
  document.addEventListener("click", (event) => {
    if (appBootReady) return;
    const button = event.target.closest("[data-nav-view], [data-nav-tool], [data-nav-route], [data-home-view], [data-home-tool-route]");
    if (!button || button.disabled) return;
    const toolRoute = button.dataset.navTool || button.dataset.navRoute || button.dataset.homeToolRoute || "";
    const view = button.dataset.navView || button.dataset.homeView || "";
    const targetSegment = toolRoute ? toolRoute.replace(/^\/+/, "").split("/")[0] : view;
    if (!targetSegment || !siteRouteAvailable(targetSegment)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const nextHashPath = toolRoute || `/${view}`;
    if (typeof navigateToRoute === "function") {
      navigateToRoute(nextHashPath, { replace: true });
    } else {
      const prefix = window.location.search || "";
      history.replaceState(null, "", `${prefix}#${nextHashPath}`);
      if (typeof syncLastNavigatedHref === "function") syncLastNavigatedHref();
    }
    document.body.classList.add("data-loading");
    const loadingFallback = typeof document !== "undefined" && document.documentElement?.lang && !document.documentElement.lang.startsWith("zh")
      ? "Loading data, please wait…"
      : "正在加载数据，请稍候…";
    document.body.dataset.loadingText = typeof t === "function" ? t("ui.loadingPill", loadingFallback) : loadingFallback;
  }, true);
  await initializeLocale();
  await loadCountryFlagData();
  initDisplaySettings();
  await loadInitialDataset();
  syncStaticUiText();
  syncViewLabels();
  initTheme();
  renderFilterOptions();
  bindEvents();
  globalThis.bindCharacterBoardEvents?.();
  els.homeGuideButton?.addEventListener("click", () => openInfoDialog("about"));
  try {
    let appliedRoute = typeof currentNonFullscreenHashPath === "function" ? currentNonFullscreenHashPath() : location.hash;
    await applyHash();
    for (let guard = 0; guard < 4; guard += 1) {
      const nextRoute = typeof currentNonFullscreenHashPath === "function" ? currentNonFullscreenHashPath() : location.hash;
      if (nextRoute === appliedRoute) break;
      appliedRoute = nextRoute;
      await applyHash();
    }
    if (typeof upgradeLegacyHashToHistory === "function") upgradeLegacyHashToHistory();
    render();
  } finally {
    appBootReady = true;
    document.documentElement.removeAttribute("data-initial-non-home");
    if (!dataChunkLoadPromise && visibleDataChunkWaiters === 0) document.body.classList.remove("data-loading");
  }
  if (resourcesOnlySite && typeof ensureMapLoaded === "function") {
    window.setTimeout(() => {
      if (!mapRuntime.ready && !mapRuntime.loading) ensureMapLoaded({ silent: true });
    }, 120);
  }
}

async function loadCountryFlagData() {
  countryFlagData = window.VIC3_COUNTRY_FLAGS || await loadScriptValue("assets/flags/country-flags.js", "VIC3_COUNTRY_FLAGS") || {};
}

async function loadInitialDataset() {
  if (standaloneSiteConfig) {
    await loadStandaloneDataset();
    return;
  }
  if (versionConfig) {
    const version = selectedVersionFromLocation() || versionConfig.default_version;
    await loadVersion(version || versionConfig.versions?.[0]?.version, { replaceUrl: false });
    return;
  }
  applyLoadedDataset(window.VIC3_DATA || {}, window.VIC3_MAP_DATA || null);
}

async function loadStandaloneDataset() {
  const manifest = getSiteManifest();
  const datasetLabel = siteDisplayTitle(localeRuntime.current);
  setOptionalText(els.metaLine, t("ui.loadingDataset", { dataset: datasetLabel }));
  const [nextDataIndex, nextMapData] = await Promise.all([
    loadScriptValue(appendDataCacheToken(manifest.data.dataIndex), "VIC3_DATA_INDEX"),
    manifest.data.mapData ? loadScriptValue(manifest.data.mapData, "VIC3_MAP_DATA") : Promise.resolve(null),
  ]);
  loadedDataVersion = "";
  mapRuntime.imageUrl = manifest.data.provinceMap || "";
  dataIndex = nextDataIndex || null;
  await loadSearchIndex();
  await activateInitialLocaleAfterDataIndex();
  loadedDataChunks.clear();
  applyLoadedDataset({ meta: dataIndex?.meta || {} }, nextMapData || null);
  const initialChunks = manifest.data.preloadAllChunks
    ? Object.keys(dataIndex?.chunks || {})
    : ["religion", ...dataChunksForCurrentRoute()];
  await ensureDataChunks(initialChunks);
}

function selectedVersionFromLocation() {
  const params = new URLSearchParams(window.location.search);
  return params.get("version") || "";
}

async function loadVersion(version, options = {}) {
  const entry = versionEntry(version) || versionEntry(versionConfig?.default_version) || versionConfig?.versions?.[0];
  if (!entry) {
    applyLoadedDataset(window.VIC3_DATA || {}, window.VIC3_MAP_DATA || null);
    return;
  }
  setOptionalText(els.metaLine, t("ui.loadingDataset", { dataset: entry.label || entry.version }));
  // 切版本前先等在途分片落地，避免旧版本分片在重置后写进新版本的 data。
  await waitForPendingDataChunkLoad();
  dataLoadGeneration += 1;
  const [nextDataIndex, nextMapData] = await Promise.all([
    loadScriptValue(entry.data_index, "VIC3_DATA_INDEX"),
    loadScriptValue(entry.map_data, "VIC3_MAP_DATA"),
  ]);
  loadedDataVersion = entry.version;
  mapRuntime.imageUrl = entry.province_map || "assets/map/provinces.png";
  countryFlagData = entry.country_flags
    ? await loadScriptValue(entry.country_flags, "VIC3_VERSION_COUNTRY_FLAGS")
    : (window.VIC3_COUNTRY_FLAGS || {});
  dataIndex = nextDataIndex || null;
  // 各版本语言分片相对路径相同（如 locale-companies.zh-Hans.js），必须连同已合并的数据译文一起清空，
  // 否则会命中旧版本译文，或在 mergeLocaleMessages 中因同 Key 文本不同而抛出 Conflicting 异常。
  resetDataLocaleCaches();
  await loadSearchIndex();
  await activateInitialLocaleAfterDataIndex();
  loadedDataChunks.clear();
  applyLoadedDataset({ meta: dataIndex?.meta || {} }, nextMapData || null);
  await ensureDataChunks(["religion", ...dataChunksForCurrentRoute()]);
  if (options.replaceUrl !== false) {
    if (typeof isHistoryRoutingEnabled === "function" && isHistoryRoutingEnabled() && typeof parseCurrentRoute === "function" && typeof buildAppUrl === "function") {
      const parsed = parseCurrentRoute();
      const baseRoute = parsed.parts.length ? `/${parsed.parts.map((part) => encodeURIComponent(part)).join("/")}` : "/home";
      const params = new URLSearchParams(parsed.query);
      params.delete("version");
      const qs = params.toString();
      const nextUrl = buildAppUrl(`${baseRoute}${qs ? `?${qs}` : ""}`, { preserveVersion: false });
      const url = new URL(nextUrl, location.origin);
      url.searchParams.set("version", entry.version);
      history.replaceState(null, "", `${url.pathname}${url.search}`);
    } else {
      const params = new URLSearchParams(window.location.search);
      params.set("version", entry.version);
      history.replaceState(null, "", `?${params.toString()}${window.location.hash}`);
    }
    if (typeof syncLastNavigatedHref === "function") syncLastNavigatedHref();
  }
}

async function waitForPendingDataChunkLoad() {
  while (dataChunkLoadPromise) {
    try {
      await dataChunkLoadPromise;
    } catch {
      // 在途加载失败不影响切换版本。
    }
  }
}

function resetDataLocaleCaches() {
  localeRuntime.loadedChunks.clear();
  for (const locale of Object.keys(localeRuntime.dataMessages)) delete localeRuntime.dataMessages[locale];
  if (typeof resetPopFallbackCache === "function") resetPopFallbackCache();
}

function dataChunksForView(view) {
  if (!siteViewAvailable(view)) return [];
  const manifest = getSiteManifest();
  if (manifest.data.preloadAllChunks && (view === "character" || view === "home")) {
    return Object.keys(dataIndex?.chunks || {});
  }
  const hasCharChunk = Boolean(dataIndex?.chunks?.character);
  const withChar = (list) => (hasCharChunk ? [...list, "character"] : list);
  if (resourcesOnlySite && view === "region") return ["region", "country", "culture", "company", "technology", "building"];
  if (view === "country") return withChar(["country", "culture", "region", "ideology", "law", "technology", "content", "party"]);
  if (view === "culture") return ["culture", "region", "country"];
  if (view === "region") return ["region", "country", "culture", "company", "technology"];
  if (view === "company") return withChar(["company", "region", "country", "culture", "technology", "building", "goods", "law"]);
  if (view === "ideology") return ["ideology", "law", "country", "technology"];
  if (view === "religion") return ["religion", "country", "ideology", "culture", "technology"];
  if (view === "interest-group") return ["ideology", "country", "culture", "region", "law", "event", "technology"];
  if (view === "party") return ["party", "country", "ideology", "law", "technology"];
  if (view === "law") return ["law", "ideology", "country", "technology"];
  if (view === "technology") return ["technology", "military", "building", "law", "company", "party"];
  if (view === "achievement") return ["achievement"];
  if (view === "event") return withChar(standaloneSiteConfig ? ["content", "country"] : ["event", "country"]);
  if (view === "journal" || view === "decision") return ["content"];
  if (view === "content") return ["content"]; // Compatibility routes load the shared data before redirecting.
  if (view === "building") return ["building", "goods", "technology"];
  if (view === "goods") return ["goods", "building", "company", "culture", "religion"];
  if (view === "pop") return ["pops", "law", "building", "ideology", "goods", "religion"];
  if (view === "military") return ["military", "technology", "goods"];
  if (view === "character") return dataIndex?.chunks?.character ? ["character", "country", "culture", "religion", "region", "ideology", "company", "technology", "law", "content"] : [];
  if (view === "name-pool") return ["name-pool", "culture"];
  return [];
}

function dataChunksForCurrentRoute() {
  const parts = typeof parseCurrentRoute === "function"
    ? parseCurrentRoute().parts
    : location.hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean);
  if (!siteRouteAvailable(parts[0] || "")) return [];
  const chunkKeys = dataChunksForView(routeView());
  if (parts[0] === "company" && ["solver", "composer"].includes(parts[1])) chunkKeys.push("building", "goods");
  if (parts[0] === "building" && ["planner", "output"].includes(parts[1])) chunkKeys.push("building", "goods", "technology", "region", "country", "company");
  if (parts[0] === "technology" && parts[1] === "sericulture") chunkKeys.push("country");
  if (parts[0] === "region" && parts[1] === "resource") chunkKeys.push("building");
  if (parts[0] === "region" && parts[1] === "statistics") {
    chunkKeys.push("building");
    if (siteViewAvailable("country")) chunkKeys.push("country");
  }
  if (parts[0] === "goods" && parts[1] === "needs") chunkKeys.push("needs");
  if (parts[0] === "pop" && parts[1] === "needs") chunkKeys.push("needs");
  if (parts[0] === "goods" && parts[1] === "prestige" && dataIndex?.chunks?.military) chunkKeys.push("military");
  if (parts[0] === "law" && parts[1] === "amendments") chunkKeys.push("culture");
  if (((parts[0] === "character" && parts[1] === "name-pools") || parts[0] === "name-pool") && dataIndex?.chunks?.["name-pool"]) {
    chunkKeys.push("name-pool", "culture");
  }
  return [...new Set(chunkKeys)];
}

async function ensureDataChunksForRoute() {
  const chunkKeys = dataChunksForCurrentRoute();
  const needsRoute = chunkKeys.includes("needs");
  try {
    await ensureDataChunks(chunkKeys);
    if (needsRoute) state.needsLoadError = "";
  } catch (error) {
    if (!needsRoute) throw error;
    state.needsLoadError = error instanceof Error ? error.message : String(error);
  }
}

function routeView() {
  const parts = typeof parseCurrentRoute === "function"
    ? parseCurrentRoute().parts
    : location.hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean);
  const segment = parts[0] || "";
  if (!siteRouteAvailable(segment)) return "home";
  if (charactersOnlySite) return segment === "character" ? "character" : "home";
  if (["country", "culture", "region", "company", "ideology", "religion", "interest-group", "party", "law", "technology", "achievement", "event", "journal", "decision", "content", "building", "goods", "military", "pop", "character", "name-pool"].includes(segment)) return segment;
  if (segment === "qualifications") return "pop";
  if (["news", "changelog"].includes(segment)) return segment;
  if (["state-region", "strategic-region", "geographic-region"].includes(segment)) return "region";
  return "home";
}

function isDataChunkPending(key) {
  return Boolean(dataIndex?.chunks?.[key] && !loadedDataChunks.has(key));
}

let dataChunkPreserveStateWaiters = 0;
// 每次切换数据集版本自增；在途加载发现代次变化后不再写入新数据集。
let dataLoadGeneration = 0;
let visibleDataChunkWaiters = 0;

async function ensureDataChunks(chunkKeys, options = {}) {
  if (!dataIndex?.chunks) return;
  const wantPreserve = Boolean(options?.preserveState);
  const wantVisible = !options?.silent;
  if (wantPreserve) dataChunkPreserveStateWaiters += 1;
  if (wantVisible) {
    visibleDataChunkWaiters += 1;
    document.body.classList.add("data-loading");
    document.body.dataset.loadingText = t("ui.loadingPill");
  }
  try {
    while (dataChunkLoadPromise) {
      try {
        await dataChunkLoadPromise;
      } catch {
        // Previous chunk load failure must not block subsequent navigation loads.
      }
    }
    const pending = chunkKeys.filter((key) => dataIndex.chunks[key] && !loadedDataChunks.has(key));
    if (!pending.length) {
      const loadedLocales = await ensureCurrentLocaleChunks(chunkKeys);
      if (loadedLocales && typeof renderFilterOptions === "function") renderFilterOptions();
      return;
    }
    const completedChunks = [];
    const generation = dataLoadGeneration;
    dataChunkLoadPromise = (async () => {
      let appliedAny = false;
      try {
        for (const key of pending) {
          const entry = dataIndex.chunks[key];
          // 先把同一分片的多个文件暂存起来，全部成功后再一次性提交；
          // 中途失败重试时不会把已拼接过的 countries 再拼一遍。
          const staged = {};
          for (const file of entry?.files || []) {
            const chunk = await loadScriptValue(appendDataCacheToken(dataChunkPath(file)), "VIC3_DATA_CHUNK");
            for (const [field, value] of Object.entries(chunk || {})) {
              staged[field] = field === "countries" ? [...(staged[field] || []), ...(value || [])] : value;
            }
          }
          if (generation !== dataLoadGeneration) return;
          for (const [field, value] of Object.entries(staged)) {
            data[field] = field === "countries" ? [...(data[field] || []), ...(value || [])] : value;
          }
          loadedDataChunks.add(key);
          completedChunks.push(key);
          appliedAny = true;
        }
        await ensureCurrentLocaleChunks(chunkKeys);
      } finally {
        if (appliedAny) {
          // Commit loaded chunks before the shared promise resolves so any concurrent waiter sees consistent state.
          applyLoadedDataset(data, mapData, {
            preserveState: true,
          });
          if (typeof renderFilterOptions === "function") renderFilterOptions();
        }
      }
    })();
    try {
      await dataChunkLoadPromise;
    } finally {
      dataChunkLoadPromise = null;
      if (visibleDataChunkWaiters === 0) document.body.classList.remove("data-loading");
      const shouldRetryCharacterRender = completedChunks.includes("character") && appBootReady && state.view === "character";
      const shouldRetryNamePoolRender = completedChunks.includes("name-pool")
        && appBootReady
        && ((state.view === "character" && state.characterTab === "name-pools") || state.view === "name-pool");
      if ((shouldRetryCharacterRender || shouldRetryNamePoolRender) && typeof render === "function") {
        queueMicrotask(() => {
          if (state.view === "character" || state.view === "name-pool") {
            render();
          }
        });
      }
    }
  } finally {
    if (wantPreserve) dataChunkPreserveStateWaiters -= 1;
    if (wantVisible) {
      visibleDataChunkWaiters = Math.max(0, visibleDataChunkWaiters - 1);
      if (visibleDataChunkWaiters === 0) {
        document.body.classList.remove("data-loading");
      }
    }
  }
}

function dataChunkPath(file) {
  if (!standaloneSiteConfig) return `versions/${loadedDataVersion}/${file}`;
  const dataRoot = String(standaloneSiteConfig.dataRoot || ".").replace(/\\/g, "/").replace(/\/+$/, "");
  return !dataRoot || dataRoot === "." ? file : `${dataRoot}/${file}`;
}

function localeChunkPath(file) {
  return dataChunkPath(file);
}

async function loadSearchIndex() {
  const entry = dataIndex?.locales?.search_index;
  if (!entry?.path) return;
  await loadScript(`${localeChunkPath(entry.path)}?v=${encodeURIComponent(entry.sha256 || "")}`);
}

// Loading only stages messages and cache keys. Callers commit after their async guards pass.
async function ensureLocaleChunks(chunkKeys, locale = localeRuntime.current) {
  const generation = dataLoadGeneration;
  const targetMessages = { ...(localeRuntime.dataMessages[locale] || {}) };
  const entries = chunkKeys.flatMap((key) => dataIndex?.locales?.chunks?.[locale]?.[key]?.files || []);
  const pendingEntries = [];
  const seenPaths = new Set();
  for (const entry of entries) {
    const cacheKey = localeChunkCacheKey(locale, entry.path);
    if (localeRuntime.loadedChunks.has(cacheKey) || seenPaths.has(entry.path)) continue;
    seenPaths.add(entry.path);
    pendingEntries.push(entry);
  }
  if (pendingEntries.length) {
    await Promise.all(pendingEntries.map((entry) => (
      loadScript(`${localeChunkPath(entry.path)}?v=${encodeURIComponent(entry.sha256 || "")}`)
    )));
  }
  if (generation !== dataLoadGeneration) return { locale, generation, messages: targetMessages, cacheKeys: [] };
  const loaded = [];
  for (const entry of entries) {
    const cacheKey = localeChunkCacheKey(locale, entry.path);
    if (localeRuntime.loadedChunks.has(cacheKey)) {
      mergeLocaleMessages(targetMessages, localeRuntime.dataMessages[locale] || {}, locale);
      continue;
    }
    const chunk = window.VIC3_LOCALE_CHUNKS?.[entry.id];
    if (!chunk || chunk.locale !== locale) throw new Error(`Invalid locale chunk ${entry.id}`);
    mergeLocaleMessages(targetMessages, chunk.messages || {}, locale);
    loaded.push(cacheKey);
  }
  return { locale, generation, messages: targetMessages, cacheKeys: loaded };
}

function commitLocaleChunks(staged) {
  if (staged.generation !== dataLoadGeneration) return false;
  const messages = mergeLocaleMessages({ ...(localeRuntime.dataMessages[staged.locale] || {}) }, staged.messages, staged.locale);
  localeRuntime.dataMessages[staged.locale] = messages;
  staged.cacheKeys.forEach((key) => localeRuntime.loadedChunks.add(key));
  return true;
}

async function ensureCurrentLocaleChunks(chunkKeys) {
  const locale = localeRuntime.current;
  const requestId = localeRuntime.requestId;
  const routeChunks = [...dataChunksForCurrentRoute()].sort().join("|");
  const staged = await ensureLocaleChunks(chunkKeys, locale);
  if (requestId !== localeRuntime.requestId || locale !== localeRuntime.current
    || routeChunks !== [...dataChunksForCurrentRoute()].sort().join("|")) return false;
  return commitLocaleChunks(staged) && staged.cacheKeys.length > 0;
}

// 缓存键带上数据集版本，各版本同名语言分片互不命中。
function localeChunkCacheKey(locale, path) {
  return `${loadedDataVersion || ""}|${locale}:${path}`;
}

function versionEntry(version) {
  return (versionConfig?.versions || []).find((item) => item.version === version) || null;
}

// 同一全局变量的脚本按顺序排队加载：分片脚本都通过 window[globalName] 交接载荷，
// 并发加载会互相清空对方刚挂上的数据（例如 pops 兜底与普通分片同时使用 VIC3_DATA_CHUNK）。
const scriptValueQueues = new Map();

function loadScriptValue(src, globalName, options = {}) {
  if (!src) return Promise.resolve(null);
  const previous = scriptValueQueues.get(globalName) || Promise.resolve();
  const run = previous.then(() => loadScriptValueNow(src, globalName, options));
  const tail = run.catch(() => {});
  scriptValueQueues.set(globalName, tail);
  tail.then(() => {
    if (scriptValueQueues.get(globalName) === tail) scriptValueQueues.delete(globalName);
  });
  return run;
}

function loadScriptValueNow(src, globalName, options = {}) {
  return new Promise((resolve, reject) => {
    // 累加型全局（如 VIC3_LOCALE_CHUNKS）不能清空，否则会抹掉其他语言分片。
    if (!options.preserveGlobal) window[globalName] = undefined;
    const script = document.createElement("script");
    const hasVersionParam = /[?&]v=/.test(src);
    const withToken = hasVersionParam ? src : appendDataCacheToken(src);
    script.src = /[?&]v=/.test(withToken) ? withToken : `${withToken}${withToken.includes("?") ? "&" : "?"}v=${Date.now()}`;
    script.async = true;
    script.onload = () => {
      const value = window[globalName];
      script.remove();
      resolve(value);
    };
    script.onerror = () => {
      script.remove();
      reject(new Error(t("ui.scriptLoadFailed", { src })));
    };
    document.head.appendChild(script);
  });
}

function applyLoadedDataset(nextData, nextMapData, options = {}) {
  data = nextData || {};
  globalSearchDetailCache = null;
  countries = data.countries || [];
  cultures = data.cultures || [];
  cultureTraits = data.cultureTraits || [];
  cultureTraitGroups = data.cultureTraitGroups || [];
  cultureHomelandEffects = data.cultureHomelandEffects || [];
  stateRegions = data.stateRegions || [];
  strategicRegions = data.strategicRegions || [];
  geographicRegions = data.geographicRegions || [];
  companies = data.companies || [];
  companyCharterTypes = data.companyCharterTypes || [];
  interestGroups = data.interestGroups || [];
  parties = data.parties || [];
  interestGroupTraits = data.interestGroupTraits || [];
  ideologies = data.ideologies || [];
  religions = data.religions || [];
  laws = data.laws || [];
  lawGroups = data.lawGroups || [];
  if (Array.isArray(data.lawAmendments) && data.lawAmendments.length) {
    lawAmendments = data.lawAmendments;
  } else {
    const derivedAmendments = new Map();
    for (const law of laws) {
      for (const item of law?.amendments || []) {
        if (item?.key && !derivedAmendments.has(item.key)) derivedAmendments.set(item.key, item);
      }
    }
    lawAmendments = [...derivedAmendments.values()];
  }
  technologies = data.technologies || [];
  technologyEras = data.technologyEras || [];
  achievements = data.achievements || [];
  events = data.events || data.contentEvents || [];
  // Debug/test journal entries from the base game ("#todo Sandbox#!") are not content.
  journalEntries = (data.journalEntries || []).filter((row) => row.content_class !== "test" && !row.is_test);
  journalEntryGroups = data.journalEntryGroups || [];
  contentEvents = data.contentEvents || [];
  decisions = data.decisions || [];
  contentByCountry = data.contentByCountry || {};
  if (standaloneSiteConfig && data.contentEvents?.length) events = data.contentEvents;
  buildings = data.buildings || [];
  buildingGroups = data.buildingGroups || [];
  productionMethodGroups = data.productionMethodGroups || [];
  productionMethods = data.productionMethods || [];
  goods = data.goods || [];
  prestigeGoods = data.prestigeGoods || [];
  combatUnitGroups = data.combatUnitGroups || [];
  combatUnitTypes = data.combatUnitTypes || [];
  mobilizationOptionGroups = data.mobilizationOptionGroups || [];
  mobilizationOptions = data.mobilizationOptions || [];
  shipGroups = data.shipGroups || [];
  shipModificationSlots = data.shipModificationSlots || [];
  shipModifications = data.shipModifications || [];
  shipTypes = data.shipTypes || [];
  diplomaticActions = data.diplomaticActions || [];
  treatyArticles = data.treatyArticles || [];
  parties = data.parties || [];
  needsData = data.needsData || null;
  popsData = data.popsData || null;
  historicalCharacters = data.historicalCharacters || [];
  historicalCharacterStats = data.historicalCharacterStats || {};
  historicalCharacterImages = data.historicalCharacterImages || [];
  historicalCharacterImageStats = data.historicalCharacterImageStats || {};
  allCharacterRecords = Array.isArray(data.characters) && data.characters.length
    ? data.characters
    : historicalCharacters.map((legacy) => normalizeLegacyCharacterRecord(legacy));
  allCharacterTraits = data.characterTraits || [];
  allCharacterRefs = data.characterRefs || buildFallbackCharacterRefs(allCharacterRecords);
  characterPortraits = data.characterPortraits || {};
  characterStats = data.characterStats || historicalCharacterStats || {};
  namePools = data.namePools || [];
  namePoolDictionary = data.namePoolDictionary || { zh: {}, en: {}, nativeOverrides: {}, missingZh: [], missingEn: [] };
  namePoolStats = data.namePoolStats || {};
  if (typeof resetNamePoolRuntimeIndexes === "function") resetNamePoolRuntimeIndexes();
  mapData = nextMapData || null;
  siteTitle = (getSiteManifest().isStandalone ? siteDisplayTitle(localeRuntime.current) : "")
    || versionConfig?.site_title
    || data.meta?.site_title
    || data.meta?.dataset_name
    || "Vic3database";

  byTag = new Map(countries.map((country) => [country.tag, country]));
  byCulture = new Map(cultures.map((culture) => [culture.key, culture]));
  byStateRegion = new Map(stateRegions.map((stateRegion) => [stateRegion.key, stateRegion]));
  byStrategicRegion = new Map(strategicRegions.map((strategicRegion) => [strategicRegion.key, strategicRegion]));
  byGeographicRegion = new Map(geographicRegions.map((region) => [region.key, region]));
  byCompany = new Map(companies.map((company) => [company.key, company]));
  byInterestGroup = new Map(interestGroups.map((group) => [group.key, group]));
  byParty = new Map(parties.map((party) => [party.key, party]));
  interestGroupTraitByKey = new Map(interestGroupTraits.map((trait) => [trait.key, trait]));
  ideologyByKey = new Map(ideologies.map((ideology) => [ideology.key, ideology]));
  religionByKey = new Map(religions.map((religion) => [religion.key, religion]));
  lawByKey = new Map(laws.map((law) => [law.key, law]));
  lawGroupByKey = new Map(lawGroups.map((group) => [group.key, group]));
  amendmentByKey = new Map(lawAmendments.map((item) => [item.key, item]));
  if (typeof resetLawAmendmentStartingCountryCache === "function") resetLawAmendmentStartingCountryCache();
  if (typeof resetCountryStartNameCache === "function") resetCountryStartNameCache();
  technologyByKey = new Map(technologies.map((technology) => [technology.key, technology]));
  achievementByKey = new Map(achievements.map((achievement) => [achievement.key, achievement]));
  eventByKey = new Map(events.map((event) => [event.key || event.id, { ...event, event_type: typeof event.event_type === "string" ? event.event_type.replace(/[·\s]+$/u, "") : event.event_type, key: event.key || event.id, script: event.script || { trigger: event.trigger_raw || "", immediate: event.immediate_raw || "" }, loc: event.loc || { title: event.title_key, desc: event.desc_key, flavor: event.flavor_key, options: Object.fromEntries((event.options || []).map((option) => [option.name_key, option.name_key])) } }]));
  events = [...eventByKey.values()];
  buildingRecordByKey = new Map(buildings.map((building) => [building.key, building]));
  buildingGroupByKey = new Map(buildingGroups.map((group) => [group.key, group]));
  productionMethodGroupByKey = new Map(productionMethodGroups.map((group) => [group.key, group]));
  productionMethodByKey = new Map(productionMethods.map((method) => [method.key, method]));
  goodByKey = new Map(goods.map((good) => [good.key, good]));
  prestigeGoodByKey = new Map(prestigeGoods.map((good) => [good.key, good]));
  syncEffectiveCharacterDataset();
  journalByKey = new Map();
  for (const row of journalEntries) {
    if (row?.id) journalByKey.set(row.id, row);
    if (row?.script_key) journalByKey.set(row.script_key, row);
  }
  decisionByKey = new Map();
  for (const row of decisions) {
    if (row?.id) decisionByKey.set(row.id, row);
    if (row?.script_key) decisionByKey.set(row.script_key, row);
  }
  combatUnitGroupByKey = new Map(combatUnitGroups.map((item) => [item.key, item]));
  combatUnitByKey = new Map(combatUnitTypes.map((item) => [item.key, item]));
  mobilizationOptionGroupByKey = new Map(mobilizationOptionGroups.map((item) => [item.key, item]));
  mobilizationOptionByKey = new Map(mobilizationOptions.map((item) => [item.key, item]));
  shipGroupByKey = new Map(shipGroups.map((item) => [item.key, item]));
  shipModificationSlotByKey = new Map(shipModificationSlots.map((item) => [item.key, item]));
  shipModificationByKey = new Map(shipModifications.map((item) => [item.key, item]));
  shipTypeByKey = new Map(shipTypes.map((item) => [item.key, item]));
  diplomaticActionByKey = new Map(diplomaticActions.map((item) => [item.key, item]));
  treatyArticleByKey = new Map(treatyArticles.map((item) => [item.key, item]));
  popTypeByKey = new Map((popsData?.popTypes || []).map((item) => [item.key, item]));
  byHistoricalCharacter = byCharacter;
  byHistoricalCharacterImage = new Map(historicalCharacterImages.flatMap((person) => (
    (person.character_keys || []).map((key) => [key, person])
  )));
  byNamePool = new Map(namePools.map((pool) => [pool.key, pool]));
  cultureTraitByKey = new Map(cultureTraits.map((trait) => [trait.key, trait]));
  cultureTraitGroupByKey = new Map(cultureTraitGroups.map((group) => [group.key, group]));
  buildSemanticTagIndexes();
  stateKeyByProvinceColor = buildStateKeyByProvinceColor();
  landStrategicRegions = strategicRegions.filter((region) => !isSeaStrategicRegion(region));
  seaStrategicRegions = strategicRegions.filter(isSeaStrategicRegion);
  seaStateRegionKeys = new Set(seaStrategicRegions.flatMap((region) => (
    (region.states || []).map((stateRegion) => stateRegion.key)
  )));
  landStateRegions = stateRegions.filter((stateRegion) => !isSeaStateRegion(stateRegion));
  landGeographicRegions = geographicRegions.filter((region) => geographicRegionStateRegions(region).some((stateRegion) => !isSeaStateRegion(stateRegion)));
  groupedGeographicRegions = geographicRegions.filter((region) => region.geographic_region_group && !region.is_current_strategic_region);
  if (!options.preserveState) {
    resetDatasetState();
    resetMapRuntime();
  }
  updateMetaLine();
  renderLibraryOptions();
}

function normalizeLegacyCharacterRecord(legacy) {
  if (!legacy) return null;
  const tagMatch = String(legacy.key || "").match(/^([A-Z0-9]{3})_/);
  const countryTags = tagMatch ? [tagMatch[1]] : [];
  const legacyZh = legacy[["name", "zh"].join("_")] || "";
  const legacyEn = legacy[["name", "en"].join("_")] || "";
  const rawCulture = String(legacy.culture_key || "");
  const cultureIsPrimary = rawCulture === "primary_culture";
  const cultureKey = cultureIsPrimary ? "" : (rawCulture.startsWith("cu:") ? rawCulture.slice(3) : rawCulture);
  const religionKey = String(legacy.religion_key || "").replace(/^rel(?:igion)?:/, "");
  return {
    key: legacy.key,
    id: `character:${legacy.key}`,
    source_kind: "template",
    historical: Boolean(legacy.historical),
    primary_appearance: legacy.in_starting_history ? "starting" : "template",
    appearances: legacy.in_starting_history ? ["starting", "template"] : ["template"],
    female: Boolean(legacy.female),
    birth_date: legacy.birth_date || "",
    age: legacy.age || "",
    country_tags: countryTags,
    starting_country_tags: legacy.in_starting_history ? countryTags : [],
    home_region_key: legacy.home_region_key || "",
    culture_key: cultureKey,
    culture_is_primary: cultureIsPrimary,
    religion_key: religionKey,
    roles: legacy.character_role ? [legacy.character_role.replace(/^character_role_/, "")] : [],
    primary_role: legacy.character_role ? legacy.character_role.replace(/^character_role_/, "") : "",
    interest_group_key: legacy.interest_group_key || "",
    ideology_key: legacy.ideology_key || "",
    traits: legacy.traits || [],
    dna_key: legacy.dna_key || "",
    has_valid_dna: Boolean(legacy.has_dna),
    dna_source_file: legacy.dna_source_file || "",
    starting_history_files: legacy.starting_history_files || [],
    source_files: legacy.source_file ? [legacy.source_file] : [],
    legacy_display_name: { zh: legacyZh, en: legacyEn },
    loc: { name: `character:${legacy.key}.name` },
  };
}

function buildFallbackCharacterRefs(records) {
  const byCountry = {};
  for (const ch of records || []) {
    for (const tag of ch.country_tags || []) {
      const bucket = byCountry[tag] || (byCountry[tag] = { starting: [], template: [], event: [] });
      if (ch.starting_country_tags?.includes(tag)) bucket.starting.push(ch.key);
      else bucket.template.push(ch.key);
    }
  }
  return { byCountry, byCompany: {}, byJournal: {}, byEvent: {}, byDecision: {} };
}

function isEasterEggTraitRecord(trait) {
  if (!trait) return false;
  if (trait.is_player_easter_egg === true) return true;
  const pattern = getSiteManifest().settings?.easterEggTraitFileRe;
  if (!pattern) return false;
  return new RegExp(pattern, "i").test(String(trait.source_file || ""));
}

function isEasterEggCharacterRecord(character, hiddenTraitKeySet = null) {
  if (!character) return false;
  if (character.is_player_easter_egg === true) return true;
  const pattern = getSiteManifest().settings?.easterEggCharacterFileRe;
  if (pattern) {
    const re = new RegExp(pattern, "i");
    if ((character.source_files || []).some((file) => re.test(String(file || "")))) {
      return true;
    }
  }
  if (hiddenTraitKeySet && hiddenTraitKeySet.size > 0) {
    return (character.traits || []).some((traitKey) => hiddenTraitKeySet.has(traitKey));
  }
  return false;
}

function filterCharacterRefsByVisibleKeys(refs, visibleKeys) {
  if (!refs) return buildFallbackCharacterRefs(characterRecords);
  const filterList = (list) => (Array.isArray(list) ? list.filter((key) => visibleKeys.has(key)) : []);
  const filterKeyMap = (srcMap) => {
    const out = {};
    for (const [entryKey, list] of Object.entries(srcMap || {})) {
      const next = filterList(list);
      if (next.length) out[entryKey] = next;
    }
    return out;
  };
  const byCountry = {};
  for (const [tag, bucket] of Object.entries(refs.byCountry || {})) {
    const starting = filterList(bucket?.starting);
    const template = filterList(bucket?.template);
    const event = filterList(bucket?.event);
    if (starting.length || template.length || event.length) {
      byCountry[tag] = { starting, template, event };
    }
  }
  return {
    byCountry,
    byCompany: filterKeyMap(refs.byCompany),
    byJournal: filterKeyMap(refs.byJournal),
    byEvent: filterKeyMap(refs.byEvent),
    byDecision: filterKeyMap(refs.byDecision),
  };
}

function syncEffectiveCharacterDataset() {
  const settings = getSiteManifest().settings;
  const hide = Boolean(settings?.mode === "characters-easter-egg" && state.hidePlayerEasterEggs);
  if (hide) {
    const hiddenTraitKeys = new Set(allCharacterTraits.filter(isEasterEggTraitRecord).map((trait) => trait.key));
    characterTraits = allCharacterTraits.filter((trait) => !hiddenTraitKeys.has(trait.key));
    characterRecords = allCharacterRecords.filter((character) => !isEasterEggCharacterRecord(character, hiddenTraitKeys));
    byCharacter = new Map(characterRecords.map((character) => [character.key, character]));
    characterTraitByKey = new Map(characterTraits.map((trait) => [trait.key, trait]));
    byHistoricalCharacter = byCharacter;
    characterRefs = filterCharacterRefsByVisibleKeys(allCharacterRefs, new Set(byCharacter.keys()));
  } else {
    characterTraits = allCharacterTraits.slice();
    characterRecords = allCharacterRecords.slice();
    byCharacter = new Map(characterRecords.map((character) => [character.key, character]));
    characterTraitByKey = new Map(characterTraits.map((trait) => [trait.key, trait]));
    byHistoricalCharacter = byCharacter;
    characterRefs = allCharacterRefs || buildFallbackCharacterRefs(characterRecords);
  }
  globalSearchDetailCache = null;
  if (state.selectedCharacter && !byCharacter.has(state.selectedCharacter)) {
    state.selectedCharacter = "";
    if (typeof isDetailPageRoute === "function" && isDetailPageRoute() && state.view === "character" && state.characterTab !== "traits") {
      if (typeof replaceHash === "function") {
        replaceHash(typeof characterListHash === "function" ? characterListHash() : "/character");
      }
    }
  }
  if (state.selectedCharacterTrait && !characterTraitByKey.has(state.selectedCharacterTrait)) {
    state.selectedCharacterTrait = "";
    if (typeof isDetailPageRoute === "function" && isDetailPageRoute() && state.view === "character" && state.characterTab === "traits") {
      if (typeof replaceHash === "function") {
        replaceHash("/character/traits");
      }
    }
  }
}

function buildSemanticTagIndexes() {
  stateTraitByKey = new Map();
  stateTraitRegionsByKey = new Map();
  buildingByKey = new Map();
  goodsByKey = new Map();

  for (const stateRegion of stateRegions) {
    indexSemanticItems(stateTraitByKey, stateRegion.traits);
    indexStateTraitRegions(stateRegion);
    indexSemanticItems(buildingByKey, stateRegion.arable_resources);
    indexSemanticItems(buildingByKey, stateRegion.capped_resources);
    indexSemanticItems(buildingByKey, stateRegion.discoverable_resources);
  }

  for (const company of companies) {
    indexSemanticItems(buildingByKey, company.building_types);
    indexSemanticItems(buildingByKey, company.extension_building_types);
    indexSemanticItems(buildingByKey, company.referenced_buildings);
    indexSemanticItems(goodsByKey, company.possible_prestige_goods);
  }
  indexSemanticItems(buildingByKey, buildings);
  indexSemanticItems(goodsByKey, goods);
  syncEconomyResourceFilters();
}

function indexStateTraitRegions(stateRegion) {
  const region = {
    id: stateRegion?.id || `state_region:${stateRegion?.key || ""}`,
    key: stateRegion?.key || "",
    loc: stateRegion?.loc || {},
  };
  if (!region.key) return;
  for (const trait of stateRegion?.traits || []) {
    const key = trait?.key || "";
    if (!key) continue;
    const regions = stateTraitRegionsByKey.get(key) || [];
    if (!regions.some((item) => item.key === region.key)) regions.push(region);
    stateTraitRegionsByKey.set(key, regions);
  }
}

function indexSemanticItems(index, items) {
  for (const item of items || []) {
    const key = item?.key || "";
    if (!key || index.has(key)) continue;
    index.set(key, item);
  }
}

function dataCount(field, loadedRows) {
  if (loadedRows.length || !dataIndex?.chunks) return loadedRows.length;
  for (const chunk of Object.values(dataIndex.chunks)) {
    if (Object.hasOwn(chunk.counts || {}, field)) return chunk.counts[field];
  }
  return loadedRows.length;
}

function landStateRegionCount() {
  if (landStateRegions.length) return landStateRegions.length;
  if (Array.isArray(mapData?.stateKeys) && Array.isArray(mapData?.ownerRuns) && Array.isArray(mapData?.runs)) {
    // Any state index that owns land pixels (or non-sea state keys) can be derived; in Victoria 3 & VC,
    // sea state keys in mapData have owner index 0 across all pixels, or we can check non-sea keys.
    const ownedStateIndexes = new Set();
    let runIdx = 0;
    let statePos = 0;
    let ownerIdx = 0;
    let ownerPos = 0;
    const runs = mapData.runs;
    const ownerRuns = mapData.ownerRuns;
    while (runIdx < runs.length && ownerIdx < ownerRuns.length) {
      const sIndex = runs[runIdx] || 0;
      const sEnd = statePos + (runs[runIdx + 1] || 0);
      const oIndex = ownerRuns[ownerIdx] || 0;
      const oEnd = ownerPos + (ownerRuns[ownerIdx + 1] || 0);
      if (sIndex > 0 && oIndex > 0) ownedStateIndexes.add(sIndex);
      if (sEnd <= oEnd) {
        statePos = sEnd;
        runIdx += 2;
      }
      if (oEnd <= sEnd) {
        ownerPos = oEnd;
        ownerIdx += 2;
      }
    }
    if (ownedStateIndexes.size > 0) return ownedStateIndexes.size;
  }
  const totalStates = dataCount("stateRegions", stateRegions);
  return totalStates > 106 ? totalStates - 106 : totalStates;
}

function resetDatasetState() {
  state.mapFullscreen = false;
  state.mapFullscreenReturn = null;
  state.mapFullscreenSnapshot = null;
  state.search = "";
  if (!state.globalSearchDialogOpen) {
    state.globalSearch = "";
  }
  state.flags.clear();
  state.tiers.clear();
  state.types.clear();
  state.strategicRegions.clear();
  state.heritageGroups.clear();
  state.heritages.clear();
  state.languageGroups.clear();
  state.languages.clear();
  state.resourceFilters.clear();
  state.companyKinds.clear();
  state.companyCategories.clear();
  state.companyRestrictionFilter = "";
  state.companyUnincorporatedOnly = false;
  state.companyRecentUpdateVersions.clear();
  state.includeIndustryCharter = false;
  state.companyPrestigeGoods.clear();
  state.companyDlcs.clear();
  state.ideologyTypes.clear();
  state.ideologyGroups.clear();
  state.ideologyOccurrences.clear();
  state.ideologyLawGroups.clear();
  state.lawGroups.clear();
  state.lawAmendmentFeatures.clear();
  state.eventTypes.clear();
  state.eventFlavorKinds.clear();
  state.eventChangeKinds.clear();
  state.victorianCenturyOnly = false;
  state.dimUnfilteredCountries = false;
  state.regionMapView = "default";
    state.tradition = "";
    state.mapSubject = "";
    state.countryMobileFiltersOpen = false;
    state.countryMobileMapOpen = true;
    state.countryMobileFilterCategory = "type";
    state.countryMobileListScrollTop = 0;
    state.countryMobileRestoreScrollPending = false;
    state.selectedTag = "";
  state.selectedCulture = "";
  state.selectedStateRegion = "";
  state.selectedStrategicRegion = "";
  state.selectedGeographicRegion = "";
  state.selectedCompany = "";
  state.companyComposer.selectedCompanyKeys = [];
  state.companyComposer.selectedExtensions = {};
  state.selectedIdeology = "";
  state.selectedParty = "";
  state.selectedPartyFlavor = "";
  state.selectedLaw = "";
  state.lawTab = "laws";
  state.selectedEvent = "";
  state.selectedBuilding = "";
  state.selectedGood = "";
  state.selectedPrestigeGood = "";
  state.selectedCharacter = "";
  state.selectedCharacterTrait = "";
  state.characterTab = "characters";
  state.characterViewMode = "list";
  state.characterPage = 1;
  state.characterSearch = "";
  state.characterTraitSearch = "";
  state.characterAppearances?.clear?.();
  state.characterRoles?.clear?.();
  state.characterCountries?.clear?.();
  state.characterRegions?.clear?.();
  state.characterCultures?.clear?.();
  state.characterReligions?.clear?.();
  state.characterInterestGroups?.clear?.();
  state.characterIdeologies?.clear?.();
  state.characterDlcs?.clear?.();
  state.characterEra = "";
  state.characterYearStart = "";
  state.characterYearEnd = "";
  state.characterOnlyValidDna = false;
  state.characterOnlyPortrait = false;
  state.characterChangeKinds?.clear?.();
  state.characterTraitTypes?.clear?.();
  state.characterTraitModifierScopes?.clear?.();
  state.characterTraitChangeKinds?.clear?.();
  state.selectedNamePool = "";
  state.namePoolSearch = "";
  state.namePoolDetailSearch = "";
  state.namePoolDetailPool = "all";
  state.namePoolShowEmpty = false;
  state.namePoolVisibleFields = new Set(["zh", "en", "native", "key"]);
  state.namePoolGenerator = {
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
  };
  state.characterSources?.clear?.();
  state.characterGenders?.clear?.();
  state.economySearch = "";
  state.goodsPanel = "list";
  state.prestigeGoodsSearch = "";
  state.prestigeGoodsKind = "all";
  state.prestigeGoodsCategory = "all";
  state.prestigeGoodsEffect = "all";
  state.prestigeGoodsGroupBy = "baseGood";
  state.prestigeGoodsSort = "name";
  state.needsTable = "substitutes";
  state.needsCompareBaseline = false;
  state.needsLoadError = "";
  state.popTab = "professions";
  state.selectedPopType = "";
  state.selectedPopModifier = "";
  state.popQualExpandedKeys?.clear?.();
  state.popQualExpandedRelatedMods?.clear?.();
  state.popQualShowAllGlobalMods = false;
  state.popQualModSearch = "";
  state.popQualCalcFocusPop = "";
  state.popFallbackBaselineVersion = "";
  state.popLoadError = "";
  state.popCultureLoadError = "";
  state.popPrimaryCultureSearch = "";
  state.popTargetCultureSearch = "";
  state.selectedProductionMethods.clear();
  state.openProductionMethodGroup = "";
  if (els.searchInput) els.searchInput.value = "";
  if (!state.globalSearchDialogOpen) {
    state.selectedGlobalResult = "";
    if (els.globalSearchDialogInput) els.globalSearchDialogInput.value = "";
    if (els.globalSearchDetailedToggle) els.globalSearchDetailedToggle.checked = state.globalSearchDetailed;
    if (els.globalSearchLegacyToggle) els.globalSearchLegacyToggle.checked = false;
  }
  hasInitializedFilterSections = false;
}

function resetMapRuntime() {
  if (!mapRuntime) return;
  mapRuntime.assetLoadToken = (mapRuntime.assetLoadToken || 0) + 1;
  mapRuntime.ready = false;
  mapRuntime.loading = false;
  document.body.classList.remove("map-loading");
  mapRuntime.error = "";
  mapRuntime.sourcePixels = null;
  mapRuntime.provinceMapImage = null;
  mapRuntime.provinceSampleContext = null;
  mapRuntime.stateTraitIconImages = new Map();
  mapRuntime.stateTraitIconLoading = null;
  mapRuntime.stateKeysByIndex = [""];
  mapRuntime.ownerKeysByIndex = [""];
  mapRuntime.terrainKeysByIndex = [""];
  mapRuntime.pixelStateIndexes = null;
  mapRuntime.pixelOwnerIndexes = null;
  mapRuntime.pixelTerrainIndexes = null;
  mapRuntime.filteredCountryTags = new Set();
  mapRuntime.countrySearchMatchedTags = new Set();
  mapRuntime.layerCache = new Map();
  mapRuntime.layerSignature = "";
  mapRuntime.mapiBorderPaths = null;
  mapRuntime.stateCenters = null;
  mapRuntime.statePoles = null;
  mapRuntime.worldLabelLayout = null;
  mapRuntime.mapiLabelPlacement = null;
  mapRuntime.lastMapStateRegions = null;
}

function updateMetaLine() {
  setOptionalText(els.metaLine, t("ui.datasetSummary", {
    dataset: data.meta?.dataset_name || siteTitle,
    version: data.meta?.victoria3_version || t("ui.unknown"),
    countries: localizedNumber(dataCount("countries", countries)),
    cultures: localizedNumber(dataCount("cultures", cultures)),
    regions: localizedNumber(dataCount("stateRegions", stateRegions)),
    geographicRegions: localizedNumber(dataCount("geographicRegions", groupedGeographicRegions)),
    companies: localizedNumber(dataCount("companies", companies)),
    ideologies: localizedNumber(dataCount("ideologies", ideologies)),
    laws: localizedNumber(dataCount("laws", laws)),
  }));
}

function renderLibraryOptions() {
  if (!els.librarySelect || !versionConfig) return;
  const entries = Array.isArray(versionConfig.libraries) ? versionConfig.libraries : [];
  els.librarySelect.innerHTML = entries.map((entry) => (
    `<option value="${escapeHtml(entry.id)}">${escapeHtml(t(entry.labelKey || "ui.libraryLabel", { label: entry.label }))}</option>`
  )).join("");
  els.librarySelect.value = "vic3";
}

function libraryEntry(id) {
  return (versionConfig?.libraries || []).find((entry) => entry.id === id) || null;
}

function syncViewLabels() {
  const buttonByView = {
    country: els.countryViewButton,
    culture: els.cultureViewButton,
    region: els.regionViewButton,
    company: els.companyViewButton,
    ideology: els.ideologyViewButton,
    law: els.lawViewButton,
  };
  for (const view of Object.keys(viewLabels)) {
    const label = viewLabel(view);
    if (buttonByView[view]) buttonByView[view].textContent = label;
    const option = els.viewSelect?.querySelector(`option[value="${view}"]`);
    if (option) option.textContent = label;
  }
}

function renderFilterOptions() {
  if (getSiteManifest().modules.skipNonCharacterFilters) return;
  const tiers = unique(countries.map((country) => country.tier).filter(Boolean))
    .sort((a, b) => orderValueByList(tierOrder, a) - orderValueByList(tierOrder, b) || a.localeCompare(b));
  const types = unique(countries.map((country) => country.countryType).filter(Boolean))
    .sort((a, b) => orderValueByList(countryTypeOrder, a) - orderValueByList(countryTypeOrder, b) || a.localeCompare(b));
  const heritageGroups = collectCultureRefs((culture) => culture.heritage_group, sortHeritageGroupRef);
  const languageGroups = collectCultureRefs((culture) => culture.language_group);
  const traditions = collectCultureRefs((culture) => culture.traditions || []);

  if (els.tierFilters) {
    els.tierFilters.innerHTML = tiers.map((tier) => {
      return optionToken("tier", tier, t(`enum.tier.${tier}`), state.tiers.has(tier));
    }).join("");
  }

  if (els.countryTypeFilters) {
    els.countryTypeFilters.innerHTML = types.map((type) => {
      const sample = countries.find((country) => country.countryType === type);
      return optionToken("type", type, countryTypeTagLabel(sample || { countryType: type }), state.types.has(type));
    }).join("");
  }

  if (els.heritageGroupFilters) {
    els.heritageGroupFilters.innerHTML = heritageGroups.map((group) => (
      optionToken("heritage-group", group.key, entityText(group), state.heritageGroups.has(group.key))
    )).join("");
  }

  if (els.languageGroupFilters) {
    els.languageGroupFilters.innerHTML = languageGroups.map((group) => (
      optionToken("language-group", group.key, entityText(group), state.languageGroups.has(group.key))
    )).join("");
  }

  if (els.traditionFilters) {
    els.traditionFilters.innerHTML = traditions.map((trait) => (
      optionToken("tradition", trait.key, entityText(trait), state.tradition === trait.key)
    )).join("");
  }

  renderDependentFilterOptions();
  renderStrategicRegionFilterOptions();
  renderGeographicRegionFilterOptions();
  renderResourceFilterOptions();
  renderCompanyFilterOptions();
  renderIdeologyFilterOptions();
  renderLawFilterOptions();
  renderSortOptions();
}
