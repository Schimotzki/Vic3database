// The toolbar lives outside the panels so it remains available while the map is shown.
const mapToolMobileViews = { stateStatistics: "config", incorporation: "config" };
let incorporationShareFeedbackTimer = 0;

function renderMapToolMobileNavigation(tool) {
  const layout = document.querySelector(".layout");
  if (!layout) return;
  let nav = layout.querySelector("[data-map-tool-mobile-nav]");
  if (!nav) {
    nav = document.createElement("nav");
    nav.className = "map-tool-mobile-nav";
    nav.dataset.mapToolMobileNav = "";
    layout.prepend(nav);
  }
  const current = mapToolMobileViews[tool];
  const options = tool === "stateStatistics" ? ["config", "map", "result"] : ["config", "map"];
  const labels = { config: t("map.tools.config"), map: t("map.tools.map"), result: t("board.stateStatistics.result") };
  nav.setAttribute("aria-label", t("map.tools.navigation", "工具视图"));
  nav.innerHTML = options.map((option) => `<button type="button" data-map-tool-view="${option}" aria-pressed="${String(option === current)}">${escapeHtml(labels[option])}</button>`).join("");
  document.body.dataset.mapToolMobileView = current;
  nav.querySelectorAll("[data-map-tool-view]").forEach((button) => button.addEventListener("click", () => {
    mapToolMobileViews[tool] = button.dataset.mapToolView;
    document.body.dataset.mapToolMobileView = button.dataset.mapToolView;
    nav.querySelectorAll("[data-map-tool-view]").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    if (button.dataset.mapToolView === "map" && mapRuntime.ready) requestAnimationFrame(() => {
      if (mapRuntime.toolNeedsInitialFit) {
        resetMapTransform();
        mapRuntime.toolNeedsInitialFit = false;
      }
      paintMapCanvas();
    });
  }));
}

function incorporationCalculatorCandidates(country) {
  const candidates = new Map();
  const add = (cultureKey, source) => {
    if (!cultureKey) return;
    const current = candidates.get(cultureKey) || { key: cultureKey, sources: [] };
    current.sources.push(source);
    candidates.set(cultureKey, current);
  };
  for (const key of country?.primaryCultures || []) add(key, { kind: "primary" });
  for (const path of [...(country?.primaryCultureExpansionPaths || []), ...(country?.primaryCultureConditionalPaths || [])]) {
    add(path.culture, { kind: "path", content_id: path.content_id, source_file: path.source_file, source_line: path.source_line });
  }
  for (const group of country?.primaryCultureOptionGroups || []) {
    for (const option of group.options || []) {
      for (const key of option.added_primary_cultures || []) add(key, { kind: "option", group_id: group.id, option_id: option.id, source_file: group.source_file || "" });
    }
  }
  return [...candidates.values()];
}

function incorporationCalculatorAllCultures() {
  return cultures.map((culture) => ({ key: culture.key, sources: [{ kind: "culture-board" }] }));
}

function incorporationCalculatorCandidateLabel(candidate) {
  return entityText(byCulture.get(candidate.key) || { key: candidate.key }) || candidate.key;
}

function incorporationCalculatorCandidateSourceBadge(candidate) {
  const kinds = new Set((candidate?.sources || []).map((s) => s.kind));
  if (kinds.has("primary")) return t("board.culture.incorporation.sourcePrimary", "开局");
  if (kinds.has("path")) return t("board.culture.incorporation.sourcePath", "扩展");
  if (kinds.has("option")) return t("board.culture.incorporation.sourceOption", "选项");
  return "";
}

function incorporationCalculatorSearchText(culture) {
  const label = incorporationCalculatorCandidateLabel({ key: culture.key });
  const pinyin = window.pinyinPro?.pinyin
    ? window.pinyinPro.pinyin(label, { toneType: "none", type: "array" }).join("")
    : "";
  return [label, culture.key, pinyin].join(" ").toLocaleLowerCase();
}

function incorporationCalculatorCountryLabel(country) {
  return (typeof countryStartName === "function" ? countryStartName(country, country?.tag || "") : entityText(country, "name", country?.tag || "")) || country?.tag || "";
}

function incorporationCalculatorCountrySearchText(country) {
  const baseName = entityText(country, "name", country?.tag || "") || "";
  const startName = incorporationCalculatorCountryLabel(country);
  const label = [baseName, startName].filter((name, index, list) => name && list.indexOf(name) === index).join(" ") || country?.tag || "";
  const pinyin = window.pinyinPro?.pinyin
    ? window.pinyinPro.pinyin(label, { toneType: "none", type: "array" }).join("")
    : "";
  return [label, country?.tag, pinyin].join(" ").toLocaleLowerCase();
}

function incorporationCalculatorResultTitle(stateRegion, relation) {
  const homeland = relation.culture ? entityText(relation.culture) || relation.culture.key : t("map.cultureIncorporation.match", "匹配文化");
  return `${entityText(stateRegion) || stateRegion.key} · ${countryIncorporationLabel(relation.years)} · ${homeland}`;
}

function incorporationCalculatorInitializeFromCountry(tag) {
  const country = byTag.get(tag);
  if (!country) return;
  state.incorporationCalculatorCountryTag = tag;
  state.incorporationCalculatorCountrySearch = "";
  state.incorporationCalculatorCultures = new Set(country.primaryCultures || []);
  state.incorporationCalculatorAppliedCultures.clear();
  state.incorporationCalculatorCandidateCultures = new Map(incorporationCalculatorCandidates(country).map((item) => [item.key, item]));
  state.incorporationCalculatorSearch = "";
  state.incorporationCalculatorYearFilter = null;
  state.incorporationCalculatorInspectedState = "";
}

function incorporationCalculatorSelectCountry(tag) {
  if (!tag || !byTag.has(tag)) return;
  incorporationCalculatorInitializeFromCountry(tag);
  renderCultureIncorporationCalculator();
  renderMapControls();
  if (mapRuntime.ready) {
    ensureMapLayer();
    paintMapCanvas();
  }
}

function incorporationCalculatorClearCountry() {
  state.incorporationCalculatorCountryTag = "";
  state.incorporationCalculatorCountrySearch = "";
  state.incorporationCalculatorCandidateCultures.clear();
  renderCultureIncorporationCalculator();
}

function incorporationCalculatorSelectAllCandidates() {
  for (const key of state.incorporationCalculatorCandidateCultures?.keys() || []) {
    if (byCulture.has(key)) state.incorporationCalculatorCultures.add(key);
  }
  renderCultureIncorporationCalculator();
  renderMapControls();
}

function incorporationCalculatorToggleCulture(key) {
  if (!key || !byCulture.has(key)) return;
  if (state.incorporationCalculatorCultures.has(key)) state.incorporationCalculatorCultures.delete(key);
  else state.incorporationCalculatorCultures.add(key);
  renderCultureIncorporationCalculator();
  renderMapControls();
}

function incorporationCalculatorClear() {
  state.incorporationCalculatorCultures.clear();
  renderCultureIncorporationCalculator();
  renderMapControls();
}

function incorporationCalculatorToggleSetFilter(field, key, group) {
  if (!key || !state[field]) return;
  if (state[field].has(key)) state[field].delete(key);
  else state[field].add(key);
  state.incorporationCalculatorFiltersOpen = true;
  if (group) state.incorporationCalculatorFilterGroupsOpen[group] = true;
  renderCultureIncorporationCalculator();
}

function incorporationCalculatorSetTradition(key, group) {
  state.incorporationCalculatorFilterTradition = state.incorporationCalculatorFilterTradition === key ? "" : key;
  state.incorporationCalculatorFiltersOpen = true;
  if (group) state.incorporationCalculatorFilterGroupsOpen[group] = true;
  renderCultureIncorporationCalculator();
}

function incorporationCalculatorToggleHomelandEffect(id) {
  if (!id) return;
  if (state.incorporationCalculatorHomelandEffects.has(id)) state.incorporationCalculatorHomelandEffects.delete(id);
  else state.incorporationCalculatorHomelandEffects.add(id);
  renderCultureIncorporationCalculator();
}

function incorporationCalculatorClearHomelandEffects() {
  state.incorporationCalculatorHomelandEffects.clear();
  renderCultureIncorporationCalculator();
}

function incorporationCalculatorToggleTraditionEffect(id) {
  if (!id) return;
  if (state.incorporationCalculatorTraditionEffects.has(id)) state.incorporationCalculatorTraditionEffects.delete(id);
  else state.incorporationCalculatorTraditionEffects.add(id);
  renderCultureIncorporationCalculator();
}

function incorporationCalculatorClearTraditionEffects() {
  state.incorporationCalculatorTraditionEffects.clear();
  renderCultureIncorporationCalculator();
}

function incorporationCalculatorCloneManualTraditions(map) {
  const copy = new Map();
  for (const [key, set] of map?.entries?.() || []) {
    if (set && set.size) copy.set(key, new Set(set));
  }
  return copy;
}

function incorporationCalculatorManualTraditionsCount(map) {
  let total = 0;
  for (const set of map?.values?.() || []) total += set?.size || 0;
  return total;
}

function incorporationCalculatorManualTraditionsEqual(a, b) {
  const sigA = typeof incorporationCalculatorManualTraditionsSignature === "function"
    ? incorporationCalculatorManualTraditionsSignature(a)
    : "";
  const sigB = typeof incorporationCalculatorManualTraditionsSignature === "function"
    ? incorporationCalculatorManualTraditionsSignature(b)
    : "";
  return sigA === sigB;
}

