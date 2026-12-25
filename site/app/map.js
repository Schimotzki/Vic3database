function renderMapControls() {
  const mapResetLabel = state.view === "region" ? t("map.resetRegionFocus", "重置地域焦点和地图位置") : t("map.resetPosition", "重置地图位置");
  const stateStatisticsMap = state.view === "region" && state.detailKind === "stateStatistics";
  els.mapFitWidthButton?.setAttribute("aria-label", mapResetLabel);
  els.mapFitWidthButton?.setAttribute("title", mapResetLabel);
  if (els.leftPanelToggle) els.leftPanelToggle.hidden = stateStatisticsMap || state.mapFullscreen;
  if (els.bottomPanelToggle) els.bottomPanelToggle.hidden = stateStatisticsMap || state.mapFullscreen;
  syncMapModeForView();
  if (els.countryIncorporationMapButton) {
    const available = state.view === "country" && Boolean(state.selectedTag);
    els.countryIncorporationMapButton.hidden = state.view !== "country";
    els.countryIncorporationMapButton.disabled = !available;
    els.countryIncorporationMapButton.setAttribute("aria-pressed", String(available && state.mapMode === "countryIncorporation"));
  }
  if (els.bottomPanelToggle) els.bottomPanelToggle.hidden = stateStatisticsMap || state.mapFullscreen || (state.view === "culture" && state.detailKind === "cultureIncorporation");
  const terrainViewEnabled = state.view === "region" && state.regionMapView === "terrain";
  els.terrainMapViewButton?.setAttribute("aria-pressed", String(terrainViewEnabled));
  const mapiViewEnabled = state.view === "region" && state.stateTraitFilters.has("mapi");
  els.mapiViewButton?.setAttribute("aria-pressed", String(mapiViewEnabled));
  if (state.view === "ideology" || state.view === "law") {
    renderMapCountryContext();
    renderMapCultureContext();
    renderMapResourceContext();
    renderTerrainMapLegend();
    renderMapiMapLegend();
    renderResourceMapLegend();
    renderSubsistenceBuildingMapLegend();
    renderCountryIncorporationMapLegend();
    return;
  }
  if (!els.mapModeSelect || !els.mapSubjectSelect) {
    renderMapCountryContext();
    renderMapCultureContext();
    renderMapResourceContext();
    renderTerrainMapLegend();
    renderMapiMapLegend();
    renderResourceMapLegend();
    renderSubsistenceBuildingMapLegend();
    renderCountryIncorporationMapLegend();
    return;
  }
  els.mapModeSelect.value = state.mapMode;
  const options = mapSubjectOptions(state.mapMode);
  if (!options.some((option) => option.value === state.mapSubject)) {
    state.mapSubject = defaultMapSubject(state.mapMode, options);
  }
  els.mapSubjectSelect.innerHTML = options.map((option) => (
    `<option value="${escapeHtml(option.value)}"${state.mapSubject === option.value ? " selected" : ""}>${escapeHtml(option.label)}</option>`
  )).join("");
  renderMapCountryContext();
  renderMapCultureContext();
  renderMapResourceContext();
  renderTerrainMapLegend();
  renderMapiMapLegend();
  renderResourceMapLegend();
  renderSubsistenceBuildingMapLegend();
  renderCountryIncorporationMapLegend();
}

function renderMapCountryContext() {
  if (!els.mapCountryContext) return;
  const country = state.view === "country" ? byTag.get(state.selectedTag)
    : state.view === "region" && state.detailKind === "stateStatistics" ? byTag.get(state.stateStatisticsCalculatorCountryTag || "") : null;
  if (!country) {
    els.mapCountryContext.hidden = true;
    els.mapCountryContext.textContent = "";
    return;
  }
  const flag = state.view === "region" && state.detailKind === "stateStatistics" ? "" : countryFlagIconHtml(country, "map-country-context-flag");
  const name = (typeof countryStartName === "function" ? countryStartName(country, country.tag) : entityText(country)) || country.tag;
  els.mapCountryContext.hidden = false;
  els.mapCountryContext.innerHTML = `${flag}<span class="map-country-context-name">${escapeHtml(name)}</span><span class="map-country-context-tag">${escapeHtml(country.tag)}</span>`;
}

function mixHexColor(hexA, hexB, weightB = 0.5) {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, Number(weightB) || 0));
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function renderCountryIncorporationMapLegend() {
  if (!els.countryIncorporationMapLegend) return;
  const isTool = state.view === "culture" && state.detailKind === "cultureIncorporation";
  const enabled = (state.view === "country" && state.mapMode === "countryIncorporation" && Boolean(state.selectedTag))
    || isTool;
  els.countryIncorporationMapLegend.hidden = !enabled;
  els.countryIncorporationMapLegend.classList.toggle("is-interactive", isTool);
  if (!enabled) {
    els.countryIncorporationMapLegend.textContent = "";
    return;
  }
  if (isTool && !els.countryIncorporationMapLegend.dataset.bound) {
    els.countryIncorporationMapLegend.dataset.bound = "1";
    els.countryIncorporationMapLegend.addEventListener("click", (event) => {
      const button = event.target.closest("[data-incorporation-legend-years]");
      if (!button) return;
      const years = Number(button.dataset.incorporationLegendYears);
      if (typeof incorporationCalculatorSetYearFilter === "function") {
        incorporationCalculatorSetYearFilter(years);
      }
    });
  }
  const hasApplied = isTool && (state.incorporationCalculatorAppliedCultures?.size || 0) > 0;
  const activeFilter = isTool ? state.incorporationCalculatorYearFilter : null;
  const counts = hasApplied && typeof incorporationCalculatorTierCounts === "function"
    ? incorporationCalculatorTierCounts()
    : null;
  const entries = [
    [2, "2年（文化本土）"],
    [5, "5年（同传承、同语言）"],
    [10, "10年（同传承或同语言）"],
    [15, "15年（同传承组、语言组或传统）"],
    [25, "25年（无共同传承组、语言组或传统）"],
  ];
  els.countryIncorporationMapLegend.innerHTML = entries.map(([years, fallback]) => {
    const label = countryIncorporationLabel(years, fallback);
    const countSuffix = counts ? ` · ${localizedNumber(counts[years] || 0)}` : "";
    if (!isTool) {
      return `<span class="country-incorporation-map-legend-item"><span class="country-incorporation-map-legend-swatch" style="--country-incorporation-map-color: ${escapeHtml(countryIncorporationColor(years, false))}" aria-hidden="true"></span>${escapeHtml(label)}</span>`;
    }
    const active = activeFilter === years;
    return `<button type="button" class="country-incorporation-map-legend-item is-interactive${active ? " is-active" : ""}" data-incorporation-legend-years="${years}" aria-pressed="${String(active)}"><span class="country-incorporation-map-legend-swatch" style="--country-incorporation-map-color: ${escapeHtml(countryIncorporationColor(years, false))}" aria-hidden="true"></span><span>${escapeHtml(label)}${escapeHtml(countSuffix)}</span></button>`;
  }).join("");
}

function renderMapCultureContext() {
  if (!els.mapCultureContext) return;
  const active = state.view === "culture" && state.detailKind === "cultureIncorporation";
  const selected = [...(state.incorporationCalculatorCultures || [])]
    .map((key) => byCulture.get(key))
    .filter(Boolean);
  if (!active || !selected.length) {
    els.mapCultureContext.hidden = true;
    els.mapCultureContext.textContent = "";
    return;
  }
  const labels = selected.map((culture) => entityText(culture) || culture.key);
  els.mapCultureContext.hidden = false;
  els.mapCultureContext.innerHTML = `<span class="map-culture-context-label">${escapeHtml(t("map.cultureIncorporation.selected", "选中文化"))}</span><span class="map-culture-context-name">${escapeHtml(labels.join(t("ui.listSeparator", "、")))}</span>`;
}

function countryIncorporationLabel(years, fallback = `${years}年`) {
  const labels = {
    2: "2年（文化本土）",
    5: "5年（同传承、同语言）",
    10: "10年（同传承或同语言）",
    15: "15年（同传承组、语言组或传统）",
    25: "25年（无共同传承组、语言组或传统）",
  };
  return t(`map.countryIncorporation.years${years}`, labels[years] || fallback);
}

function renderTerrainMapLegend() {
  if (!els.terrainMapLegend) return;
  const enabled = state.view === "region" && state.regionMapView === "terrain";
  els.terrainMapLegend.hidden = !enabled;
  if (!enabled) return;
  els.terrainMapLegend.innerHTML = terrainLegendEntries.map((entry) => (
    `<span class="terrain-map-legend-item"><span class="terrain-map-legend-swatch" style="--terrain-map-color: ${escapeHtml(entry.color)}" aria-hidden="true"></span>${escapeHtml(t(entry.labelKey))}</span>`
  )).join("");
}

function renderMapiMapLegend() {
  if (!els.mapiMapLegend) return;
  const enabled = state.view === "region" && state.mapMode === "mapi";
  els.mapiMapLegend.hidden = !enabled;
  if (!enabled) return;
  const bonuses = [0.025, 0.05, 0.075, 0.1, 0.125, 0.15, 0.175];
  const maxBonus = Math.max(0, ...landStateRegions.map(stateRegionMapiBonus));
  els.mapiMapLegend.innerHTML = `
    <span class="mapi-map-legend-title">MAPI</span>
    <span class="mapi-map-legend-item"><span class="mapi-map-legend-swatch" style="--mapi-map-color: #9ca09c" aria-hidden="true"></span>${escapeHtml(t("map.mapiNone", "无加成"))}</span>
    ${bonuses.filter((bonus) => bonus <= maxBonus + 0.000001).map((bonus) => `
      <span class="mapi-map-legend-item"><span class="mapi-map-legend-swatch" style="--mapi-map-color: ${mapiBonusColor(bonus)}" aria-hidden="true"></span>${escapeHtml(formatMapiBonus(bonus))}</span>
    `).join("")}
  `;
}

function mapResourceContextResourceKey() {
  if (!["resource", "resourceSelection"].includes(state.mapMode)) return "";
  return state.mapSubject || "";
}

function renderMapResourceContext() {
  if (!els.mapResourceContext) return;
  const resourceKey = mapResourceContextResourceKey();
  if (!resourceKey) {
    els.mapResourceContext.hidden = true;
    els.mapResourceContext.textContent = "";
    return;
  }
  const fileName = buildingIconFileByKey[resourceKey];
  const icon = fileName
    ? `<img class="map-resource-context-icon" src="assets/buildings/${encodeURIComponent(fileName)}" alt="">`
    : `<span class="map-resource-context-swatch" style="--map-resource-context-color: ${escapeHtml(resourceMapColor(resourceKey))}" aria-hidden="true"></span>`;
  const label = mapSubjectLabel();
  const version = standaloneSiteConfig
    ? (resourcesOnlySite
      ? (t("map.realResourcesContext") !== "map.realResourcesContext"
        ? t("map.realResourcesContext")
        : t("map.vcResourceContext", "Victorian Century/真实资源储量与耕地"))
      : t("map.vcResourceContext", "维多利亚世纪"))
    : (data.meta?.victoria3_version || t("ui.unknown", "未知"));
  els.mapResourceContext.hidden = false;
  els.mapResourceContext.innerHTML = `${icon}<span class="map-resource-context-name">${escapeHtml(label)}</span><span class="map-resource-context-version">· ${escapeHtml(version)}</span>`;
}

function syncMapModeForView() {
  if (state.view === "ideology" || state.view === "law") {
    state.mapMode = "";
    state.mapSubject = "";
    return;
  }
  if (state.view === "country") {
    state.mapMode = state.selectedTag && state.countryIncorporationMapEnabled ? "countryIncorporation" : "country";
    state.mapSubject = "";
    return;
  }
  if (state.view === "company") {
    state.mapMode = "company";
    state.mapSubject = "";
    return;
  }
  if (state.view === "culture") {
    if (state.detailKind === "cultureIncorporation") {
      state.mapMode = "cultureIncorporation";
      state.mapSubject = "";
      return;
    }
    if (state.selectedCulture) {
      state.mapMode = "culture";
      state.mapSubject = state.selectedCulture;
    } else if (hasCultureSelection()) {
      state.mapMode = "cultureFilter";
      state.mapSubject = "";
    } else {
      state.mapMode = "culture";
    }
    return;
  }
  if (state.view === "region" && state.detailKind === "stateStatistics") {
    state.mapMode = "stateStatistics";
    state.mapSubject = "";
    return;
  }
  if (state.view === "region" && state.stateTraitFilters.size > 0) {
    state.mapMode = state.stateTraitFilters.size === 1 && state.stateTraitFilters.has("mapi") ? "mapi" : "traitIcons";
    state.mapSubject = "";
    return;
  }
  if (state.view === "region" && state.regionMapView === "terrain") {
    state.mapMode = "terrain";
    state.mapSubject = "";
    return;
  }
  if (state.view === "region" && state.resourceFilters.size > 0) {
    const filter = resourceFilterByKey.get([...state.resourceFilters][0]);
    if (filter?.mapMode === "subsistenceBuildings") {
      state.mapMode = "subsistenceBuildings";
      state.mapSubject = "";
      return;
    }
    state.mapMode = "resourceSelection";
    state.mapSubject = [...state.resourceFilters][0] || "";
    return;
  }
  if (state.view === "region") {
    state.mapMode = "strategicRegion";
    state.mapSubject = "";
    return;
  }
  state.mapMode = "country";
  state.mapSubject = "";
}

function mapSubjectOptions(mode) {
  if (mode === "country" || mode === "countryIncorporation" || mode === "cultureIncorporation" || mode === "company" || mode === "cultureFilter" || mode === "resourceSelection" || mode === "strategicRegion" || mode === "terrain" || mode === "mapi" || mode === "subsistenceBuildings" || mode === "stateStatistics") {
    return [{ value: state.mapSubject || "", label: automaticMapSubjectLabel(mode) }];
  }
  if (mode === "culture") {
    return cultures
      .slice()
      .sort(sortCultures)
      .map((culture) => ({ value: culture.key, label: entityText(culture) || culture.key }));
  }
  if (mode === "trait") {
    const traits = collectStateTraitRefs();
    return [
      { value: "__any_trait", label: t("map.allStateTraits", "全部地区特质") },
      ...traits.map((trait) => ({ value: trait.key, label: entityText(trait) || trait.key })),
    ];
  }
  return collectMapResourceRefs().map((resource) => ({ value: resource.key, label: entityText(resource) || resource.key }));
}

function defaultMapSubject(mode, options) {
  if (mode === "resource" && options.some((option) => option.value === "building_oil_rig")) return "building_oil_rig";
  if (mode === "culture" && state.selectedCulture && options.some((option) => option.value === state.selectedCulture)) return state.selectedCulture;
  if (mode === "culture" && options.some((option) => option.value === "french")) return "french";
  return options[0]?.value || "";
}

function collectMapResourceRefs() {
  const ordered = resourceFilterGroups.flatMap((group) => group.filters || []).map((filter) => {
    const source = buildingByKey.get((filter.resources || filter.arableResources || filter.companyBuildings || [])[0] || filter.key);
    return { key: filter.key, loc: source?.loc };
  });
  const byKey = new Map(ordered.map((item) => [item.key, item]));
  for (const stateRegion of stateRegions) {
    for (const item of [
      ...(stateRegion.capped_resources || []),
      ...(stateRegion.discoverable_resources || []),
      ...(stateRegion.arable_resources || []),
    ]) {
      if (item?.key && !byKey.has(item.key)) byKey.set(item.key, item);
    }
  }
  return [...byKey.values()];
}

function collectStateTraitRefs() {
  const byKey = new Map();
  for (const stateRegion of stateRegions) {
    for (const trait of stateRegion.traits || []) {
      if (!matchesVictorianCenturyChange(trait)) continue;
      if (trait?.key && !byKey.has(trait.key)) byKey.set(trait.key, trait);
    }
  }
  return [...byKey.values()].sort(sortRefByName);
}

function renderMap(mapStateRegions) {
  if (!els.mapCanvas) return;
  syncMapModeForView();
  mapRuntime.visibleStateKeys = new Set((mapStateRegions || []).map((stateRegion) => stateRegion.key));
  mapRuntime.lastMapStateRegions = mapStateRegions || [];
  if (!mapRuntime.ready) {
    ensureMapLoaded();
    return;
  }
  ensureMapLayer();
  paintMapCanvas();
}

function ensureMapLayer() {
  const signature = mapLayerSignature();
  const cachedLayer = getCachedMapLayer(signature);
  if (cachedLayer) {
    mapRuntime.featureByStateKey = cachedLayer.features;
    mapRuntime.layerCanvas = cachedLayer.canvas;
    mapRuntime.currentMaxValue = cachedLayer.currentMaxValue || 0;
    mapRuntime.currentCompanyMaxValue = cachedLayer.currentCompanyMaxValue || 0;
    mapRuntime.layerSignature = signature;
    return;
  }
  mapRuntime.currentMaxValue = 0;
  mapRuntime.currentCompanyMaxValue = 0;
  const features = buildMapFeatures();
  mapRuntime.featureByStateKey = features;
  drawMapLayer(features);
  cacheMapLayer(signature, {
    canvas: mapRuntime.layerCanvas,
    features,
    currentMaxValue: mapRuntime.currentMaxValue || 0,
    currentCompanyMaxValue: mapRuntime.currentCompanyMaxValue || 0,
  });
  mapRuntime.layerSignature = signature;
}

function mapLayerSignature() {
  const parts = [
    state.mapMode,
    state.mapSubject || "",
    `visible:${setSignature(mapRuntime.visibleStateKeys)}`,
    `stateTraits:${setSignature(state.stateTraitFilters)}`,
  ];
  if (state.mapMode === "country") {
    parts.push(`selected:${selectedCountryMapSignature()}`);
    parts.push(`white:${state.whiteDecentralized ? 1 : 0}`);
    parts.push(`subjects:${state.subjectOverlordColors ? 1 : 0}`);
    parts.push(`search:${setSignature(mapRuntime.countrySearchMatchedTags)}`);
    parts.push(`global:${state.globalSearchColorRestoreTag || ""}`);
    parts.push(`dim:${shouldDimUnfilteredCountries() ? 1 : 0}`);
    if (shouldDimUnfilteredCountries()) parts.push(`countries:${setSignature(mapRuntime.filteredCountryTags)}`);
  }
  if (state.mapMode === "countryIncorporation") {
    const country = byTag.get(state.selectedTag);
    parts.push(`selected:${state.selectedTag || ""}`);
    parts.push(`primary:${(country?.primaryCultures || []).map((culture) => culture?.key || culture).sort().join(",")}`);
  }
  if (state.mapMode === "cultureIncorporation") {
    parts.push(`cultures:${setSignature(state.incorporationCalculatorAppliedCultures)}`);
    parts.push(`homelandEffects:${setSignature(state.incorporationCalculatorAppliedHomelandEffects)}`);
    parts.push(`traditionEffects:${setSignature(state.incorporationCalculatorAppliedTraditionEffects)}`);
    parts.push(`manualTraditions:${incorporationCalculatorManualTraditionsSignature(state.incorporationCalculatorAppliedManualTraditions)}`);
    parts.push(`yearFilter:${state.incorporationCalculatorYearFilter ?? ""}`);
  }
  if (state.mapMode === "company") {
    parts.push(`companies:${objectKeySignature(mapRuntime.companyMapCompanies)}`);
  }
  if (state.mapMode === "resourceSelection") {
    parts.push(`resources:${setSignature(state.resourceFilters)}`);
  }
  if (state.mapMode === "stateStatistics") {
    parts.push(`selected:${setSignature(state.stateStatisticsCalculatorSelected)}`);
    parts.push(`applied:${setSignature(state.stateStatisticsCalculatorApplied)}`);
    parts.push(`country:${state.stateStatisticsCalculatorCountryTag || ""}:${byTag.get(state.stateStatisticsCalculatorCountryTag || "")?.colorHex || ""}`);
    parts.push(`highlight:${state.stateStatisticsCalculatorHighlightResource || ""}`);
  }
  if (state.mapMode === "cultureFilter") {
    parts.push(`strategicRegions:${setSignature(state.strategicRegions)}`);
    parts.push(`heritageGroups:${setSignature(state.heritageGroups)}`);
    parts.push(`heritages:${setSignature(state.heritages)}`);
    parts.push(`languageGroups:${setSignature(state.languageGroups)}`);
    parts.push(`languages:${setSignature(state.languages)}`);
    parts.push(`tradition:${state.tradition || ""}`);
  }
  return parts.join("|");
}

function getCachedMapLayer(signature) {
  const entry = mapRuntime.layerCache.get(signature);
  if (!entry) return null;
  mapRuntime.layerCache.delete(signature);
  mapRuntime.layerCache.set(signature, entry);
  return entry;
}

function cacheMapLayer(signature, entry) {
  if (!signature || !entry?.canvas || !entry?.features) return;
  mapRuntime.layerCache.set(signature, entry);
  while (mapRuntime.layerCache.size > MAP_LAYER_CACHE_LIMIT) {
    const oldestKey = mapRuntime.layerCache.keys().next().value;
    mapRuntime.layerCache.delete(oldestKey);
  }
}

function setSignature(values) {
  return [...(values || [])].filter(Boolean).sort().join(",");
}

function objectKeySignature(items) {
  return (items || []).map((item) => item?.key).filter(Boolean).sort().join(",");
}

