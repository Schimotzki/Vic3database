// 本文件自己的缓存后缀（来自 index.html 里 <script src="…?v=…"> 的 v 值），动态加载的语言包脚本用它跟着换新网址。
const localeScriptToken = (() => {
  try { return new URL(document.currentScript?.src || "", location.href).searchParams.get("v") || ""; } catch { return ""; }
})();

const localeConfig = window.VICDATA_LOCALE_CONFIG || { storageKey: "vicdata-language", supported: [], fallback: "en" };
const supportedLocaleIds = new Set((localeConfig.supported || []).map((item) => item.id));
const localeRuntime = window.localeRuntime || {
  requested: "",
  current: "zh-Hans",
  messages: {},
  englishMessages: {},
  dataMessages: {},
  loadedChunks: new Set(),
  requestId: 0,
  collator: new Intl.Collator("zh-Hans-CN"),
  numberFormat: new Intl.NumberFormat("zh-Hans-CN"),
  pluralRules: new Intl.PluralRules("zh-Hans-CN"),
};
window.localeRuntime = localeRuntime;
const missingMessageWarnings = new Set();

function selectInitialLocale({ search = location.search, pathname = typeof location !== "undefined" ? location.pathname : "", stored = localStorage.getItem(localeConfig.storageKey), languages = navigator.languages } = {}) {
  if (typeof parsePathnameSegments === "function") {
    const pathLocale = parsePathnameSegments(pathname).pathLocale;
    if (supportedLocaleIds.has(pathLocale)) return pathLocale;
  }
  const requested = new URLSearchParams(search || "").get("lang");
  if (supportedLocaleIds.has(requested)) return requested;
  if (supportedLocaleIds.has(stored)) return stored;
  return (languages || []).some((value) => /^zh(?:-|$)/i.test(value)) ? "zh-Hans" : "en";
}

function localeLabel(locale) {
  return localeConfig.supported.find((item) => item.id === locale)?.label || locale;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const hasVersionParam = /[?&]v=/.test(src);
    script.src = hasVersionParam ? src : `${src}${src.includes("?") ? "&" : "?"}v=${encodeURIComponent(localeScriptToken || "0")}`;
    script.async = true;
    script.onload = () => { script.remove(); resolve(); };
    script.onerror = () => { script.remove(); reject(new Error(`Unable to load ${src}`)); };
    document.head.appendChild(script);
  });
}

async function loadUiLocale(locale) {
  const entry = localeConfig.supported.find((item) => item.id === locale);
  if (!entry) throw new Error(`Unsupported locale ${locale}`);
  if (!window.VICDATA_UI_LOCALES?.[locale]) await loadScript(entry.ui);
  const baseMessages = window.VICDATA_UI_LOCALES?.[locale]?.messages || {};
  const overrides = typeof siteLocaleOverrides === "function" ? siteLocaleOverrides(locale) : null;
  if (!overrides || !Object.keys(overrides).length) return baseMessages;
  return { ...baseMessages, ...overrides };
}

function mergeLocaleMessages(target, messages, locale) {
  for (const [key, value] of Object.entries(messages || {})) {
    if (Object.hasOwn(target, key) && target[key] && value && target[key] !== value) throw new Error(`Conflicting ${locale} message ${key}`);
    if (!target[key] && value) target[key] = value;
  }
  return target;
}

function warnMissingOnce(key) {
  if (missingMessageWarnings.has(key)) return;
  missingMessageWarnings.add(key);
  console.warn(`Missing localization message: ${key}`);
}

function translateMessage(messageId, fallbackKey) {
  if (!messageId) return fallbackKey;
  const value = localeRuntime.messages?.[messageId]
    ?? localeRuntime.dataMessages?.[localeRuntime.current]?.[messageId]
    ?? localeRuntime.englishMessages?.[messageId]
    ?? localeRuntime.dataMessages?.en?.[messageId];
  if (value) return value;
  warnMissingOnce(`${localeRuntime.current}:${messageId}`);
  return fallbackKey === undefined ? messageId : fallbackKey;
}

function renderTextSpec(spec) {
  if (spec == null) return "";
  if (typeof spec === "string" || typeof spec === "number") return String(spec);
  if (spec.message) return translateMessage(spec.message, Object.hasOwn(spec, "fallback") ? spec.fallback : spec.message);
  if (spec.template) return t(spec.template, spec.args || {});
  return "";
}