function incorporationCalculatorToggleManualTradition(cultureKey, traditionKey) {
  if (!cultureKey || !traditionKey || !byCulture.has(cultureKey)) return;
  const current = state.incorporationCalculatorManualTraditions.get(cultureKey) || new Set();
  if (current.has(traditionKey)) {
    current.delete(traditionKey);
    if (!current.size) state.incorporationCalculatorManualTraditions.delete(cultureKey);
  } else {
    current.add(traditionKey);
    state.incorporationCalculatorManualTraditions.set(cultureKey, current);
  }
  state.incorporationCalculatorManualTraditionsOpen = true;
  renderCultureIncorporationCalculator();
}

function incorporationCalculatorClearManualTraditions() {
  state.incorporationCalculatorManualTraditions.clear();
  renderCultureIncorporationCalculator();
}

function incorporationCalculatorTraditionLabel(key) {
  const trait = typeof cultureTraitByKey !== "undefined" ? cultureTraitByKey.get(key) : null;
  return (trait ? entityText(trait) : "") || key;
}

function incorporationCalculatorTraditionEffectTitle(effect) {
  const lang = typeof currentLocale === "function" ? currentLocale() : (state.locale || "zh-Hans");
  if (String(lang).startsWith("en")) return effect.title_en || effect.title_zh || effect.content_id || effect.id;
  return effect.title_zh || effect.title_en || effect.content_id || effect.id;
}

function incorporationCalculatorTraditionEffectSummary(effect) {
  if (effect.dynamic_scope) {
    const lang = typeof currentLocale === "function" ? currentLocale() : (state.locale || "zh-Hans");
    return String(lang).startsWith("en") ? (effect.note_en || effect.note_zh || "") : (effect.note_zh || effect.note_en || "");
  }
  const parts = [];
  for (const action of effect.actions || []) {
    const culturesLabel = incorporationCalculatorCultureLabels(action.cultures || []);
    const traditionLabel = incorporationCalculatorTraditionLabel(action.tradition);
    if (action.kind === "add") {
      parts.push(t("board.culture.incorporation.addedTradition", { cultures: culturesLabel, tradition: traditionLabel }));
    } else if (action.kind === "remove") {
      parts.push(t("board.culture.incorporation.removedTradition", { cultures: culturesLabel, tradition: traditionLabel }));
    }
  }
  return parts.join(t("board.culture.incorporation.summarySeparator", "；"));
}

function incorporationCalculatorTraditionEffectIsRelevant(effect, relevantKeys) {
  if (!relevantKeys?.size) return false;
  for (const action of effect.actions || []) {
    for (const key of action.cultures || []) if (relevantKeys.has(key)) return true;
  }
  return false;
}

function incorporationCalculatorClearFilters() {
  state.incorporationCalculatorFilterHeritageGroups.clear();
  state.incorporationCalculatorFilterHeritages.clear();
  state.incorporationCalculatorFilterLanguageGroups.clear();
  state.incorporationCalculatorFilterLanguages.clear();
  state.incorporationCalculatorFilterTradition = "";
  state.incorporationCalculatorFiltersOpen = false;
  state.incorporationCalculatorFilterGroupsOpen = {
    heritage: false,
    language: false,
    tradition: false,
  };
}

function incorporationCalculatorSetYearFilter(years) {
  const num = Number(years);
  if (![2, 5, 10, 15, 25].includes(num)) return;
  state.incorporationCalculatorYearFilter = state.incorporationCalculatorYearFilter === num ? null : num;
  renderCultureIncorporationCalculator();
  renderMapControls();
  if (mapRuntime.ready) {
    ensureMapLayer();
    paintMapCanvas();
  }
}

function incorporationCalculatorInspectState(stateKey) {
  if (!stateKey || !byStateRegion.has(stateKey)) return;
  const target = byStateRegion.get(stateKey);
  if (!target || isSeaStateRegion(target)) return;
  state.incorporationCalculatorInspectedState = state.incorporationCalculatorInspectedState === stateKey ? "" : stateKey;
  renderCultureIncorporationCalculator();
  if (mapRuntime.ready) paintMapCanvas();
}

function incorporationCalculatorSetsEqual(a, b) {
  const sa = a || new Set();
  const sb = b || new Set();
  if (sa.size !== sb.size) return false;
  for (const item of sa) if (!sb.has(item)) return false;
  return true;
}

function incorporationCalculatorIsDirty() {
  return !incorporationCalculatorSetsEqual(state.incorporationCalculatorCultures, state.incorporationCalculatorAppliedCultures)
    || !incorporationCalculatorSetsEqual(state.incorporationCalculatorHomelandEffects, state.incorporationCalculatorAppliedHomelandEffects)
    || !incorporationCalculatorSetsEqual(state.incorporationCalculatorTraditionEffects, state.incorporationCalculatorAppliedTraditionEffects)
    || !incorporationCalculatorManualTraditionsEqual(state.incorporationCalculatorManualTraditions, state.incorporationCalculatorAppliedManualTraditions);
}

function incorporationCalculatorStart() {
  state.incorporationCalculatorAppliedCultures = new Set(state.incorporationCalculatorCultures);
  state.incorporationCalculatorAppliedHomelandEffects = new Set(state.incorporationCalculatorHomelandEffects);
  state.incorporationCalculatorAppliedTraditionEffects = new Set(state.incorporationCalculatorTraditionEffects);
  state.incorporationCalculatorAppliedManualTraditions = incorporationCalculatorCloneManualTraditions(state.incorporationCalculatorManualTraditions);
  state.incorporationCalculatorYearFilter = null;
  render();
  // On narrow screens the result is on the map tab: show it so the click visibly does something.
  document.querySelector('[data-map-tool-mobile-nav] [data-map-tool-view="map"]')?.click();
}

function clearCultureIncorporationCalculatorState() {
  state.incorporationCalculatorCultures.clear();
  state.incorporationCalculatorAppliedCultures.clear();
  state.incorporationCalculatorCandidateCultures.clear();
  state.incorporationCalculatorHomelandEffects.clear();
  state.incorporationCalculatorAppliedHomelandEffects.clear();
  state.incorporationCalculatorTraditionEffects.clear();
  state.incorporationCalculatorAppliedTraditionEffects.clear();
  state.incorporationCalculatorManualTraditions.clear();
  state.incorporationCalculatorAppliedManualTraditions.clear();
  incorporationCalculatorClearFilters();
  state.incorporationCalculatorSearch = "";
  state.incorporationCalculatorCountryTag = "";
  state.incorporationCalculatorCountrySearch = "";
  state.incorporationCalculatorEffectSearch = "";
  state.incorporationCalculatorEffectsOpen = null;
  state.incorporationCalculatorTraditionEffectsOpen = null;
  state.incorporationCalculatorManualTraditionsOpen = false;
  state.incorporationCalculatorYearFilter = null;
  state.incorporationCalculatorInspectedState = "";
  renderMapCultureContext();
}

function cultureIncorporationRoutePath() {
  const params = new URLSearchParams();
  if (state.incorporationCalculatorCountryTag) {
    params.set("country", state.incorporationCalculatorCountryTag);
  }
  const activeCultures = state.incorporationCalculatorAppliedCultures?.size
    ? [...state.incorporationCalculatorAppliedCultures]
    : [...(state.incorporationCalculatorCultures || [])];
  if (activeCultures.length) {
    params.set("cultures", activeCultures.join(","));
  }
  const activeEffects = state.incorporationCalculatorAppliedHomelandEffects?.size
    ? [...state.incorporationCalculatorAppliedHomelandEffects]
    : [...(state.incorporationCalculatorHomelandEffects || [])];
  if (activeEffects.length) {
    params.set("effects", activeEffects.join(","));
  }
  const activeTradEffects = state.incorporationCalculatorAppliedTraditionEffects?.size
    ? [...state.incorporationCalculatorAppliedTraditionEffects]
    : [...(state.incorporationCalculatorTraditionEffects || [])];
  if (activeTradEffects.length) {
    params.set("trad_effects", activeTradEffects.join(","));
  }
  const activeManualMap = incorporationCalculatorManualTraditionsCount(state.incorporationCalculatorAppliedManualTraditions)
    ? state.incorporationCalculatorAppliedManualTraditions
    : state.incorporationCalculatorManualTraditions;
  const activeManualSig = typeof incorporationCalculatorManualTraditionsSignature === "function"
    ? incorporationCalculatorManualTraditionsSignature(activeManualMap)
    : "";
  if (activeManualSig) {
    params.set("manual_trad", activeManualSig);
  }
  const qs = params.toString();
  return qs ? `/culture/incorporation?${qs}` : "/culture/incorporation";
}