function ensureMapLoaded(options = {}) {
  if (mapRuntime.ready) return;
  if (mapRuntime.loading) {
    if (!options?.silent) {
      document.body.classList.add("map-loading");
      document.body.dataset.loadingText = t("ui.loadingPill");
    }
    return;
  }
  mapRuntime.loading = true;
  if (!options?.silent) {
    document.body.classList.add("map-loading");
    document.body.dataset.loadingText = t("ui.loadingPill");
  }
  if (!mapData?.runs || !mapData?.stateKeys) {
    mapRuntime.loading = false;
    document.body.classList.remove("map-loading");
    mapRuntime.error = "地图索引文件缺失";
    return;
  }
  window.setTimeout(() => {
    const loadToken = (mapRuntime.assetLoadToken = (mapRuntime.assetLoadToken || 0) + 1);
    mapRuntime.width = mapData.width || mapRuntime.width;
    mapRuntime.height = mapData.height || mapRuntime.height;
    mapRuntime.stateKeysByIndex = mapData.stateKeys || [""];
    mapRuntime.ownerKeysByIndex = mapData.ownerKeys || [""];
    mapRuntime.terrainKeysByIndex = mapData.terrainKeys || [""];
    mapRuntime.pixelStateIndexes = decodeMapRuns(mapData.runs, mapRuntime.width * mapRuntime.height);
    mapRuntime.pixelOwnerIndexes = mapData.ownerRuns
      ? decodeMapRuns(mapData.ownerRuns, mapRuntime.width * mapRuntime.height)
      : null;
    mapRuntime.pixelTerrainIndexes = mapData.terrainRuns
      ? decodeMapRuns(mapData.terrainRuns, mapRuntime.width * mapRuntime.height)
      : null;
    mapRuntime.stateCenters = computeMapStateCenters(mapRuntime.pixelStateIndexes, mapRuntime.width, mapRuntime.height, mapRuntime.stateKeysByIndex);
    mapRuntime.statePoles = mapData?.statePoles
      ? hydrateMapStatePoles(mapData.statePoles, mapRuntime.width, mapRuntime.height)
      : null;
    mapRuntime.ready = true;
    mapRuntime.loading = false;
    document.body.classList.remove("map-loading");
    const viewportRect = els.mapViewport?.getBoundingClientRect();
    mapRuntime.toolNeedsInitialFit = !viewportRect?.width || !viewportRect?.height;
    resetMapTransform();
    renderMap(mapRuntime.lastMapStateRegions || landStateRegions);
    focusCurrentMapSelection();
    renderCompanyDetailLocationMap();
    if (!mapRuntime.provinceMapImage && mapRuntime.imageUrl) {
      loadImage(mapRuntime.imageUrl).then((provinceMapImage) => {
        if (mapRuntime.assetLoadToken !== loadToken || !mapRuntime.ready) return;
        mapRuntime.provinceMapImage = provinceMapImage;
      }).catch(() => {});
    }
    void loadStateTraitIconImages().then(() => {
      if (mapRuntime.ready && state.mapMode === "traitIcons") paintMapCanvas();
    });
    if (typeof document !== "undefined" && document.fonts?.load) {
      void document.fonts.load(`700 18px ${MAP_NUMERIC_LABEL_FONT_FAMILY}`, "0123456789").then(() => {
        if (mapRuntime.ready && ["mapi", "resource", "resourceSelection", "subsistenceBuildings"].includes(state.mapMode)) {
          paintMapCanvas();
        }
      }).catch(() => {});
    }
  }, 0);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function decodeMapRuns(runs, expectedLength) {
  const indexes = new Int32Array(expectedLength);
  let cursor = 0;
  for (let i = 0; i < runs.length; i += 2) {
    const index = runs[i] || 0;
    const length = runs[i + 1] || 0;
    indexes.fill(index, cursor, cursor + length);
    cursor += length;
  }
  return indexes;
}

function computeMapStateCenters(indexes, width, height, stateKeysByIndex) {
  const halfWidth = width / 2;
  const sums = Array.from({ length: stateKeysByIndex.length }, () => ({
    x: 0,
    y: 0,
    count: 0,
    leftCount: 0,
    minX: width,
    maxX: -1,
  }));
  for (let pixel = 0; pixel < indexes.length; pixel += 1) {
    const index = indexes[pixel];
    if (!index) continue;
    const item = sums[index];
    const x = pixel % width;
    item.x += x;
    item.y += Math.floor(pixel / width);
    item.count += 1;
    if (x < halfWidth) item.leftCount += 1;
    if (x < item.minX) item.minX = x;
    if (x > item.maxX) item.maxX = x;
  }
  const centers = new Map();
  for (let index = 1; index < sums.length; index += 1) {
    const item = sums[index];
    const key = stateKeysByIndex[index];
    if (!key || !item.count) continue;
    const wrapsAroundWorldEdge = item.maxX - item.minX > halfWidth;
    const x = wrapsAroundWorldEdge
      ? ((item.x + item.leftCount * width) / item.count) % width
      : item.x / item.count;
    centers.set(key, {
      x,
      y: item.y / item.count,
      count: item.count,
    });
  }
  return centers;
}

function normalizeMapPoleEntry(entry, width, height) {
  if (!entry) return null;
  const rawCandidates = Array.isArray(entry.candidates) ? entry.candidates : (Array.isArray(entry.p) ? entry.p : []);
  const candidates = [];
  for (const point of rawCandidates) {
    if (Array.isArray(point) && point.length >= 2) {
      const px = Math.min(width - 1, Math.max(0, Math.round(Number(point[0]))));
      const py = Math.min(height - 1, Math.max(0, Math.round(Number(point[1]))));
      if (Number.isFinite(px) && Number.isFinite(py)) candidates.push([px, py]);
    } else if (point && typeof point === "object") {
      const px = Math.min(width - 1, Math.max(0, Math.round(Number(point.x))));
      const py = Math.min(height - 1, Math.max(0, Math.round(Number(point.y))));
      if (Number.isFinite(px) && Number.isFinite(py)) candidates.push([px, py]);
    }
    if (candidates.length >= 8) break;
  }
  if (!candidates.length) return null;
  const clearanceValue = Number(entry.clearance ?? entry.c ?? 0);
  const clearance = Number.isFinite(clearanceValue) ? clearanceValue : 0;
  return {
    x: candidates[0][0],
    y: candidates[0][1],
    clearance,
    candidates,
  };
}

function hydrateMapStatePoles(rawStatePoles, width = 8192, height = 3616) {
  const poles = new Map();
  if (!rawStatePoles) return poles;
  const entries = rawStatePoles instanceof Map ? rawStatePoles.entries() : Object.entries(rawStatePoles);
  for (const [key, entry] of entries) {
    if (!key) continue;
    const normalized = normalizeMapPoleEntry(entry, width, height);
    if (normalized) poles.set(key, normalized);
  }
  return poles;
}

function computeMapStatePoles(indexes, width, height, stateKeysByIndex, seaKeys = null) {
  const numStates = stateKeysByIndex.length;
  const halfWidth = Math.floor(width / 2);
  const area = new Int32Array(numStates);
  const sumX = new Float64Array(numStates);
  const sumY = new Float64Array(numStates);
  const leftCount = new Int32Array(numStates);
  const minX = new Int32Array(numStates).fill(width);
  const maxX = new Int32Array(numStates).fill(-1);
  const minY = new Int32Array(numStates).fill(height);
  const maxY = new Int32Array(numStates).fill(-1);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width;
    for (let x = 0; x < width; x += 1) {
      const index = indexes[rowStart + x];
      if (!index) continue;
      area[index] += 1;
      sumX[index] += x;
      sumY[index] += y;
      if (x < halfWidth) leftCount[index] += 1;
      if (x < minX[index]) minX[index] = x;
      if (x > maxX[index]) maxX[index] = x;
      if (y < minY[index]) minY[index] = y;
      if (y > maxY[index]) maxY[index] = y;
    }
  }

  const poles = new Map();
  const W_H = 1.0;
  const W_V = 1.45;
  const W_D = 1.75;
  const INF = 1e6;

  for (let index = 1; index < numStates; index += 1) {
    const key = stateKeysByIndex[index];
    if (!key || !area[index]) continue;
    if (seaKeys && seaKeys.has(key)) continue;

    const wrapsAroundWorldEdge = (maxX[index] - minX[index]) > halfWidth;
    const cy = sumY[index] / area[index];
    let cx;
    let boxMinX;
    let boxMaxX;
    let cxU;

    if (wrapsAroundWorldEdge) {
      cx = (((sumX[index] + leftCount[index] * width) / area[index]) % width + width) % width;
      let uMinX = width * 2;
      let uMaxX = -1;
      for (let y = minY[index]; y <= maxY[index]; y += 1) {
        const rowStart = y * width;
        for (let x = minX[index]; x <= maxX[index]; x += 1) {
          if (indexes[rowStart + x] !== index) continue;
          const ux = x < halfWidth ? x + width : x;
          if (ux < uMinX) uMinX = ux;
          if (ux > uMaxX) uMaxX = ux;
        }
      }
      boxMinX = uMinX;
      boxMaxX = uMaxX;
      cxU = cx < halfWidth ? cx + width : cx;
    } else {
      cx = sumX[index] / area[index];
      boxMinX = minX[index];
      boxMaxX = maxX[index];
      cxU = cx;
    }

    const bboxW = boxMaxX - boxMinX + 1;
    const bboxH = maxY[index] - minY[index] + 1;
    const step = bboxW * bboxH <= 80000 ? 1 : 4;
    const gw = Math.floor((bboxW + step - 1) / step) + 2;
    const gh = Math.floor((bboxH + step - 1) / step) + 2;
    const dt = new Float32Array(gw * gh);

    for (let gy = 1; gy < gh - 1; gy += 1) {
      const sy = Math.min(maxY[index], minY[index] + (gy - 1) * step);
      const rowStart = sy * width;
      const base = gy * gw;
      for (let gx = 1; gx < gw - 1; gx += 1) {
        const ux = Math.min(boxMaxX, boxMinX + (gx - 1) * step);
        const sx = ux % width;
        if (indexes[rowStart + sx] === index) dt[base + gx] = INF;
      }
    }

    for (let gy = 1; gy < gh - 1; gy += 1) {
      const base = gy * gw;
      const up = (gy - 1) * gw;
      for (let gx = 1; gx < gw - 1; gx += 1) {
        const p = base + gx;
        const val = dt[p];
        if (val === 0) continue;
        let m = val;
        const d1 = dt[p - 1] + W_H;
        if (d1 < m) m = d1;
        const d2 = dt[up + gx] + W_V;
        if (d2 < m) m = d2;
        const d3 = dt[up + gx - 1] + W_D;
        if (d3 < m) m = d3;
        const d4 = dt[up + gx + 1] + W_D;
        if (d4 < m) m = d4;
        dt[p] = m;
      }
    }

    let maxDt = 0;
    for (let gy = gh - 2; gy >= 1; gy -= 1) {
      const base = gy * gw;
      const down = (gy + 1) * gw;
      for (let gx = gw - 2; gx >= 1; gx -= 1) {
        const p = base + gx;
        const val = dt[p];
        if (val === 0) continue;
        let m = val;
        const d1 = dt[p + 1] + W_H;
        if (d1 < m) m = d1;
        const d2 = dt[down + gx] + W_V;
        if (d2 < m) m = d2;
        const d3 = dt[down + gx + 1] + W_D;
        if (d3 < m) m = d3;
        const d4 = dt[down + gx - 1] + W_D;
        if (d4 < m) m = d4;
        dt[p] = m;
        if (m > maxDt) maxDt = m;
      }
    }

    if (maxDt <= 0) {
      const fx = ((Math.round(cx) % width) + width) % width;
      const fy = Math.min(height - 1, Math.max(0, Math.round(cy)));
      poles.set(key, { x: fx, y: fy, clearance: 0, candidates: [[fx, fy]] });
      continue;
    }

    const maxClearancePx = Math.round(maxDt * step * 100) / 100;
    const thresh = maxDt * 0.84;
    const normSpan = Math.max(bboxW, bboxH, 10);
    const scoredPts = [];

    for (let gy = 1; gy < gh - 1; gy += 1) {
      const sy = Math.min(maxY[index], minY[index] + (gy - 1) * step);
      const base = gy * gw;
      for (let gx = 1; gx < gw - 1; gx += 1) {
        const d = dt[base + gx];
        if (d < thresh) continue;
        const ux = Math.min(boxMaxX, boxMinX + (gx - 1) * step);
        const distNorm = Math.hypot(ux - cxU, sy - cy) / normSpan;
        const score = distNorm - 0.35 * (d / maxDt);
        scoredPts.push([score, ux, ux % width, sy]);
      }
    }

    scoredPts.sort((a, b) => a[0] - b[0] || a[3] - b[3] || a[1] - b[1]);

    const chosenUnwrapped = [];
    const candidates = [];
    for (const [, ux, px, py] of scoredPts) {
      let spaced = true;
      for (const [aux, ay] of chosenUnwrapped) {
        if (Math.abs(ux - aux) < 18 && Math.abs(py - ay) < 10) {
          spaced = false;
          break;
        }
      }
      if (!spaced) continue;
      chosenUnwrapped.push([ux, py]);
      candidates.push([px, py]);
      if (candidates.length >= 8) break;
    }

    if (!candidates.length) {
      const fx = ((Math.round(cx) % width) + width) % width;
      const fy = Math.min(height - 1, Math.max(0, Math.round(cy)));
      candidates.push([fx, fy]);
    }

    poles.set(key, {
      x: candidates[0][0],
      y: candidates[0][1],
      clearance: maxClearancePx,
      candidates,
    });
  }

  return poles;
}

function ensureMapStatePoles() {
  if (mapRuntime.statePoles && mapRuntime.statePoles.size > 0) return mapRuntime.statePoles;
  if (mapData?.statePoles) {
    mapRuntime.statePoles = hydrateMapStatePoles(mapData.statePoles, mapRuntime.width, mapRuntime.height);
    return mapRuntime.statePoles;
  }
  if (mapRuntime.pixelStateIndexes && mapRuntime.stateKeysByIndex?.length) {
    const seaKeys = typeof seaStateRegionKeys !== "undefined" ? seaStateRegionKeys : null;
    mapRuntime.statePoles = computeMapStatePoles(
      mapRuntime.pixelStateIndexes,
      mapRuntime.width,
      mapRuntime.height,
      mapRuntime.stateKeysByIndex,
      seaKeys,
    );
    return mapRuntime.statePoles;
  }
  return new Map();
}

function statePoleCandidatesForKey(stateKey) {
  const pole = ensureMapStatePoles().get(stateKey);
  if (pole) return pole;
  const center = mapRuntime.stateCenters?.get(stateKey);
  if (!center) return null;
  const fx = Math.min(mapRuntime.width - 1, Math.max(0, Math.round(center.x)));
  const fy = Math.min(mapRuntime.height - 1, Math.max(0, Math.round(center.y)));
  return { x: fx, y: fy, clearance: 99, candidates: [[fx, fy]] };
}

function mapLabelBoxesOverlap(leftBox, rightBox) {
  return leftBox.left < rightBox.right
    && leftBox.right > rightBox.left
    && leftBox.top < rightBox.bottom
    && leftBox.bottom > rightBox.top;
}

function mapLabelOverlapArea(leftBox, rightBox) {
  const w = Math.min(leftBox.right, rightBox.right) - Math.max(leftBox.left, rightBox.left);
  if (w <= 0) return 0;
  const h = Math.min(leftBox.bottom, rightBox.bottom) - Math.max(leftBox.top, rightBox.top);
  return h > 0 ? w * h : 0;
}

function mapLabelStrokeColorForFill(fillColor) {
  return String(fillColor || "").toLowerCase() === "#ffffff"
    ? "rgba(28, 42, 39, 0.82)"
    : "rgba(242, 246, 244, 0.84)";
}

function drawMapNumericLabelText(context, text, x, y, fillColor) {
  context.lineJoin = "round";
  context.lineCap = "round";
  context.lineWidth = 2;
  context.strokeStyle = mapLabelStrokeColorForFill(fillColor);
  context.strokeText(text, x, y);
  context.fillStyle = fillColor;
  context.fillText(text, x, y);
}

const MAP_NUMERIC_LABEL_MIN_WORLD_SCALE = 0.68;
const HIGH_RES_INFO_CARD_EXCLUSION_BOX = Object.freeze({ left: 120, right: 2100, top: 3000, bottom: 3520 });
const LABEL_AVOID_DIRS_8 = Object.freeze([
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
  [Math.SQRT1_2, -Math.SQRT1_2],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [Math.SQRT1_2, Math.SQRT1_2],
  [-Math.SQRT1_2, Math.SQRT1_2],
]);
const LABEL_AVOID_DIRS_16 = Object.freeze([
  ...LABEL_AVOID_DIRS_8,
  ...[22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((deg) => {
    const rad = (deg * Math.PI) / 180;
    return [Math.cos(rad), Math.sin(rad)];
  }),
]);

function shouldShowInteractiveNumericLabels(viewport, transform) {
  if (!viewport?.width || !viewport?.height || !mapRuntime.width || !mapRuntime.height || !transform) return false;
  const effectiveScale = transform.scale * (mapRuntime.width / 8192);
  return effectiveScale >= MAP_NUMERIC_LABEL_MIN_WORLD_SCALE;
}

function interactiveNumericLabelFontSize(baseFontSize, transform) {
  const scaled = Math.floor(baseFontSize * transform.scale);
  return clampNumber(scaled, baseFontSize >= 22 ? 14 : 12, baseFontSize);
}

function createMapLabelSpatialIndex() {
  const buckets = new Map();
  const bucketKey = (bx, by) => `${bx},${by}`;
  return {
    hasOverlap(box) {
      const bx0 = box.left >> 6;
      const bx1 = box.right >> 6;
      const by0 = box.top >> 6;
      const by1 = box.bottom >> 6;
      const seen = new Set();
      for (let by = by0; by <= by1; by += 1) {
        for (let bx = bx0; bx <= bx1; bx += 1) {
          const bucket = buckets.get(bucketKey(bx, by));
          if (!bucket) continue;
          for (const placedBox of bucket) {
            if (seen.has(placedBox)) continue;
            seen.add(placedBox);
            if (mapLabelBoxesOverlap(box, placedBox)) return true;
          }
        }
      }
      return false;
    },
    insert(box) {
      const bx0 = box.left >> 6;
      const bx1 = box.right >> 6;
      const by0 = box.top >> 6;
      const by1 = box.bottom >> 6;
      for (let by = by0; by <= by1; by += 1) {
        for (let bx = bx0; bx <= bx1; bx += 1) {
          const key = bucketKey(bx, by);
          let bucket = buckets.get(key);
          if (!bucket) {
            bucket = [];
            buckets.set(key, bucket);
          }
          bucket.push(box);
        }
      }
    },
  };
}

function buildMapPixelOwnershipLookup() {
  const stateKeys = mapRuntime.stateKeysByIndex || [];
  const stateIndexByKey = new Map();
  const isSeaIndex = new Uint8Array(stateKeys.length);
  for (let i = 1; i < stateKeys.length; i += 1) {
    const key = stateKeys[i];
    if (!key) continue;
    stateIndexByKey.set(key, i);
    const region = byStateRegion.get(key);
    if (region && isSeaStateRegion(region)) isSeaIndex[i] = 1;
  }
  return { stateIndexByKey, isSeaIndex };
}

function classifyLabelPixelTier(mapX, mapY, ownStateIndex, lookup) {
  const indexes = mapRuntime.pixelStateIndexes;
  const width = mapRuntime.width;
  const height = mapRuntime.height;
  if (!indexes || !width || !height) return 1;
  const py = Math.round(mapY);
  if (py < 0 || py >= height) return 1;
  const px = ((Math.round(mapX) % width) + width) % width;
  const pixelStateIndex = indexes[py * width + px] || 0;
  if (ownStateIndex && pixelStateIndex === ownStateIndex) return 0;
  if (!pixelStateIndex || lookup.isSeaIndex[pixelStateIndex]) return 1;
  return 2;
}

function placeWorldLabelStrict({
  spatialIndex,
  lookup,
  ownStateIndex,
  candidates,
  halfW,
  halfH,
  mapWidth,
  mapHeight,
  exclusionBox = HIGH_RES_INFO_CARD_EXCLUSION_BOX,
}) {
  if (!candidates?.length) return null;
  const minX = halfW + 2;
  const maxX = Math.max(minX, mapWidth - halfW - 2);
  const minY = halfH + 2;
  const maxY = Math.max(minY, mapHeight - halfH - 2);
  const toBox = (cx, cy) => ({
    left: cx - halfW,
    right: cx + halfW,
    top: cy - halfH,
    bottom: cy + halfH,
  });
  const tryAccept = (x, y) => {
    const cx = clampNumber(Math.round(x), minX, maxX);
    const cy = clampNumber(Math.round(y), minY, maxY);
    const box = toBox(cx, cy);
    if (box.left < 0 || box.right > mapWidth || box.top < 0 || box.bottom > mapHeight) return null;
    if (exclusionBox && mapLabelBoxesOverlap(box, exclusionBox)) return null;
    if (spatialIndex.hasOverlap(box)) return null;
    return { x: cx, y: cy, box };
  };

  // Stage 1: precomputed Chamfer pole candidates inside the state's core interior
  for (const [cx, cy] of candidates) {
    const placed = tryAccept(cx, cy);
    if (placed) {
      spatialIndex.insert(placed.box);
      return placed;
    }
  }

  const [baseX, baseY] = candidates[0];

  // Stage 2: strict own-state micro-nudges (pixel must remain inside own state)
  for (const radius of [2, 4, 6, 8, 10, 12, 16, 20, 26, 32]) {
    for (const [dx, dy] of LABEL_AVOID_DIRS_16) {
      const placed = tryAccept(baseX + dx * radius, baseY + dy * radius);
      if (!placed) continue;
      if (classifyLabelPixelTier(placed.x, placed.y, ownStateIndex, lookup) === 0) {
        spatialIndex.insert(placed.box);
        return placed;
      }
    }
  }

  // Stage 3A: ultra-short sea fallback for tiny coastal/island states (e.g. Malta)
  for (const radius of [6, 10, 14, 18]) {
    for (const [dx, dy] of LABEL_AVOID_DIRS_16) {
      const placed = tryAccept(baseX + dx * radius, baseY + dy * radius);
      if (!placed) continue;
      if (classifyLabelPixelTier(placed.x, placed.y, ownStateIndex, lookup) === 1) {
        spatialIndex.insert(placed.box);
        return placed;
      }
    }
  }

  // Stage 3B: ultra-short fallback in extreme high-density inland clusters (never drifts far)
  for (const radius of [6, 10, 14]) {
    let bestPlacement = null;
    let bestTier = Infinity;
    for (const [dx, dy] of LABEL_AVOID_DIRS_16) {
      const placed = tryAccept(baseX + dx * radius, baseY + dy * radius);
      if (!placed) continue;
      const tier = classifyLabelPixelTier(placed.x, placed.y, ownStateIndex, lookup);
      if (tier < bestTier) {
        bestTier = tier;
        bestPlacement = placed;
        if (tier === 0) break;
      }
    }
    if (bestPlacement) {
      spatialIndex.insert(bestPlacement.box);
      return bestPlacement;
    }
  }

  return null;
}

function computeWorldNumericLabelLayout(context) {
  if (!["mapi", "resource", "resourceSelection", "subsistenceBuildings"].includes(state.mapMode)) {
    return { baseFontSize: 18, items: [] };
  }
  const mapWidth = mapRuntime.width;
  const mapHeight = mapRuntime.height;
  const fontsReady = typeof document !== "undefined"
    ? Boolean(document.fonts?.check?.(`700 18px ${MAP_NUMERIC_LABEL_FONT_FAMILY}`, "0123456789"))
    : true;
  const cached = mapRuntime.worldLabelLayout;
  if (
    cached
    && cached.signature === mapRuntime.layerSignature
    && cached.mode === state.mapMode
    && cached.width === mapWidth
    && cached.height === mapHeight
    && cached.fontsReady === fontsReady
  ) {
    return cached;
  }

  const isMapi = state.mapMode === "mapi";
  const baseFontSize = isMapi ? 22 : 18;
  const entries = [];
  for (const [stateKey, feature] of mapRuntime.featureByStateKey || []) {
    if (!feature?.label || !mapRuntime.visibleStateKeys.has(stateKey)) continue;
    const center = mapRuntime.stateCenters.get(stateKey);
    if (!center) continue;
    const pole = statePoleCandidatesForKey(stateKey);
    if (!pole?.candidates?.length) continue;
    entries.push({
      stateKey,
      feature,
      text: String(feature.label),
      priority: Number(feature.value || 0),
      area: center.count || 0,
      pole,
    });
  }
  entries.sort((left, right) => right.priority - left.priority || right.area - left.area || left.stateKey.localeCompare(right.stateKey));

  const spatialIndex = createMapLabelSpatialIndex();
  const lookup = buildMapPixelOwnershipLookup();
  const items = [];

  context.save();
  context.font = `700 ${baseFontSize}px ${MAP_NUMERIC_LABEL_FONT_FAMILY}`;
  for (const entry of entries) {
    const textWidth = context.measureText(entry.text).width;
    const halfW = Math.ceil(textWidth / 2) + 1.5;
    const halfH = Math.ceil(baseFontSize * 0.4) + 1;
    const ownStateIndex = lookup.stateIndexByKey.get(entry.stateKey) || 0;
    const placed = placeWorldLabelStrict({
      spatialIndex,
      lookup,
      ownStateIndex,
      candidates: entry.pole.candidates,
      halfW,
      halfH,
      mapWidth,
      mapHeight,
      exclusionBox: HIGH_RES_INFO_CARD_EXCLUSION_BOX,
    });
    if (!placed) continue;
    const fillColor = isMapi
      ? (entry.priority >= 0.075 ? "#ffffff" : "#173c38")
      : resourceMapLabelColor(entry.feature.color);
    items.push({
      stateKey: entry.stateKey,
      text: entry.text,
      x: placed.x,
      y: placed.y,
      box: placed.box,
      priority: entry.priority,
      area: entry.area,
      fillColor,
    });
  }
  context.restore();

  const layout = {
    signature: mapRuntime.layerSignature,
    mode: state.mapMode,
    width: mapWidth,
    height: mapHeight,
    fontsReady,
    baseFontSize,
    items,
  };
  mapRuntime.worldLabelLayout = layout;
  return layout;
}

function planScreenNumericLabelsFromWorldLayout(context, copyRange, transform, viewport) {
  if (!shouldShowInteractiveNumericLabels(viewport, transform)) return [];
  const layout = computeWorldNumericLabelLayout(context);
  if (!layout.items.length) return [];
  const fontSize = interactiveNumericLabelFontSize(layout.baseFontSize, transform);
  const padX = 1;
  const halfH = Math.ceil(fontSize * 0.4);
  const spatialIndex = createMapLabelSpatialIndex();
  const accepted = [];

  context.save();
  context.font = `700 ${fontSize}px ${MAP_NUMERIC_LABEL_FONT_FAMILY}`;
  for (const item of layout.items) {
    const textWidth = context.measureText(item.text).width;
    const halfW = textWidth / 2 + padX;
    for (let copy = copyRange.start; copy <= copyRange.end; copy += 1) {
      const screenX = transform.x + (item.x + copy * mapRuntime.width) * transform.scale;
      const screenY = transform.y + item.y * transform.scale;
      const box = {
        left: screenX - halfW,
        right: screenX + halfW,
        top: screenY - halfH,
        bottom: screenY + halfH,
      };
      if (box.right < 0 || box.left > viewport.width || box.bottom < 0 || box.top > viewport.height) continue;
      if (spatialIndex.hasOverlap(box)) continue;
      spatialIndex.insert(box);
      accepted.push({
        stateKey: item.stateKey,
        text: item.text,
        x: screenX,
        y: screenY,
        box,
        priority: item.priority,
        area: item.area,
        color: item.fillColor,
        fillColor: item.fillColor,
        fontSize,
      });
    }
  }
  context.restore();
  return accepted;
}

const COUNTRY_INCORPORATION_YEARS = Object.freeze([2, 5, 10, 15, 25]);

function countryIncorporationYearsForCulture(primaryCultures, homelandCulture) {
  if (!homelandCulture) return 25;
  const homelandKey = homelandCulture.key || "";
  for (const primaryCulture of primaryCultures || []) {
    if (homelandKey && homelandKey === primaryCulture?.key) return 2;
  }
  for (const primaryCulture of primaryCultures || []) {
    const sameHeritage = Boolean(
      homelandCulture.heritage?.key
      && homelandCulture.heritage.key === primaryCulture?.heritage?.key,
    );
    const sameLanguage = Boolean(
      homelandCulture.language?.key
      && homelandCulture.language.key === primaryCulture?.language?.key,
    );
    if (sameHeritage && sameLanguage) return 5;
  }
  for (const primaryCulture of primaryCultures || []) {
    const sameHeritage = Boolean(
      homelandCulture.heritage?.key
      && homelandCulture.heritage.key === primaryCulture?.heritage?.key,
    );
    const sameLanguage = Boolean(
      homelandCulture.language?.key
      && homelandCulture.language.key === primaryCulture?.language?.key,
    );
    if (sameHeritage || sameLanguage) return 10;
  }
  const homelandTraditions = new Set(
    (homelandCulture.traditions || [])
      .map((item) => item?.key || (typeof item === "string" ? item : ""))
      .filter(Boolean),
  );
  for (const primaryCulture of primaryCultures || []) {
    const sameHeritageGroup = Boolean(
      homelandCulture.heritage?.group_key
      && homelandCulture.heritage.group_key === primaryCulture?.heritage?.group_key,
    );
    const sameLanguageGroup = Boolean(
      homelandCulture.language?.group_key
      && homelandCulture.language.group_key === primaryCulture?.language?.group_key,
    );
    const sameTradition = homelandTraditions.size > 0 && (primaryCulture?.traditions || []).some((item) => {
      const key = item?.key || (typeof item === "string" ? item : "");
      return Boolean(key && homelandTraditions.has(key));
    });
    if (sameHeritageGroup || sameLanguageGroup || sameTradition) return 15;
  }
  return 25;
}

const CULTURE_TRADITION_EFFECTS = Object.freeze([
  {
    id: "je:je_sick_man_main:fail",
    source: "vanilla",
    content_kind: "journal",
    content_id: "je_sick_man_main",
    dynamic_scope: false,
    title_zh: "欧洲病夫（失败）",
    title_en: "The Sick Man of Europe (Failure)",
    actions: [{ kind: "remove", cultures: ["albanian", "bosniak", "sephardic"], tradition: "tradition_rumelian" }],
  },
  {
    id: "event:lusofonia.3",
    source: "vanilla",
    content_kind: "event",
    content_id: "lusofonia.3",
    dynamic_scope: false,
    title_zh: "多大陆主义",
    title_en: "Pluricontinental",
    actions: [{ kind: "add", cultures: ["brazilian", "portuguese"], tradition: "tradition_lusitanian" }],
  },
  {
    id: "event:caucasus_expulsions.2",
    source: "vanilla",
    content_kind: "event",
    content_id: "caucasus_expulsions.2",
    dynamic_scope: false,
    title_zh: "申请移民条约",
    title_en: "Requests Migration Treaty",
    actions: [{ kind: "add", cultures: ["circassian"], tradition: "tradition_rumelian" }],
  },
  {
    id: "je:je_danubian_federation",
    source: "vanilla",
    content_kind: "journal",
    content_id: "je_danubian_federation",
    dynamic_scope: true,
    title_zh: "联邦方案",
    title_en: "The Federal Solution",
    note_zh: "为多瑙河联邦指定地理区域内拥有本土的欧洲传承组文化添加多瑙河传统（动态范围，未自动计算）。",
    note_en: "Adds Danubian tradition to European heritage group cultures with homelands in the Danubian federation regions (dynamic scope, not auto-calculated).",
    actions: [{ kind: "add", cultures: [], tradition: "tradition_danubian" }],
  },
  {
    id: "event:joi_flavor_rus.2",
    source: "vc",
    content_kind: "event",
    content_id: "joi_flavor_rus.2",
    dynamic_scope: false,
    title_zh: "第三罗马",
    title_en: "The Third Rome",
    actions: [{ kind: "add", cultures: ["greek"], tradition: "tradition_russosphere" }],
  },
  {
    id: "event:joi_flavor_rus.16",
    source: "vc",
    content_kind: "event",
    content_id: "joi_flavor_rus.16",
    dynamic_scope: false,
    title_zh: "沙皇格勒",
    title_en: "Tsargrad",
    actions: [{ kind: "add", cultures: ["serb", "bulgarian"], tradition: "tradition_russosphere" }],
  },
  {
    id: "event:joi_flavor_tur.4",
    source: "vc",
    content_kind: "event",
    content_id: "joi_flavor_tur.4",
    dynamic_scope: false,
    title_zh: "欧洲死尸",
    title_en: "Dead Man of Europe",
    actions: [{ kind: "remove", cultures: ["albanian", "bosniak", "sephardic"], tradition: "tradition_rumelian" }],
  },
  {
    id: "event:joi_flavor_tur.71",
    source: "vc",
    content_kind: "event",
    content_id: "joi_flavor_tur.71",
    dynamic_scope: false,
    title_zh: "奥斯曼人之国",
    title_en: "The Land of the Ottomans",
    actions: [{ kind: "add", cultures: ["turkish", "kurdish", "mashriqi", "misri"], tradition: "tradition_ottomans" }],
  },
  {
    id: "event:joi_flavor_tur.63:bulgarian",
    source: "vc",
    content_kind: "event",
    content_id: "joi_flavor_tur.63",
    dynamic_scope: false,
    title_zh: "保加利亚国民议会",
    title_en: "The National Assembly of the Bulgarian",
    actions: [{ kind: "add", cultures: ["bulgarian"], tradition: "tradition_ottomans" }],
  },
  {
    id: "event:joi_flavor_tur.63:greek",
    source: "vc",
    content_kind: "event",
    content_id: "joi_flavor_tur.63",
    dynamic_scope: false,
    title_zh: "希腊国民议会",
    title_en: "The National Assembly of the Greek",
    actions: [{ kind: "add", cultures: ["greek"], tradition: "tradition_ottomans" }],
  },
  {
    id: "event:joi_flavor_tur.63:albanian",
    source: "vc",
    content_kind: "event",
    content_id: "joi_flavor_tur.63",
    dynamic_scope: false,
    title_zh: "阿尔巴尼亚国民议会",
    title_en: "The National Assembly of the Albanian",
    actions: [{ kind: "add", cultures: ["albanian"], tradition: "tradition_ottomans" }],
  },
  {
    id: "event:joi_flavor_tur.63:serb",
    source: "vc",
    content_kind: "event",
    content_id: "joi_flavor_tur.63",
    dynamic_scope: false,
    title_zh: "塞尔维亚国民议会",
    title_en: "The National Assembly of the Serb",
    actions: [{ kind: "add", cultures: ["serb"], tradition: "tradition_ottomans" }],
  },
  {
    id: "event:joi_flavor_tur.63:romanian",
    source: "vc",
    content_kind: "event",
    content_id: "joi_flavor_tur.63",
    dynamic_scope: false,
    title_zh: "罗马尼亚国民议会",
    title_en: "The National Assembly of the Romanian",
    actions: [{ kind: "add", cultures: ["romanian"], tradition: "tradition_ottomans" }],
  },
  {
    id: "event:joi_flavor_tur.63:bosniak",
    source: "vc",
    content_kind: "event",
    content_id: "joi_flavor_tur.63",
    dynamic_scope: false,
    title_zh: "波斯尼亚克国民议会",
    title_en: "The National Assembly of the Bosniak",
    actions: [{ kind: "add", cultures: ["bosniak"], tradition: "tradition_ottomans" }],
  },
  {
    id: "event:joi_flavor_tur.63:armenian",
    source: "vc",
    content_kind: "event",
    content_id: "joi_flavor_tur.63",
    dynamic_scope: false,
    title_zh: "亚美尼亚国民议会",
    title_en: "The National Assembly of the Armenian",
    actions: [{ kind: "add", cultures: ["armenian"], tradition: "tradition_ottomans" }],
  },
]);

function incorporationCalculatorIsVcDataset() {
  return window.VIC3_SITE_MANIFEST?.id === "victorian-century"
    || (typeof cultureTraitByKey !== "undefined" && cultureTraitByKey.has("tradition_ottomans"))
    || (typeof byCulture !== "undefined" && byCulture.has("rumeli_turkish"));
}

function incorporationCalculatorTraditionEffectsList() {
  const isVc = incorporationCalculatorIsVcDataset();
  return CULTURE_TRADITION_EFFECTS.filter((effect) => {
    if (effect.source === "vc") return isVc;
    if (isVc && effect.id === "je:je_sick_man_main:fail") return false;
    return true;
  });
}

function incorporationCalculatorManualTraditionsSignature(map) {
  if (!map || !map.size) return "";
  return [...map.entries()]
    .filter(([, set]) => set && set.size)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cultureKey, set]) => `${cultureKey}:${[...set].sort().join("+")}`)
    .join(",");
}