function t(key, args = {}) {
  const fallback = typeof args === "string" ? args : undefined;
  const params = args && typeof args === "object" ? args : {};
  const template = translateMessage(key, fallback === undefined ? key : fallback);
  return String(template).replace(/\{(\w+)\}/g, (_, name) => renderTextSpec(params[name]));
}

function tc(key, count, args = {}) {
  const category = localeRuntime.pluralRules.select(Number(count));
  return t(`${key}.${category}`, { ...args, count });
}

function entityText(entity, field = "name", fallbackKey = entity?.key || entity?.tag || "") {
  const useDisplayName = field === "name"
    && entity?.loc?.displayName
    && !/^country:(BIC|DEI)\.displayName$/.test(entity.loc.displayName);
  const message = useDisplayName
    ? entity.loc.displayName
    : entity?.loc?.[field];
  const text = translateMessage(message, fallbackKey);
  return typeof cleanGameLocalizationText === "function" && /@[A-Za-z0-9_]+!|\[Get(?:Define|StaticModifier)\(/.test(text)
    ? cleanGameLocalizationText(text)
    : text;
}

function stableEntityKey(entity) {
  return String(entity?.id || entity?.key || entity?.tag || "");
}

function localizedCompare(left, right) {
  return localeRuntime.collator.compare(String(left || ""), String(right || ""));
}

function localizedNumber(value) {
  return localeRuntime.numberFormat.format(Number(value || 0));
}

function searchNames(id) {
  const entry = window.VIC3_SEARCH_INDEX?.entries?.find((item) => item.id === id);
  return entry ? [entry.key, ...Object.values(entry.names || {})] : [id];
}

function matchesLocalizedQuery(entity, query) {
  const text = String(query || "").trim().toLocaleLowerCase();
  return !text || searchNames(entity?.id || stableEntityKey(entity)).some((value) => String(value).toLocaleLowerCase().includes(text));
}

function setDocumentLocale(locale) {
  document.documentElement.lang = locale;
}

function updateLocaleUrl(locale) {
  if (typeof isHistoryRoutingEnabled === "function" && isHistoryRoutingEnabled() && typeof parseCurrentRoute === "function" && typeof buildAppUrl === "function") {
    const parsed = parseCurrentRoute();
    const baseRoute = parsed.parts.length ? `/${parsed.parts.map((part) => encodeURIComponent(part)).join("/")}` : "/home";
    const params = new URLSearchParams(parsed.query);
    params.delete("lang");
    const qs = params.toString();
    const nextUrl = buildAppUrl(`${baseRoute}${qs ? `?${qs}` : ""}`, { locale });
    history.replaceState(null, "", nextUrl);
    if (typeof syncLastNavigatedHref === "function") syncLastNavigatedHref();
    return;
  }
  const url = new URL(location.href);
  url.searchParams.set("lang", locale);
  history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  if (typeof syncLastNavigatedHref === "function") syncLastNavigatedHref();
}

function closeLanguageMenu() {
  if (!els.languageMenu) return;
  els.languageMenu.hidden = true;
  els.languageMenuButton?.setAttribute("aria-expanded", "false");
}

function clearPendingLocaleReveal() {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.removeAttribute("data-i18n-pending");
  }
}

async function initializeLocale() {
  localeRuntime.requested = selectInitialLocale();
  const initialLocale = supportedLocaleIds.has(localeRuntime.requested) ? localeRuntime.requested : "zh-Hans";
  try {
    const zhPromise = loadUiLocale("zh-Hans").catch((error) => {
      if (initialLocale === "zh-Hans") throw error;
      return {};
    });
    const enPromise = loadUiLocale("en").catch((error) => {
      if (initialLocale === "en") throw error;
      console.warn("English fallback unavailable", error);
      return {};
    });
    if (initialLocale === "en") {
      const enMessages = await enPromise;
      localeRuntime.englishMessages = enMessages;
      localeRuntime.current = initialLocale;
      localeRuntime.messages = enMessages;
      configureLocaleFormats(initialLocale);
      setDocumentLocale(initialLocale);
      if (typeof document?.querySelectorAll === "function") {
        syncStaticUiText();
      }
      clearPendingLocaleReveal();
      await zhPromise;
      return;
    }
    const [zhMessages, enMessages] = await Promise.all([zhPromise, enPromise]);
    localeRuntime.englishMessages = enMessages;
    localeRuntime.current = initialLocale;
    localeRuntime.messages = zhMessages;
    configureLocaleFormats(initialLocale);
    setDocumentLocale(initialLocale);
    if (typeof document?.querySelectorAll === "function") {
      syncStaticUiText();
    }
  } finally {
    clearPendingLocaleReveal();
  }
}

async function activateInitialLocaleAfterDataIndex() {
  const locale = supportedLocaleIds.has(localeRuntime.requested) ? localeRuntime.requested : "zh-Hans";
  const requestId = localeRuntime.requestId;
  const generation = dataLoadGeneration;
  const messages = await loadUiLocale(locale);
  const staged = await stageLocaleForCurrentRoute(locale, requestId, generation);
  if (!staged || !commitLocaleChunks(staged)) return;
  localeRuntime.current = locale;
  localeRuntime.messages = messages;
  configureLocaleFormats(locale);
  setDocumentLocale(locale);
  updateLocaleUrl(locale);
}

async function stageLocaleForCurrentRoute(locale, requestId, generation) {
  while (requestId === localeRuntime.requestId && generation === dataLoadGeneration) {
    const chunks = dataChunksForCurrentRoute();
    const staged = await ensureLocaleChunks(chunks, locale);
    if (requestId !== localeRuntime.requestId || generation !== dataLoadGeneration) return null;
    if ([...chunks].sort().join("|") === [...dataChunksForCurrentRoute()].sort().join("|")) return staged;
  }
  return null;
}

function syncLocaleControls() {
  const language = document.querySelector("#navigationDrawerLanguage");
  if (language) language.value = localeRuntime.current;
}

async function switchLocale(locale) {
  closeLanguageMenu();
  if (!supportedLocaleIds.has(locale)) {
    syncLocaleControls();
    return false;
  }
  const requestId = ++localeRuntime.requestId;
  if (locale === localeRuntime.current) {
    syncLocaleControls();
    if (typeof dataChunkLoadPromise === "undefined" || !dataChunkLoadPromise) document.body?.classList.remove("data-loading");
    return true;
  }
  const generation = dataLoadGeneration;
  const previousLocale = localeRuntime.current;
  const previousMessages = localeRuntime.messages;
  const previousRequested = localeRuntime.requested;
  const previousFormats = [localeRuntime.collator, localeRuntime.numberFormat, localeRuntime.pluralRules];
  const previousLang = document.documentElement.lang;
  let previousViewState = null;
  let previousDataMessages;
  let previousLoadedChunks;
  let previousPlannerSearches;
  let previousOutputCalcSearches;
  let committed = false;
  const showLoading = typeof document !== "undefined" && Boolean(document.body);
  if (showLoading) {
    document.body.classList.add("data-loading");
    document.body.dataset.loadingText = t("ui.loadingLocale", { locale: localeLabel(locale) });
  }
  try {
    const messages = await loadUiLocale(locale);
    const staged = await stageLocaleForCurrentRoute(locale, requestId, generation);
    if (!staged) return false;
    previousViewState = captureLocaleViewState();
    previousDataMessages = localeRuntime.dataMessages[locale];
    previousLoadedChunks = new Set(localeRuntime.loadedChunks);
    if (!commitLocaleChunks(staged)) return false;
    committed = true;
    localeRuntime.current = locale;
    localeRuntime.requested = locale;
    localeRuntime.messages = messages;
    configureLocaleFormats(locale);
    setDocumentLocale(locale);
    updateLocaleUrl(locale);
    syncStaticUiText();
    if (typeof syncViewLabels === "function") syncViewLabels();
    if (typeof state !== "undefined" && state?.industryPlanner) {
      previousPlannerSearches = Object.fromEntries(["buildingSearch", "stateSearch", "companyOwnSearch", "companyProsperitySearch"].map((key) => [key, state.industryPlanner[key]]));
      for (const key of Object.keys(previousPlannerSearches)) state.industryPlanner[key] = "";
    }
    if (typeof state !== "undefined" && state?.outputCalculator) {
      previousOutputCalcSearches = Object.fromEntries(["buildingSearch", "stateSearch", "companySearch", "prosperitySearch"].map((key) => [key, state.outputCalculator[key]]));
      for (const key of Object.keys(previousOutputCalcSearches)) state.outputCalculator[key] = "";
    }
    applyLoadedDataset(data, mapData, { preserveState: true });
    renderFilterOptions?.();
    render?.();
    restoreLocaleViewState(previousViewState, requestId);
    // Preference storage is optional; its failure must not roll back a rendered locale.
    try { localStorage.setItem(localeConfig.storageKey, locale); } catch (error) { console.warn("Unable to save language preference", error); }
    return true;
  } catch (error) {
    if (requestId === localeRuntime.requestId && generation === dataLoadGeneration) {
      if (committed) {
        localeRuntime.current = previousLocale;
        localeRuntime.requested = previousRequested;
        localeRuntime.messages = previousMessages;
        if (previousDataMessages === undefined) delete localeRuntime.dataMessages[locale];
        else localeRuntime.dataMessages[locale] = previousDataMessages;
        localeRuntime.loadedChunks = previousLoadedChunks;
        [localeRuntime.collator, localeRuntime.numberFormat, localeRuntime.pluralRules] = previousFormats;
        document.documentElement.lang = previousLang;
        if (previousPlannerSearches) Object.assign(state.industryPlanner, previousPlannerSearches);
        if (previousOutputCalcSearches) Object.assign(state.outputCalculator, previousOutputCalcSearches);
      }
      // History navigation may already have changed the language segment before loading.
      updateLocaleUrl(previousLocale);
      if (committed) {
        try {
          syncStaticUiText();
          if (typeof syncViewLabels === "function") syncViewLabels();
          applyLoadedDataset(data, mapData, { preserveState: true });
          renderFilterOptions?.();
          render?.();
          restoreLocaleViewState(previousViewState, requestId);
        } catch (restoreError) { console.warn("Unable to redraw previous language", restoreError); }
      }
      const message = t("ui.localeLoadFailed", { locale: localeLabel(locale) });
      window.alert(message);
      console.warn(message, error);
    }
    return false;
  } finally {
    if (requestId === localeRuntime.requestId) {
      closeLanguageMenu();
      syncLocaleControls();
      if (showLoading && (typeof dataChunkLoadPromise === "undefined" || !dataChunkLoadPromise)) document.body.classList.remove("data-loading");
    }
  }
}

function captureLocaleViewState() {
  return {
    filtersScrollTop: document.querySelector(".filters")?.scrollTop || 0,
    resultsScrollTop: document.querySelector(".results")?.scrollTop || 0,
    detailScrollTop: els.detail?.scrollTop || 0,
    detailScrollNode: els.detail?.firstElementChild || null,
    pageScrollTop: window.scrollY || 0,
  };
}

function restoreLocaleViewState(viewState, requestId) {
  const restore = () => {
    if (requestId !== localeRuntime.requestId) return;
    const filters = document.querySelector(".filters");
    const results = document.querySelector(".results");
    if (filters) filters.scrollTop = viewState.filtersScrollTop;
    if (results) results.scrollTop = viewState.resultsScrollTop;
    const detail = els.detail;
    if (detail) {
      detail.scrollTop = viewState.detailScrollTop;
      detail.firstElementChild?.scrollTo?.({ top: viewState.detailScrollTop, behavior: "instant" });
    }
    window.scrollTo(0, viewState.pageScrollTop);
  };
  restore();
  requestAnimationFrame(restore);
}

function configureLocaleFormats(locale) {
  const collator = localeConfig.supported.find((item) => item.id === locale)?.collator || "en";
  localeRuntime.collator = new Intl.Collator(collator);
  localeRuntime.numberFormat = new Intl.NumberFormat(collator);
  localeRuntime.pluralRules = new Intl.PluralRules(collator);
}

function syncStaticUiText() {
  document.querySelectorAll("[data-i18n]").forEach((node) => setOptionalText(node, t(node.dataset.i18n)));
  document.querySelectorAll("[data-i18n-title]").forEach((node) => node.title = t(node.dataset.i18nTitle));
  document.querySelectorAll("[data-i18n-aria-label]").forEach((node) => node.setAttribute("aria-label", t(node.dataset.i18nAriaLabel)));
  document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => node.setAttribute("placeholder", t(node.dataset.i18nPlaceholder)));
  const activeLang = localeRuntime.current || "zh-Hans";
  document.querySelectorAll("[data-href-en]").forEach((node) => {
    node.href = activeLang === "en" ? node.dataset.hrefEn : (node.dataset.hrefZhHans || node.dataset.hrefEn);
  });
  if (typeof syncHomeHeroRichContent === "function") syncHomeHeroRichContent();
  if (typeof syncHomeHeroSisterSites === "function") syncHomeHeroSisterSites();
  if (document.body?.classList.contains("data-loading") || document.body?.classList.contains("map-loading")) {
    document.body.dataset.loadingText = t("ui.loadingPill");
  }
}