function applyCultureIncorporationQuery(query) {
  if (!query) return false;
  clearCultureIncorporationCalculatorState();
  const rawCountry = String(query.get("country") || "").trim().toUpperCase();
  if (rawCountry && typeof byTag !== "undefined" && byTag.has(rawCountry)) {
    const country = byTag.get(rawCountry);
    state.incorporationCalculatorCountryTag = rawCountry;
    state.incorporationCalculatorCandidateCultures = new Map(incorporationCalculatorCandidates(country).map((item) => [item.key, item]));
    if (!query.has("cultures")) {
      state.incorporationCalculatorCultures = new Set((country.primaryCultures || []).filter((k) => byCulture.has(k)));
    }
  }
  if (query.has("cultures")) {
    const list = (query.get("cultures") || "").split(",").map((s) => s.trim()).filter((k) => k && byCulture.has(k));
    state.incorporationCalculatorCultures = new Set(list);
  }
  if (query.has("effects")) {
    const validIds = new Set(incorporationCalculatorFixedHomelandEffects().map((e) => e.id));
    const list = (query.get("effects") || "").split(",").map((s) => s.trim()).filter((id) => id && validIds.has(id));
    state.incorporationCalculatorHomelandEffects = new Set(list);
  }
  if (query.has("trad_effects") && typeof incorporationCalculatorTraditionEffectsList === "function") {
    const validIds = new Set(incorporationCalculatorTraditionEffectsList().filter((e) => !e.dynamic_scope).map((e) => e.id));
    const list = (query.get("trad_effects") || "").split(",").map((s) => s.trim()).filter((id) => id && validIds.has(id));
    state.incorporationCalculatorTraditionEffects = new Set(list);
  }
  if (query.has("manual_trad")) {
    const entries = (query.get("manual_trad") || "").split(",").map((s) => s.trim()).filter(Boolean);
    for (const entry of entries) {
      const [cultureKey, tradsRaw] = entry.split(":");
      if (!cultureKey || !tradsRaw || !byCulture.has(cultureKey)) continue;
      const trads = tradsRaw.split("+").map((k) => k.trim()).filter((k) => k && (typeof cultureTraitByKey === "undefined" || !cultureTraitByKey.size || cultureTraitByKey.has(k)));
      if (trads.length) state.incorporationCalculatorManualTraditions.set(cultureKey, new Set(trads));
    }
  }
  if (state.incorporationCalculatorCultures.size) {
    state.incorporationCalculatorAppliedCultures = new Set(state.incorporationCalculatorCultures);
    state.incorporationCalculatorAppliedHomelandEffects = new Set(state.incorporationCalculatorHomelandEffects);
    state.incorporationCalculatorAppliedTraditionEffects = new Set(state.incorporationCalculatorTraditionEffects);
    state.incorporationCalculatorAppliedManualTraditions = incorporationCalculatorCloneManualTraditions(state.incorporationCalculatorManualTraditions);
  }
  return true;
}

function incorporationCalculatorCopyShareLink(root) {
  const path = cultureIncorporationRoutePath();
  const base = window.location.href.split("#")[0];
  const fullUrl = `${base}#${path}`;
  navigator.clipboard?.writeText(fullUrl).catch(() => {});
  const toast = root?.querySelector("[data-incorporation-share-toast]");
  if (toast) {
    toast.hidden = false;
    clearTimeout(incorporationShareFeedbackTimer);
    incorporationShareFeedbackTimer = setTimeout(() => {
      toast.hidden = true;
    }, 2000);
  }
}

function incorporationCalculatorFilterMatches(culture) {
  const heritage = culture?.heritage || {};
  const language = culture?.language || {};
  if (state.incorporationCalculatorFilterHeritageGroups.size && !state.incorporationCalculatorFilterHeritageGroups.has(heritage.group_key)) return false;
  if (state.incorporationCalculatorFilterHeritages.size && !state.incorporationCalculatorFilterHeritages.has(heritage.key)) return false;
  if (state.incorporationCalculatorFilterLanguageGroups.size && !state.incorporationCalculatorFilterLanguageGroups.has(language.group_key)) return false;
  if (state.incorporationCalculatorFilterLanguages.size && !state.incorporationCalculatorFilterLanguages.has(language.key)) return false;
  if (state.incorporationCalculatorFilterTradition && !(culture.traditions || []).some((item) => item.key === state.incorporationCalculatorFilterTradition)) return false;
  return true;
}

function incorporationCalculatorFilterActive() {
  return state.incorporationCalculatorFilterHeritageGroups.size
    || state.incorporationCalculatorFilterHeritages.size
    || state.incorporationCalculatorFilterLanguageGroups.size
    || state.incorporationCalculatorFilterLanguages.size
    || Boolean(state.incorporationCalculatorFilterTradition);
}

function incorporationCalculatorFilterOptions(selector) {
  const values = new Map();
  for (const culture of cultures) {
    const selected = selector(culture);
    const list = Array.isArray(selected) ? selected : (selected ? [selected] : []);
    for (const value of list) {
      if (value?.key && !values.has(value.key)) values.set(value.key, value);
    }
  }
  return [...values.values()].sort((left, right) => localizedCompare(entityText(left) || left.key, entityText(right) || right.key));
}

function incorporationCalculatorFilteredCultures(candidateKeys) {
  const search = String(state.incorporationCalculatorSearch || "").trim().toLocaleLowerCase();
  if (!incorporationCalculatorFilterActive() && !search) return [];
  return cultures
    .filter(incorporationCalculatorFilterMatches)
    .filter((culture) => !search || incorporationCalculatorSearchText(culture).includes(search))
    .filter((culture) => !candidateKeys.has(culture.key) && !state.incorporationCalculatorCultures.has(culture.key))
    .sort((left, right) => localizedCompare(entityText(left) || left.key, entityText(right) || right.key));
}

function incorporationCalculatorFilteredCulturesForDisplay(candidateKeys) {
  const filtered = incorporationCalculatorFilteredCultures(candidateKeys);
  if (filtered.length) return filtered;
  if (String(state.incorporationCalculatorSearch || "").trim()) return [];
  if (!incorporationCalculatorFilterActive()) return [];
  return cultures
    .filter(incorporationCalculatorFilterMatches)
    .filter((culture) => !state.incorporationCalculatorCultures.has(culture.key))
    .sort((left, right) => localizedCompare(entityText(left) || left.key, entityText(right) || right.key));
}

function incorporationCalculatorFixedHomelandEffects() {
  return cultureHomelandEffects.filter((effect) => !effect.dynamic_scope && effect.actions?.some((action) => action.state_regions.length));
}

function incorporationCalculatorDynamicHomelandEffects() {
  return cultureHomelandEffects.filter((effect) => effect.dynamic_scope);
}

let incorporationEffectTitleChunkPromise = null;

function incorporationCalculatorEnsureEffectTitleChunks() {
  if (typeof isDataChunkPending !== "function" || typeof ensureDataChunks !== "function") return;
  const pending = ["event", "content"].filter((key) => isDataChunkPending(key));
  if (!pending.length || incorporationEffectTitleChunkPromise) return;
  incorporationEffectTitleChunkPromise = ensureDataChunks(pending, { preserveState: true, silent: true })
    .catch(() => {})
    .then(() => {
      incorporationEffectTitleChunkPromise = null;
      if (state.view === "culture" && state.detailKind === "cultureIncorporation") renderCultureIncorporationCalculator();
    });
}

function incorporationCalculatorEffectTitle(effect) {
  const id = effect.content_id || "";
  const kind = effect.content_kind || "";
  let text = "";
  if (kind === "event" && typeof eventByKey !== "undefined" && typeof eventText === "function") {
    text = eventText(eventByKey.get(id), "title", "");
  } else if (kind === "journal" && typeof journalByKey !== "undefined" && typeof journalText === "function") {
    text = journalText(journalByKey.get(id), "name", "");
  } else if (kind === "decision" && typeof decisionByKey !== "undefined" && typeof decisionText === "function") {
    text = decisionText(decisionByKey.get(id), "name", "");
  }
  if (text && typeof readableContentText === "function") text = readableContentText(text);
  if (text) return text;
  const source = effect.localization_key ? t(effect.localization_key, "") : "";
  return source && source !== effect.localization_key ? source : id;
}

function incorporationCalculatorEffectDuplicateMeta(effects) {
  const groups = new Map();
  for (const effect of effects) {
    const title = incorporationCalculatorEffectTitle(effect);
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(effect);
  }
  const meta = new Map();
  for (const group of groups.values()) {
    if (group.length > 1) group.forEach((effect, index) => meta.set(effect.id, index + 1));
  }
  return meta;
}

function incorporationCalculatorEffectTitleHtml(effect, duplicateMeta) {
  const number = duplicateMeta?.get(effect.id);
  const suffix = number ? `<span class="mt-dup-index">${escapeHtml(t("ui.parenthetical", { value: String(number) }))}</span>` : "";
  return `${escapeHtml(incorporationCalculatorEffectTitle(effect))}${suffix}`;
}

function incorporationCalculatorCultureLabels(keys) {
  return (keys || []).map((key) => entityText(byCulture.get(key) || { key }) || key).join(t("ui.listSeparator"));
}

function incorporationCalculatorEffectSummary(effect) {
  const actions = effect.actions || [];
  const added = [...new Set(actions.flatMap((action) => action.added_cultures || []))];
  const removed = [...new Set(actions.flatMap((action) => action.removed_cultures || []))];
  const states = [...new Set(actions.flatMap((action) => action.state_regions || []))];
  const parts = [];
  if (added.length) parts.push(t("board.culture.incorporation.addedHomeland", { cultures: incorporationCalculatorCultureLabels(added) }));
  if (removed.length) parts.push(t("board.culture.incorporation.removedHomeland", { cultures: incorporationCalculatorCultureLabels(removed) }));
  if (states.length) parts.push(t("board.culture.incorporation.fixedRegions", { count: localizedNumber(states.length) }));
  return parts.join(t("board.culture.incorporation.summarySeparator", "；"));
}

function incorporationCalculatorEffectIsRelevant(effect, relevantKeys) {
  if (!relevantKeys.size) return false;
  for (const action of effect.actions || []) {
    for (const key of action.added_cultures || []) if (relevantKeys.has(key)) return true;
    for (const key of action.removed_cultures || []) if (relevantKeys.has(key)) return true;
  }
  return false;
}