function incorporationCalculatorEffectiveCulture(culture, useApplied = true) {
  if (!culture?.key) return culture;
  const effectIds = useApplied
    ? state.incorporationCalculatorAppliedTraditionEffects
    : state.incorporationCalculatorTraditionEffects;
  const manualMap = useApplied
    ? state.incorporationCalculatorAppliedManualTraditions
    : state.incorporationCalculatorManualTraditions;
  const hasEffects = effectIds && effectIds.size > 0;
  const manualSet = manualMap?.get?.(culture.key);
  const hasManual = manualSet && manualSet.size > 0;
  if (!hasEffects && !hasManual) return culture;

  const traditionKeys = new Set(
    (culture.traditions || [])
      .map((item) => item?.key || (typeof item === "string" ? item : ""))
      .filter(Boolean),
  );
  let changed = false;
  if (hasEffects) {
    for (const effect of incorporationCalculatorTraditionEffectsList()) {
      if (effect.dynamic_scope || !effectIds.has(effect.id)) continue;
      for (const action of effect.actions || []) {
        if (!action.cultures?.includes(culture.key) || !action.tradition) continue;
        if (action.kind === "remove" && traditionKeys.delete(action.tradition)) changed = true;
        if (action.kind === "add" && !traditionKeys.has(action.tradition)) {
          traditionKeys.add(action.tradition);
          changed = true;
        }
      }
    }
  }
  if (hasManual) {
    for (const key of manualSet) {
      if (key && !traditionKeys.has(key)) {
        traditionKeys.add(key);
        changed = true;
      }
    }
  }
  if (!changed) return culture;
  const traditions = [...traditionKeys].map((key) => {
    const existing = (culture.traditions || []).find((item) => item?.key === key);
    if (existing) return existing;
    return (typeof cultureTraitByKey !== "undefined" && cultureTraitByKey.get(key)) || { key, type: "tradition" };
  });
  return { ...culture, traditions };
}

function incorporationCalculatorHomelandCulturesForStateRegion(stateRegion) {
  const homelandKeys = new Set((stateRegion?.homeland_cultures || []).map((culture) => culture?.key || culture).filter(Boolean));
  const selectedEffects = state.incorporationCalculatorAppliedHomelandEffects || new Set();
  for (const effect of cultureHomelandEffects || []) {
    if (effect.dynamic_scope || !selectedEffects.has(effect.id)) continue;
    for (const action of effect.actions || []) {
      if (!action.state_regions?.includes(stateRegion?.key)) continue;
      for (const key of action.removed_cultures || []) homelandKeys.delete(key);
      for (const key of action.added_cultures || []) homelandKeys.add(key);
    }
  }
  return [...homelandKeys].map((key) => byCulture.get(key) || { key }).filter(Boolean);
}

function countryIncorporationForStateRegion(stateRegion, selectedCountry, primaryCultureOverride = null, homelandCultureOverride = null) {
  const homelandCultures = homelandCultureOverride
    ? homelandCultureOverride.map((cultureRef) => (typeof cultureRef === "object" && cultureRef?.key ? cultureRef : byCulture.get(cultureRef?.key || cultureRef) || cultureRef)).filter(Boolean)
    : (stateRegion?.homeland_cultures || [])
      .map((cultureRef) => byCulture.get(cultureRef?.key || cultureRef) || cultureRef)
      .filter(Boolean);
  const primaryCultures = primaryCultureOverride || (selectedCountry?.primaryCultures || [])
    .map((cultureRef) => byCulture.get(cultureRef?.key || cultureRef) || cultureRef)
    .filter(Boolean);
  if (!homelandCultures.length) return { years: 25, labelKey: "map.countryIncorporation.noMatch", culture: null };
  let best = null;
  for (const culture of homelandCultures) {
    const years = countryIncorporationYearsForCulture(primaryCultures, culture);
    if (!best || years < best.years) best = { years, culture };
  }
  return {
    ...best,
    labelKey: `map.countryIncorporation.years${best.years}`,
  };
}

function buildMapFeatures() {
  if (state.mapMode === "country") return buildCountryMapFeatures();
  if (state.mapMode === "countryIncorporation") return buildCountryIncorporationMapFeatures();
  if (state.mapMode === "cultureIncorporation") return buildCultureIncorporationMapFeatures();
  if (state.mapMode === "stateStatistics") return buildStateStatisticsMapFeatures();
  if (state.mapMode === "strategicRegion") return buildStrategicRegionMapFeatures();
  if (state.mapMode === "traitIcons") return buildTraitIconMapFeatures();
  if (state.mapMode === "terrain") return buildTerrainMapFeatures();
  if (state.mapMode === "mapi") return buildMapiMapFeatures();
  if (state.mapMode === "subsistenceBuildings") return buildSubsistenceBuildingMapFeatures();
  if (state.mapMode === "company") return buildCompanyMapFeatures();
  if (state.mapMode === "resourceSelection") return buildSelectedResourceMapFeatures();
  if (state.mapMode === "cultureFilter") return buildCultureFilterMapFeatures();
  if (state.mapMode === "culture") return buildCultureMapFeatures();
  if (state.mapMode === "trait") return buildTraitMapFeatures();
  return buildResourceMapFeatures();
}

function stateStatisticsMapPalette() {
  return { applied: "#2f5f74", pending: "#8fc3dc", empty: "#e9edeb", highlight: "#e8a33d" };
}

function stateStatisticsStateHasResource(stateRegion, resourceKey) {
  if (!stateRegion || !resourceKey) return false;
  if ((stateRegion.capped_resources || []).some((item) => item?.key === resourceKey && Number(item.amount) > 0)) return true;
  if ((stateRegion.discoverable_resources || []).some((item) => item?.key === resourceKey && (Number(item.discovered_amount || 0) + Number(item.undiscovered_amount || 0)) > 0)) return true;
  if ((stateRegion.arable_resources || []).some((item) => item?.key === resourceKey) && Number(stateRegion.arable_land || 0) > 0) return true;
  return false;
}

function buildStateStatisticsMapFeatures() {
  const applied = state.stateStatisticsCalculatorApplied || new Set();
  const selected = state.stateStatisticsCalculatorSelected || new Set();
  const highlightKey = state.stateStatisticsCalculatorHighlightResource || "";
  const palette = stateStatisticsMapPalette();
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const isSea = isSeaStateRegion(stateRegion);
    const active = !isSea && applied.has(stateRegion.key);
    const pending = !isSea && selected.has(stateRegion.key);
    let fillColor = palette.empty;
    if (active) {
      if (highlightKey) {
        fillColor = stateStatisticsStateHasResource(stateRegion, highlightKey)
          ? palette.highlight
          : mixHexColor(palette.applied, "#1d2226", 0.72);
      } else {
        fillColor = palette.applied;
      }
    } else if (pending) {
      fillColor = palette.pending;
    }
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, fillColor),
      active: active || pending,
      value: active ? 1 : 0,
      title: isSea ? t("board.region.sea", "海域") : entityText(stateRegion) || stateRegion.key,
    });
  }
  return features;
}

const COUNTRY_INCORPORATION_COLOR_BY_YEARS = Object.freeze({
  2: "#7f2704",
  5: "#b84a05",
  10: "#e27a16",
  15: "#f5bd68",
  25: "#7a7f82",
});

function countryIncorporationColor(years, isSea) {
  return isSea ? MAP_SEA_COLOR : COUNTRY_INCORPORATION_COLOR_BY_YEARS[years] || COUNTRY_INCORPORATION_COLOR_BY_YEARS[25];
}

function buildCountryIncorporationMapFeatures() {
  const selectedCountry = byTag.get(state.selectedTag);
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const isSea = isSeaStateRegion(stateRegion);
    const relation = isSea
      ? { years: 0, labelKey: "map.countryIncorporation.sea", culture: null }
      : countryIncorporationForStateRegion(stateRegion, selectedCountry);
    const years = relation.years || 25;
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, countryIncorporationColor(years, isSea)),
      active: !isSea && Boolean((stateRegion.homeland_cultures || []).length),
      value: years,
      title: isSea
        ? t("map.countryIncorporation.sea", "海域")
        : `${entityText(stateRegion) || stateRegion.key} · ${relation.labelKey === `map.countryIncorporation.years${years}` ? countryIncorporationLabel(years) : t(relation.labelKey, `${years}年`)}`,
      incorporation: relation,
    });
  }
  return features;
}

function buildCultureIncorporationMapFeatures() {
  const cultures = [...(state.incorporationCalculatorAppliedCultures || [])]
    .map((key) => incorporationCalculatorEffectiveCulture(byCulture.get(key) || { key }, true))
    .filter(Boolean);
  const yearFilter = cultures.length ? state.incorporationCalculatorYearFilter : null;
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const isSea = isSeaStateRegion(stateRegion);
    const homelandCultures = incorporationCalculatorHomelandCulturesForStateRegion(stateRegion)
      .map((culture) => incorporationCalculatorEffectiveCulture(culture, true));
    const relation = isSea ? { years: 0, culture: null } : cultures.length ? countryIncorporationForStateRegion(stateRegion, null, cultures, homelandCultures) : { years: null, culture: null };
    const years = relation.years || 25;
    let baseColor = isSea ? MAP_SEA_COLOR : (relation.years ? countryIncorporationColor(years, false) : "#7a7f82");
    if (!isSea && relation.years && yearFilter && relation.years !== yearFilter) {
      baseColor = mixHexColor(baseColor, "#1d2226", 0.78);
    }
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, baseColor),
      active: Boolean(cultures.length && !isSea && (!yearFilter || relation.years === yearFilter)),
      value: relation.years,
      title: isSea ? t("map.countryIncorporation.sea", "海域") : relation.years ? incorporationCalculatorResultTitle(stateRegion, relation) : t("map.cultureIncorporation.empty", "请选择文化"),
      incorporation: relation,
    });
  }
  return features;
}

function loadStateTraitIconImages() {
  if (mapRuntime.stateTraitIconLoading) return mapRuntime.stateTraitIconLoading;
  const fileNames = [...new Set(stateRegions
    .flatMap((stateRegion) => (stateRegion.traits || []).map(stateTraitIconFileName))
    .filter(Boolean))];
  mapRuntime.stateTraitIconLoading = Promise.all(fileNames.map(async (fileName) => {
    const image = await loadImage(`assets/state-traits/${encodeURIComponent(fileName)}`).catch(() => null);
    if (image) mapRuntime.stateTraitIconImages.set(fileName, image);
  }));
  return mapRuntime.stateTraitIconLoading;
}

function stateTraitIconFileName(trait) {
  const iconPath = String(trait?.icon || "");
  return iconPath
    ? iconPath.split(/[\\/]/).at(-1).replace(/\.dds$/i, ".png")
    : `${String(trait?.key || "").replace(/^state_trait_/, "")}.png`;
}

function buildTraitIconMapFeatures() {
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const traits = stateRegion.traits || [];
    const matchingTraits = matchingStateTraits(stateRegion);
    const isSea = isSeaStateRegion(stateRegion);
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, isSea ? MAP_SEA_COLOR : "#eee9df"),
      active: matchingTraits.length > 0,
      value: matchingTraits.length,
      traits: traits,
      matchingTraits,
    });
  }
  return features;
}

function mapFeatureColor(stateRegion, color) {
  if (isSeaStateRegion(stateRegion)) return MAP_SEA_COLOR;
  if (state.mapMode === "mapi") return color;
  return mapRuntime.visibleStateKeys.has(stateRegion.key) ? color : MAP_MUTED_COLOR;
}

const REGION_MAP_FOCUS_COLOR = "#00cc66";
const COMPANY_LOCATION_MAP_COLOR = "#00cc66";
const COMPANY_LOCATION_BORDER_COLOR = "#c8a45b";
const terrainLegendEntries = [
  { key: "plains", labelKey: "enum.terrain.plains", color: "#d9c989", rgb: [217, 201, 137] },
  { key: "forest", labelKey: "enum.terrain.forest", color: "#4f8756", rgb: [79, 135, 86] },
  { key: "hills", labelKey: "enum.terrain.hills", color: "#a98262", rgb: [169, 130, 98] },
  { key: "mountain", labelKey: "enum.terrain.mountain", color: "#887f78", rgb: [136, 127, 120] },
  { key: "jungle", labelKey: "enum.terrain.jungle", color: "#23745f", rgb: [35, 116, 95] },
  { key: "wetland", labelKey: "enum.terrain.wetland", color: "#78a69a", rgb: [120, 166, 154] },
  { key: "desert", labelKey: "enum.terrain.desert", color: "#d69d56", rgb: [214, 157, 86] },
  { key: "tundra", labelKey: "enum.terrain.tundra", color: "#9eb1a6", rgb: [158, 177, 166] },
  { key: "savanna", labelKey: "enum.terrain.savanna", color: "#b4a95a", rgb: [180, 169, 90] },
  { key: "snow", labelKey: "enum.terrain.snow", color: "#dce5ea", rgb: [220, 229, 234] },
];
const terrainLegendByKey = new Map(terrainLegendEntries.map((entry) => [entry.key, entry]));
const terrainLandKeys = new Set(terrainLegendEntries.map((entry) => entry.key));

function buildTerrainMapFeatures() {
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const isSea = isSeaStateRegion(stateRegion);
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, isSea ? MAP_SEA_COLOR : "#e9edeb"),
      active: !isSea,
      value: 0,
      title: isSea ? t("board.region.sea", "海域") : t("map.provinceTerrain", "省份地形"),
    });
  }
  return features;
}

function stateRegionMapiBonus(stateRegion) {
  return (stateRegion.traits || []).reduce((total, trait) => total + (trait.modifiers || []).reduce((traitTotal, modifier) => {
    if (modifier.key !== "state_market_access_price_impact") return traitTotal;
    const value = Number(modifier.value);
    return traitTotal + (Number.isFinite(value) ? value : 0);
  }, 0), 0);
}

function formatMapiBonus(value) {
  const percent = Math.round(value * 1000000) / 10000;
  return localizedNumber(percent);
}

const MAPI_BONUS_COLOR_STOPS = ["#b7ddc6", "#69b98b", "#389f87", "#258a91", "#247789", "#28677d", "#31586e"];

function mapiBonusColor(bonus) {
  const position = clampNumber(Math.abs(bonus) / 0.025 - 1, 0, MAPI_BONUS_COLOR_STOPS.length - 1);
  const lower = Math.floor(position);
  const upper = Math.min(lower + 1, MAPI_BONUS_COLOR_STOPS.length - 1);
  if (lower === upper) return MAPI_BONUS_COLOR_STOPS[lower];
  const start = hexToRgb(MAPI_BONUS_COLOR_STOPS[lower]);
  const end = hexToRgb(MAPI_BONUS_COLOR_STOPS[upper]);
  const fraction = position - lower;
  return `#${start.map((value, index) => Math.round(value + (end[index] - value) * fraction).toString(16).padStart(2, "0")).join("")}`;
}

function buildMapiMapFeatures() {
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const isSea = isSeaStateRegion(stateRegion);
    const bonus = isSea ? 0 : stateRegionMapiBonus(stateRegion);
    const color = bonus !== 0 ? mapiBonusColor(bonus) : "#9ca09c";
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, isSea ? MAP_SEA_COLOR : color),
      active: bonus !== 0,
      value: bonus,
      label: bonus !== 0 ? formatMapiBonus(bonus) : "",
      title: `MAPI ${formatMapiBonus(bonus)}`,
    });
  }
  return features;
}

function buildCompanyMapFeatures() {
  const selectedCompanies = mapRuntime.companyMapCompanies || companies;
  const singleCompany = selectedCompanies.length === 1 ? selectedCompanies[0] : null;
  const singleHqSet = singleCompany
    ? new Set([
      ...(singleCompany.preferred_headquarters || []).map((item) => item.key).filter(Boolean),
      ...((typeof COMPANY_INITIAL_HEADQUARTERS !== "undefined" && COMPANY_INITIAL_HEADQUARTERS?.[singleCompany.key]) || []),
    ])
    : null;
  const associations = buildCompanyStateAssociations(selectedCompanies);
  const maxValue = Math.max(0, ...[...associations.values()].map((item) => item.count));
  mapRuntime.currentCompanyMaxValue = maxValue;
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const isSea = isSeaStateRegion(stateRegion);
    const association = associations.get(stateRegion.key) || emptyCompanyAssociation();
    const region = primaryStrategicRegionForState(stateRegion);
    let color = isSea ? MAP_SEA_COLOR : companyAssociationColor(association.count);
    if (!isSea && singleCompany) {
      if (singleHqSet?.has(stateRegion.key)) color = "#d7af4b";
      else if (association.count > 0) color = "#3d8c78";
      else color = "#ded9ce";
    }
    const title = isSea ? t("board.region.sea", "海域") : companyAssociationTitle(association, region);
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, color),
      active: association.count > 0,
      value: association.count,
      label: association.count > 1 ? String(association.count) : "",
      title,
      companyAssociation: association,
    });
  }
  return features;
}

function buildCompanyStateAssociations(selectedCompanies) {
  const associations = new Map();
  for (const company of selectedCompanies || []) {
    const headquarters = new Set((company.preferred_headquarters || []).map((stateRegion) => stateRegion.key).filter(Boolean));
    const stateKeys = companyLocationStateRegionKeys(company);
    const referenced = new Set(stateKeys.filter((stateKey) => !headquarters.has(stateKey)));
    for (const stateKey of stateKeys) {
      const stateRegion = byStateRegion.get(stateKey);
      if (!stateRegion || isSeaStateRegion(stateRegion)) continue;
      if (!associations.has(stateKey)) associations.set(stateKey, emptyCompanyAssociation());
      const association = associations.get(stateKey);
      association.count += 1;
      if (headquarters.has(stateKey)) association.headquarters += 1;
      if (referenced.has(stateKey) && !headquarters.has(stateKey)) association.special += 1;
      association.companies.push({
        key: company.key,
        id: company.id || `company:${company.key}`,
        loc: company.loc,
        kind: headquarters.has(stateKey) ? "headquarters" : "special",
      });
    }
  }
  return associations;
}

function emptyCompanyAssociation() {
  return {
    count: 0,
    headquarters: 0,
    special: 0,
    companies: [],
  };
}

function primaryStrategicRegionForState(stateRegion) {
  return (stateRegion.strategic_regions || [])
    .map((region) => byStrategicRegion.get(region.key))
    .filter((region) => region && !isSeaStrategicRegion(region))
    .sort(sortStrategicRegionRef)[0] || null;
}

function geographicRegionStateRegions(region) {
  if (!region) return [];
  return uniqueByKey((region.state_regions || [])
    .map((stateRef) => byStateRegion.get(stateRef.key) || stateRef)
    .filter((stateRef) => stateRef?.key))
    .sort(sortStateRegions);
}

const COMPANY_LOCATION_STATE_PATTERN = /\b(?:s:)?(STATE_[A-Z0-9_]+)\b/g;
const COMPANY_LOCATION_STRATEGIC_REGION_PATTERN = /\bsr:(region_[a-z0-9_]+)\b/g;
const COMPANY_LOCATION_GEOGRAPHIC_REGION_PATTERN = /\b(?:is_in_geographic_region\s*=\s*)(geographic_region_[a-z0-9_]+)\b/g;
const COMPANY_LOCATION_HOMELAND_CULTURE_PATTERN = /\bis_homeland\s*=\s*cu:([a-z0-9_]+)\b/g;
const COMPANY_LOCATION_STATE_TRAIT_PATTERN = /\bhas_state_trait\s*=\s*(state_trait_[a-z0-9_]+)\b/g;

function companyLocationRule(company) {
  return COMPANY_LOCATION_RULES?.[company?.key] || {};
}

function companyOperationalLocationRaw(company) {
  return [
    company?.possible_raw,
    company?.attainable_raw,
    company?.ai_construction_targets_raw,
  ].filter(Boolean).join("\n");
}

function locationMatches(raw, pattern) {
  return [...String(raw || "").matchAll(pattern)].map((match) => match[1]);
}

function homelandCultureStateRegionKeys(cultureKeys) {
  const cultures = new Set(cultureKeys || []);
  if (!cultures.size) return [];
  return stateRegions
    .filter((stateRegion) => (stateRegion.homeland_cultures || []).some((culture) => cultures.has(culture.key)))
    .map((stateRegion) => stateRegion.key);
}

function stateTraitStateRegionKeys(traitKeys) {
  const traits = new Set(traitKeys || []);
  if (!traits.size) return [];
  return stateRegions
    .filter((stateRegion) => (stateRegion.traits || []).some((trait) => traits.has(trait.key)))
    .map((stateRegion) => stateRegion.key);
}

function companyOperationalLocationStateRegionKeys(company) {
  const raw = companyOperationalLocationRaw(company);
  const directStateKeys = locationMatches(raw, COMPANY_LOCATION_STATE_PATTERN);
  const strategicStateKeys = locationMatches(raw, COMPANY_LOCATION_STRATEGIC_REGION_PATTERN)
    .flatMap((regionKey) => (byStrategicRegion.get(regionKey)?.states || []).map((stateRef) => stateRef.key));
  const geographicStateKeys = locationMatches(raw, COMPANY_LOCATION_GEOGRAPHIC_REGION_PATTERN)
    .flatMap((regionKey) => {
      const geographicStates = geographicRegionStateRegions(byGeographicRegion.get(regionKey)).map((stateRegion) => stateRegion.key);
      const strategicStates = (COMPANY_LOCATION_GEOGRAPHIC_REGION_STRATEGIC_REGIONS?.[regionKey] || [])
        .flatMap((strategicKey) => (byStrategicRegion.get(strategicKey)?.states || []).map((stateRef) => stateRef.key));
      return [...geographicStates, ...strategicStates];
    });
  const homelandStateKeys = homelandCultureStateRegionKeys(locationMatches(raw, COMPANY_LOCATION_HOMELAND_CULTURE_PATTERN));
  const stateTraitKeys = stateTraitStateRegionKeys(locationMatches(raw, COMPANY_LOCATION_STATE_TRAIT_PATTERN));
  return unique([
    ...directStateKeys,
    ...strategicStateKeys,
    ...geographicStateKeys,
    ...homelandStateKeys,
    ...stateTraitKeys,
  ]);
}

function companyLocationStateRegionKeys(company) {
  if (!companyDetailLocationMapEnabled(company)) return [];
  const rule = companyLocationRule(company);
  const headquarters = (company.preferred_headquarters || []).map((stateRegion) => stateRegion.key);
  const initialHeadquarters = COMPANY_INITIAL_HEADQUARTERS?.[company.key] || [];
  const configuredHomelands = homelandCultureStateRegionKeys(rule.homelandCultureKeys);
  const configuredStateTraits = stateTraitStateRegionKeys(rule.stateTraitKeys);
  const derivedLocationKeys = companyOperationalLocationStateRegionKeys(company);
  const baseLocationKeys = rule.replaceDerivedLocations ? [] : derivedLocationKeys;
  const excludedStateKeys = new Set(rule.excludeStateKeys || []);
  return unique([
    ...headquarters,
    ...initialHeadquarters,
    ...baseLocationKeys,
    ...configuredHomelands,
    ...configuredStateTraits,
    ...(rule.stateKeys || []),
  ]).filter((stateKey) => {
    const stateRegion = byStateRegion.get(stateKey);
    return stateRegion && !isSeaStateRegion(stateRegion) && !excludedStateKeys.has(stateKey);
  });
}

function companyDetailLocationMapEnabled(company) {
  if (!company || company.is_easter_egg_company) return false;
  if (company.key.startsWith("company_basic_")) return false;
  return companyLocationRule(company).map !== false;
}

function companyLocationSummary(company, stateKeys) {
  const rule = companyLocationRule(company);
  if (rule.homelandCultureKeys?.length === 1) {
    const cultureKey = rule.homelandCultureKeys[0];
    const culture = (company.referenced_cultures || []).find((item) => item.key === cultureKey);
    return t("map.companyCultureHomelands", { culture: entityText(culture) || cultureKey, count: localizedNumber(stateKeys.length) });
  }
  return t("map.companyHeadquartersAndConditions", { count: localizedNumber(stateKeys.length) });
}

function geographicRegionStrategicRegions(region) {
  if (!region) return [];
  const directRefs = (region.strategic_regions || [])
    .map((strategicRef) => byStrategicRegion.get(strategicRef.key) || strategicRef)
    .filter((strategicRef) => strategicRef?.key);
  const expandedRefs = geographicRegionStateRegions(region)
    .flatMap((stateRegion) => stateRegion.strategic_regions || [])
    .map((strategicRef) => byStrategicRegion.get(strategicRef.key) || strategicRef)
    .filter((strategicRef) => strategicRef?.key);
  return uniqueByKey([...directRefs, ...expandedRefs]).sort(sortStrategicRegionRef);
}

function geographicRegionStrategicRegionKeys(region) {
  return geographicRegionStrategicRegions(region).map((strategicRegion) => strategicRegion.key);
}

function uniqueByTag(items) {
  const map = new Map();
  for (const item of items || []) {
    if (!item?.tag || map.has(item.tag)) continue;
    map.set(item.tag, item);
  }
  return [...map.values()].sort((a, b) => a.tag.localeCompare(b.tag));
}

function companyAssociationColor(count) {
  return count > 0 ? COMPANY_LOCATION_MAP_COLOR : "#f5f1e8";
}

function companyAssociationTitle(association, region) {
  if (!association.count) {
    return t("map.noCompanyAssociation", { region: entityText(region) || t("map.noStrategicRegion", "无战略区域") });
  }
  const companyNames = association.companies
    .slice(0, 5)
    .map((company) => entityText(company) || company.key)
    .join("、");
  const more = association.companies.length > 5 ? t("map.moreCompanies", { count: localizedNumber(association.companies.length) }) : "";
  return [
    t("map.companyAssociationCount", { region: entityText(region) || t("map.noStrategicRegion", "无战略区域"), count: localizedNumber(association.count) }),
    t("map.companyHeadquartersCount", { count: localizedNumber(association.headquarters) }),
    t("map.companyConditionCount", { count: localizedNumber(association.special) }),
    [companyNames, more].filter(Boolean).join(""),
  ].filter(Boolean).join(t("ui.semicolon", "；"));
}

function companyMapStateRegions(selectedCompanies) {
  const stateKeys = unique((selectedCompanies || []).flatMap((company) => companyLocationStateRegionKeys(company)));
  if (!stateKeys.length) return stateRegions;
  return stateKeys.map((stateKey) => byStateRegion.get(stateKey)).filter(Boolean);
}

function regionMapStateRegions(filteredStateRegions, filteredSeaStateRegions, filteredGeographicRegions) {
  if (state.stateTraitFilters.size > 0) return filteredStateRegions;
  const selectedStateRegion = byStateRegion.get(state.selectedStateRegion);
  if (selectedStateRegion && !isSeaStateRegion(selectedStateRegion)) return [selectedStateRegion];
  if (state.selectedGeographicRegion) {
    const selectedRegion = byGeographicRegion.get(state.selectedGeographicRegion) || filteredGeographicRegions[0];
    const geographicStateKeys = new Set((selectedRegion ? geographicRegionStateRegions(selectedRegion) : []).map((stateRegion) => stateRegion.key));
    const states = filteredStateRegions.filter((stateRegion) => geographicStateKeys.has(stateRegion.key));
    return states.length ? states : filteredStateRegions;
  }
  if (state.resourceFilters.size > 0 || state.strategicRegions.size > 0) {
    return [...filteredStateRegions, ...filteredSeaStateRegions];
  }
  return stateRegions;
}

function buildStrategicRegionMapFeatures() {
  const features = new Map();
  const selectedGeographicStateKeys = state.selectedGeographicRegion
    ? new Set(geographicRegionStateRegions(byGeographicRegion.get(state.selectedGeographicRegion)).map((stateRegion) => stateRegion.key))
    : null;
  for (const stateRegion of stateRegions) {
    const region = primaryStrategicRegionForState(stateRegion);
    const isSea = isSeaStateRegion(stateRegion);
    const inGeographicRegion = selectedGeographicStateKeys?.has(stateRegion.key);
    const color = isSea
      ? MAP_SEA_COLOR
      : stateRegion.key === state.selectedStateRegion
        ? REGION_MAP_FOCUS_COLOR
        : inGeographicRegion
          ? "#4f8a61"
          : region?.map_color?.hex || "#d7d8cf";
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, color),
      active: selectedGeographicStateKeys ? Boolean(inGeographicRegion) : Boolean(region),
      value: selectedGeographicStateKeys ? Number(Boolean(inGeographicRegion)) : region ? 1 : 0,
      title: selectedGeographicStateKeys
        ? inGeographicRegion
          ? entityText(byGeographicRegion.get(state.selectedGeographicRegion)) || t("board.region.geographicRegion", "地理区域")
          : t("map.outsideGeographicRegion", "不在当前地理区域")
        : region ? strategicRegionName(region) : t("map.noStrategicRegion", "无战略区域"),
      strategicRegion: region,
    });
  }
  return features;
}

function buildCountryMapFeatures() {
  const selectedCountry = byTag.get(state.selectedTag);
  const selectedStateKeys = new Set(countryMapStateKeys(selectedCountry));
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const isSea = isSeaStateRegion(stateRegion);
    const owners = stateRegion.starting_owners || [];
    const owner = owners[0]?.tag ? byTag.get(owners[0].tag) : null;
    if (selectedCountry && selectedStateKeys.size > 0) {
      const isSelectedTerritory = selectedStateKeys.has(stateRegion.key);
      features.set(stateRegion.key, {
        color: isSea
          ? MAP_SEA_COLOR
          : isSelectedTerritory
            ? selectedCountryMapColor(selectedCountry)
            : MAP_MUTED_COLOR,
        active: isSelectedTerritory,
        value: Number(isSelectedTerritory),
        title: isSea
          ? "娴峰煙"
          : isSelectedTerritory
            ? `${selectedCountry.name} (${selectedCountry.tag})`
            : "涓嶅湪褰撳墠鍥藉榛樿棰嗗湡",
      });
      continue;
    }
    const color = isSea
      ? "#b9d7df"
      : countryOwnerMapColor(owner, owners[0]?.tag || "");
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, color),
      active: owners.length > 0,
      value: owners.length,
      title: isSea ? "海域" : owners.length ? `开局归属：${refNames(owners)}` : "无开局归属",
    });
  }
  return features;
}

function countryMapStateRegions(country) {
  const selectedKeys = countryMapStateKeys(country);
  if (selectedKeys.length) {
    return selectedKeys
      .map((key) => byStateRegion.get(key))
      .filter(Boolean);
  }
  return stateRegions;
}

function countryMapStateKeys(country) {
  if (!country) return [];
  const formationStateKeys = [
    ...(country.formationStateRegions || []).map((stateRegion) => stateRegion.key),
    ...(country.formationStates || []),
  ].filter(Boolean);
  if (formationStateKeys.length) return unique(formationStateKeys);
  if (country.formationRegion) {
    const region = byGeographicRegion.get(country.formationRegion);
    const regionStateKeys = geographicRegionStateRegions(region).map((stateRegion) => stateRegion.key);
    if (regionStateKeys.length) return unique(regionStateKeys);
  }
  const fallbackKeys = [
    ...(country.startingStates || []),
    ...(country.releaseStates || []),
  ].filter(Boolean);
  return unique(fallbackKeys);
}

function selectedCountryMapColor(country) {
  return country?.colorHex || "#b68d42";
}

function selectedCountryMapSignature() {
  const country = byTag.get(state.selectedTag);
  if (!country) return "";
  return `${country.tag}:${countryMapStateKeys(country).sort().join(",")}`;
}

function countryMapUsesOwnerPixels() {
  if (state.mapMode !== "country" || !mapRuntime.pixelOwnerIndexes) return false;
  const selectedCountry = byTag.get(state.selectedTag);
  return !selectedCountry || countryMapStateKeys(selectedCountry).length === 0;
}

function highestStartingOverlord(country) {
  const visited = new Set();
  let current = country;
  let highest = null;
  while (current?.startingOverlordTag && !visited.has(current.tag)) {
    visited.add(current.tag);
    const overlord = byTag.get(current.startingOverlordTag);
    if (!overlord) break;
    highest = overlord;
    current = overlord;
  }
  return highest;
}

function countryOwnerMapColor(owner, ownerTag) {
  if (shouldDimUnfilteredCountries() && ownerTag && !mapRuntime.filteredCountryTags.has(ownerTag)) return "#d8dedb";
  if (state.whiteDecentralized && owner?.countryType === "decentralized") return "#f7f6f1";
  if (owner?.countryType === "decentralized") return owner?.colorHex ? interpolateColor(owner.colorHex, "#f7f6f1", 0.8) : "#efece4";
  if (owner?.startingSubjectUsesOverlordColor
    && state.subjectOverlordColors
    && !mapRuntime.countrySearchMatchedTags.has(ownerTag)
    && state.globalSearchColorRestoreTag !== ownerTag) {
    const overlord = highestStartingOverlord(owner);
    if (overlord?.colorHex) return overlord.colorHex;
  }
  if (owner?.colorHex) return owner.colorHex;
  if (ownerTag) return "#b8b1a5";
  return "#e9e5dc";
}

function shouldDimUnfilteredCountries() {
  return state.dimUnfilteredCountries || hasCountryMapFilterSelection();
}

function hasCountryMapFilterSelection() {
  return state.view === "country" && (
    Boolean(state.search)
    || state.flags.size > 0
    || state.tiers.size > 0
    || state.types.size > 0
    || state.strategicRegions.size > 0
    || state.heritageGroups.size > 0
    || state.heritages.size > 0
    || state.languageGroups.size > 0
    || state.languages.size > 0
    || Boolean(state.tradition)
  );
}

const RESOURCE_MAP_EMPTY_LAND_COLOR = "#e9edeb";
const SUBSISTENCE_BUILDING_EMPTY_COLOR = "#e9edeb";
const SUBSISTENCE_BUILDING_GRADIENT_BY_KEY = new Map([
  ["building_subsistence_farm", { low: "#f1dfb9", high: "#c8893f" }],
  ["building_subsistence_rice_farm", { low: "#c9e7d2", high: "#4c9f70" }],
  ["building_subsistence_pasture", { low: "#e2d3bc", high: "#8b6f47" }],
  ["building_subsistence_orchard", { low: "#e8c9df", high: "#b5688b" }],
  ["building_subsistence_fishing_village", { low: "#c7e1f2", high: "#4b87b6" }],
]);
const RESOURCE_MAP_COMBINED_GRADIENT = { low: "#c9d6de", high: "#58788a" };
const RESOURCE_MAP_GRADIENT_BY_KEY = new Map([
  ["building_coal_mine", { low: "#c6ced1", high: "#596166" }],
  ["building_iron_mine", { low: "#cde0eb", high: "#557b91" }],
  ["building_copper_mine", { low: "#ead4bc", high: "#ac6741" }],
  ["building_lead_mine", { low: "#d3d7df", high: "#727884" }],
  ["building_sulfur_mine", { low: "#f0e4ac", high: "#c69b26" }],
  ["building_gold_mine", { low: "#f2dfaa", high: "#c9a34f" }],
  ["building_fishing_wharf", { low: "#b8dce1", high: "#3d8293" }],
  ["building_whaling_station", { low: "#c0d1dc", high: "#42667b" }],
  ["building_logging_camp", { low: "#c9dbbd", high: "#5e8750" }],
  ["building_rubber_plantation", { low: "#ced7ab", high: "#657b3a" }],
  ["building_oil_rig", { low: "#c5c7d2", high: "#47495d" }],
  ["building_wheat_farm", { low: "#f0dea8", high: "#c69b32" }],
  ["building_rye_farm", { low: "#e0ca98", high: "#8d713d" }],
  ["building_rice_farm", { low: "#cce7c7", high: "#4f9b72" }],
  ["building_maize_farm", { low: "#f2dfa4", high: "#d59d27" }],
  ["building_millet_farm", { low: "#e7d2a7", high: "#b88735" }],
  ["building_livestock_ranch", { low: "#dacdb9", high: "#87643e" }],
  ["building_vineyard", { low: "#ddc7df", high: "#7e4b86" }],
  ["building_coffee_plantation", { low: "#ddc8b5", high: "#765039" }],
  ["building_tea_plantation", { low: "#c6e2c5", high: "#3d7e4d" }],
  ["building_tobacco_plantation", { low: "#e7caa2", high: "#a66e37" }],
  ["building_opium_plantation", { low: "#e8c5d6", high: "#a85e83" }],
  ["building_banana_plantation", { low: "#efe9ab", high: "#b7a92d" }],
  ["building_sugar_plantation", { low: "#cae1bf", high: "#72a05e" }],
  ["building_silk_plantation", { low: "#e7d8e3", high: "#b27fa9" }],
  ["building_cotton_plantation", { low: "#deecf1", high: "#8baebb" }],
  ["building_dye_plantation", { low: "#c5d0ec", high: "#4c5ea7" }],
]);
const RESOURCE_MAP_COLOR_ALIASES = new Map([
  ["building_gold_field", "building_gold_mine"],
]);
const RESOURCE_MAP_FIXED_BREAKS = {
  vanilla: new Map([
    ["building_coal_mine", [10, 20, 50]],
    ["building_copper_mine", []],
    ["building_iron_mine", [10, 20, 50]],
    ["building_lead_mine", [10, 20, 50]],
    ["building_sulfur_mine", [10, 20, 50]],
    ["building_gold_field", []],
    ["building_gold_mine", []],
    ["building_oil_rig", [10, 20, 50]],
    ["building_logging_camp", [10, 20, 50]],
    ["building_fishing_wharf", []],
    ["building_whaling_station", []],
    ["building_rubber_plantation", [10, 20]],
  ]),
  vc: new Map([
    ["building_coal_mine", [50, 100, 200, 500]],
    ["building_copper_mine", [50, 100, 200]],
    ["building_iron_mine", [20, 50, 100, 200, 500]],
    ["building_lead_mine", [50, 100, 200, 500]],
    ["building_sulfur_mine", [20, 50, 100, 200, 500]],
    ["building_gold_field", [20, 50]],
    ["building_gold_mine", []],
    ["building_oil_rig", [50, 100, 200, 500]],
    ["building_logging_camp", [50, 100]],
    ["building_fishing_wharf", [50, 100, 200, 500]],
    ["building_whaling_station", [50, 100, 200, 500]],
    ["building_rubber_plantation", [50, 100, 200]],
  ]),
};

if (typeof getSiteManifest === "function") {
  for (const res of getSiteManifest().extraResources || []) {
    if (!res?.key) continue;
    if (res.gradient) RESOURCE_MAP_GRADIENT_BY_KEY.set(res.key, res.gradient);
    if (Array.isArray(res.breaks)) RESOURCE_MAP_FIXED_BREAKS.vc.set(res.key, res.breaks);
  }
}

function resolveResourceMapColorKey(resourceKey) {
  return RESOURCE_MAP_COLOR_ALIASES.get(resourceKey) || resourceKey;
}

function resourceMapColor(resourceKey) {
  return resourceMapGradient(resourceKey).high;
}

function resourceMapGradient(resourceKey) {
  return RESOURCE_MAP_GRADIENT_BY_KEY.get(resolveResourceMapColorKey(resourceKey)) || RESOURCE_MAP_COMBINED_GRADIENT;
}

function resourceMapBreaks(resourceKey, values) {
  const fixed = RESOURCE_MAP_FIXED_BREAKS[standaloneSiteConfig ? "vc" : "vanilla"].get(resourceKey);
  if (fixed) return fixed;
  const positive = values.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  if (!positive.length) return [];
  const maximum = positive.at(-1);
  const breaks = [];
  for (const fraction of [0.2, 0.4, 0.6, 0.8]) {
    const value = positive[Math.floor((positive.length - 1) * fraction)];
    const magnitude = 10 ** Math.floor(Math.log10(value));
    const step = magnitude >= 10 ? magnitude / 2 : 1;
    const rounded = Math.ceil(value / step) * step;
    if (rounded < maximum && rounded > (breaks.at(-1) || 0)) breaks.push(rounded);
  }
  return breaks;
}

function resourceMapBandColor(resourceKey, band, bandCount) {
  const gradient = resourceMapGradient(resourceKey);
  return interpolateColor(gradient.low, gradient.high, bandCount > 1 ? band / (bandCount - 1) : 1);
}

function resourceMapGradientColor(resourceKey, value, maxValue, breaks = null) {
  if (breaks) {
    const index = breaks.findIndex((limit) => value <= limit);
    return resourceMapBandColor(resourceKey, index < 0 ? breaks.length : index, breaks.length + 1);
  }
  const gradient = resourceMapGradient(resourceKey);
  return interpolateColor(gradient.low, gradient.high, Number(value || 0) / Math.max(Number(maxValue || 0), 1));
}

function renderResourceMapLegend() {
  if (!els.resourceMapLegend) return;
  if (state.mapMode === "stateStatistics") {
    const palette = stateStatisticsMapPalette();
    const label = t("board.stateStatistics.mapLegend", "统计地图图例");
    const highlightKey = state.stateStatisticsCalculatorHighlightResource || "";
    const highlightLabel = highlightKey
      ? (entityText(buildingByKey.get(highlightKey) || { key: highlightKey }, "name", highlightKey) || highlightKey)
      : "";
    const items = [
      [palette.applied, t("board.stateStatistics.mapApplied", "已统计")],
      [palette.pending, t("board.stateStatistics.mapPending", "待统计")],
      [palette.empty, t("board.stateStatistics.mapUnselected", "未选择")],
    ];
    if (highlightKey) {
      items.unshift([palette.highlight, highlightLabel]);
    }
    els.resourceMapLegend.hidden = false;
    els.resourceMapLegend.setAttribute("aria-label", label);
    els.resourceMapLegend.innerHTML = `<span class="mapi-map-legend-title">${escapeHtml(label)}</span>` + items
      .map(([color, text]) => `<span class="mapi-map-legend-item"><span class="mapi-map-legend-swatch" style="--mapi-map-color: ${escapeHtml(color)}" aria-hidden="true"></span>${escapeHtml(text)}</span>`).join("");
    return;
  }
  els.resourceMapLegend.setAttribute("aria-label", t("map.resourceLegend", "资源数量图例"));
  const filter = state.mapMode === "resourceSelection" && state.resourceFilters.size === 1
    ? resourceFilterByKey.get([...state.resourceFilters][0]) : null;
  const resourceKey = state.view !== "region" ? "" : state.mapMode === "resource"
    ? state.mapSubject || "" : (filter?.resources || filter?.arableResources || [])[0] || filter?.key || "";
  els.resourceMapLegend.hidden = !resourceKey;
  if (!resourceKey) return;
  const values = landStateRegions.map((region) => stateRegionResourceValue(region, resourceKey).value);
  const breaks = resourceMapBreaks(resourceKey, values);
  const maximum = Math.max(0, ...values);
  const label = entityText(buildingByKey.get(resourceKey), "name", resourceKey);
  els.resourceMapLegend.innerHTML = `
    <span class="mapi-map-legend-title">${escapeHtml(label)}</span>
    <span class="mapi-map-legend-item"><span class="mapi-map-legend-swatch" style="--mapi-map-color: ${RESOURCE_MAP_EMPTY_LAND_COLOR}" aria-hidden="true"></span>0</span>
    ${breaks.map((limit, index) => {
    const lower = index ? breaks[index - 1] + 1 : 1;
    const color = resourceMapBandColor(resourceKey, index, breaks.length + 1);
    return `<span class="mapi-map-legend-item"><span class="mapi-map-legend-swatch" style="--mapi-map-color: ${color}" aria-hidden="true"></span>${localizedNumber(lower)}–${localizedNumber(limit)}</span>`;
  }).join("")}
    <span class="mapi-map-legend-item"><span class="mapi-map-legend-swatch" style="--mapi-map-color: ${resourceMapBandColor(resourceKey, breaks.length, breaks.length + 1)}" aria-hidden="true"></span>${localizedNumber((breaks.at(-1) || 0) + 1)}+</span>
  `;
}

function subsistenceBuildingGradientColor(buildingKey, value, maxValue) {
  const gradient = SUBSISTENCE_BUILDING_GRADIENT_BY_KEY.get(buildingKey);
  if (!gradient) return SUBSISTENCE_BUILDING_EMPTY_COLOR;
  return interpolateColor(gradient.low, gradient.high, Number(value || 0) / Math.max(Number(maxValue || 0), 1));
}

function renderSubsistenceBuildingMapLegend() {
  if (!els.subsistenceBuildingMapLegend) return;
  const enabled = state.mapMode === "subsistenceBuildings";
  els.subsistenceBuildingMapLegend.hidden = !enabled;
  if (!enabled) return;
  els.subsistenceBuildingMapLegend.innerHTML = `
    <span class="subsistence-building-map-legend-items">${[...SUBSISTENCE_BUILDING_GRADIENT_BY_KEY].map(([key, gradient]) => {
    const label = subsistenceBuildingLabel(key);
    return `<span class="subsistence-building-map-legend-item"><span class="subsistence-building-map-legend-swatch" style="--subsistence-building-map-color-low: ${escapeHtml(gradient.low)}; --subsistence-building-map-color-high: ${escapeHtml(gradient.high)}" aria-hidden="true"></span>${escapeHtml(label)}</span>`;
  }).join("")}</span>
  `;
}

function subsistenceBuildingLabel(key) {
  return t(`map.subsistenceBuilding.${key}`, entityText(buildingByKey.get(key), "name", key));
}

function buildSubsistenceBuildingMapFeatures() {
  const maxArableLandByBuilding = new Map();
  for (const stateRegion of landStateRegions) {
    const buildingKey = stateRegion.subsistence_building || "";
    const arableLand = Number(stateRegion.arable_land);
    if (!buildingKey || !Number.isFinite(arableLand)) continue;
    maxArableLandByBuilding.set(buildingKey, Math.max(maxArableLandByBuilding.get(buildingKey) || 0, arableLand));
  }
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const isSea = isSeaStateRegion(stateRegion);
    const buildingKey = stateRegion.subsistence_building || "";
    const arableLand = Number(stateRegion.arable_land);
    const color = isSea
      ? MAP_SEA_COLOR
      : subsistenceBuildingGradientColor(buildingKey, arableLand, maxArableLandByBuilding.get(buildingKey));
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, color),
      active: Boolean(buildingKey),
      value: Number.isFinite(arableLand) ? arableLand : 0,
      label: !isSea && Number.isFinite(arableLand) ? formatMapLabelValue(arableLand) : "",
      subsistenceBuildingKey: buildingKey,
    });
  }
  return features;
}

function buildSelectedResourceMapFeatures() {
  const selectedFilters = [...state.resourceFilters]
    .map((key) => resourceFilterByKey.get(key))
    .filter(Boolean);
  const selectedResourceKey = selectedFilters.length === 1
    ? (selectedFilters[0].resources || selectedFilters[0].arableResources || [])[0] || selectedFilters[0].key
    : "";
  const colorResourceKey = selectedFilters.length === 1 ? selectedResourceKey : "";
  const values = new Map();
  let maxValue = 0;
  for (const stateRegion of stateRegions) {
    const items = selectedFilters.map((filter) => {
      const resourceKey = (filter.resources || filter.arableResources || [])[0] || filter.key;
      const valueInfo = stateRegionResourceValue(stateRegion, resourceKey);
      return {
        key: resourceKey,
        label: resourceFilterLabel(filter),
        ...valueInfo,
      };
    }).filter((item) => item.value > 0);
    const total = items.reduce((sum, item) => sum + Number(item.value || 0), 0);
    values.set(stateRegion.key, { total, items });
    maxValue = Math.max(maxValue, total);
  }
  const breaks = colorResourceKey
    ? resourceMapBreaks(colorResourceKey, [...values.values()].map((item) => item.total))
    : null;
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const valueInfo = values.get(stateRegion.key) || { total: 0, items: [] };
    const visible = mapRuntime.visibleStateKeys.has(stateRegion.key);
    const isSea = isSeaStateRegion(stateRegion);
    const color = isSea
      ? MAP_SEA_COLOR
      : valueInfo.total > 0
        ? resourceMapGradientColor(colorResourceKey, valueInfo.total, maxValue, breaks)
        : RESOURCE_MAP_EMPTY_LAND_COLOR;
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, color),
      active: valueInfo.total > 0,
      value: valueInfo.total,
      label: valueInfo.total > 0 ? formatMapLabelValue(valueInfo.total) : "",
      title: valueInfo.items.length
        ? valueInfo.items.map((item) => `${item.label} ${item.detail}`).join(t("ui.semicolon", "；"))
        : t("map.noResource", { resource: selectedResourceMapLabel() }),
      resourceItems: valueInfo.items,
    });
  }
  mapRuntime.currentMaxValue = maxValue;
  return features;
}