function incorporationCalculatorComputeSummary() {
  const applied = [...(state.incorporationCalculatorAppliedCultures || [])]
    .map((key) => {
      const base = byCulture.get(key);
      if (!base) return null;
      return typeof incorporationCalculatorEffectiveCulture === "function"
        ? incorporationCalculatorEffectiveCulture(base, true)
        : base;
    })
    .filter(Boolean);
  if (!applied.length || typeof landStateRegions === "undefined" || typeof countryIncorporationForStateRegion !== "function") {
    return null;
  }
  const tiers = new Map([2, 5, 10, 15, 25].map((y) => [y, { years: y, count: 0, population: 0, arableLand: 0, regions: [] }]));
  let totalStates = 0;
  let totalPopulation = 0;
  let totalArableLand = 0;
  for (const stateRegion of landStateRegions) {
    if (!stateRegion?.key) continue;
    totalStates += 1;
    const pop = Number(stateRegion.starting_population) || 0;
    const arable = Number(stateRegion.arable_land) || 0;
    totalPopulation += pop;
    totalArableLand += arable;
    const rawHomelands = typeof incorporationCalculatorHomelandCulturesForStateRegion === "function"
      ? incorporationCalculatorHomelandCulturesForStateRegion(stateRegion)
      : (stateRegion.homeland_cultures || []).map((c) => byCulture.get(c?.key || c) || c).filter(Boolean);
    const homelandCultures = typeof incorporationCalculatorEffectiveCulture === "function"
      ? rawHomelands.map((culture) => incorporationCalculatorEffectiveCulture(culture, true))
      : rawHomelands;
    const relation = countryIncorporationForStateRegion(stateRegion, null, applied, homelandCultures);
    const tier = tiers.get(relation.years) || tiers.get(25);
    tier.count += 1;
    tier.population += pop;
    tier.arableLand += arable;
    tier.regions.push({ stateRegion, population: pop, arableLand: arable, relation });
  }
  for (const tier of tiers.values()) {
    tier.regions.sort((a, b) => b.population - a.population);
  }
  const fastStates = (tiers.get(2)?.count || 0) + (tiers.get(5)?.count || 0) + (tiers.get(10)?.count || 0);
  const fastPop = (tiers.get(2)?.population || 0) + (tiers.get(5)?.population || 0) + (tiers.get(10)?.population || 0);
  return {
    totalStates,
    totalPopulation,
    totalArableLand,
    fastStates,
    fastPop,
    fastPopShare: totalPopulation > 0 ? (fastPop / totalPopulation) * 100 : 0,
    tiers,
  };
}

function incorporationCalculatorTierCounts() {
  const summary = incorporationCalculatorComputeSummary();
  if (!summary) return null;
  const counts = {};
  for (const [years, tier] of summary.tiers) counts[years] = tier.count;
  return counts;
}

function incorporationCalculatorFormatPercent(value) {
  return `${Number(value || 0).toFixed(1)}%`;
}

function incorporationCalculatorRelationReason(primaryCultures, homelandCulture, years) {
  if (!primaryCultures?.length || !homelandCulture) return "";
  if (years === 2) return t("board.culture.incorporation.reasonPrimary", "同为主流文化本土");
  if (years === 5) return t("board.culture.incorporation.reasonBoth", "同传承且同语言");
  if (years === 10) {
    const sameHeritage = primaryCultures.some((p) => p?.heritage?.key && p.heritage.key === homelandCulture.heritage?.key);
    return sameHeritage
      ? t("board.culture.incorporation.reasonHeritage", "同传承")
      : t("board.culture.incorporation.reasonLanguage", "同语言");
  }
  if (years === 15) {
    const homelandTraditions = new Set(
      (homelandCulture.traditions || [])
        .map((item) => item?.key || (typeof item === "string" ? item : ""))
        .filter(Boolean),
    );
    const sameHG = primaryCultures.some((p) => p?.heritage?.group_key && p.heritage.group_key === homelandCulture.heritage?.group_key);
    const sameLG = primaryCultures.some((p) => p?.language?.group_key && p.language.group_key === homelandCulture.language?.group_key);
    const sameTradition = homelandTraditions.size > 0 && primaryCultures.some((p) => (p?.traditions || []).some((item) => {
      const key = item?.key || (typeof item === "string" ? item : "");
      return Boolean(key && homelandTraditions.has(key));
    }));
    const reasons = [];
    if (sameHG) reasons.push(t("board.culture.incorporation.reasonHeritageGroup", "同传承组"));
    if (sameLG) reasons.push(t("board.culture.incorporation.reasonLanguageGroup", "同语言组"));
    if (sameTradition) reasons.push(t("board.culture.incorporation.reasonTradition", "同传统"));
    return reasons.join(t("ui.listSeparator", "、"));
  }
  return t("board.culture.incorporation.reasonNone", "无共同传承组、语言组或传统");
}

function renderIncorporationCountryCardHtml() {
  if (typeof countries === "undefined" || !countries.length) return "";
  const selectedCountry = state.incorporationCalculatorCountryTag ? byTag.get(state.incorporationCalculatorCountryTag) : null;
  const query = String(state.incorporationCalculatorCountrySearch || "").trim().toLocaleLowerCase();
  const matches = query
    ? countries
      .filter((country) => country?.tag && incorporationCalculatorCountrySearchText(country).includes(query))
      .sort((a, b) => {
        const as = a.existsAtStart === "是" || a.existsAtStart === true ? 0 : 1;
        const bs = b.existsAtStart === "是" || b.existsAtStart === true ? 0 : 1;
        if (as !== bs) return as - bs;
        return localizedCompare(incorporationCalculatorCountryLabel(a), incorporationCalculatorCountryLabel(b));
      })
      .slice(0, 8)
    : [];
  const candidateHtml = matches.length
    ? matches.map((country) => `<button type="button" class="cs-country-candidate-btn" data-incorporation-select-country="${escapeHtml(country.tag)}"><span class="cs-tag-mono">${escapeHtml(country.tag)}</span><span>${escapeHtml(incorporationCalculatorCountryLabel(country))}</span></button>`).join("")
    : (query ? `<span class="empty">${escapeHtml(t("board.country.empty", "没有匹配结果。"))}</span>` : "");
  return `<section class="mt-card" data-incorporation-country-card>
    <div class="mt-card-head">
      <h3>${escapeHtml(t("board.culture.incorporation.countryLoad", "从国家快速载入"))}</h3>
    </div>
    ${selectedCountry
      ? `<div class="mt-country-selected">
          <button type="button" class="mt-pill-btn mt-pill-country" data-incorporation-clear-country title="${escapeHtml(t("board.culture.incorporation.clearCountryHint", "点击清除参考国家"))}" aria-label="${escapeHtml(incorporationCalculatorCountryLabel(selectedCountry))}">
            <span class="mt-tag-mono">${escapeHtml(selectedCountry.tag)}</span>
            <span>${escapeHtml(incorporationCalculatorCountryLabel(selectedCountry))}</span>
            <span aria-hidden="true">×</span>
          </button>
        </div>`
      : `<div class="mt-country-row">
          <input class="mt-search-input" type="search" data-incorporation-country-search value="${escapeHtml(state.incorporationCalculatorCountrySearch)}" placeholder="${escapeHtml(t("board.culture.incorporation.countrySearchPlaceholder", "搜索国家名或 TAG"))}" autocomplete="off">
          <div class="mt-country-candidates">${candidateHtml}</div>
        </div>`}
  </section>`;
}