function buildCultureFilterMapFeatures() {
  const features = new Map();
  let maxValue = 0;
  const matchesByState = new Map();
  for (const stateRegion of stateRegions) {
    const matches = matchingHomelandCulturesForFilters(stateRegion);
    matchesByState.set(stateRegion.key, matches);
    maxValue = Math.max(maxValue, matches.length);
  }
  for (const stateRegion of stateRegions) {
    const matches = matchesByState.get(stateRegion.key) || [];
    const isSea = isSeaStateRegion(stateRegion);
    const color = isSea
      ? MAP_SEA_COLOR
      : matches.length
        ? MAP_CULTURE_MATCH_COLOR
        : "#eee9df";
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, color),
      active: matches.length > 0,
      value: matches.length,
      title: matches.length ? matches.map((culture) => entityText(culture) || culture.key).join("、") : t("map.noMatchingCultureHomelands", "无匹配文化本土"),
      cultures: matches,
    });
  }
  return features;
}

function buildResourceMapFeatures() {
  const subject = state.mapSubject;
  const resourceName = mapSubjectLabel();
  const values = new Map();
  let maxValue = 0;
  for (const stateRegion of stateRegions) {
    const valueInfo = stateRegionResourceValue(stateRegion, subject);
    values.set(stateRegion.key, valueInfo);
    maxValue = Math.max(maxValue, valueInfo.value || 0);
  }
  const breaks = resourceMapBreaks(subject, [...values.values()].map((item) => item.value));
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const valueInfo = values.get(stateRegion.key) || { value: 0, detail: "" };
    const visible = mapRuntime.visibleStateKeys.has(stateRegion.key);
    const isSea = isSeaStateRegion(stateRegion);
    const color = isSea
      ? MAP_SEA_COLOR
      : valueInfo.value > 0
        ? resourceMapGradientColor(subject, valueInfo.value, maxValue, breaks)
        : RESOURCE_MAP_EMPTY_LAND_COLOR;
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, color),
      active: valueInfo.value > 0,
      value: valueInfo.value,
      label: valueInfo.value > 0 ? formatMapLabelValue(valueInfo.value) : "",
      title: valueInfo.value > 0 ? `${resourceName} ${valueInfo.detail}` : `无${resourceName}`,
      legend: resourceName,
    });
  }
  mapRuntime.currentMaxValue = maxValue;
  return features;
}

function buildCultureMapFeatures() {
  const selectedCulture = byCulture.get(state.mapSubject);
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const relation = cultureRelationForStateRegion(stateRegion, selectedCulture);
    const visible = mapRuntime.visibleStateKeys.has(stateRegion.key);
    const color = cultureRelationColor(relation.rank, isSeaStateRegion(stateRegion));
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, color),
      active: relation.rank > 0,
      value: relation.rank,
      title: relation.label,
      relation,
    });
  }
  return features;
}

function buildTraitMapFeatures() {
  const selectedTraitKey = state.mapSubject;
  const allTraits = selectedTraitKey === "__any_trait";
  const maxCount = Math.max(1, ...stateRegions.map((stateRegion) => (stateRegion.traits || []).length));
  const features = new Map();
  for (const stateRegion of stateRegions) {
    const traits = stateRegion.traits || [];
    const matchingTraits = allTraits ? traits : traits.filter((trait) => trait.key === selectedTraitKey);
    const visible = mapRuntime.visibleStateKeys.has(stateRegion.key);
    const isSea = isSeaStateRegion(stateRegion);
    const color = isSea
      ? MAP_SEA_COLOR
      : matchingTraits.length
        ? allTraits
          ? interpolateColor("#d7e8b5", "#5f7f3f", matchingTraits.length / maxCount)
          : matchingTraits.some((trait) => trait.has_mapi)
            ? "#b46a2b"
            : "#5f8f55"
        : "#eee9df";
    features.set(stateRegion.key, {
      color: mapFeatureColor(stateRegion, color),
      active: matchingTraits.length > 0,
      value: matchingTraits.length,
      title: matchingTraits.length ? matchingTraits.map((trait) => entityText(trait) || trait.key).join("、") : t("map.noMatchingStateTraits", "无匹配地区特质"),
      traits: matchingTraits,
    });
  }
  return features;
}

function drawMapLayer(features) {
  const canvas = document.createElement("canvas");
  canvas.width = mapRuntime.width;
  canvas.height = mapRuntime.height;
  const context = canvas.getContext("2d");
  const imageData = context.createImageData(mapRuntime.width, mapRuntime.height);
  const data = imageData.data;
  const stateIndexes = mapRuntime.pixelStateIndexes;
  const stateLayer = buildStateLayerColors(features);
  const ownerLayerColors = countryMapUsesOwnerPixels()
    ? buildOwnerLayerColors()
    : null;
  for (let pixel = 0, offset = 0; pixel < stateIndexes.length; pixel += 1, offset += 4) {
    const stateIndex = stateIndexes[pixel] || 0;
    const terrainKey = terrainKeyForPixel(pixel);
    const terrainRgb = state.mapMode === "terrain" && stateIndex
      ? terrainPixelRgb(stateIndex, terrainKey, stateLayer)
      : null;
    const rgb = terrainRgb || (ownerLayerColors && stateIndex
      ? countryPixelRgb(stateIndex, mapRuntime.pixelOwnerIndexes[pixel] || 0, stateLayer, ownerLayerColors)
      : stateLayer.colors[stateIndex] || stateLayer.colors[0]);
    data[offset] = rgb[0];
    data[offset + 1] = rgb[1];
    data[offset + 2] = rgb[2];
    data[offset + 3] = stateIndex && !(state.mapMode === "terrain" && !terrainLandKeys.has(terrainKey))
      ? mapPixelAlpha(stateIndex, stateLayer)
      : 0;
  }
  if (!["mapi", "resource", "resourceSelection", "subsistenceBuildings"].includes(state.mapMode)) addStateBorders(data, stateIndexes, mapRuntime.width, mapRuntime.height);
  if (state.mapMode === "company") addCompanyAssociationBorders(data, stateIndexes, features, mapRuntime.width, mapRuntime.height);
  if (state.mapMode === "country" && mapRuntime.pixelOwnerIndexes) {
    addCountryBorders(data, stateIndexes, mapRuntime.pixelOwnerIndexes, mapRuntime.width, mapRuntime.height);
  }
  context.putImageData(imageData, 0, 0);
  mapRuntime.layerCanvas = canvas;
}

function mapPixelAlpha(stateIndex, stateLayer) {
  if (state.mapMode === "terrain") return stateLayer.visible[stateIndex] ? MAP_LAND_ALPHA : MAP_MUTED_ALPHA;
  if (state.mapMode === "mapi") return stateLayer.sea[stateIndex] ? MAP_SEA_ALPHA : stateLayer.visible[stateIndex] ? 255 : MAP_MUTED_ALPHA;
  if (["resource", "resourceSelection"].includes(state.mapMode)) {
    return stateLayer.sea[stateIndex] ? MAP_SEA_ALPHA : MAP_RESOURCE_LAND_ALPHA;
  }
  if (stateLayer.sea[stateIndex]) return MAP_SEA_ALPHA;
  if (!stateLayer.visible[stateIndex]) return MAP_MUTED_ALPHA;
  return MAP_LAND_ALPHA;
}

function buildStateLayerColors(features) {
  const colors = Array.from({ length: mapRuntime.stateKeysByIndex.length }, () => hexToRgb("#ebeae6"));
  const sea = new Uint8Array(mapRuntime.stateKeysByIndex.length);
  const visible = new Uint8Array(mapRuntime.stateKeysByIndex.length);
  for (let index = 1; index < mapRuntime.stateKeysByIndex.length; index += 1) {
    const stateKey = mapRuntime.stateKeysByIndex[index];
    const stateRegion = byStateRegion.get(stateKey);
    const feature = features.get(stateKey);
    const isSea = stateRegion && isSeaStateRegion(stateRegion);
    if (isSea) sea[index] = 1;
    if (stateRegion && mapRuntime.visibleStateKeys.has(stateRegion.key)) visible[index] = 1;
    const color = !stateRegion
      ? "#ebeae6"
      : isSea
        ? MAP_SEA_COLOR
        : feature?.color || "#ebeae6";
    colors[index] = hexToRgb(color);
  }
  return {
    colors,
    sea,
    visible,
    muted: hexToRgb(MAP_MUTED_COLOR),
    seaColor: hexToRgb(MAP_SEA_COLOR),
  };
}

function buildOwnerLayerColors() {
  return mapRuntime.ownerKeysByIndex.map((ownerTag) => {
    const owner = byTag.get(ownerTag);
    return hexToRgb(countryOwnerMapColor(owner, ownerTag));
  });
}

function countryPixelRgb(stateIndex, ownerIndex, stateLayer, ownerLayerColors) {
  if (stateLayer.sea[stateIndex]) return stateLayer.seaColor;
  if (!stateLayer.visible[stateIndex]) return stateLayer.muted;
  return ownerLayerColors[ownerIndex] || ownerLayerColors[0];
}

function terrainKeyForPixel(pixel) {
  const index = mapRuntime.pixelTerrainIndexes?.[pixel] || 0;
  return mapRuntime.terrainKeysByIndex?.[index] || "";
}

function terrainPixelRgb(stateIndex, terrainKey, stateLayer) {
  if (!terrainLandKeys.has(terrainKey)) return null;
  if (!stateLayer.visible[stateIndex]) return stateLayer.muted;
  return terrainLegendByKey.get(terrainKey).rgb;
}

function mapPixelColor(stateRegion, feature, pixel) {
  if (!stateRegion) return "#ebeae6";
  if (isSeaStateRegion(stateRegion)) return MAP_SEA_COLOR;
  if (countryMapUsesOwnerPixels()) {
    if (!mapRuntime.visibleStateKeys.has(stateRegion.key)) return MAP_MUTED_COLOR;
    const ownerIndex = mapRuntime.pixelOwnerIndexes[pixel] || 0;
    const ownerTag = mapRuntime.ownerKeysByIndex[ownerIndex] || "";
    const owner = byTag.get(ownerTag);
    return countryOwnerMapColor(owner, ownerTag);
  }
  if (feature) return feature.color;
  return "#ebeae6";
}

function addStateBorders(data, stateIndexes, width, height) {
  const stateBorderColor = [82, 93, 87];
  const seaBorder = hexToRgb(MAP_SEA_BORDER_COLOR);
  const terrainMode = state.mapMode === "terrain";
  const stateCount = mapRuntime.stateKeysByIndex.length;
  const isSeaIndex = new Uint8Array(stateCount);
  for (let i = 1; i < stateCount; i += 1) {
    const region = byStateRegion.get(mapRuntime.stateKeysByIndex[i]);
    if (region && isSeaStateRegion(region)) isSeaIndex[i] = 1;
  }
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width;
    const hasDown = y < height - 1;
    for (let x = 0; x < width; x += 1) {
      const pixel = rowStart + x;
      const index = stateIndexes[pixel];
      if (!index) continue;
      if (terrainMode && !terrainLandKeys.has(terrainKeyForPixel(pixel))) continue;
      const rightPixel = x === width - 1 ? rowStart : pixel + 1;
      const downPixel = hasDown ? pixel + width : -1;
      const rightIndex = stateIndexes[rightPixel];
      const downIndex = hasDown ? stateIndexes[downPixel] : index;
      const rightValid = Boolean(rightIndex && index !== rightIndex && !(isSeaIndex[index] && isSeaIndex[rightIndex]));
      const downValid = Boolean(hasDown && downIndex && index !== downIndex && !(isSeaIndex[index] && isSeaIndex[downIndex]));
      if (!rightValid && !downValid) continue;
      if (rightValid) {
        const color = (isSeaIndex[index] || isSeaIndex[rightIndex]) ? seaBorder : stateBorderColor;
        if (!isSeaIndex[index]) paintBorderPixel(data, pixel, color);
        if (!isSeaIndex[rightIndex] && (!terrainMode || terrainLandKeys.has(terrainKeyForPixel(rightPixel)))) {
          paintBorderPixel(data, rightPixel, color);
        }
      }
      if (downValid) {
        const color = (isSeaIndex[index] || isSeaIndex[downIndex]) ? seaBorder : stateBorderColor;
        if (!isSeaIndex[index]) paintBorderPixel(data, pixel, color);
        if (!isSeaIndex[downIndex] && (!terrainMode || terrainLandKeys.has(terrainKeyForPixel(downPixel)))) {
          paintBorderPixel(data, downPixel, color);
        }
      }
    }
  }
}

function addCountryBorders(data, stateIndexes, ownerIndexes, width, height) {
  const countryBorderColor = [33, 43, 39];
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width;
    const hasDown = y < height - 1;
    for (let x = 0; x < width; x += 1) {
      const pixel = rowStart + x;
      const index = stateIndexes[pixel];
      if (!index) continue;
      const rightPixel = x === width - 1 ? rowStart : pixel + 1;
      const downPixel = hasDown ? pixel + width : -1;
      const rightIndex = stateIndexes[rightPixel];
      const downIndex = hasDown ? stateIndexes[downPixel] : index;
      const crossesRight = (ownerIndexes[pixel] || 0) !== (ownerIndexes[rightPixel] || 0);
      const crossesDown = hasDown && (ownerIndexes[pixel] || 0) !== (ownerIndexes[downPixel] || 0);
      const crossesRightLand = crossesRight && rightIndex && !indexTouchesSea(index, rightIndex);
      const crossesDownLand = crossesDown && downIndex && !indexTouchesSea(index, downIndex);
      if (!crossesRightLand && !crossesDownLand) continue;
      paintBorderPixel(data, pixel, countryBorderColor);
      if (crossesRightLand) paintBorderPixel(data, rightPixel, countryBorderColor);
      if (crossesDownLand) paintBorderPixel(data, downPixel, countryBorderColor);
    }
  }
}

function paintBorderPixel(data, pixel, color) {
  const offset = pixel * 4;
  data[offset] = color[0];
  data[offset + 1] = color[1];
  data[offset + 2] = color[2];
  data[offset + 3] = 255;
}

function indexTouchesSea(index, neighborIndex) {
  if (!neighborIndex || index === neighborIndex) return false;
  return isSeaStateRegion(byStateRegion.get(mapRuntime.stateKeysByIndex[index]))
    || isSeaStateRegion(byStateRegion.get(mapRuntime.stateKeysByIndex[neighborIndex]));
}

function paintMapCanvas() {
  if (!els.mapCanvas || !els.mapViewport) return;
  paintMapCanvasTarget(els.mapCanvas, els.mapViewport, mapRuntime.transform, true);
}

function exportIsEnglish() {
  return typeof localeRuntime !== "undefined" && localeRuntime.current === "en";
}

function highResolutionMapDatasetMeta() {
  const isEn = exportIsEnglish();
  const version = String(
    data?.meta?.victoria3_version
    || (typeof standaloneSiteConfig !== "undefined" ? standaloneSiteConfig?.victoria3Version : "")
    || "1.15.3",
  ).trim();
  const isStandalone = typeof standaloneSiteConfig !== "undefined" && Boolean(standaloneSiteConfig);
  const isErwr = isStandalone && typeof resourcesOnlySite !== "undefined" && Boolean(resourcesOnlySite);
  if (isErwr) {
    return {
      filePrefix: isEn ? "Vic3_RealResources" : "Vic3_真实资源",
      datasetLabel: isEn ? `Explorable Real-World Resources (${version})` : `真实资源储量与耕地 (${version})`,
      badgeLabel: isEn ? `Real Resources · ${version}` : `真实资源 · ${version}`,
      version,
    };
  }
  if (isStandalone) {
    return {
      filePrefix: "Vic3_VC",
      datasetLabel: isEn ? `Victorian Century (${version})` : `维多利亚世纪 (${version})`,
      badgeLabel: `Victorian Century · ${version}`,
      version,
    };
  }
  return {
    filePrefix: "Vic3",
    datasetLabel: `Victoria 3 ${version}`,
    badgeLabel: `Victoria 3 · ${version}`,
    version,
  };
}

function highResolutionMapDateStrings() {
  const now = new Date();
  const y = String(now.getFullYear());
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return { compact: `${y}${m}${d}`, iso: `${y}-${m}-${d}` };
}

function sanitizeExportFilePart(text) {
  return String(text || "map")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, "_")
    .replace(/^_+|_+$/g, "") || "map";
}

function selectedResourceNamesForExport() {
  if (state.mapMode === "resource" && state.mapSubject) {
    return [entityText(buildingByKey.get(state.mapSubject), "name", state.mapSubject)];
  }
  if (state.mapMode === "resourceSelection") {
    return [...(state.resourceFilters || [])]
      .map((key) => {
        const filter = resourceFilterByKey.get(key);
        return filter ? resourceFilterLabel(filter) : entityText(buildingByKey.get(key), "name", key);
      })
      .filter(Boolean);
  }
  return [];
}

function highResolutionMapExportFileName() {
  const isEn = exportIsEnglish();
  const meta = highResolutionMapDatasetMeta();
  const { compact } = highResolutionMapDateStrings();
  let subjectPart = state.mapMode || "map";
  if (state.mapMode === "mapi") {
    subjectPart = "MAPI";
  } else if (state.mapMode === "subsistenceBuildings") {
    subjectPart = isEn ? "Subsistence_Buildings" : "自给建筑";
  } else if (state.mapMode === "resource" || state.mapMode === "resourceSelection") {
    const names = selectedResourceNamesForExport();
    if (names.length === 1) {
      subjectPart = names[0];
    } else if (names.length > 1) {
      const joined = names.slice(0, 3).join("+");
      subjectPart = names.length > 3 ? `${joined}${isEn ? "_etc" : "_等"}` : joined;
    }
  } else if (typeof mapSubjectLabel === "function") {
    subjectPart = mapSubjectLabel() || state.mapMode;
  }
  return `${sanitizeExportFilePart(meta.filePrefix)}_${sanitizeExportFilePart(meta.version)}_${sanitizeExportFilePart(subjectPart)}_${compact}_8K.png`;
}

function drawRoundedRectPath(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function highResolutionMapLegendSpec() {
  const isEn = exportIsEnglish();
  if (state.mapMode === "mapi") {
    const bonuses = [0.025, 0.05, 0.075, 0.1, 0.125, 0.15, 0.175];
    const maxBonus = Math.max(0, ...landStateRegions.map(stateRegionMapiBonus));
    const items = [{ color: "#9ca09c", label: isEn ? "None (0)" : "无加成 (0)" }];
    for (const bonus of bonuses) {
      if (bonus <= maxBonus + 0.000001) {
        items.push({ color: mapiBonusColor(bonus), label: formatMapiBonus(bonus) });
      }
    }
    return {
      title: isEn ? "State Trait MAPI Bonus Map" : "MAPI 加成分布图",
      note: isEn
        ? "Note: Cumulative Market Access Price Impact bonus from state traits (percentage points)."
        : "备注：数值为各州地区特质提供的市场准入价格影响（MAPI）累计加成（百分点）。",
      kind: "swatches",
      items,
    };
  }

  if (state.mapMode === "subsistenceBuildings") {
    const items = [];
    for (const [key, gradient] of SUBSISTENCE_BUILDING_GRADIENT_BY_KEY) {
      items.push({ low: gradient.low, high: gradient.high, label: subsistenceBuildingLabel(key) });
    }
    return {
      title: isEn ? "Subsistence Buildings & Arable Land" : "自给建筑与耕地上限分布图",
      note: isEn
        ? "Note: Numbers show arable land capacity per state; darker shades indicate higher capacity within each type."
        : "备注：数值为各州耕地上限；同类自给建筑内颜色越深代表耕地上限越高。",
      kind: "gradients",
      items,
    };
  }

  const names = selectedResourceNamesForExport();
  const filter = state.mapMode === "resourceSelection" && state.resourceFilters.size === 1
    ? resourceFilterByKey.get([...state.resourceFilters][0])
    : null;
  const singleKey = state.mapMode === "resource"
    ? (state.mapSubject || "")
    : (state.resourceFilters.size === 1 ? ((filter?.resources || filter?.arableResources || [])[0] || filter?.key || "") : "");

  if (singleKey) {
    const label = names[0] || entityText(buildingByKey.get(singleKey), "name", singleKey);
    const values = landStateRegions.map((region) => stateRegionResourceValue(region, singleKey).value);
    const breaks = resourceMapBreaks(singleKey, values);
    const items = [{ color: RESOURCE_MAP_EMPTY_LAND_COLOR, label: "0" }];
    for (let index = 0; index < breaks.length; index += 1) {
      const lower = index ? breaks[index - 1] + 1 : 1;
      items.push({
        color: resourceMapBandColor(singleKey, index, breaks.length + 1),
        label: `${localizedNumber(lower)}–${localizedNumber(breaks[index])}`,
      });
    }
    items.push({
      color: resourceMapBandColor(singleKey, breaks.length, breaks.length + 1),
      label: `${localizedNumber((breaks.at(-1) || 0) + 1)}+`,
    });
    const usesFixedBreaks = Boolean(
      typeof RESOURCE_MAP_FIXED_BREAKS !== "undefined"
      && RESOURCE_MAP_FIXED_BREAKS[standaloneSiteConfig ? "vc" : "vanilla"]?.get(singleKey)?.length,
    );
    return {
      title: isEn ? `${label} Potential Distribution` : `${label}储量分布图`,
      note: isEn
        ? (usesFixedBreaks
          ? "Note: Numbers show maximum resource potential per state; color bands follow preset quantity tiers."
          : "Note: Numbers show maximum resource potential per state; color bands follow non-zero quantile breaks.")
        : (usesFixedBreaks
          ? "备注：数值为各州最大资源潜力上限；色阶按预设储量档位划分。"
          : "备注：数值为各州最大资源潜力上限；色阶按各州非零数值五分位划分。"),
      kind: "swatches",
      items,
    };
  }

  const maxValue = Math.max(0, Number(mapRuntime.currentMaxValue || 0));
  const combinedTitle = names.length ? names.join(" + ") : (isEn ? "Combined Resources" : "组合资源");
  return {
    title: isEn ? `Combined Resources (${combinedTitle})` : `组合资源分布图（${combinedTitle}）`,
    note: isEn
      ? "Note: Numbers show total potential of selected resources per state; color intensity scales linearly."
      : "备注：数值为所选资源潜力合计上限；颜色深浅按总上限线性渐变。",
    kind: "combined",
    maxValue,
  };
}

function drawHighResolutionMapInfoCard(context) {
  if (!["mapi", "resource", "resourceSelection", "subsistenceBuildings"].includes(state.mapMode)) return;
  const isEn = exportIsEnglish();
  const meta = highResolutionMapDatasetMeta();
  const { iso } = highResolutionMapDateStrings();
  const spec = highResolutionMapLegendSpec();
  const labelFontStack = `${MAP_NUMERIC_LABEL_FONT_FAMILY}, ${MAP_LABEL_FONT_FAMILY}`;

  // Verified 0-land-pixel ocean region in bottom-left South Pacific ([120..2100, 3000..3520])
  const cardX = 140;
  const cardY = 3020;
  const cardW = 1920;
  const cardH = 480;
  const pad = 44;
  const innerW = cardW - pad * 2;

  context.save();
  context.shadowColor = "rgba(20, 34, 31, 0.14)";
  context.shadowBlur = 24;
  context.shadowOffsetY = 6;
  drawRoundedRectPath(context, cardX, cardY, cardW, cardH, 18);
  context.fillStyle = "rgba(250, 252, 251, 0.94)";
  context.fill();
  context.shadowColor = "transparent";
  context.lineWidth = 2;
  context.strokeStyle = "rgba(39, 54, 50, 0.24)";
  context.stroke();

  // Header: Title + source badge
  context.textBaseline = "middle";
  context.font = `700 24px ${labelFontStack}`;
  const badgeText = meta.badgeLabel;
  const badgeW = Math.ceil(context.measureText(badgeText).width) + 32;
  const badgeH = 40;
  const badgeX = cardX + cardW - pad - badgeW;
  const badgeY = cardY + 46;
  drawRoundedRectPath(context, badgeX, badgeY, badgeW, badgeH, 10);
  context.fillStyle = "rgba(24, 48, 44, 0.08)";
  context.fill();
  context.fillStyle = "#2b4640";
  context.textAlign = "center";
  context.fillText(badgeText, badgeX + badgeW / 2, badgeY + badgeH / 2);

  context.textAlign = "left";
  context.font = `700 44px ${labelFontStack}`;
  context.fillStyle = "#18302c";
  const maxTitleW = innerW - badgeW - 24;
  let titleText = spec.title;
  while (titleText.length > 8 && context.measureText(titleText).width > maxTitleW) {
    titleText = `${titleText.slice(0, -2)}…`;
  }
  context.fillText(titleText, cardX + pad, cardY + 66);

  // Legend area
  let curX = cardX + pad;
  let curY = cardY + 138;
  const rowH = 46;
  context.font = `700 26px ${labelFontStack}`;

  if (spec.kind === "swatches") {
    for (const item of spec.items) {
      const tw = context.measureText(item.label).width;
      const itemW = 36 + 10 + tw + 28;
      if (curX + itemW > cardX + cardW - pad && curX > cardX + pad) {
        curX = cardX + pad;
        curY += rowH;
      }
      drawRoundedRectPath(context, curX, curY - 14, 36, 28, 6);
      context.fillStyle = item.color;
      context.fill();
      context.lineWidth = 1.5;
      context.strokeStyle = "rgba(24, 48, 44, 0.25)";
      context.stroke();
      context.fillStyle = "#1d3530";
      context.fillText(item.label, curX + 46, curY);
      curX += itemW;
    }
  } else if (spec.kind === "gradients") {
    for (const item of spec.items) {
      const tw = context.measureText(item.label).width;
      const itemW = 48 + 10 + tw + 30;
      if (curX + itemW > cardX + cardW - pad && curX > cardX + pad) {
        curX = cardX + pad;
        curY += rowH;
      }
      const grad = context.createLinearGradient(curX, 0, curX + 48, 0);
      grad.addColorStop(0, item.low);
      grad.addColorStop(1, item.high);
      drawRoundedRectPath(context, curX, curY - 13, 48, 26, 6);
      context.fillStyle = grad;
      context.fill();
      context.lineWidth = 1.5;
      context.strokeStyle = "rgba(24, 48, 44, 0.25)";
      context.stroke();
      context.fillStyle = "#1d3530";
      context.fillText(item.label, curX + 58, curY);
      curX += itemW;
    }
  } else if (spec.kind === "combined") {
    drawRoundedRectPath(context, curX, curY - 14, 36, 28, 6);
    context.fillStyle = RESOURCE_MAP_EMPTY_LAND_COLOR;
    context.fill();
    context.lineWidth = 1.5;
    context.strokeStyle = "rgba(24, 48, 44, 0.25)";
    context.stroke();
    context.fillStyle = "#1d3530";
    context.fillText("0", curX + 46, curY);

    const barX = curX + 100;
    const barW = 360;
    const grad = context.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, RESOURCE_MAP_COMBINED_GRADIENT.low);
    grad.addColorStop(1, RESOURCE_MAP_COMBINED_GRADIENT.high);
    drawRoundedRectPath(context, barX, curY - 14, barW, 28, 6);
    context.fillStyle = grad;
    context.fill();
    context.stroke();
    context.fillText(`1 – ${localizedNumber(spec.maxValue)}`, barX + barW + 14, curY);
  }

  // Note line
  context.font = `500 24px ${labelFontStack}`;
  context.fillStyle = "#415853";
  context.fillText(spec.note, cardX + pad, cardY + 324);

  // Footer divider + dataset/date + watermark
  context.beginPath();
  context.moveTo(cardX + pad, cardY + 368);
  context.lineTo(cardX + cardW - pad, cardY + 368);
  context.lineWidth = 1.5;
  context.strokeStyle = "rgba(39, 54, 50, 0.16)";
  context.stroke();

  const footerText = isEn
    ? `Dataset: ${meta.datasetLabel}   ·   Exported: ${iso}`
    : `数据来源：${meta.datasetLabel}   ·   导出日期：${iso}`;
  context.font = `600 25px ${labelFontStack}`;
  context.fillStyle = "#354b46";
  context.fillText(footerText, cardX + pad, cardY + 416);

  context.textAlign = "right";
  context.font = `700 27px ${labelFontStack}`;
  context.fillStyle = "#1d3833";
  context.fillText("Vic3database · vic3database.org", cardX + cardW - pad, cardY + 416);

  // Subtle secondary watermark in empty South Indian Ocean ([4700..6300, 2980..3520] has 0 land pixels)
  context.textAlign = "center";
  context.font = `700 28px ${labelFontStack}`;
  context.fillStyle = "rgba(24, 48, 44, 0.22)";
  context.fillText("Vic3database · vic3database.org", 5500, 3465);
  context.restore();
}

function exportHighResolutionMap() {
  if (!mapRuntime.ready || !mapRuntime.layerCanvas) return;
  const canvas = document.createElement("canvas");
  canvas.width = mapRuntime.width;
  canvas.height = mapRuntime.height;
  const context = canvas.getContext("2d");
  context.imageSmoothingEnabled = false;
  context.fillStyle = MAP_OCEAN_BASE_COLOR;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(mapRuntime.layerCanvas, 0, 0);
  const copyRange = { start: 0, end: 0 };
  const transform = { scale: 1, x: 0, y: 0 };
  if (state.mapMode === "mapi") drawMapiMapBorders(context, copyRange, transform);
  if (["resource", "resourceSelection", "subsistenceBuildings"].includes(state.mapMode)) drawResourceMapBorders(context, copyRange, transform);
  drawHighResolutionMapLabels(context);
  drawHighResolutionMapInfoCard(context);
  const fileName = highResolutionMapExportFileName();
  const triggerDownload = (href, revokeAfter = false) => {
    const link = document.createElement("a");
    link.download = fileName;
    link.href = href;
    link.click();
    if (revokeAfter) window.setTimeout(() => URL.revokeObjectURL(href), 60000);
  };
  if (typeof canvas.toBlob === "function") {
    canvas.toBlob((blob) => {
      if (!blob) {
        triggerDownload(canvas.toDataURL("image/png"));
        return;
      }
      triggerDownload(URL.createObjectURL(blob), true);
    }, "image/png");
  } else {
    triggerDownload(canvas.toDataURL("image/png"));
  }
}

function drawHighResolutionMapLabels(context) {
  const layout = computeWorldNumericLabelLayout(context);
  if (!layout.items.length) return [];
  context.save();
  context.font = `700 ${layout.baseFontSize}px ${MAP_NUMERIC_LABEL_FONT_FAMILY}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const item of layout.items) {
    drawMapNumericLabelText(context, item.text, item.x, item.y, item.fillColor);
  }
  context.restore();
  return layout.items;
}

function addCompanyAssociationBorders(data, stateIndexes, features, width, height) {
  const borderColor = hexToRgb(COMPANY_LOCATION_BORDER_COLOR);
  const selectedIndexes = new Uint8Array(mapRuntime.stateKeysByIndex.length);
  for (let index = 1; index < mapRuntime.stateKeysByIndex.length; index += 1) {
    if (features.get(mapRuntime.stateKeysByIndex[index])?.companyAssociation?.count > 0) selectedIndexes[index] = 1;
  }
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width;
    const hasDown = y < height - 1;
    for (let x = 0; x < width; x += 1) {
      const pixel = rowStart + x;
      const index = stateIndexes[pixel];
      if (!index || !selectedIndexes[index]) continue;
      const rightPixel = x === width - 1 ? rowStart : pixel + 1;
      const downPixel = hasDown ? pixel + width : -1;
      const rightIndex = stateIndexes[rightPixel];
      const downIndex = hasDown ? stateIndexes[downPixel] : index;
      if (!selectedIndexes[rightIndex]) {
        paintBorderPixel(data, pixel, borderColor);
        if (rightIndex) paintBorderPixel(data, rightPixel, borderColor);
      }
      if (hasDown && !selectedIndexes[downIndex]) {
        paintBorderPixel(data, pixel, borderColor);
        if (downIndex) paintBorderPixel(data, downPixel, borderColor);
      }
    }
  }
}

function mapCanvasBackdropColor() {
  const site = document.documentElement?.dataset?.site || "";
  const styles = typeof getComputedStyle === "function" ? getComputedStyle(document.documentElement) : null;
  if (site === "erwr") {
    const erwrBg = styles?.getPropertyValue("--vic-sub-header")?.trim();
    if (erwrBg) return erwrBg;
  }
  return styles?.getPropertyValue("--vic-bg-page")?.trim() || "#1a1a19";
}

function mapCanvasDisplayRect(canvas, viewport) {
  const canvasRect = canvas?.getBoundingClientRect?.();
  if (canvasRect?.width > 0 && canvasRect?.height > 0) return canvasRect;
  return viewport?.getBoundingClientRect?.() || { width: 0, height: 0 };
}

function paintMapCanvasTarget(canvas, viewport, transform, drawLabels = false) {
  if (!mapRuntime.layerCanvas || !canvas || !viewport || !transform) return;
  const rect = mapCanvasDisplayRect(canvas, viewport);
  if (!rect.width || !rect.height) return;
  const ratio = Math.max(1, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.round(rect.width * ratio));
  const height = Math.max(1, Math.round(rect.height * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ratioX = width / rect.width;
  const ratioY = height / rect.height;
  const context = canvas.getContext("2d");
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, height);
  context.fillStyle = mapCanvasBackdropColor();
  context.fillRect(0, 0, width, height);
  context.setTransform(
    transform.scale * ratioX,
    0,
    0,
    transform.scale * ratioY,
    transform.x * ratioX,
    transform.y * ratioY,
  );
  // Smooth color raster when zooming out or enlarging MAPI; vector borders & screen-space labels stay razor-sharp.
  context.imageSmoothingEnabled = transform.scale < 1 || (state.mapMode === "mapi" && transform.scale >= 0.8);
  if (context.imageSmoothingEnabled) context.imageSmoothingQuality = "high";
  const copyRange = visibleMapCopyRange(rect.width, transform);
  for (let copy = copyRange.start; copy <= copyRange.end; copy += 1) {
    context.fillStyle = MAP_OCEAN_BASE_COLOR;
    context.fillRect(copy * mapRuntime.width, 0, mapRuntime.width, mapRuntime.height);
    context.drawImage(mapRuntime.layerCanvas, copy * mapRuntime.width, 0);
  }
  if (drawLabels && state.mapMode === "mapi") drawMapiMapBorders(context, copyRange, transform);
  if (drawLabels && ["resource", "resourceSelection", "subsistenceBuildings"].includes(state.mapMode)) drawResourceMapBorders(context, copyRange, transform);
  if (drawLabels && state.mapMode === "cultureIncorporation" && state.incorporationCalculatorInspectedState) {
    drawInspectedStateOutline(context, copyRange, transform, state.incorporationCalculatorInspectedState);
  }
  if (drawLabels) drawMapLabels(context, copyRange, transform);
  drawStateTraitMapIcons(context, copyRange, transform);
}

function worldBaseScaleForViewport(rect) {
  const widthScale = rect.width / mapRuntime.width;
  const heightScale = rect.height / mapRuntime.height;
  const stackedNarrow = Boolean(window.matchMedia?.("(max-aspect-ratio: 3 / 2)").matches);
  return stackedNarrow ? Math.min(widthScale, heightScale) : Math.max(widthScale, heightScale);
}

function resetMapTransform() {
  if (!els.mapViewport) return;
  const rect = els.mapViewport.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const scale = worldBaseScaleForViewport(rect);
  mapRuntime.transform.scale = scale;
  mapRuntime.transform.x = (rect.width - mapRuntime.width * scale) / 2;
  mapRuntime.transform.y = (rect.height - mapRuntime.height * scale) / 2;
  normalizeMapTransformX();
  clampMapTransformY(mapRuntime.transform, rect.height);
}

function fitMapToWidth() {
  if (!els.mapViewport || !mapRuntime.ready) return;
  const rect = els.mapViewport.getBoundingClientRect();
  if (!rect.width || !rect.height || !mapRuntime.width || !mapRuntime.height) return;
  const scale = worldBaseScaleForViewport(rect);
  mapRuntime.transform.scale = scale;
  mapRuntime.transform.x = (rect.width - mapRuntime.width * scale) / 2;
  mapRuntime.transform.y = (rect.height - mapRuntime.height * scale) / 2;
  normalizeMapTransformX();
  clampMapTransformY(mapRuntime.transform, rect.height);
  hideMapTooltip();
  paintMapCanvas();
}

function focusCompanyOnMap(company) {
  if (state.view !== "company" || !company || !mapRuntime.ready || !els.mapViewport || !mapRuntime.stateCenters) return;
  focusStateRegionsOnMap(companyStateRegionKeys(company), { maxWorldScale: 2.2, padding: 260 });
}

function focusCountryOnMap(country) {
  if (state.view !== "country" || !country || !mapRuntime.ready || !els.mapViewport || !mapRuntime.stateCenters) return;
  focusStateRegionsOnMap(countryMapStateKeys(country), { maxWorldScale: 2.1, padding: 280 });
}

function focusCultureOnMap(culture) {
  if (state.view !== "culture" || !culture || !mapRuntime.ready || !els.mapViewport || !mapRuntime.stateCenters) return;
  focusStateRegionsOnMap((culture.homeland_state_regions || []).map((stateRegion) => stateRegion.key), { maxWorldScale: 2.1, padding: 280 });
}

function focusStateRegionOnMap(stateRegion) {
  if (state.view !== "region" || !stateRegion || isSeaStateRegion(stateRegion) || !mapRuntime.ready || !els.mapViewport || !mapRuntime.stateCenters) return;
  focusStateRegionsOnMap([stateRegion.key], { maxWorldScale: 2.1, padding: 320 });
}

function focusCurrentMapSelection() {
  if (state.view === "country") {
    focusCountryOnMap(byTag.get(state.selectedTag));
    return;
  }
  if (state.view === "region") {
    focusStateRegionOnMap(byStateRegion.get(state.selectedStateRegion));
    return;
  }
  if (state.view === "culture") {
    focusCultureOnMap(byCulture.get(state.selectedCulture));
    return;
  }
  if (state.view === "company") {
    focusCompanyOnMap(byCompany.get(state.selectedCompany));
  }
}

const companyMinimapRuntime = {
  companyKey: "",
  transform: null,
};

function companyMinimapSampleStateKey(canvas, transform, clientX, clientY) {
  if (!canvas || !transform || !mapRuntime.provinceMapImage || !stateKeyByProvinceColor.size) return "";
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return "";
  const localX = clientX - rect.left;
  const localY = clientY - rect.top;
  const mapX = wrapMapX(Math.floor((localX - transform.x) / transform.scale));
  const mapY = Math.floor((localY - transform.y) / transform.scale);
  if (mapY < 0 || mapY >= mapRuntime.height) return "";
  if (!mapRuntime.provinceSampleContext) {
    const sampleCanvas = document.createElement("canvas");
    sampleCanvas.width = 1;
    sampleCanvas.height = 1;
    mapRuntime.provinceSampleContext = sampleCanvas.getContext("2d", { willReadFrequently: true });
  }
  const ctx = mapRuntime.provinceSampleContext;
  ctx.drawImage(mapRuntime.provinceMapImage, mapX, mapY, 1, 1, 0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  const hex = [r, g, b].map((v) => v.toString(16).padStart(2, "0").toUpperCase()).join("");
  return stateKeyByProvinceColor.get(`x${hex}`) || "";
}

function renderCompanyDetailLocationMap(company = byCompany.get(state.selectedCompany)) {
  if (state.view !== "company" || !isDetailPageRoute() || !companyDetailLocationMapEnabled(company)) return;
  const canvas = els.detail?.querySelector("[data-company-location-map]");
  const viewport = canvas?.closest(".company-location-map");
  const section = viewport?.closest(".company-location-section");
  const tooltip = viewport?.querySelector("[data-company-minimap-tooltip]");
  const stateKeys = companyLocationStateRegionKeys(company);
  if (!canvas || !viewport || !stateKeys.length) return;
  if (!mapRuntime.ready) {
    ensureMapLoaded();
    return;
  }
  ensureMapLayer();

  const eligibleSet = new Set(stateKeys);
  const hqSet = new Set([
    ...(company.preferred_headquarters || []).map((item) => item.key).filter(Boolean),
    ...((typeof COMPANY_INITIAL_HEADQUARTERS !== "undefined" && COMPANY_INITIAL_HEADQUARTERS?.[company.key]) || []),
  ]);

  const computeFit = () => mapTransformForStateRegions(stateKeys, viewport, {
    maxWorldScale: stateKeys.length <= 2 ? 7.5 : 5,
    padding: stateKeys.length <= 2 ? 120 : 150,
    clampVerticalEdges: true,
  });

  if (companyMinimapRuntime.companyKey !== company.key || !companyMinimapRuntime.transform) {
    companyMinimapRuntime.companyKey = company.key;
    companyMinimapRuntime.transform = computeFit();
  }
  const repaint = () => {
    if (!companyMinimapRuntime.transform) companyMinimapRuntime.transform = computeFit();
    if (companyMinimapRuntime.transform) {
      paintMapCanvasTarget(canvas, viewport, companyMinimapRuntime.transform, false);
    }
  };
  repaint();

  if (viewport.dataset.minimapBound === "true") return;
  viewport.dataset.minimapBound = "true";

  const zoomAt = (factor, anchorX, anchorY) => {
    const cur = companyMinimapRuntime.transform || computeFit();
    if (!cur) return;
    const rect = viewport.getBoundingClientRect();
    const minScale = Math.min(rect.width / mapRuntime.width, rect.height / mapRuntime.height) * 0.85;
    const maxScale = minScale * 14;
    const nextScale = clampNumber(cur.scale * factor, minScale, maxScale);
    const ratio = nextScale / cur.scale;
    const next = {
      scale: nextScale,
      x: anchorX - (anchorX - cur.x) * ratio,
      y: anchorY - (anchorY - cur.y) * ratio,
    };
    normalizeMapTransformX(next);
    clampMapTransformY(next, rect.height);
    companyMinimapRuntime.transform = next;
    repaint();
  };

  section?.querySelectorAll("[data-company-minimap-zoom]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const rect = viewport.getBoundingClientRect();
      zoomAt(btn.dataset.companyMinimapZoom === "in" ? 1.35 : 1 / 1.35, rect.width / 2, rect.height / 2);
    });
  });
  section?.querySelector("[data-company-minimap-reset]")?.addEventListener("click", () => {
    companyMinimapRuntime.transform = computeFit();
    if (tooltip) tooltip.hidden = true;
    repaint();
  });

  let drag = null;
  viewport.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    drag = {
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      origX: companyMinimapRuntime.transform?.x || 0,
      origY: companyMinimapRuntime.transform?.y || 0,
    };
    viewport.classList.add("is-dragging");
    viewport.setPointerCapture?.(event.pointerId);
  });

  viewport.addEventListener("pointermove", (event) => {
    if (drag) {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 3) drag.moved = true;
      if (companyMinimapRuntime.transform) {
        const rect = viewport.getBoundingClientRect();
        const next = {
          scale: companyMinimapRuntime.transform.scale,
          x: drag.origX + dx,
          y: drag.origY + dy,
        };
        normalizeMapTransformX(next);
        clampMapTransformY(next, rect.height);
        companyMinimapRuntime.transform = next;
        if (tooltip) tooltip.hidden = true;
        repaint();
      }
      return;
    }
    if (!tooltip || !companyMinimapRuntime.transform) return;
    const stateKey = companyMinimapSampleStateKey(canvas, companyMinimapRuntime.transform, event.clientX, event.clientY);
    const stateObj = stateKey ? byStateRegion.get(stateKey) : null;
    if (!stateObj || isSeaStateRegion(stateObj)) {
      tooltip.hidden = true;
      viewport.style.cursor = "grab";
      return;
    }
    const isHq = hqSet.has(stateKey);
    const isEligible = eligibleSet.has(stateKey);
    viewport.style.cursor = isEligible ? "pointer" : "grab";
    const isEn = localeRuntime.current === "en";
    const roleLabel = isHq
      ? (isEn ? "Preferred HQ" : "总部倾向")
      : isEligible
        ? (isEn ? "Eligible region" : "可成立地域")
        : "";
    tooltip.innerHTML = `<strong>${escapeHtml(entityText(stateObj) || stateKey)}</strong>${roleLabel ? `<span class="${isHq ? "is-hq" : "is-eligible"}">${escapeHtml(roleLabel)}</span>` : ""}`;
    const rect = viewport.getBoundingClientRect();
    const left = clampNumber(event.clientX - rect.left + 12, 8, Math.max(8, rect.width - 150));
    const top = clampNumber(event.clientY - rect.top - 34, 8, Math.max(8, rect.height - 36));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    tooltip.hidden = false;
  });

  const endDrag = (event) => {
    if (!drag) return;
    const wasMoved = drag.moved;
    drag = null;
    viewport.classList.remove("is-dragging");
    if (!wasMoved && event?.type === "pointerup" && companyMinimapRuntime.transform) {
      const stateKey = companyMinimapSampleStateKey(canvas, companyMinimapRuntime.transform, event.clientX, event.clientY);
      if (stateKey && eligibleSet.has(stateKey) && byStateRegion.has(stateKey)) {
        openDetailRoute("state-region", stateKey);
        void applyHash().then(render);
      }
    }
  };
  viewport.addEventListener("pointerup", endDrag);
  viewport.addEventListener("pointercancel", endDrag);
  viewport.addEventListener("pointerleave", () => { if (tooltip) tooltip.hidden = true; });
  viewport.addEventListener("wheel", (event) => {
    if (!event.deltaY) return;
    event.preventDefault();
    const rect = viewport.getBoundingClientRect();
    zoomAt(Math.exp(-event.deltaY * 0.0018), event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });
}

function focusStateRegionsOnMap(stateKeys, options = {}) {
  const transform = mapTransformForStateRegions(stateKeys, els.mapViewport, options);
  if (!transform) return;
  Object.assign(mapRuntime.transform, transform);
  hideMapTooltip();
  paintMapCanvas();
}

function companyStateRegionKeys(company) {
  return companyLocationStateRegionKeys(company);
}

function mapTransformForStateRegions(stateKeys, viewport, options = {}) {
  if (!mapRuntime.ready || !mapRuntime.stateCenters) return null;
  const centers = (stateKeys || []).map((key) => mapRuntime.stateCenters.get(key)).filter(Boolean);
  const rect = viewport?.getBoundingClientRect();
  if (!centers.length || !rect?.width || !rect?.height) return null;
  const padding = options.padding ?? 70;
  const minX = Math.min(...centers.map((point) => point.x));
  const maxX = Math.max(...centers.map((point) => point.x));
  const minY = Math.min(...centers.map((point) => point.y));
  const maxY = Math.max(...centers.map((point) => point.y));
  const targetScale = Math.min(
    rect.width / Math.max(80, maxX - minX + padding * 2),
    rect.height / Math.max(80, maxY - minY + padding * 2),
  );
  const worldFitScale = Math.min(rect.width / mapRuntime.width, rect.height / mapRuntime.height);
  const maxScale = options.maxWorldScale
    ? worldFitScale * options.maxWorldScale
    : options.maxScale ?? 2.8;
  const transform = {
    scale: clampNumber(targetScale, options.minScale ?? worldFitScale, maxScale),
    x: 0,
    y: 0,
  };
  transform.x = rect.width / 2 - ((minX + maxX) / 2) * transform.scale;
  transform.y = rect.height / 2 - ((minY + maxY) / 2) * transform.scale;
  normalizeMapTransformX(transform);
  if (options.clampVerticalEdges) clampMapTransformY(transform, rect.height);
  return transform;
}

function clampMapTransformY(transform, viewportHeight) {
  const scaledMapHeight = mapRuntime.height * Math.max(transform.scale, 0.001);
  if (!Number.isFinite(scaledMapHeight) || !Number.isFinite(viewportHeight) || scaledMapHeight <= viewportHeight) return;
  transform.y = clampNumber(transform.y, viewportHeight - scaledMapHeight, 0);
}

function visibleMapCopyRange(viewportWidth, transform = mapRuntime.transform) {
  const scale = Math.max(transform.scale, 0.001);
  const left = -transform.x / scale;
  const right = (viewportWidth - transform.x) / scale;
  return {
    start: Math.floor(left / mapRuntime.width) - 1,
    end: Math.ceil(right / mapRuntime.width) + 1,
  };
}

function normalizeMapTransformX(transform = mapRuntime.transform) {
  const scaledMapWidth = mapRuntime.width * Math.max(transform.scale, 0.001);
  if (!Number.isFinite(scaledMapWidth) || scaledMapWidth <= 0) return;
  let x = transform.x % scaledMapWidth;
  if (x > 0) x -= scaledMapWidth;
  transform.x = x;
}

function drawMapLabels(context, copyRange = { start: 0, end: 0 }, transform = mapRuntime.transform) {
  if (!["resource", "resourceSelection", "company", "subsistenceBuildings", "mapi"].includes(state.mapMode) || !mapRuntime.stateCenters || !mapRuntime.featureByStateKey) return;
  if (state.mapMode === "mapi") {
    drawMapiMapLabels(context, copyRange, transform);
    return;
  }
  if (state.mapMode === "resource" || state.mapMode === "resourceSelection" || state.mapMode === "subsistenceBuildings") {
    drawResourceMapLabels(context, copyRange, transform);
    return;
  }
  const inverseScale = 1 / Math.max(transform.scale, 0.001);
  const baseFontSize = state.mapMode === "company" ? 16 : 14;
  context.save();
  context.font = `700 ${Math.round(baseFontSize * inverseScale)}px ${MAP_LABEL_FONT_FAMILY}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineJoin = "round";
  context.lineWidth = (state.mapMode === "company" ? 4.5 : 3.2) * inverseScale;
  const drawQueue = [];
  for (const [stateKey, feature] of mapRuntime.featureByStateKey) {
    if (!feature?.label) continue;
    if (state.mapMode === "mapi" && !mapRuntime.visibleStateKeys.has(stateKey)) continue;
    const center = mapRuntime.stateCenters.get(stateKey);
    if (!center || center.count < 6) continue;
    const pole = statePoleCandidatesForKey(stateKey);
    const labelX = pole ? pole.x : center.x;
    const labelY = pole ? pole.y : center.y;
    const text = String(feature.label);
    const priority = Number(feature.value || 0) * 1000000 + center.count;
    for (let copy = copyRange.start; copy <= copyRange.end; copy += 1) {
      drawQueue.push({
        text,
        x: labelX + copy * mapRuntime.width,
        y: labelY + 0.5 * inverseScale,
        priority,
      });
    }
  }
  drawQueue.sort((a, b) => a.priority - b.priority);
  for (const item of drawQueue) {
    context.strokeStyle = "rgba(255, 254, 249, 0.96)";
    context.strokeText(item.text, item.x, item.y);
    context.fillStyle = "#18231f";
    context.fillText(item.text, item.x, item.y);
  }
  context.restore();
}