function renderIncorporationInspectorCardHtml() {
  const key = state.incorporationCalculatorInspectedState;
  if (!key) return "";
  const stateRegion = byStateRegion.get(key);
  if (!stateRegion || isSeaStateRegion(stateRegion)) return "";
  const appliedCultures = [...(state.incorporationCalculatorAppliedCultures || [])]
    .map((k) => {
      const base = byCulture.get(k);
      if (!base) return null;
      return typeof incorporationCalculatorEffectiveCulture === "function"
        ? incorporationCalculatorEffectiveCulture(base, true)
        : base;
    })
    .filter(Boolean);
  const baseHomelandKeys = new Set((stateRegion.homeland_cultures || []).map((c) => c?.key || c).filter(Boolean));
  const rawEffectiveHomelands = typeof incorporationCalculatorHomelandCulturesForStateRegion === "function"
    ? incorporationCalculatorHomelandCulturesForStateRegion(stateRegion)
    : [...baseHomelandKeys].map((k) => byCulture.get(k) || { key: k });
  const effectiveHomelands = typeof incorporationCalculatorEffectiveCulture === "function"
    ? rawEffectiveHomelands.map((culture) => incorporationCalculatorEffectiveCulture(culture, true))
    : rawEffectiveHomelands;
  const effectiveKeys = new Set(effectiveHomelands.map((c) => c.key));
  const removedKeys = [...baseHomelandKeys].filter((k) => !effectiveKeys.has(k));
  const relation = appliedCultures.length && typeof countryIncorporationForStateRegion === "function"
    ? countryIncorporationForStateRegion(stateRegion, null, appliedCultures, effectiveHomelands)
    : null;
  const homelandRows = [
    ...effectiveHomelands.map((culture) => {
      const years = appliedCultures.length && typeof countryIncorporationYearsForCulture === "function"
        ? countryIncorporationYearsForCulture(appliedCultures, culture)
        : null;
      const isAdded = !baseHomelandKeys.has(culture.key);
      const isSelected = state.incorporationCalculatorCultures.has(culture.key);
      const reason = years ? incorporationCalculatorRelationReason(appliedCultures, culture, years) : "";
      const metaLine = years ? `${years}${t("board.culture.incorporation.yearUnit", "年")}${reason ? ` · ${reason}` : ""}` : "";
      return `<div class="mt-inspect-row">
        <div class="mt-inspect-row-top">
          <span class="mt-card-title-group">
            <span>${escapeHtml(entityText(culture) || culture.key)}</span>
            ${isAdded ? `<span class="mt-relevant-pill">${escapeHtml(t("board.culture.incorporation.effectAdded", "事件新增"))}</span>` : ""}
          </span>
          <button type="button" class="mt-inline-btn${isSelected ? " is-active" : ""}" data-incorporation-inspect-toggle-culture="${escapeHtml(culture.key)}" aria-pressed="${String(isSelected)}">${escapeHtml(isSelected ? t("board.culture.incorporation.selectedShort", "已选") : `+ ${t("board.culture.incorporation.add", "加入")}`)}</button>
        </div>
        ${metaLine ? `<div class="mt-inspect-row-sub">${escapeHtml(metaLine)}</div>` : ""}
      </div>`;
    }),
    ...removedKeys.map((cultureKey) => {
      const culture = byCulture.get(cultureKey) || { key: cultureKey };
      return `<div class="mt-inspect-row" style="opacity:0.65">
        <div class="mt-inspect-row-top">
          <span><s>${escapeHtml(entityText(culture) || cultureKey)}</s></span>
          <span class="mt-state-mini-meta">${escapeHtml(t("board.culture.incorporation.effectRemoved", "事件移除"))}</span>
        </div>
      </div>`;
    }),
  ].join("");
  return `<section class="mt-card mt-inspector-card" data-incorporation-inspector>
    <div class="mt-card-head">
      <div class="mt-card-title-group">
        <h3>${escapeHtml(entityText(stateRegion) || stateRegion.key)}</h3>
        ${relation?.years ? `<span class="mt-badge" style="border-color:${escapeHtml(countryIncorporationColor(relation.years, false))}">${escapeHtml(countryIncorporationLabel(relation.years))}</span>` : ""}
      </div>
      <div class="mt-card-title-group">
        <a class="mt-inline-btn" href="#/state-region/${encodeURIComponent(stateRegion.key)}">${escapeHtml(t("ui.detail", "详情"))}</a>
        <button type="button" class="mt-inline-btn" data-incorporation-inspect-close aria-label="${escapeHtml(t("ui.close", "关闭"))}">×</button>
      </div>
    </div>
    <div class="mt-tier-sub">
      <span>${escapeHtml(t("board.stateStatistics.population", "开局人口"))}: ${escapeHtml(localizedNumber(stateRegion.starting_population || 0))}</span>
      <span>${escapeHtml(t("board.region.arableLand", "耕地"))}: ${escapeHtml(localizedNumber(stateRegion.arable_land || 0))}</span>
    </div>
    <div class="mt-state-list">${homelandRows || `<span class="empty">${escapeHtml(t("ui.none", "无"))}</span>`}</div>
  </section>`;
}

function renderIncorporationSummaryCardHtml() {
  const summary = incorporationCalculatorComputeSummary();
  if (!summary) return "";
  const activeFilter = state.incorporationCalculatorYearFilter;
  const tiersHtml = [2, 5, 10, 15, 25].map((years) => {
    const tier = summary.tiers.get(years);
    const pct = summary.totalStates > 0 ? (tier.count / summary.totalStates) * 100 : 0;
    const popPct = summary.totalPopulation > 0 ? (tier.population / summary.totalPopulation) * 100 : 0;
    const color = typeof countryIncorporationColor === "function" ? countryIncorporationColor(years, false) : "#7a7f82";
    const active = activeFilter === years;
    return `<button type="button" class="mt-tier-row${active ? " is-active" : ""}" data-incorporation-tier-filter="${years}" aria-pressed="${String(active)}">
      <div class="mt-tier-top">
        <span class="mt-tier-label"><span class="mt-tier-swatch" style="background:${escapeHtml(color)}"></span><span>${escapeHtml(countryIncorporationLabel(years))}</span></span>
        <span class="mt-tier-metrics">${escapeHtml(localizedNumber(tier.count))}</span>
      </div>
      <div class="mt-tier-bar"><div class="mt-tier-bar-fill" style="width:${Math.max(pct, tier.count ? 2 : 0).toFixed(1)}%;background:${escapeHtml(color)}"></div></div>
      <div class="mt-tier-sub">
        <span>${escapeHtml(t("board.stateStatistics.population", "开局人口"))} ${escapeHtml(localizedNumber(tier.population))} (${escapeHtml(incorporationCalculatorFormatPercent(popPct))})</span>
        <span>${escapeHtml(t("board.region.arableLand", "耕地"))} ${escapeHtml(localizedNumber(tier.arableLand))}</span>
      </div>
    </button>`;
  }).join("");
  const activeTier = activeFilter ? summary.tiers.get(activeFilter) : null;
  const tierStatesHtml = activeTier
    ? `<div class="mt-state-list" data-incorporation-tier-states>
        ${activeTier.regions.slice(0, 12).map((entry) => `<div class="mt-state-mini-row">
          <button type="button" class="mt-state-link-btn" data-incorporation-inspect-state="${escapeHtml(entry.stateRegion.key)}">${escapeHtml(entityText(entry.stateRegion) || entry.stateRegion.key)}</button>
          <span class="mt-state-mini-meta">${escapeHtml(localizedNumber(entry.population))}</span>
        </div>`).join("")}
      </div>`
    : "";
  return `<section class="mt-card" data-incorporation-summary>
    <div class="mt-card-head">
      <div class="mt-card-title-group">
        <h3>${escapeHtml(t("board.culture.incorporation.summaryTitle", "全球整合分布"))}</h3>
        <span class="mt-badge">${escapeHtml(localizedNumber(summary.totalStates))}</span>
      </div>
      ${activeFilter ? `<button type="button" class="mt-inline-btn" data-incorporation-clear-tier-filter>${escapeHtml(t("ui.all", "全部"))}</button>` : ""}
    </div>
    <div class="mt-kpi-grid">
      <div class="mt-kpi-card">
        <span class="mt-kpi-label">${escapeHtml(t("board.culture.incorporation.fastStatesKpi", "快速整合区（≤10年）"))}</span>
        <span class="mt-kpi-value">${escapeHtml(localizedNumber(summary.fastStates))}</span>
        <span class="mt-kpi-sub">${escapeHtml(incorporationCalculatorFormatPercent(summary.totalStates ? (summary.fastStates / summary.totalStates) * 100 : 0))} ${escapeHtml(t("board.culture.incorporation.ofGlobalStates", "全球陆地地域"))}</span>
      </div>
      <div class="mt-kpi-card">
        <span class="mt-kpi-label">${escapeHtml(t("board.culture.incorporation.fastPopKpi", "快速整合覆盖人口"))}</span>
        <span class="mt-kpi-value">${escapeHtml(incorporationCalculatorFormatPercent(summary.fastPopShare))}</span>
        <span class="mt-kpi-sub">${escapeHtml(localizedNumber(summary.fastPop))}</span>
      </div>
    </div>
    <div class="mt-tier-list">${tiersHtml}</div>
    ${tierStatesHtml}
  </section>`;
}