function buildMapiBorderPaths() {
  const width = mapRuntime.width;
  const height = mapRuntime.height;
  const indexes = mapRuntime.pixelStateIndexes;
  const land = new Uint8Array(mapRuntime.stateKeysByIndex.length);
  const active = new Uint8Array(mapRuntime.stateKeysByIndex.length);
  for (let index = 1; index < land.length; index += 1) {
    const stateKey = mapRuntime.stateKeysByIndex[index];
    const region = byStateRegion.get(stateKey);
    land[index] = region && !isSeaStateRegion(region) ? 1 : 0;
    active[index] = land[index] && mapRuntime.visibleStateKeys.has(stateKey)
      && mapRuntime.featureByStateKey.get(stateKey)?.active ? 1 : 0;
  }
  const all = new Path2D();
  const highlighted = new Path2D();
  const coast = new Path2D();
  const highlightedCoasts = new Path2D();
  const segments = new Map();
  const addSegment = (first, second, from, to) => {
    const key = first < second ? `${first}:${second}` : `${second}:${first}`;
    let group = segments.get(key);
    if (!group) {
      group = { edges: [], edgeKeys: new Set(), all: Boolean(land[first] && land[second]), highlighted: Boolean(active[first] || active[second]) };
      segments.set(key, group);
    }
    const edgeKey = from < to ? `${from}:${to}` : `${to}:${from}`;
    if (!group.edgeKeys.has(edgeKey)) {
      group.edgeKeys.add(edgeKey);
      group.edges.push([from, to]);
    }
  };
  const addVertical = (path, x, from, to, first, second) => {
    path.moveTo(x, from);
    path.lineTo(x, to);
    addSegment(first, second, from * (width + 1) + x, to * (width + 1) + x);
  };
  const addHorizontal = (path, y, from, to, first, second) => {
    path.moveTo(from, y);
    path.lineTo(to, y);
    addSegment(first, second, y * (width + 1) + from, y * (width + 1) + to);
  };
  for (let x = 0; x < width; x += 1) {
    let allStart = -1;
    let highlightedStart = -1;
    let coastStart = -1;
    let highlightedCoastStart = -1;
    let allPair = null;
    let highlightedPair = null;
    for (let y = 0; y <= height; y += 1) {
      const left = y < height ? indexes[y * width + x] : 0;
      const right = y < height ? indexes[y * width + ((x + 1) % width)] : 0;
      const boundary = left !== right;
      const drawAll = boundary && land[left] && land[right];
      const drawHighlighted = drawAll && (active[left] || active[right]);
      const drawCoast = boundary && land[left] !== land[right];
      const drawHighlightedCoast = drawCoast && (active[left] || active[right]);
      const drawRegularCoast = drawCoast && !drawHighlightedCoast;
      const pair = left < right ? `${left}:${right}` : `${right}:${left}`;
      if (allStart >= 0 && (!drawAll || pair !== allPair)) {
        const [first, second] = allPair.split(":").map(Number);
        addVertical(all, x + 1, allStart, y, first, second);
        allStart = -1;
      }
      if (highlightedStart >= 0 && (!drawHighlighted || pair !== highlightedPair)) {
        const [first, second] = highlightedPair.split(":").map(Number);
        addVertical(highlighted, x + 1, highlightedStart, y, first, second);
        highlightedStart = -1;
      }
      if (coastStart >= 0 && !drawRegularCoast) {
        coast.moveTo(x + 1, coastStart);
        coast.lineTo(x + 1, y);
        coastStart = -1;
      }
      if (highlightedCoastStart >= 0 && !drawHighlightedCoast) {
        highlightedCoasts.moveTo(x + 1, highlightedCoastStart);
        highlightedCoasts.lineTo(x + 1, y);
        highlightedCoastStart = -1;
      }
      if (drawAll && allStart < 0) { allStart = y; allPair = pair; }
      if (drawHighlighted && highlightedStart < 0) { highlightedStart = y; highlightedPair = pair; }
      if (drawRegularCoast && coastStart < 0) coastStart = y;
      if (drawHighlightedCoast && highlightedCoastStart < 0) highlightedCoastStart = y;
    }
  }
  for (let y = 0; y < height - 1; y += 1) {
    let allStart = -1;
    let highlightedStart = -1;
    let coastStart = -1;
    let highlightedCoastStart = -1;
    let allPair = null;
    let highlightedPair = null;
    for (let x = 0; x <= width; x += 1) {
      const top = x < width ? indexes[y * width + x] : 0;
      const bottom = x < width ? indexes[(y + 1) * width + x] : 0;
      const boundary = top !== bottom;
      const drawAll = boundary && land[top] && land[bottom];
      const drawHighlighted = drawAll && (active[top] || active[bottom]);
      const drawCoast = boundary && land[top] !== land[bottom];
      const drawHighlightedCoast = drawCoast && (active[top] || active[bottom]);
      const drawRegularCoast = drawCoast && !drawHighlightedCoast;
      const pair = top < bottom ? `${top}:${bottom}` : `${bottom}:${top}`;
      if (allStart >= 0 && (!drawAll || pair !== allPair)) {
        const [first, second] = allPair.split(":").map(Number);
        addHorizontal(all, y + 1, allStart, x, first, second);
        allStart = -1;
      }
      if (highlightedStart >= 0 && (!drawHighlighted || pair !== highlightedPair)) {
        const [first, second] = highlightedPair.split(":").map(Number);
        addHorizontal(highlighted, y + 1, highlightedStart, x, first, second);
        highlightedStart = -1;
      }
      if (coastStart >= 0 && !drawRegularCoast) {
        coast.moveTo(coastStart, y + 1);
        coast.lineTo(x, y + 1);
        coastStart = -1;
      }
      if (highlightedCoastStart >= 0 && !drawHighlightedCoast) {
        highlightedCoasts.moveTo(highlightedCoastStart, y + 1);
        highlightedCoasts.lineTo(x, y + 1);
        highlightedCoastStart = -1;
      }
      if (drawAll && allStart < 0) { allStart = x; allPair = pair; }
      if (drawHighlighted && highlightedStart < 0) { highlightedStart = x; highlightedPair = pair; }
      if (drawRegularCoast && coastStart < 0) coastStart = x;
      if (drawHighlightedCoast && highlightedCoastStart < 0) highlightedCoastStart = x;
    }
  }
  const smoothAll = new Path2D();
  const smoothHighlighted = new Path2D();
  for (const group of segments.values()) {
    for (const points of traceMapiBorderLines(group.edges)) {
      const simplified = simplifyMapiBorderLine(points, width + 1, 0.75);
      if (simplified.length < 2) continue;
      for (const path of [group.all ? smoothAll : null, group.highlighted ? smoothHighlighted : null]) {
        if (!path) continue;
        path.moveTo(simplified[0][0], simplified[0][1]);
        for (let index = 1; index < simplified.length; index += 1) path.lineTo(simplified[index][0], simplified[index][1]);
      }
    }
  }
  return { all, highlighted, coast, smoothAll, smoothHighlighted, highlightedCoasts, signature: mapRuntime.layerSignature };
}

function traceMapiBorderLines(edges) {
  const neighbors = new Map();
  for (const [from, to] of edges) {
    if (!neighbors.has(from)) neighbors.set(from, []);
    if (!neighbors.has(to)) neighbors.set(to, []);
    neighbors.get(from).push(to);
    neighbors.get(to).push(from);
  }
  const lines = [];
  const degree = new Map([...neighbors].map(([node, adjacent]) => [node, adjacent.length]));
  const trace = (start) => {
    const line = [start];
    let current = start;
    while (neighbors.get(current)?.length) {
      const next = neighbors.get(current).pop();
      const reverse = neighbors.get(next);
      reverse.splice(reverse.indexOf(current), 1);
      line.push(next);
      current = next;
      if (degree.get(current) !== 2) break;
      if (line.length > edges.length + 1) break;
    }
    if (line.length > 1) lines.push(line);
  };
  for (const [node, adjacent] of neighbors) while (degree.get(node) !== 2 && adjacent.length) trace(node);
  for (const [node, adjacent] of neighbors) while (adjacent.length) trace(node);
  return lines;
}

function simplifyMapiBorderLine(nodes, stride, tolerance) {
  const points = nodes.map((node) => [node % stride, Math.floor(node / stride)]);
  if (points.length < 20) return points;
  const simplified = (start, end) => {
    const keep = new Uint8Array(end - start + 1);
    keep[0] = 1;
    keep[end - start] = 1;
    const stack = [[start, end]];
    while (stack.length) {
      const [from, to] = stack.pop();
      const [ax, ay] = points[from];
      const [bx, by] = points[to];
      const lengthSquared = (bx - ax) ** 2 + (by - ay) ** 2;
      let farthest = -1;
      let maxDistance = tolerance ** 2;
      for (let index = from + 1; index < to; index += 1) {
        const [px, py] = points[index];
        const ratio = lengthSquared ? clampNumber(((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / lengthSquared, 0, 1) : 0;
        const dx = px - (ax + ratio * (bx - ax));
        const dy = py - (ay + ratio * (by - ay));
        const distance = dx * dx + dy * dy;
        if (distance > maxDistance) { maxDistance = distance; farthest = index; }
      }
      if (farthest < 0) continue;
      keep[farthest - start] = 1;
      stack.push([from, farthest], [farthest, to]);
    }
    return points.slice(start, end + 1).filter((_, index) => keep[index]);
  };
  if (nodes[0] !== nodes.at(-1)) return simplified(0, nodes.length - 1);
  let split = 1;
  let maxDistance = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const distance = (points[index][0] - points[0][0]) ** 2 + (points[index][1] - points[0][1]) ** 2;
    if (distance > maxDistance) { maxDistance = distance; split = index; }
  }
  return [...simplified(0, split), ...simplified(split, points.length - 1).slice(1)];
}

function drawMapiMapBorders(context, copyRange, transform) {
  if (mapRuntime.mapiBorderPaths?.signature !== mapRuntime.layerSignature) {
    mapRuntime.mapiBorderPaths = buildMapiBorderPaths();
  }
  const paths = mapRuntime.mapiBorderPaths;
  context.save();
  context.lineCap = "butt";
  context.lineJoin = "bevel";
  if (transform.scale >= 0.8) {
    context.lineWidth = 0.55 / transform.scale;
    context.strokeStyle = "rgba(39, 59, 55, 0.27)";
    for (let copy = copyRange.start; copy <= copyRange.end; copy += 1) {
      context.save();
      context.translate(copy * mapRuntime.width, 0);
      context.stroke(paths.smoothAll);
      context.restore();
    }
  }
  context.lineWidth = 0.8 / transform.scale;
  context.strokeStyle = "rgba(55, 87, 84, 0.43)";
  for (let copy = copyRange.start; copy <= copyRange.end; copy += 1) {
    context.save();
    context.translate(copy * mapRuntime.width, 0);
    context.stroke(paths.coast);
    context.restore();
  }
  context.lineWidth = (transform.scale >= 0.8 ? 0.75 : 0.9) / transform.scale;
  context.strokeStyle = transform.scale >= 0.8 ? "rgba(25, 69, 61, 0.5)" : "rgba(25, 69, 61, 0.62)";
  for (let copy = copyRange.start; copy <= copyRange.end; copy += 1) {
    context.save();
    context.translate(copy * mapRuntime.width, 0);
    if (transform.scale >= 0.8) {
      context.stroke(paths.smoothHighlighted);
    } else {
      context.stroke(paths.highlighted);
    }
    context.restore();
  }
  context.lineWidth = 0.9 / transform.scale;
  context.strokeStyle = "rgba(26, 75, 66, 0.62)";
  for (let copy = copyRange.start; copy <= copyRange.end; copy += 1) {
    context.save();
    context.translate(copy * mapRuntime.width, 0);
    context.stroke(paths.highlightedCoasts);
    context.restore();
  }
  context.restore();
}

const inspectedStateOutlineCache = new Map();

function buildStateOutlinePath(stateKey) {
  if (!stateKey || !mapRuntime.pixelStateIndexes || !mapRuntime.stateKeysByIndex) return null;
  if (inspectedStateOutlineCache.has(stateKey)) return inspectedStateOutlineCache.get(stateKey);
  const targetIndex = mapRuntime.stateKeysByIndex.indexOf(stateKey);
  if (targetIndex <= 0) return null;
  const width = mapRuntime.width;
  const height = mapRuntime.height;
  const indexes = mapRuntime.pixelStateIndexes;
  const path = new Path2D();
  for (let x = 0; x < width; x += 1) {
    let segStart = -1;
    for (let y = 0; y <= height; y += 1) {
      const left = y < height ? indexes[y * width + x] : 0;
      const right = y < height ? indexes[y * width + ((x + 1) % width)] : 0;
      const isEdge = (left === targetIndex) !== (right === targetIndex);
      if (isEdge && segStart < 0) segStart = y;
      if (!isEdge && segStart >= 0) {
        path.moveTo(x + 1, segStart);
        path.lineTo(x + 1, y);
        segStart = -1;
      }
    }
  }
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    const nextRow = (y + 1) * width;
    let segStart = -1;
    for (let x = 0; x <= width; x += 1) {
      const top = x < width ? indexes[row + x] : 0;
      const bottom = x < width && y + 1 < height ? indexes[nextRow + x] : 0;
      const isEdge = (top === targetIndex) !== (bottom === targetIndex);
      if (isEdge && segStart < 0) segStart = x;
      if (!isEdge && segStart >= 0) {
        path.moveTo(segStart, y + 1);
        path.lineTo(x, y + 1);
        segStart = -1;
      }
    }
  }
  if (inspectedStateOutlineCache.size > 40) {
    const firstKey = inspectedStateOutlineCache.keys().next().value;
    inspectedStateOutlineCache.delete(firstKey);
  }
  inspectedStateOutlineCache.set(stateKey, path);
  return path;
}

function drawInspectedStateOutline(context, copyRange, transform, stateKey) {
  const path = buildStateOutlinePath(stateKey);
  if (!path) return;
  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";
  for (let copy = copyRange.start; copy <= copyRange.end; copy += 1) {
    context.save();
    context.translate(copy * mapRuntime.width, 0);
    context.lineWidth = 4.2 / transform.scale;
    context.strokeStyle = "rgba(18, 20, 22, 0.82)";
    context.stroke(path);
    context.lineWidth = 2.0 / transform.scale;
    context.strokeStyle = "#f7e6b5";
    context.stroke(path);
    context.restore();
  }
  context.restore();
}

function drawResourceMapBorders(context, copyRange, transform) {
  if (mapRuntime.resourceBorderPaths?.signature !== mapRuntime.layerSignature) {
    const paths = buildMapiBorderPaths();
    mapRuntime.resourceBorderPaths = {
      signature: mapRuntime.layerSignature,
      all: paths.smoothAll,
      coast: paths.coast,
      highlightedCoasts: paths.highlightedCoasts,
    };
  }
  const paths = mapRuntime.resourceBorderPaths;
  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = 0.7 / transform.scale;
  context.strokeStyle = "rgba(39, 54, 50, 0.46)";
  for (let copy = copyRange.start; copy <= copyRange.end; copy += 1) {
    context.save();
    context.translate(copy * mapRuntime.width, 0);
    context.stroke(paths.all);
    context.restore();
  }
  context.lineWidth = 0.85 / transform.scale;
  context.strokeStyle = "rgba(37, 70, 72, 0.55)";
  for (let copy = copyRange.start; copy <= copyRange.end; copy += 1) {
    context.save();
    context.translate(copy * mapRuntime.width, 0);
    context.stroke(paths.coast);
    context.stroke(paths.highlightedCoasts);
    context.restore();
  }
  context.restore();
}

function mapiLabelPlacement() {
  if (mapRuntime.mapiLabelPlacement?.indexes === mapRuntime.pixelStateIndexes) return mapRuntime.mapiLabelPlacement;
  const sea = Uint8Array.from(mapRuntime.stateKeysByIndex, (key) => !key || seaStateRegionKeys.has(key) ? 1 : 0);
  const bounds = Array.from(mapRuntime.stateKeysByIndex, () => ({
    minX: mapRuntime.width, maxX: -1, minY: mapRuntime.height, maxY: -1,
  }));
  for (let pixel = 0; pixel < mapRuntime.pixelStateIndexes.length; pixel += 1) {
    const stateIndex = mapRuntime.pixelStateIndexes[pixel];
    if (!stateIndex) continue;
    const x = pixel % mapRuntime.width;
    const y = Math.floor(pixel / mapRuntime.width);
    const box = bounds[stateIndex];
    box.minX = Math.min(box.minX, x);
    box.maxX = Math.max(box.maxX, x);
    box.minY = Math.min(box.minY, y);
    box.maxY = Math.max(box.maxY, y);
  }
  mapRuntime.mapiLabelPlacement = {
    indexes: mapRuntime.pixelStateIndexes,
    stateIndexes: new Map(mapRuntime.stateKeysByIndex.map((key, index) => [key, index])),
    sea,
    bounds,
    anchors: new Map(),
  };
  return mapRuntime.mapiLabelPlacement;
}

function mapiLabelFitsState(stateIndex, x, y, halfWidth, halfHeight, requireOwnState = false) {
  const centerX = Math.floor(x);
  const centerY = Math.floor(y);
  if (mapRuntime.pixelStateIndexes[centerY * mapRuntime.width + centerX] !== stateIndex) return false;
  const left = Math.floor(x - halfWidth);
  const right = Math.ceil(x + halfWidth);
  const top = Math.floor(y - halfHeight);
  const bottom = Math.ceil(y + halfHeight);
  if (left < 0 || right >= mapRuntime.width || top < 0 || bottom >= mapRuntime.height) return false;
  const indexes = mapRuntime.pixelStateIndexes;
  const sea = mapiLabelPlacement().sea;
  for (let row = top; row <= bottom; row += 1) {
    const offset = row * mapRuntime.width;
    for (let column = left; column <= right; column += 1) {
      const coveredState = indexes[offset + column];
      if (coveredState !== stateIndex && (requireOwnState || !sea[coveredState])) return false;
    }
  }
  return true;
}

function mapiLabelAnchor(stateKey, textWidth = 0, scale = 1, requireOwnState = false) {
  const pole = statePoleCandidatesForKey(stateKey);
  if (!pole) return null;
  return {
    x: pole.x,
    y: pole.y,
    clearance: pole.clearance,
    candidates: pole.candidates,
  };
}

function planMapiMapLabels(context, copyRange, transform, viewport) {
  return planScreenNumericLabelsFromWorldLayout(context, copyRange, transform, viewport);
}

function drawPlannedNumericLabels(context, accepted, rect) {
  if (!accepted.length || !rect?.width || !rect?.height) return;
  const ratioX = context.canvas.width / rect.width;
  const ratioY = context.canvas.height / rect.height;
  const fontSize = accepted[0].fontSize;
  context.save();
  context.setTransform(ratioX, 0, 0, ratioY, 0, 0);
  context.font = `700 ${fontSize}px ${MAP_NUMERIC_LABEL_FONT_FAMILY}`;
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  const metrics = context.measureText("0");
  const baselineOffset = Number.isFinite(metrics.actualBoundingBoxAscent) && Number.isFinite(metrics.actualBoundingBoxDescent)
    ? (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
    : fontSize * 0.36;
  for (const item of accepted) {
    drawMapNumericLabelText(
      context,
      item.text,
      snapMapLabelCoordinate(item.x, ratioX),
      snapMapLabelCoordinate(item.y + baselineOffset, ratioY),
      item.fillColor || item.color,
    );
  }
  context.restore();
}

function drawMapiMapLabels(context, copyRange, transform) {
  const rect = mapCanvasDisplayRect(context.canvas, els.mapViewport);
  const accepted = planMapiMapLabels(context, copyRange, transform, rect);
  drawPlannedNumericLabels(context, accepted, rect);
}

function planResourceMapLabels(context, copyRange, transform, viewport) {
  return planScreenNumericLabelsFromWorldLayout(context, copyRange, transform, viewport);
}

function drawResourceMapLabels(context, copyRange, transform) {
  const rect = mapCanvasDisplayRect(context.canvas, els.mapViewport);
  const accepted = planResourceMapLabels(context, copyRange, transform, rect);
  drawPlannedNumericLabels(context, accepted, rect);
}

function snapMapLabelCoordinate(value, ratio) {
  return Math.round(value * ratio) / ratio;
}

function resourceMapLabelColor(fillColor) {
  const luminance = (color) => hexToRgb(color).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
  const background = luminance(fillColor);
  const dark = luminance("#18302c");
  return (background + 0.05) / (dark + 0.05) >= 1.05 / (background + 0.05) ? "#18302c" : "#ffffff";
}

function drawStateTraitMapIcons(context, copyRange = { start: 0, end: 0 }, transform = mapRuntime.transform) {
  if (state.mapMode !== "traitIcons" || !mapRuntime.featureByStateKey) return;
  const iconSize = 32;
  const inverseScale = 1 / Math.max(transform.scale, 0.001);
  const mapIconSize = iconSize * inverseScale;
  const specificFiltersActive = state.stateTraitFilters.size > 0 && !state.stateTraitFilters.has("all");
  context.save();
  for (const [stateKey, feature] of mapRuntime.featureByStateKey) {
    const center = mapRuntime.stateCenters.get(stateKey);
    if (!center || !feature?.traits?.length) continue;
    for (const [index, trait] of feature.traits.entries()) {
      const image = mapRuntime.stateTraitIconImages.get(stateTraitIconFileName(trait));
      if (!image) continue;
      const offsetX = (index - (feature.traits.length - 1) / 2) * mapIconSize;
      const visible = mapRuntime.visibleStateKeys.has(stateKey);
      const matching = feature.matchingTraits?.includes(trait);
      context.globalAlpha = visible ? (specificFiltersActive && !matching ? 0.18 : 1) : 0.36;
      for (let copy = copyRange.start; copy <= copyRange.end; copy += 1) {
        context.drawImage(
          image,
          center.x + copy * mapRuntime.width + offsetX - mapIconSize / 2,
          center.y - mapIconSize / 2,
          mapIconSize,
          mapIconSize,
        );
      }
    }
  }
  context.restore();
}

function bindMapEvents() {
  if (!els.mapCanvas || !els.mapViewport) return;
  els.mapCanvas.addEventListener("wheel", (event) => {
    if (!mapRuntime.ready) return;
    event.preventDefault();
    if (mapRuntime.tooltipLocked) hideMapTooltip({ closeConcept: true });
    const rect = els.mapCanvas.getBoundingClientRect();
    const pointerX = event.clientX - rect.left;
    const pointerY = event.clientY - rect.top;
    const before = screenToMapPoint(pointerX, pointerY);
    const factor = event.deltaY < 0 ? 1.18 : 0.85;
    mapRuntime.transform.scale = clampNumber(mapRuntime.transform.scale * factor, 0.12, 8);
    mapRuntime.transform.x = pointerX - before.x * mapRuntime.transform.scale;
    mapRuntime.transform.y = pointerY - before.y * mapRuntime.transform.scale;
    normalizeMapTransformX();
    if (mapRuntime.height * mapRuntime.transform.scale >= rect.height) {
      clampMapTransformY(mapRuntime.transform, rect.height);
    } else {
      mapRuntime.transform.y = (rect.height - mapRuntime.height * mapRuntime.transform.scale) / 2;
    }
    paintMapCanvas();
    updateMapTooltip(event);
  }, { passive: false });
  els.mapCanvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    if (mapRuntime.tooltipLocked) hideMapTooltip({ closeConcept: true });
    mapRuntime.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: mapRuntime.transform.x,
      y: mapRuntime.transform.y,
      moved: false,
    };
    els.mapCanvas.setPointerCapture(event.pointerId);
  });
  els.mapCanvas.addEventListener("mousedown", (event) => {
    if (event.button !== 1) return;
    event.preventDefault();
    if (mapRuntime.tooltipLocked) {
      hideMapTooltip({ closeConcept: true });
      return;
    }
    if (!els.mapTooltip || els.mapTooltip.hidden) {
      updateMapTooltip(event);
    }
    if (els.mapTooltip && !els.mapTooltip.hidden && els.mapTooltip.dataset.lockable === "1") {
      lockMapTooltip();
    }
  });
  els.mapCanvas.addEventListener("auxclick", (event) => {
    if (event.button !== 1) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  els.mapCanvas.addEventListener("pointermove", (event) => {
    if (mapRuntime.drag) {
      const dx = event.clientX - mapRuntime.drag.startX;
      const dy = event.clientY - mapRuntime.drag.startY;
      if (Math.abs(dx) + Math.abs(dy) > 2) mapRuntime.drag.moved = true;
      const rect = els.mapCanvas.getBoundingClientRect();
      mapRuntime.transform.x = mapRuntime.drag.x + dx;
      mapRuntime.transform.y = mapRuntime.drag.y + dy;
      normalizeMapTransformX();
      if (mapRuntime.height * mapRuntime.transform.scale >= rect.height) {
        clampMapTransformY(mapRuntime.transform, rect.height);
      } else {
        mapRuntime.transform.y = (rect.height - mapRuntime.height * mapRuntime.transform.scale) / 2;
      }
      paintMapCanvas();
      hideMapTooltip();
      return;
    }
    updateMapTooltip(event);
  });
  els.mapCanvas.addEventListener("pointerup", (event) => {
    const drag = mapRuntime.drag;
    mapRuntime.drag = null;
    if (drag?.pointerId) els.mapCanvas.releasePointerCapture(drag.pointerId);
    if (drag && !drag.moved) {
      if (state.view === "country") {
        const countryTag = countryOwnerTagFromPointerEvent(event);
        if (countryTag) selectCountryFromMap(countryTag);
        return;
      }
      if (state.mapMode === "terrain" && !terrainLandKeys.has(terrainKeyFromPointerEvent(event))) return;
      const stateRegion = stateRegionFromPointerEvent(event);
      if (stateRegion) {
        if (state.view === "region" && state.detailKind === "stateStatistics") {
          stateStatisticsCalculatorToggle(stateRegion.key);
          return;
        }
        if (state.view === "culture" && state.detailKind === "cultureIncorporation") {
          if (typeof incorporationCalculatorInspectState === "function") {
            incorporationCalculatorInspectState(stateRegion.key);
          }
          return;
        }
        selectStateRegionFromMap(stateRegion.key);
      }
    }
  });
  els.mapCanvas.addEventListener("dblclick", (event) => {
    if (state.view !== "region") return;
    if (state.mapMode === "terrain" && !terrainLandKeys.has(terrainKeyFromPointerEvent(event))) return;
    const stateRegion = stateRegionFromPointerEvent(event);
    if (stateRegion) openStateRegionDetail(stateRegion.key);
  });
  els.mapCanvas.addEventListener("pointerleave", (event) => {
    mapRuntime.drag = null;
    if (mapRuntime.tooltipLocked) {
      const next = event.relatedTarget;
      if (next?.closest?.("#mapTooltip, .concept-tooltip")) {
        cancelMapTooltipClose();
        return;
      }
      scheduleMapTooltipClose();
      return;
    }
    hideMapTooltip();
  });
  if (els.mapTooltip) {
    els.mapTooltip.addEventListener("pointerenter", () => {
      if (!mapRuntime.tooltipLocked) return;
      mapRuntime.tooltipEnteredAfterLock = true;
      cancelMapTooltipClose();
    });
    els.mapTooltip.addEventListener("pointerleave", (event) => {
      if (!mapRuntime.tooltipLocked) return;
      const next = event.relatedTarget;
      if (next?.closest?.(".concept-tooltip")) return;
      scheduleMapTooltipClose();
    });
    els.mapTooltip.addEventListener("mousedown", (event) => {
      if (event.button !== 1) return;
      if (!event.target.closest("[data-concept-key]")) {
        event.preventDefault();
        hideMapTooltip({ closeConcept: true });
      }
    });
    els.mapTooltip.addEventListener("auxclick", (event) => {
      if (event.button !== 1) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);
    els.mapTooltip.addEventListener("click", (event) => {
      if (event.target.closest("a[href]")) {
        window.setTimeout(() => hideMapTooltip({ closeConcept: true }), 0);
      }
    });
  }
  document.addEventListener("pointerover", (event) => {
    if (!mapRuntime.tooltipLocked) return;
    if (event.target?.closest?.("#mapTooltip, .concept-tooltip")) {
      cancelMapTooltipClose();
    }
  });
  document.addEventListener("pointerout", (event) => {
    if (!mapRuntime.tooltipLocked) return;
    if (!event.target?.closest?.(".concept-tooltip")) return;
    const next = event.relatedTarget;
    if (next?.closest?.("#mapTooltip, .concept-tooltip")) return;
    scheduleMapTooltipClose();
  });
  document.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !mapRuntime.tooltipLocked) return;
    if (event.target?.closest?.("#mapTooltip, .concept-tooltip")) return;
    if (els.mapCanvas && els.mapCanvas.contains(event.target)) return;
    hideMapTooltip({ closeConcept: true });
  });
  window.addEventListener("resize", () => {
    if (state.view === "region" && mapRuntime.ready) {
      resetMapTransform();
      paintMapCanvas();
    }
    renderCompanyDetailLocationMap();
  });
  if (typeof ResizeObserver !== "undefined") {
    let lastViewportWidth = 0;
    let lastViewportHeight = 0;
    new ResizeObserver(() => {
      const rect = els.mapViewport?.getBoundingClientRect();
      const width = Math.round(rect?.width || 0);
      const height = Math.round(rect?.height || 0);
      if (!width || !height) {
        lastViewportWidth = 0;
        lastViewportHeight = 0;
        return;
      }
      const becameVisible = lastViewportWidth === 0 || lastViewportHeight === 0;
      const sizeChanged = width !== lastViewportWidth || height !== lastViewportHeight;
      lastViewportWidth = width;
      lastViewportHeight = height;
      if (!mapRuntime.ready || !sizeChanged) return;
      if (becameVisible || mapRuntime.toolNeedsInitialFit) {
        mapRuntime.toolNeedsInitialFit = false;
        resetMapTransform();
        focusCurrentMapSelection();
      }
      ensureMapLayer();
      paintMapCanvas();
    }).observe(els.mapViewport);
  }
}

function clearMapTooltipLockTimer() {
  if (mapRuntime.tooltipLockTimer) {
    window.clearTimeout(mapRuntime.tooltipLockTimer);
    mapRuntime.tooltipLockTimer = 0;
  }
}

function cancelMapTooltipClose() {
  if (mapRuntime.tooltipCloseTimer) {
    window.clearTimeout(mapRuntime.tooltipCloseTimer);
    mapRuntime.tooltipCloseTimer = 0;
  }
}

function startMapTooltipLockTimer(point) {
  if (!els.mapTooltip || els.mapTooltip.hidden || mapRuntime.tooltipLocked) return;
  if (els.mapTooltip.dataset.lockable !== "1") return;
  clearMapTooltipLockTimer();
  mapRuntime.tooltipAnchorPoint = point ? { clientX: point.clientX, clientY: point.clientY } : null;
  els.mapTooltip.classList.remove("is-locking", "is-locked");
  void els.mapTooltip.offsetWidth;
  els.mapTooltip.classList.add("is-locking");
  const lockMs = typeof CONCEPT_TOOLTIP_LOCK_MS !== "undefined" ? CONCEPT_TOOLTIP_LOCK_MS : 900;
  mapRuntime.tooltipLockTimer = window.setTimeout(() => {
    mapRuntime.tooltipLockTimer = 0;
    lockMapTooltip();
  }, lockMs);
}

function lockMapTooltip() {
  if (!els.mapTooltip || els.mapTooltip.hidden || els.mapTooltip.dataset.lockable !== "1") return;
  clearMapTooltipLockTimer();
  cancelMapTooltipClose();
  mapRuntime.tooltipLocked = true;
  mapRuntime.tooltipEnteredAfterLock = false;
  els.mapTooltip.classList.remove("is-locking");
  els.mapTooltip.classList.add("is-locked");
}

function isConceptTooltipOpenFromMapTooltip() {
  if (typeof visibleConceptTooltipLayers !== "function") return false;
  const visible = visibleConceptTooltipLayers();
  return visible.some((layer) => layer.depth === 0 && layer.target?.closest?.("#mapTooltip"));
}

function scheduleMapTooltipClose(delay = typeof CONCEPT_TOOLTIP_LEAVE_GRACE_MS !== "undefined" ? CONCEPT_TOOLTIP_LEAVE_GRACE_MS : 260) {
  cancelMapTooltipClose();
  mapRuntime.tooltipCloseTimer = window.setTimeout(() => {
    mapRuntime.tooltipCloseTimer = 0;
    if (!mapRuntime.tooltipLocked) return;
    if (els.mapTooltip?.matches?.(":hover")) return;
    if (document.querySelector(".concept-tooltip:not([hidden]):hover")) return;
    if (document.querySelector(".concept-tooltip.is-locked:not([hidden])") && isConceptTooltipOpenFromMapTooltip()) return;
    hideMapTooltip({ closeConcept: true });
  }, delay);
}

function updateMapTooltip(event) {
  if (mapRuntime.tooltipLocked) return;
  const stateRegion = stateRegionFromPointerEvent(event);
  if (!stateRegion || (state.mapMode === "terrain" && !terrainLandKeys.has(terrainKeyFromPointerEvent(event)))) {
    hideMapTooltip();
    return;
  }
  const feature = mapRuntime.featureByStateKey?.get(stateRegion.key);
  const ownerTag = countryOwnerTagFromPointerEvent(event);
  const terrainKey = terrainKeyFromPointerEvent(event);
  const provinceCode = terrainProvinceCodeFromPointerEvent(event);
  const isSea = isSeaStateRegion(stateRegion);
  const signature = `${state.view}|${state.mapMode}|${stateRegion.key}|${ownerTag}|${terrainKey}|${provinceCode}`;
  const contentChanged = els.mapTooltip.hidden || mapRuntime.tooltipSignature !== signature;
  if (contentChanged) {
    els.mapTooltip.hidden = false;
    els.mapTooltip.dataset.lockable = isSea ? "0" : "1";
    els.mapTooltip.innerHTML = mapTooltipHtml(stateRegion, feature, ownerTag, terrainKey, provinceCode);
    mapRuntime.tooltipSignature = signature;
    if (!isSea) {
      startMapTooltipLockTimer(event);
    } else {
      clearMapTooltipLockTimer();
      els.mapTooltip.classList.remove("is-locking", "is-locked");
    }
  } else if (!isSea) {
    const anchor = mapRuntime.tooltipAnchorPoint;
    if (!anchor || Math.abs(event.clientX - anchor.clientX) + Math.abs(event.clientY - anchor.clientY) > 8) {
      startMapTooltipLockTimer(event);
    }
  }
  const viewportRect = els.mapViewport.getBoundingClientRect();
  const x = event.clientX - viewportRect.left + 12;
  const tooltipWidth = els.mapTooltip.offsetWidth || 390;
  const tooltipHeight = els.mapTooltip.offsetHeight || 280;
  const yDown = event.clientY - viewportRect.top + 12;
  const yUp = event.clientY - viewportRect.top - tooltipHeight - 12;
  const y = (yDown + tooltipHeight + 8 > viewportRect.height && yUp >= 8) ? yUp : yDown;
  let safeLeft = 8;
  let safeRight = viewportRect.width - 8;
  const leftObstruction = document.querySelector(".filters");
  if (leftObstruction && !document.body.classList.contains("left-panel-collapsed")) {
    const lr = leftObstruction.getBoundingClientRect();
    if (lr.width > 0 && lr.height > 0 && lr.right > viewportRect.left && lr.left <= viewportRect.left + 40 && lr.right < viewportRect.right - 220) {
      safeLeft = Math.max(safeLeft, Math.ceil(lr.right - viewportRect.left + 10));
    }
  }
  const rightObstruction = document.querySelector(".results");
  if (rightObstruction && !document.body.classList.contains("results-collapsed")) {
    const rr = rightObstruction.getBoundingClientRect();
    if (rr.width > 0 && rr.height > 0 && rr.left < viewportRect.right && rr.right >= viewportRect.right - 40 && rr.left > viewportRect.left + 220) {
      safeRight = Math.min(safeRight, Math.floor(rr.left - viewportRect.left - 10));
    }
  }
  const maxLeft = safeRight - safeLeft >= tooltipWidth
    ? safeRight - tooltipWidth
    : Math.max(8, viewportRect.width - tooltipWidth - 8);
  const minLeft = safeRight - safeLeft >= tooltipWidth ? safeLeft : 8;
  els.mapTooltip.style.left = `${Math.max(minLeft, Math.min(x, maxLeft))}px`;
  els.mapTooltip.style.top = `${Math.max(8, Math.min(y, viewportRect.height - tooltipHeight - 8))}px`;
}

function hideMapTooltip({ closeConcept = false } = {}) {
  clearMapTooltipLockTimer();
  cancelMapTooltipClose();
  mapRuntime.tooltipLocked = false;
  mapRuntime.tooltipEnteredAfterLock = false;
  mapRuntime.tooltipSignature = "";
  mapRuntime.tooltipAnchorPoint = null;
  if (els.mapTooltip) {
    els.mapTooltip.hidden = true;
    delete els.mapTooltip.dataset.lockable;
    els.mapTooltip.classList.remove("is-locking", "is-locked");
  }
  if (closeConcept && typeof closeConceptTooltipLayersFrom === "function" && isConceptTooltipOpenFromMapTooltip()) {
    closeConceptTooltipLayersFrom(0);
  }
}

function stateRegionFromPointerEvent(event) {
  const pixel = mapPixelIndexFromPointerEvent(event);
  if (pixel < 0) return null;
  const index = mapRuntime.pixelStateIndexes?.[pixel] || 0;
  const stateKey = mapRuntime.stateKeysByIndex?.[index] || "";
  return byStateRegion.get(stateKey) || null;
}

function countryOwnerTagFromPointerEvent(event) {
  if (!mapRuntime.pixelOwnerIndexes) return "";
  const pixel = mapPixelIndexFromPointerEvent(event);
  if (pixel < 0) return "";
  const index = mapRuntime.pixelOwnerIndexes[pixel] || 0;
  return mapRuntime.ownerKeysByIndex?.[index] || "";
}

function terrainKeyFromPointerEvent(event) {
  const pixel = mapPixelIndexFromPointerEvent(event);
  return pixel < 0 ? "" : terrainKeyForPixel(pixel);
}

function terrainProvinceCodeFromPointerEvent(event) {
  return provinceColorFromPointerEvent(event);
}

function provinceColorFromPointerEvent(event) {
  const pixel = mapPixelIndexFromPointerEvent(event);
  if (pixel < 0 || !mapRuntime.provinceMapImage) return "";
  if (!mapRuntime.provinceSampleContext) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    mapRuntime.provinceSampleContext = canvas.getContext("2d", { willReadFrequently: true });
  }
  const context = mapRuntime.provinceSampleContext;
  const x = pixel % mapRuntime.width;
  const y = Math.floor(pixel / mapRuntime.width);
  context.drawImage(mapRuntime.provinceMapImage, x, y, 1, 1, 0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  const hex = [red, green, blue]
    .map((value) => value.toString(16).padStart(2, "0").toUpperCase())
    .join("");
  return `x${hex}`;
}

function mapPixelIndexFromPointerEvent(event) {
  const rect = els.mapCanvas.getBoundingClientRect();
  const point = screenToMapPoint(event.clientX - rect.left, event.clientY - rect.top);
  const x = wrapMapX(Math.floor(point.x));
  const y = Math.floor(point.y);
  if (y < 0 || y >= mapRuntime.height) return -1;
  return y * mapRuntime.width + x;
}

function screenToMapPoint(x, y) {
  return {
    x: (x - mapRuntime.transform.x) / mapRuntime.transform.scale,
    y: (y - mapRuntime.transform.y) / mapRuntime.transform.scale,
  };
}

function wrapMapX(x) {
  const width = mapRuntime.width || 1;
  return ((x % width) + width) % width;
}

function mapTooltipHtml(stateRegion, feature, ownerTag = "", terrainKey = "", provinceCode = "") {
  const isSea = isSeaStateRegion(stateRegion);
  const kind = isSea ? t("board.region.sea", "海域") : t("board.region.stateRegion", "地域");
  const variants = stateRegionVariantNames(stateRegion);
  const variantText = variants.length ? `（${escapeHtml(variants.join("/"))}）` : "";
  if (isSea) {
    return `
      <div class="map-tooltip-title">${escapeHtml(entityText(stateRegion) || stateRegion.key)}</div>
      <div class="map-tooltip-sub">${escapeHtml(kind)} · ${escapeHtml(stateRegion.key)}</div>
    `;
  }
  const rows = mapTooltipRowsForView(stateRegion, feature, ownerTag, terrainKey, provinceCode);
  const lockRingHtml = typeof conceptTooltipLockIndicatorHtml === "function"
    ? conceptTooltipLockIndicatorHtml()
    : "";
  return `
    <div class="map-tooltip-head">
      <div class="map-tooltip-heading">
        <div class="map-tooltip-title">${escapeHtml(entityText(stateRegion) || stateRegion.key)}${variantText}</div>
        <div class="map-tooltip-sub">${escapeHtml(kind)} · ${escapeHtml(stateRegion.key)}</div>
      </div>
      ${lockRingHtml}
    </div>
    <dl>
      ${rows.map(([label, value]) => tooltipField(label, value)).join("")}
    </dl>
  `;
}

function mapTooltipRowsForView(stateRegion, feature, ownerTag = "", terrainKey = "", provinceCode = "") {
  if (state.mapMode === "mapi") {
    return compactTooltipRows([
      [t("board.region.strategicRegion", "战略区域"), tooltipHtml(mapTooltipStrategicRegionHtml(stateRegion.strategic_regions))],
      ["MAPI", formatMapiBonus(feature?.value ?? stateRegionMapiBonus(stateRegion))],
    ]);
  }
  if (state.mapMode === "terrain") {
    if (!terrainLandKeys.has(terrainKey)) return [];
    return compactTooltipRows([
      [t("map.provinceCode", "省份代码"), provinceCode],
      [t("map.terrain", "地形"), terrainLabel(terrainKey)],
      [t("map.stateRegion", "所属地域"), tooltipHtml(mapTooltipStateRegionHtml(stateRegion))],
      [t("board.region.strategicRegion", "战略区域"), tooltipHtml(mapTooltipStrategicRegionHtml(stateRegion.strategic_regions))],
    ]);
  }
  if (state.mapMode === "traitIcons") {
    return compactTooltipRows([
      [t("board.region.strategicRegion", "战略区域"), tooltipHtml(mapTooltipStrategicRegionHtml(stateRegion.strategic_regions))],
      [t("board.region.traits", "地区特质"), tooltipHtml(mapTooltipStateTraitHtml(feature?.traits || stateRegion.traits || []))],
    ]);
  }
  if (state.mapMode === "subsistenceBuildings") {
    const buildingKey = feature?.subsistenceBuildingKey || stateRegion.subsistence_building || "";
    return compactTooltipRows([
      [t("board.region.strategicRegion", "战略区域"), tooltipHtml(mapTooltipStrategicRegionHtml(stateRegion.strategic_regions))],
      [t("map.subsistenceBuilding", "自给建筑"), tooltipHtml(mapTooltipBuildingHtml(buildingKey))],
      [t("board.region.arableLand", "耕地"), stateRegion.arable_land === null ? "" : String(stateRegion.arable_land)],
      [t("board.region.traits", "地区特质"), tooltipHtml(mapTooltipStateTraitHtml(stateRegion.traits || []))],
    ]);
  }
  if (state.mapMode === "countryIncorporation") {
    const relation = feature?.incorporation || countryIncorporationForStateRegion(stateRegion, byTag.get(state.selectedTag));
    return compactTooltipRows([
      [t("board.region.startingOwners", "开局归属"), tooltipHtml(mapTooltipCountryHtml(stateRegion.starting_owners))],
      [t("map.currentProvinceOwner", "当前省份归属"), ownerTag ? tooltipHtml(mapTooltipCountryHtml([ownerTag])) : ""],
      [t("board.region.homelandCultures", "本土文化"), tooltipHtml(mapTooltipCultureHtml(stateRegion.homeland_cultures))],
      [t("map.countryIncorporation.baseYears", "基础整合年数"), relation.years ? countryIncorporationLabel(relation.years) : ""],
    ]);
  }
  if (state.mapMode === "cultureIncorporation") {
    const relation = feature?.incorporation || { years: null, culture: null };
    return compactTooltipRows([
      [t("board.region.homelandCultures", "本土文化"), tooltipHtml(mapTooltipCultureHtml(incorporationCalculatorHomelandCulturesForStateRegion(stateRegion)))],
      [t("map.cultureIncorporation.match", "命中文化"), relation.culture ? tooltipHtml(mapTooltipCultureHtml([relation.culture])) : ""],
      [t("map.countryIncorporation.baseYears", "整合年数"), relation.years ? countryIncorporationLabel(relation.years) : t("map.cultureIncorporation.empty", "请选择文化")],
      [t("board.stateStatistics.population", "开局人口"), localizedNumber(stateRegion.starting_population || 0)],
      [t("board.region.arableLand", "耕地"), stateRegion.arable_land === null ? "" : localizedNumber(stateRegion.arable_land)],
    ]);
  }
  if (state.mapMode === "stateStatistics") {
    const isSelected = state.stateStatisticsCalculatorSelected?.has(stateRegion.key);
    const isApplied = state.stateStatisticsCalculatorApplied?.has(stateRegion.key);
    const resourceEntries = [
      ...(stateRegion.capped_resources || []).map((item) => ({ item, amount: Number(item.amount) || 0, className: "resource-chip" })),
      ...(stateRegion.discoverable_resources || []).map((item) => ({ item, amount: discoverableResourceAmount(item), className: "resource-chip discoverable-chip" })),
    ].filter((entry) => entry.item?.key && entry.amount > 0);
    const resourceHtml = mapTooltipResourceGroupHtml(resourceEntries);
    return compactTooltipRows([
      [t("board.stateStatistics.selected", "已选地域"), isApplied ? t("board.stateStatistics.mapApplied", "已统计") : isSelected ? t("board.stateStatistics.mapPending", "待统计") : t("ui.no", "否")],
      [t("board.stateStatistics.population", "开局人口"), localizedNumber(stateRegion.starting_population || 0)],
      [t("board.stateStatistics.arableLand", "可耕地"), stateRegion.arable_land === null ? "" : localizedNumber(stateRegion.arable_land)],
      [t("board.stateStatistics.cappedResources", "资源上限"), resourceHtml ? tooltipHtml(resourceHtml) : ""],
    ]);
  }
  if (state.view === "country" || state.mapMode === "country") {
    return compactTooltipRows([
      [t("board.region.startingOwners", "开局归属"), tooltipHtml(mapTooltipCountryHtml(stateRegion.starting_owners))],
      [t("map.currentProvinceOwner", "当前省份归属"), ownerTag ? tooltipHtml(mapTooltipCountryHtml([ownerTag])) : ""],
      [t("board.region.strategicRegion", "战略区域"), tooltipHtml(mapTooltipStrategicRegionHtml(stateRegion.strategic_regions))],
      [t("board.region.homelandCultures", "本土文化"), tooltipHtml(mapTooltipCultureHtml(stateRegion.homeland_cultures))],
    ]);
  }
  if (state.view === "culture" || state.mapMode === "culture") {
    const selectedCulture = byCulture.get(state.selectedCulture);
    return compactTooltipRows([
      [t("board.region.startingOwners", "开局归属"), tooltipHtml(mapTooltipCountryHtml(stateRegion.starting_owners))],
      [t("map.currentProvinceOwner", "当前省份归属"), ownerTag ? tooltipHtml(mapTooltipCountryHtml([ownerTag])) : ""],
      [t("board.region.homelandCultures", "本土文化"), tooltipHtml(mapTooltipCultureHtml(stateRegion.homeland_cultures))],
      [t("map.cultureRelation", "文化关系"), selectedCulture ? cultureRelationForStateRegion(stateRegion, selectedCulture).label : feature?.title || ""],
    ]);
  }
  if (state.view === "company" || state.mapMode === "company") {
    return compactTooltipRows([
      [t("board.region.startingOwners", "开局归属"), tooltipHtml(mapTooltipCountryHtml(stateRegion.starting_owners))],
      [t("board.region.strategicRegion", "战略区域"), tooltipHtml(mapTooltipStrategicRegionHtml(stateRegion.strategic_regions))],
      ...mapTooltipResourceRows(stateRegion),
      [t("board.region.traits", "地区特质"), tooltipHtml(mapTooltipStateTraitHtml(stateRegion.traits || []))],
    ]);
  }
  return compactTooltipRows([
    [t("board.region.strategicRegion", "战略区域"), tooltipHtml(mapTooltipStrategicRegionHtml(stateRegion.strategic_regions))],
    ...mapTooltipResourceRows(stateRegion),
    [t("board.region.arableLand", "耕地"), stateRegion.arable_land === null ? "" : String(stateRegion.arable_land)],
    [t("board.region.traits", "地区特质"), tooltipHtml(mapTooltipStateTraitHtml(stateRegion.traits || []))],
  ]);
}

function terrainLabel(key) {
  const entry = terrainLegendByKey.get(key);
  return entry ? t(entry.labelKey) : key;
}

function compactTooltipRows(rows) {
  return rows.filter(([, value]) => tooltipValuePresent(value));
}

function tooltipValuePresent(value) {
  if (value && typeof value === "object" && "html" in value) return Boolean(String(value.html || "").trim());
  return Boolean(String(value || "").trim());
}

function resourceSummaryText(stateRegion) {
  const resources = [
    ...(stateRegion?.capped_resources || []).map((item) => compactResourceLabel(item, item.amount)),
    ...(stateRegion?.discoverable_resources || []).map((item) => {
      const amount = discoverableResourceAmount(item);
      return compactResourceLabel(item, amount);
    }),
    ...(stateRegion?.arable_resources || []).map((item) => compactResourceLabel(item, "")),
  ].filter(Boolean);
  return summarizeTextItems(resources, 5);
}

function mapTooltipWrapChipList(chips) {
  const list = (chips || []).filter(Boolean);
  return list.length ? `<div class="ct-chip-list map-tooltip-chip-list">${list.join("")}</div>` : "";
}

function mapTooltipStrategicRegionHtml(items) {
  if (typeof ctChip !== "function") return escapeHtml(refNames(items));
  const chips = (items || []).map((item) => {
    const key = typeof item === "string" ? item : (item?.key || "");
    if (!key) return "";
    const obj = (typeof strategicRegionByKey !== "undefined" ? strategicRegionByKey.get(key) : null) || (typeof item === "object" ? item : null);
    const label = (obj ? entityText(obj) : "") || key;
    const icon = typeof ctEntityIconPath === "function" ? ctEntityIconPath("strategicRegion", key, obj) : "";
    return ctChip(label, icon, "map-tooltip-chip", { kind: "strategicRegion", key });
  });
  return mapTooltipWrapChipList(chips);
}

function mapTooltipCountryHtml(itemsOrTags) {
  if (typeof ctCountryTagChip !== "function") return escapeHtml(countryRefNames(itemsOrTags));
  const chips = (itemsOrTags || []).map((item) => ctCountryTagChip(item));
  return mapTooltipWrapChipList(chips);
}

function mapTooltipCultureHtml(items) {
  if (typeof ctChip !== "function") return escapeHtml(refNames(items));
  const chips = (items || []).map((item) => {
    const key = typeof item === "string" ? item : (item?.key || "");
    if (!key) return "";
    const obj = (typeof byCulture !== "undefined" ? byCulture.get(key) : null) || (typeof item === "object" ? item : null);
    const label = (obj ? entityText(obj) : "") || key;
    const icon = typeof ctEntityIconPath === "function" ? ctEntityIconPath("culture", key, obj) : "";
    return ctChip(label, icon, "map-tooltip-chip", { kind: "culture", key });
  });
  return mapTooltipWrapChipList(chips);
}

function mapTooltipStateRegionHtml(stateRegion) {
  if (!stateRegion?.key) return "";
  const label = entityText(stateRegion) || stateRegion.key;
  if (typeof ctChip !== "function") return escapeHtml(label);
  const icon = typeof ctEntityIconPath === "function" ? ctEntityIconPath("stateRegion", stateRegion.key, stateRegion) : "";
  return mapTooltipWrapChipList([ctChip(label, icon, "map-tooltip-chip", { kind: "stateRegion", key: stateRegion.key })]);
}

function mapTooltipBuildingHtml(buildingKey) {
  if (!buildingKey) return "";
  const building = typeof buildingRecordByKey !== "undefined" ? buildingRecordByKey.get(buildingKey) : null;
  const label = subsistenceBuildingLabel(buildingKey) || (building ? entityText(building) : "") || buildingKey;
  if (typeof ctChip !== "function") return escapeHtml(label);
  const icon = typeof ctEntityIconPath === "function" ? ctEntityIconPath("building", buildingKey, building) : "";
  return mapTooltipWrapChipList([ctChip(label, icon, "map-tooltip-chip", { kind: "building", key: buildingKey })]);
}

function mapTooltipStateTraitHtml(traits) {
  const chips = (traits || []).map((trait) => {
    const fileName = stateTraitIconFileName(trait);
    const label = entityText(trait) || trait.key;
    return `<span class="ct-chip is-interactive map-tooltip-trait-chip" data-concept-kind="stateTrait" data-concept-key="${escapeHtml(trait.key || "")}" data-concept-label="${escapeHtml(label)}"><img class="ct-chip-icon" src="assets/state-traits/${encodeURIComponent(fileName)}" alt="" onerror="this.remove()"><span>${escapeHtml(label)}</span></span>`;
  }).filter(Boolean);
  return chips.length ? `<div class="ct-chip-list map-tooltip-chip-list map-tooltip-trait-list">${chips.join("")}</div>` : "";
}

function compactResourceLabel(item, amount = "") {
  const label = entityText(item) || item?.key || "";
  if (!label) return "";
  return amount !== "" && amount !== null ? `${label} ${amount}` : label;
}

const miningResourceBuildingKeys = new Set([
  "building_coal_mine",
  "building_iron_mine",
  "building_copper_mine",
  "building_lead_mine",
  "building_sulfur_mine",
  "building_gold_mine",
  "building_gold_fields",
  "building_gold_field",
]);

if (typeof getSiteManifest === "function") {
  for (const res of getSiteManifest().extraResources || []) {
    if (res?.key && res.isMiningTooltip) miningResourceBuildingKeys.add(res.key);
  }
}

function mapTooltipResourceRows(stateRegion) {
  const groups = mapTooltipResourceGroups(stateRegion);
  return compactTooltipRows([
    [t("map.mining", "采矿"), tooltipHtml(mapTooltipResourceGroupHtml(groups.mining))],
    [t("map.otherResources", "其他资源"), tooltipHtml(mapTooltipResourceGroupHtml(groups.other))],
    [t("map.agriculture", "农业"), tooltipHtml(mapTooltipResourceGroupHtml(groups.agriculture))],
  ]);
}

function mapTooltipResourceGroups(stateRegion) {
  const capped = (stateRegion?.capped_resources || []).map((item) => ({ item, amount: item.amount, className: "resource-chip" }));
  const discoverable = (stateRegion?.discoverable_resources || []).map((item) => {
    const amount = discoverableResourceAmount(item);
    return { item, amount, className: "resource-chip discoverable-chip" };
  });
  const resources = [...capped, ...discoverable].filter((entry) => entry.item?.key);
  return {
    mining: resources.filter((entry) => miningResourceBuildingKeys.has(entry.item.key)),
    other: resources.filter((entry) => !miningResourceBuildingKeys.has(entry.item.key)),
    agriculture: (stateRegion?.arable_resources || []).map((item) => ({ item, amount: "", className: "resource-chip arable-chip" })),
  };
}

function mapTooltipResourceGroupHtml(entries) {
  const chips = (entries || []).map((entry) => buildingChip(entry.item, entry.amount, entry.className)).filter(Boolean);
  return chips.length ? `<span class="map-tooltip-resource-row">${chips.join("")}</span>` : "";
}

function tooltipHtml(html) {
  return { html };
}

function summarizeTextItems(items, limit) {
  const values = [...new Set((items || []).filter(Boolean))];
  if (!values.length) return "";
  const visible = values.slice(0, limit);
  const more = values.length > limit ? `等 ${values.length} 项` : "";
  return [...visible, more].filter(Boolean).join("、");
}

function tooltipField(label, value) {
  const htmlValue = value && typeof value === "object" && "html" in value;
  return `<dt>${escapeHtml(label)}</dt><dd>${htmlValue ? value.html : escapeHtml(value || "无")}</dd>`;
}