function renderCultureIncorporationCalculator() {
  incorporationCalculatorEnsureEffectTitleChunks();
  const root = els.cultureIncorporationPanel || els.countryList;
  const candidates = [...(state.incorporationCalculatorCandidateCultures?.values() || [])]
    .sort((left, right) => localizedCompare(incorporationCalculatorCandidateLabel(left), incorporationCalculatorCandidateLabel(right)));
  const selected = [...(state.incorporationCalculatorCultures || [])].map((key) => byCulture.get(key) || { key }).filter(Boolean);
  const candidateKeys = new Set(candidates.map((candidate) => candidate.key));
  const filteredCultures = incorporationCalculatorFilteredCulturesForDisplay(candidateKeys);
  const heritageGroups = incorporationCalculatorFilterOptions((culture) => culture.heritage?.group_key ? { key: culture.heritage.group_key, loc: { name: culture.heritage.loc?.groupName } } : null);
  const heritages = incorporationCalculatorFilterOptions((culture) => culture.heritage);
  const languageGroups = incorporationCalculatorFilterOptions((culture) => culture.language?.group_key ? { key: culture.language.group_key, loc: { name: culture.language.loc?.groupName } } : null);
  const languages = incorporationCalculatorFilterOptions((culture) => culture.language);
  const traditions = incorporationCalculatorFilterOptions((culture) => culture.traditions || []);
  const fixedEffects = incorporationCalculatorFixedHomelandEffects();
  const dynamicEffects = incorporationCalculatorDynamicHomelandEffects();
  const fixedDuplicateMeta = incorporationCalculatorEffectDuplicateMeta(fixedEffects);
  const dynamicDuplicateMeta = incorporationCalculatorEffectDuplicateMeta(dynamicEffects);
  const relevantCultureKeys = new Set([...state.incorporationCalculatorCultures, ...candidateKeys]);
  const effectQuery = String(state.incorporationCalculatorEffectSearch || "").trim().toLocaleLowerCase();
  const sortedFixedEffects = [...fixedEffects]
    .filter((effect) => {
      if (!effectQuery) return true;
      const haystack = `${incorporationCalculatorEffectTitle(effect)} ${incorporationCalculatorEffectSummary(effect)} ${effect.content_id || ""}`.toLocaleLowerCase();
      return haystack.includes(effectQuery);
    })
    .sort((a, b) => {
      const ac = state.incorporationCalculatorHomelandEffects.has(a.id) ? 0 : 1;
      const bc = state.incorporationCalculatorHomelandEffects.has(b.id) ? 0 : 1;
      if (ac !== bc) return ac - bc;
      const ar = incorporationCalculatorEffectIsRelevant(a, relevantCultureKeys) ? 0 : 1;
      const br = incorporationCalculatorEffectIsRelevant(b, relevantCultureKeys) ? 0 : 1;
      if (ar !== br) return ar - br;
      return localizedCompare(incorporationCalculatorEffectTitle(a), incorporationCalculatorEffectTitle(b));
    });

  const selectedHtml = selected.length
    ? selected.map((culture) => `<button type="button" class="culture-incorporation-selected-tag" data-incorporation-selected-culture="${escapeHtml(culture.key)}"><img class="mt-pill-icon" src="assets/concept-icons/state_homelands.png" alt="" aria-hidden="true"><span>${escapeHtml(entityText(culture) || culture.key)}</span><span aria-hidden="true">×</span></button>`).join("")
    : `<span class="empty">${escapeHtml(t("board.culture.incorporation.empty", "请选择文化"))}</span>`;
  const hasUnselectedCandidates = candidates.some((candidate) => !state.incorporationCalculatorCultures.has(candidate.key));
  const candidateHtml = candidates.map((candidate) => {
    const badge = incorporationCalculatorCandidateSourceBadge(candidate);
    const pressed = state.incorporationCalculatorCultures.has(candidate.key);
    return `<button type="button" class="culture-incorporation-candidate" data-incorporation-candidate="${escapeHtml(candidate.key)}" aria-pressed="${String(pressed)}"><span>${escapeHtml(incorporationCalculatorCandidateLabel(candidate))}</span>${badge ? `<span class="mt-candidate-tag">${escapeHtml(badge)}</span>` : ""}</button>`;
  }).join("");
  const renderFilter = (items, attribute, selectedSet) => items.map((item) => `<button type="button" class="culture-incorporation-filter" ${attribute}="${escapeHtml(item.key)}" aria-pressed="${String(selectedSet.has?.(item.key) || selectedSet === item.key)}">${escapeHtml(entityText(item) || item.key)}</button>`).join("");
  const filterGroup = (key, label, content) => `<details class="culture-incorporation-filter-group" data-incorporation-filter-group="${escapeHtml(key)}"${state.incorporationCalculatorFilterGroupsOpen[key] ? " open" : ""}><summary><span class="mt-summary-left"><img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true"><span>${escapeHtml(label)}</span></span></summary><div class="culture-incorporation-candidates">${content}</div></details>`;
  const filteredHtml = filteredCultures.length
    ? filteredCultures.map((culture) => `<button type="button" class="culture-incorporation-candidate" data-incorporation-filter-culture="${escapeHtml(culture.key)}">${escapeHtml(entityText(culture) || culture.key)}</button>`).join("")
    : `<span class="empty">${escapeHtml(t("board.culture.incorporation.noFilter", "选择筛选条件后显示文化"))}</span>`;
  const fixedEffectHtml = sortedFixedEffects.map((effect) => {
    const relevant = incorporationCalculatorEffectIsRelevant(effect, relevantCultureKeys);
    return `<label class="culture-incorporation-effect${relevant ? " is-relevant" : ""}"><input type="checkbox" data-incorporation-homeland-effect="${escapeHtml(effect.id)}" ${state.incorporationCalculatorHomelandEffects.has(effect.id) ? "checked" : ""}><span><strong>${incorporationCalculatorEffectTitleHtml(effect, fixedDuplicateMeta)}${relevant ? `<span class="mt-relevant-pill">${escapeHtml(t("board.culture.incorporation.relevant", "相关"))}</span>` : ""}</strong><small>${escapeHtml(incorporationCalculatorEffectSummary(effect))}</small></span></label>`;
  }).join("");
  const allTraditionEffects = typeof incorporationCalculatorTraditionEffectsList === "function"
    ? incorporationCalculatorTraditionEffectsList()
    : [];
  const fixedTraditionEffects = allTraditionEffects.filter((effect) => !effect.dynamic_scope);
  const dynamicTraditionEffects = allTraditionEffects.filter((effect) => effect.dynamic_scope);
  const sortedFixedTraditionEffects = [...fixedTraditionEffects].sort((a, b) => {
    const ac = state.incorporationCalculatorTraditionEffects.has(a.id) ? 0 : 1;
    const bc = state.incorporationCalculatorTraditionEffects.has(b.id) ? 0 : 1;
    if (ac !== bc) return ac - bc;
    const ar = incorporationCalculatorTraditionEffectIsRelevant(a, relevantCultureKeys) ? 0 : 1;
    const br = incorporationCalculatorTraditionEffectIsRelevant(b, relevantCultureKeys) ? 0 : 1;
    if (ar !== br) return ar - br;
    return localizedCompare(incorporationCalculatorTraditionEffectTitle(a), incorporationCalculatorTraditionEffectTitle(b));
  });
  const fixedTraditionEffectHtml = sortedFixedTraditionEffects.map((effect) => {
    const relevant = incorporationCalculatorTraditionEffectIsRelevant(effect, relevantCultureKeys);
    const sourceBadge = effect.source === "vc" ? `<span class="mt-candidate-tag">VC</span>` : "";
    return `<label class="culture-incorporation-effect${relevant ? " is-relevant" : ""}"><input type="checkbox" data-incorporation-tradition-effect="${escapeHtml(effect.id)}" ${state.incorporationCalculatorTraditionEffects.has(effect.id) ? "checked" : ""}><span><strong>${escapeHtml(incorporationCalculatorTraditionEffectTitle(effect))}${sourceBadge}${relevant ? `<span class="mt-relevant-pill">${escapeHtml(t("board.culture.incorporation.relevant", "相关"))}</span>` : ""}</strong><small>${escapeHtml(incorporationCalculatorTraditionEffectSummary(effect))}</small></span></label>`;
  }).join("");
  const dynamicTraditionEffectHtml = dynamicTraditionEffects.map((effect) => `<article class="culture-incorporation-dynamic-effect" data-incorporation-dynamic-tradition-effect><strong>${escapeHtml(incorporationCalculatorTraditionEffectTitle(effect))}</strong><small>${escapeHtml(incorporationCalculatorTraditionEffectSummary(effect))}</small></article>`).join("");
  const manualTraditionCount = incorporationCalculatorManualTraditionsCount(state.incorporationCalculatorManualTraditions);
  const traditionEffectsOpen = state.incorporationCalculatorTraditionEffectsOpen === null || state.incorporationCalculatorTraditionEffectsOpen === undefined
    ? state.incorporationCalculatorTraditionEffects.size > 0
    : Boolean(state.incorporationCalculatorTraditionEffectsOpen);
  const manualTraditionsOpen = Boolean(state.incorporationCalculatorManualTraditionsOpen) || manualTraditionCount > 0;
  const manualTraditionRowsHtml = selected.length
    ? selected.map((culture) => {
        const nativeKeys = new Set((culture.traditions || []).map((item) => item?.key).filter(Boolean));
        const manualSet = state.incorporationCalculatorManualTraditions.get(culture.key) || new Set();
        const tradButtons = traditions.map((trad) => {
          const isNative = nativeKeys.has(trad.key);
          const isManual = manualSet.has(trad.key);
          if (isNative) {
            return `<span class="culture-incorporation-filter" style="opacity:0.65" title="${escapeHtml(t("board.culture.incorporation.nativeTradition", "原生传统"))}">${escapeHtml(entityText(trad) || trad.key)}</span>`;
          }
          return `<button type="button" class="culture-incorporation-filter" data-incorporation-manual-tradition="${escapeHtml(culture.key)}:${escapeHtml(trad.key)}" aria-pressed="${String(isManual)}">${escapeHtml(entityText(trad) || trad.key)}</button>`;
        }).join("");
        return `<div class="mt-inspect-row" data-incorporation-manual-tradition-row="${escapeHtml(culture.key)}">
          <div class="mt-inspect-row-top">
            <strong>${escapeHtml(entityText(culture) || culture.key)}</strong>
            ${manualSet.size ? `<span class="mt-badge">+${escapeHtml(localizedNumber(manualSet.size))}</span>` : ""}
          </div>
          <div class="culture-incorporation-candidates" style="margin-top:6px">${tradButtons || `<span class="empty">${escapeHtml(t("ui.none", "无"))}</span>`}</div>
        </div>`;
      }).join("")
    : `<span class="empty">${escapeHtml(t("board.culture.incorporation.manualTraditionsEmpty", "请先在上方选择文化，再为已选文化临时附加传统特质。"))}</span>`;

  const dynamicEffectHtml = dynamicEffects.map((effect) => `<article class="culture-incorporation-dynamic-effect" data-incorporation-dynamic-effect><strong>${incorporationCalculatorEffectTitleHtml(effect, dynamicDuplicateMeta)}</strong><small>${escapeHtml(t("board.culture.incorporation.dynamicEffectNote", "范围取决于控制、整合或当前本土，未纳入计算。"))}</small></article>`).join("");

  const isDirty = incorporationCalculatorIsDirty();
  const isIdleEmpty = selected.length === 0 && !isDirty;
  const effectsOpen = state.incorporationCalculatorEffectsOpen === null || state.incorporationCalculatorEffectsOpen === undefined
    ? state.incorporationCalculatorHomelandEffects.size > 0
    : Boolean(state.incorporationCalculatorEffectsOpen);
  const guideOpen = Boolean(state.incorporationCalculatorGuideOpen);

  root.className = "culture-incorporation-calculator-list";
  root.innerHTML = `
    <section class="culture-incorporation-calculator mt-shell" data-culture-incorporation-calculator>
      <div class="mt-header">
        <header class="detail-title culture-incorporation-calculator-title">
          <button type="button" class="detail-back-button" data-incorporation-back aria-label="${escapeHtml(t("board.culture.incorporation.back", "返回文化板块"))}" title="${escapeHtml(t("board.culture.incorporation.back", "返回文化板块"))}"><img class="lucide-icon" src="assets/lucide/icons/arrow-left.svg" alt="" aria-hidden="true"></button>
          <div class="detail-title-main"><h2 title="${escapeHtml(t("board.culture.incorporation.title", "整合时间计算器"))}">${escapeHtml(t("board.culture.incorporation.title", "整合时间计算器"))}</h2></div>
        </header>
        <div class="mt-header-actions">
          <span class="mt-share-toast" data-incorporation-share-toast hidden>${escapeHtml(t("ui.copied", "已复制"))}</span>
          <button type="button" class="mt-icon-btn" data-incorporation-share aria-label="${escapeHtml(t("board.culture.incorporation.share", "复制分享链接"))}" title="${escapeHtml(t("board.culture.incorporation.share", "复制分享链接"))}"><img class="lucide-icon" src="assets/lucide/icons/link.svg" alt="" aria-hidden="true"></button>
          <button type="button" class="mt-icon-btn" data-incorporation-guide-toggle aria-expanded="${String(guideOpen)}" aria-label="${escapeHtml(t("board.culture.incorporation.guideToggle", "使用说明"))}" title="${escapeHtml(t("board.culture.incorporation.guideToggle", "使用说明"))}"><img class="lucide-icon" src="assets/lucide/icons/circle-help.svg" alt="" aria-hidden="true"></button>
        </div>
      </div>

      <div class="mt-guide-card" data-incorporation-guide-card${guideOpen ? "" : " hidden"}>
        <p class="culture-incorporation-calculator-description">${escapeHtml(t("board.culture.incorporation.description", "先选择要作为本土的文化，再点击“开始计算”。地图会按所选文化与各地域的传承、语言、传统和文化关系显示基础整合年数；这不是游戏时间推进模拟，法律、科技、行政力和速度修正不会自动加入。"))}</p>
        <ol class="culture-incorporation-calculator-guide">
          <li>${escapeHtml(t("board.culture.incorporation.guide.select", "在“已选文化”中确认本土文化；从“可能涉及的文化”或筛选结果点击文化即可加入或移除。"))}</li>
          <li>${escapeHtml(t("board.culture.incorporation.guide.effects", "需要模拟事件带来的本土变化时，在“文化本土变化”中勾选固定地域效果；动态范围效果只提供条件说明。"))}</li>
          <li>${escapeHtml(t("board.culture.incorporation.guide.start", "点击“开始计算”后，地图颜色和地域提示才会更新；修改选择后需要再次点击。"))}</li>
        </ol>
      </div>

      <div class="mt-action-bar">
        <button type="button" class="culture-incorporation-start mt-primary-btn${isDirty ? " is-dirty" : ""}${isIdleEmpty ? " is-idle-empty" : ""}" data-incorporation-start>${escapeHtml(t("board.culture.incorporation.start", "开始计算"))}</button>
        ${isDirty ? `<p class="mt-dirty-note" role="status">${escapeHtml(t("board.culture.incorporation.dirty", "选择已改变，请点击“开始计算”更新地图与分布。"))}</p>` : ""}
      </div>

      ${renderIncorporationInspectorCardHtml()}
      ${renderIncorporationSummaryCardHtml()}
      ${renderIncorporationCountryCardHtml()}

      <section class="culture-incorporation-calculator-section">
        <div class="mt-card-head">
          <div class="mt-card-title-group">
            <h3>${escapeHtml(t("board.culture.incorporation.selected", "已选文化"))}</h3>
            <span class="mt-badge">${escapeHtml(localizedNumber(selected.length))}</span>
          </div>
          ${selected.length ? `<button type="button" class="mt-inline-btn culture-incorporation-clear" data-incorporation-clear>${escapeHtml(t("board.culture.incorporation.clear", "清空文化"))}</button>` : ""}
        </div>
        <div class="culture-incorporation-selected" data-incorporation-selected>${selectedHtml}</div>
      </section>

      <section class="culture-incorporation-calculator-section">
        <div class="mt-card-head">
          <div class="mt-card-title-group">
            <h3>${escapeHtml(t("board.culture.incorporation.candidates", "可能涉及的文化"))}</h3>
            ${candidates.length ? `<span class="mt-badge">${escapeHtml(localizedNumber(candidates.length))}</span>` : ""}
          </div>
          ${hasUnselectedCandidates ? `<button type="button" class="mt-inline-btn" data-incorporation-select-all-candidates>${escapeHtml(t("board.culture.incorporation.selectAllCandidates", "全选候选"))}</button>` : ""}
        </div>
        <div class="culture-incorporation-candidates" data-incorporation-candidates>${candidateHtml || `<span class="empty">${escapeHtml(t("board.culture.incorporation.candidatesEmptyHint", "从上方载入国家后自动列出相关文化，或直接从下方搜索添加。"))}</span>`}</div>
      </section>

      <section class="culture-incorporation-calculator-section">
        <div class="mt-card-head">
          <h3>${escapeHtml(t("board.culture.incorporation.otherCultures", "添加其他文化"))}</h3>
          ${incorporationCalculatorFilterActive() ? `<button type="button" class="mt-inline-btn" data-incorporation-clear-filters>${escapeHtml(t("ui.reset", "重置"))}</button>` : ""}
        </div>
        <input class="culture-incorporation-search" data-incorporation-search type="search" value="${escapeHtml(state.incorporationCalculatorSearch)}" placeholder="${escapeHtml(t("board.culture.incorporation.searchSubmit", "搜索文化，按 Enter 检索"))}">
        <details class="culture-incorporation-filter-panel" data-incorporation-filter-panel${state.incorporationCalculatorFiltersOpen ? " open" : ""}>
          <summary><span class="mt-summary-left"><img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true"><span>${escapeHtml(t("board.culture.incorporation.filterMethods", "筛选方式"))}</span></span></summary>
          <div class="culture-incorporation-filter-groups">
            ${filterGroup("heritage", t("board.culture.incorporation.filterHeritage", "传承"), renderFilter(heritageGroups, "data-incorporation-filter-heritage-group", state.incorporationCalculatorFilterHeritageGroups) + renderFilter(heritages, "data-incorporation-filter-heritage", state.incorporationCalculatorFilterHeritages))}
            ${filterGroup("language", t("board.culture.incorporation.filterLanguage", "语言"), renderFilter(languageGroups, "data-incorporation-filter-language-group", state.incorporationCalculatorFilterLanguageGroups) + renderFilter(languages, "data-incorporation-filter-language", state.incorporationCalculatorFilterLanguages))}
            ${filterGroup("tradition", t("board.culture.incorporation.filterTradition", "传统"), renderFilter(traditions, "data-incorporation-filter-tradition", state.incorporationCalculatorFilterTradition))}
          </div>
        </details>
        <div class="culture-incorporation-filter-results-divider" data-incorporation-filter-results-divider></div>
        <h4 class="culture-incorporation-filter-results-title" data-incorporation-filter-results-title>${escapeHtml(t("board.culture.incorporation.filterResults", "筛选结果"))}</h4>
        <div class="culture-incorporation-candidates" data-incorporation-filter-results>${filteredHtml}</div>
      </section>

      <details class="mt-details" data-incorporation-effects-section${effectsOpen ? " open" : ""}>
        <summary>
          <span class="mt-summary-left">
            <img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true">
            <h3>${escapeHtml(t("board.culture.incorporation.homelandEffects", "文化本土变化"))}</h3>
          </span>
          <span class="mt-badge">${escapeHtml(localizedNumber(state.incorporationCalculatorHomelandEffects.size))}/${escapeHtml(localizedNumber(fixedEffects.length))}</span>
        </summary>
        <div class="mt-details-body">
          <div class="mt-search-row">
            <input class="mt-search-input" type="search" data-incorporation-effect-search value="${escapeHtml(state.incorporationCalculatorEffectSearch)}" placeholder="${escapeHtml(t("board.culture.incorporation.effectSearchPlaceholder", "过滤事件或文化本土变化"))}" autocomplete="off">
            ${state.incorporationCalculatorHomelandEffects.size ? `<button type="button" class="mt-inline-btn" data-incorporation-clear-effects>${escapeHtml(t("ui.clear", "清除"))}</button>` : ""}
          </div>
          <div class="mt-scroll-list"><div class="culture-incorporation-effects">${fixedEffectHtml || `<span class="empty">${escapeHtml(t("ui.none", "无"))}</span>`}</div></div>
        </div>
      </details>

      <details class="mt-details" data-incorporation-tradition-effects-section${traditionEffectsOpen ? " open" : ""}>
        <summary>
          <span class="mt-summary-left">
            <img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true">
            <h3>${escapeHtml(t("board.culture.incorporation.traditionEffects", "文化传统变化"))}</h3>
          </span>
          <span class="mt-badge">${escapeHtml(localizedNumber(state.incorporationCalculatorTraditionEffects.size))}/${escapeHtml(localizedNumber(fixedTraditionEffects.length))}</span>
        </summary>
        <div class="mt-details-body">
          ${state.incorporationCalculatorTraditionEffects.size ? `<div class="mt-search-row"><button type="button" class="mt-inline-btn" data-incorporation-clear-tradition-effects>${escapeHtml(t("ui.clear", "清除"))}</button></div>` : ""}
          <div class="mt-scroll-list"><div class="culture-incorporation-effects">${fixedTraditionEffectHtml || `<span class="empty">${escapeHtml(t("ui.none", "无"))}</span>`}${dynamicTraditionEffectHtml}</div></div>
        </div>
      </details>

      <details class="mt-details" data-incorporation-manual-traditions-section${manualTraditionsOpen ? " open" : ""}>
        <summary>
          <span class="mt-summary-left">
            <img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true">
            <h3>${escapeHtml(t("board.culture.incorporation.manualTraditions", "手动附加传统特质"))}</h3>
          </span>
          <span class="mt-badge">${escapeHtml(localizedNumber(manualTraditionCount))}</span>
        </summary>
        <div class="mt-details-body">
          ${manualTraditionCount ? `<div class="mt-search-row"><button type="button" class="mt-inline-btn" data-incorporation-clear-manual-traditions>${escapeHtml(t("ui.clear", "清除"))}</button></div>` : ""}
          <div class="mt-state-list">${manualTraditionRowsHtml}</div>
        </div>
      </details>

      <details class="mt-details" data-incorporation-dynamic-section${state.incorporationCalculatorDynamicOpen ? " open" : ""}>
        <summary>
          <span class="mt-summary-left">
            <img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true">
            <h3>${escapeHtml(t("board.culture.incorporation.dynamicEffects", "动态范围效果"))}</h3>
          </span>
          <span class="mt-badge">${escapeHtml(localizedNumber(dynamicEffects.length))}</span>
        </summary>
        <div class="mt-details-body">
          <div class="culture-incorporation-effects">${dynamicEffectHtml || `<span class="empty">${escapeHtml(t("ui.none", "无"))}</span>`}</div>
        </div>
      </details>
    </section>`;
  bindCultureIncorporationCalculatorEvents();
  renderMapToolMobileNavigation("incorporation");
}

function bindCultureIncorporationCalculatorEvents() {
  const root = els.cultureIncorporationPanel || els.countryList;
  root.querySelector("[data-incorporation-back]")?.addEventListener("click", async () => {
    clearCultureIncorporationCalculatorState();
    state.detailKind = "culture";
    if (els.cultureIncorporationPanel) els.cultureIncorporationPanel.hidden = true;
    if (els.cultureIncorporationEntry) els.cultureIncorporationEntry.hidden = true;
    replaceHash("/culture");
    await applyHash();
    render();
  });
  root.querySelector("[data-incorporation-share]")?.addEventListener("click", () => incorporationCalculatorCopyShareLink(root));
  root.querySelector("[data-incorporation-guide-toggle]")?.addEventListener("click", () => {
    state.incorporationCalculatorGuideOpen = !state.incorporationCalculatorGuideOpen;
    renderCultureIncorporationCalculator();
  });
  const bindImeSearch = (input, selector, assign) => {
    if (!input) return;
    const commit = () => {
      if (input.value === input.defaultValue) return;
      const caret = input.selectionStart;
      assign(input.value);
      renderCultureIncorporationCalculator();
      const next = root.querySelector(selector);
      if (next) {
        next.focus();
        if (typeof caret === "number") next.setSelectionRange(caret, caret);
      }
    };
    bindSearchInput(input, commit);
  };
  bindImeSearch(root.querySelector("[data-incorporation-country-search]"), "[data-incorporation-country-search]", (v) => { state.incorporationCalculatorCountrySearch = v; });
  root.querySelectorAll("[data-incorporation-select-country]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorSelectCountry(button.dataset.incorporationSelectCountry)));
  root.querySelectorAll("[data-incorporation-clear-country]").forEach((button) => button.addEventListener("click", incorporationCalculatorClearCountry));
  root.querySelector("[data-incorporation-select-all-candidates]")?.addEventListener("click", incorporationCalculatorSelectAllCandidates);
  root.querySelectorAll("[data-incorporation-tier-filter]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorSetYearFilter(button.dataset.incorporationTierFilter)));
  root.querySelector("[data-incorporation-clear-tier-filter]")?.addEventListener("click", () => {
    state.incorporationCalculatorYearFilter = null;
    renderCultureIncorporationCalculator();
    renderMapControls();
    if (mapRuntime.ready) {
      ensureMapLayer();
      paintMapCanvas();
    }
  });
  root.querySelectorAll("[data-incorporation-inspect-state]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorInspectState(button.dataset.incorporationInspectState)));
  root.querySelector("[data-incorporation-inspect-close]")?.addEventListener("click", () => {
    state.incorporationCalculatorInspectedState = "";
    renderCultureIncorporationCalculator();
    if (mapRuntime.ready) paintMapCanvas();
  });
  root.querySelectorAll("[data-incorporation-inspect-toggle-culture]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorToggleCulture(button.dataset.incorporationInspectToggleCulture)));
  root.querySelectorAll("[data-incorporation-candidate]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorToggleCulture(button.dataset.incorporationCandidate)));
  root.querySelectorAll("[data-incorporation-filter-culture]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorToggleCulture(button.dataset.incorporationFilterCulture)));
  root.querySelectorAll("[data-incorporation-filter-heritage-group]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorToggleSetFilter("incorporationCalculatorFilterHeritageGroups", button.dataset.incorporationFilterHeritageGroup, "heritage")));
  root.querySelectorAll("[data-incorporation-filter-heritage]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorToggleSetFilter("incorporationCalculatorFilterHeritages", button.dataset.incorporationFilterHeritage, "heritage")));
  root.querySelectorAll("[data-incorporation-filter-language-group]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorToggleSetFilter("incorporationCalculatorFilterLanguageGroups", button.dataset.incorporationFilterLanguageGroup, "language")));
  root.querySelectorAll("[data-incorporation-filter-language]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorToggleSetFilter("incorporationCalculatorFilterLanguages", button.dataset.incorporationFilterLanguage, "language")));
  root.querySelectorAll("[data-incorporation-filter-tradition]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorSetTradition(button.dataset.incorporationFilterTradition, "tradition")));
  root.querySelector("[data-incorporation-clear-filters]")?.addEventListener("click", () => {
    incorporationCalculatorClearFilters();
    renderCultureIncorporationCalculator();
  });
  root.querySelectorAll("[data-incorporation-homeland-effect]").forEach((input) => input.addEventListener("change", () => incorporationCalculatorToggleHomelandEffect(input.dataset.incorporationHomelandEffect)));
  root.querySelector("[data-incorporation-clear-effects]")?.addEventListener("click", incorporationCalculatorClearHomelandEffects);
  root.querySelectorAll("[data-incorporation-tradition-effect]").forEach((input) => input.addEventListener("change", () => incorporationCalculatorToggleTraditionEffect(input.dataset.incorporationTraditionEffect)));
  root.querySelector("[data-incorporation-clear-tradition-effects]")?.addEventListener("click", incorporationCalculatorClearTraditionEffects);
  root.querySelectorAll("[data-incorporation-manual-tradition]").forEach((button) => button.addEventListener("click", () => {
    const [cultureKey, traditionKey] = String(button.dataset.incorporationManualTradition || "").split(":");
    incorporationCalculatorToggleManualTradition(cultureKey, traditionKey);
  }));
  root.querySelector("[data-incorporation-clear-manual-traditions]")?.addEventListener("click", incorporationCalculatorClearManualTraditions);
  bindImeSearch(root.querySelector("[data-incorporation-effect-search]"), "[data-incorporation-effect-search]", (v) => { state.incorporationCalculatorEffectSearch = v; });
  root.querySelectorAll("[data-incorporation-selected-culture]").forEach((button) => button.addEventListener("click", () => incorporationCalculatorToggleCulture(button.dataset.incorporationSelectedCulture)));
  root.querySelector("[data-incorporation-clear]")?.addEventListener("click", incorporationCalculatorClear);
  root.querySelector("[data-incorporation-start]")?.addEventListener("click", incorporationCalculatorStart);
  const searchInput = root.querySelector("[data-incorporation-search]");
  const updateSearch = (value) => {
    state.incorporationCalculatorSearch = value;
    renderCultureIncorporationCalculator();
  };
  searchInput?.addEventListener("input", () => { state.incorporationCalculatorSearch = searchInput.value; });
  searchInput?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    updateSearch(event.target.value);
  });
  root.querySelector("[data-incorporation-filter-panel]")?.addEventListener("toggle", (event) => { state.incorporationCalculatorFiltersOpen = event.target.open; });
  root.querySelectorAll("[data-incorporation-filter-group]").forEach((group) => group.addEventListener("toggle", () => { state.incorporationCalculatorFilterGroupsOpen[group.dataset.incorporationFilterGroup] = group.open; }));
  root.querySelector("[data-incorporation-dynamic-section]")?.addEventListener("toggle", (event) => { state.incorporationCalculatorDynamicOpen = event.target.open; });
  root.querySelector("[data-incorporation-effects-section]")?.addEventListener("toggle", (event) => { state.incorporationCalculatorEffectsOpen = event.target.open; });
  root.querySelector("[data-incorporation-tradition-effects-section]")?.addEventListener("toggle", (event) => { state.incorporationCalculatorTraditionEffectsOpen = event.target.open; });
  root.querySelector("[data-incorporation-manual-traditions-section]")?.addEventListener("toggle", (event) => { state.incorporationCalculatorManualTraditionsOpen = event.target.open; });
}
