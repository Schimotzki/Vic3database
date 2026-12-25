let stateStatisticsShareFeedbackTimer = 0;
let stateStatisticsExportFeedbackTimer = 0;
let stateStatisticsCountryChunkPromise = null;

function isStateStatisticsCountryChunkPending() {
  return (typeof siteViewAvailable !== "function" || siteViewAvailable("country"))
    && typeof isDataChunkPending === "function"
    && isDataChunkPending("country");
}

function ensureStateStatisticsCountryChunkLoaded() {
  if (!isStateStatisticsCountryChunkPending() || typeof ensureDataChunks !== "function") return;
  if (stateStatisticsCountryChunkPromise) return;
  stateStatisticsCountryChunkPromise = ensureDataChunks(["country"], { preserveState: true, silent: true })
    .catch(() => {})
    .finally(() => {
      stateStatisticsCountryChunkPromise = null;
      if (state.view === "region" && state.detailKind === "stateStatistics") {
        renderStateStatisticsCalculator();
        renderMapControls();
        if (mapRuntime?.ready) {
          ensureMapLayer();
          paintMapCanvas();
        }
      }
    });
}

function stateStatisticsResourceLabel(item) {
  const source = buildingByKey.get(item?.key) || item;
  return entityText(source, "name", item?.key || "") || item?.key || "";
}

function stateStatisticsResourceIconHtml(item) {
  const label = stateStatisticsResourceLabel(item);
  const icon = buildingIconHtml(item?.key);
  return icon
    ? icon.replace('<img class="resource-icon"', `<img class="resource-icon state-statistics-resource-icon" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"`)
    : `<span class="state-statistics-resource-fallback" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">?</span>`;
}

function stateStatisticsDiscoverableAmount(item) {
  // Same rule as the region list (discoverableResourceAmount): discovered + undiscovered.
  // Mods keep their reserves in discovered_amount, so undiscovered alone under-counts.
  return stateStatisticsResourceAmount(item, "discovered_amount") + stateStatisticsResourceAmount(item, "undiscovered_amount");
}

function stateStatisticsResourceNameHtml(item) {
  return `<span class="state-statistics-resource-name">${escapeHtml(stateStatisticsResourceLabel(item))}</span>`;
}

function stateStatisticsResourceGroupKey(item) {
  const key = item?.key || "";
  if (typeof getSiteManifest === "function") {
    const extra = (getSiteManifest().extraResources || []).find((entry) => entry?.key === key);
    if (extra?.statGroup) return extra.statGroup;
  }
  if (["building_coal_mine", "building_iron_mine", "building_copper_mine", "building_lead_mine", "building_sulfur_mine", "building_gold_mine", "building_gold_field"].includes(key)) return "mining";
  if (["building_logging_camp", "building_rubber_plantation"].includes(key)) return "forest";
  if (["building_fishing_wharf", "building_whaling_station"].includes(key)) return "fishing";
  if (key === "building_oil_rig") return "oil";
  if (["building_wheat_farm", "building_rye_farm", "building_rice_farm", "building_maize_farm", "building_millet_farm"].includes(key)) return "staples";
  if (["building_livestock_ranch", "building_vineyard"].includes(key)) return "ranching";
  if (["building_coffee_plantation", "building_tea_plantation", "building_tobacco_plantation", "building_opium_plantation", "building_banana_plantation", "building_sugar_plantation", "building_silk_plantation", "building_cotton_plantation", "building_dye_plantation"].includes(key)) return "plantations";
  return "plantations";
}

function stateStatisticsResourceAmount(item, field = "amount") {
  const value = Number(item?.[field]);
  return Number.isFinite(value) ? value : 0;
}

function summarizeStateRegions(stateRegionRows, selectedCountryTag = "") {
  const options = arguments[2] || {};
  const includeSplitResources = Boolean(options?.includeSplitResources);
  const summary = {
    stateCount: 0,
    population: 0,
    arableLand: 0,
    cappedResources: new Map(),
    discoverableResources: new Map(),
    arableResources: new Map(),
    startingOwners: new Map(),
    countryPopulation: new Map(),
    splitStateCount: 0,
    splitResourceExcluded: false,
    splitRegions: [],
    regionRows: [],
    totalResourceSlots: 0,
  };
  for (const stateRegion of stateRegionRows || []) {
    if (!stateRegion?.key || isSeaStateRegion(stateRegion)) continue;
    summary.stateCount += 1;
    const ownerPopulation = new Map((stateRegion.starting_population_by_owner || []).map((item) => [item.tag, Number(item.population) || 0]));
    const ownerTags = new Set([
      ...ownerPopulation.keys(),
      ...(stateRegion.starting_owners || []).map((owner) => owner?.tag).filter(Boolean),
    ]);
    const isSplit = ownerTags.size > 1;
    const regionPop = selectedCountryTag ? (ownerPopulation.get(selectedCountryTag) || 0) : (Number(stateRegion.starting_population) || 0);
    summary.population += regionPop;
    if (isSplit) {
      summary.splitStateCount += 1;
      if (!includeSplitResources) summary.splitResourceExcluded = true;
      summary.splitRegions.push({ key: stateRegion.key, owners: [...ownerTags].map((tag) => ({ tag, population: ownerPopulation.get(tag) || 0 })) });
    }
    for (const [tag, population] of ownerPopulation) summary.countryPopulation.set(tag, (summary.countryPopulation.get(tag) || 0) + population);
    const excludeSplitResources = Boolean(selectedCountryTag && isSplit && !includeSplitResources);
    const arable = excludeSplitResources ? 0 : (Number(stateRegion.arable_land) || 0);
    if (!excludeSplitResources) summary.arableLand += arable;
    summary.regionRows.push({
      key: stateRegion.key,
      population: regionPop,
      arableLand: arable,
      isSplit,
    });
    for (const item of stateRegion.capped_resources || []) {
      if (!item?.key || excludeSplitResources) continue;
      const amt = stateStatisticsResourceAmount(item);
      const current = summary.cappedResources.get(item.key) || { ...item, amount: 0, regions: [], byRegion: [] };
      current.amount += amt;
      current.regions.push(stateRegion.key);
      if (amt > 0) {
        current.byRegion.push({ key: stateRegion.key, amount: amt });
        summary.totalResourceSlots += amt;
      }
      summary.cappedResources.set(item.key, current);
    }
    for (const item of stateRegion.discoverable_resources || []) {
      if (!item?.key || excludeSplitResources) continue;
      const discovered = stateStatisticsResourceAmount(item, "discovered_amount");
      const undiscovered = stateStatisticsResourceAmount(item, "undiscovered_amount");
      const deposit = stateStatisticsDiscoverableAmount(item);
      const current = summary.discoverableResources.get(item.key) || { ...item, discovered_amount: 0, undiscovered_amount: 0, deposit_amount: 0, regions: [], byRegion: [] };
      current.discovered_amount += discovered;
      current.undiscovered_amount += undiscovered;
      current.deposit_amount += deposit;
      current.regions.push(stateRegion.key);
      if (deposit > 0) {
        current.byRegion.push({ key: stateRegion.key, amount: deposit, discovered, undiscovered });
        summary.totalResourceSlots += deposit;
      }
      summary.discoverableResources.set(item.key, current);
    }
    for (const item of stateRegion.arable_resources || []) {
      if (!item?.key || excludeSplitResources) continue;
      const regionArable = Number(stateRegion.arable_land) || 0;
      const current = summary.arableResources.get(item.key) || { ...item, arableLand: 0, regions: [], byRegion: [] };
      current.arableLand += regionArable;
      current.regions.push(stateRegion.key);
      if (regionArable > 0) current.byRegion.push({ key: stateRegion.key, amount: regionArable });
      summary.arableResources.set(item.key, current);
    }
    for (const owner of stateRegion.starting_owners || []) {
      if (!owner?.tag) continue;
      const ownerSummary = summary.startingOwners.get(owner.tag) || {
        tag: owner.tag,
        population: 0,
        arableLand: 0,
        regions: [],
        cappedResources: new Map(),
        discoverableResources: new Map(),
      };
      ownerSummary.population += ownerPopulation.get(owner.tag) || 0;
      ownerSummary.arableLand += isSplit ? 0 : Number(stateRegion.arable_land) || 0;
      ownerSummary.regions.push(stateRegion.key);
      for (const item of stateRegion.capped_resources || []) {
        if (!item?.key) continue;
        const resource = ownerSummary.cappedResources.get(item.key) || { ...item, amount: 0 };
        resource.amount += stateStatisticsResourceAmount(item);
        ownerSummary.cappedResources.set(item.key, resource);
      }
      for (const item of stateRegion.discoverable_resources || []) {
        if (!item?.key) continue;
        // 与全局汇总同口径：discovered_amount 也要从 0 起累加，否则会残留首个州的原始值。
        const resource = ownerSummary.discoverableResources.get(item.key) || { ...item, discovered_amount: 0, undiscovered_amount: 0, deposit_amount: 0 };
        resource.discovered_amount += stateStatisticsResourceAmount(item, "discovered_amount");
        resource.undiscovered_amount += stateStatisticsResourceAmount(item, "undiscovered_amount");
        resource.deposit_amount += stateStatisticsDiscoverableAmount(item);
        ownerSummary.discoverableResources.set(item.key, resource);
      }
      summary.startingOwners.set(owner.tag, ownerSummary);
    }
  }
  return summary;
}

function stateStatisticsCalculatorSearchText(stateRegion) {
  const label = entityText(stateRegion) || stateRegion.key;
  const pinyin = window.pinyinPro?.pinyin
    ? window.pinyinPro.pinyin(label, { toneType: "none", type: "array" }).join("")
    : "";
  return `${label} ${stateRegion.key} ${pinyin}`.toLocaleLowerCase();
}

function stateStatisticsCountrySearchText(country) {
  const label = [entityText(country, "name", country?.tag || ""), countryStartName(country, country?.tag || "")].filter((name, index, list) => name && list.indexOf(name) === index).join(" ") || country?.tag || "";
  const pinyin = window.pinyinPro?.pinyin
    ? window.pinyinPro.pinyin(label, { toneType: "none", type: "array" }).join("")
    : "";
  return `${label} ${country?.tag || ""} ${pinyin}`.toLocaleLowerCase();
}

function stateStatisticsCalculatorInitializeFromCountry(tag) {
  const country = byTag.get(tag);
  if (!country) return;
  state.stateStatisticsCalculatorSelected = new Set((country.startingStates || []).filter((key) => !isSeaStateRegion(byStateRegion.get(key))));
  state.stateStatisticsCalculatorCountryTag = tag;
  state.stateStatisticsCalculatorApplied = new Set();
  state.stateStatisticsCalculatorDirty = true;
  state.stateStatisticsCalculatorSearch = "";
  state.stateStatisticsCalculatorCountrySearch = "";
  state.stateStatisticsCalculatorHighlightResource = "";
}

function stateStatisticsCalculatorApplyBatchKeys(keys, mode = "add", countryTag = "") {
  const validKeys = (keys || []).filter((key) => {
    const sr = byStateRegion.get(key);
    return Boolean(sr && !isSeaStateRegion(sr));
  });
  if (mode === "replace") {
    state.stateStatisticsCalculatorSelected = new Set(validKeys);
    state.stateStatisticsCalculatorCountryTag = countryTag || "";
    state.stateStatisticsCalculatorApplied = new Set();
    state.stateStatisticsCalculatorHighlightResource = "";
  } else if (mode === "remove") {
    for (const key of validKeys) state.stateStatisticsCalculatorSelected.delete(key);
  } else {
    for (const key of validKeys) state.stateStatisticsCalculatorSelected.add(key);
  }
  state.stateStatisticsCalculatorDirty = true;
  renderStateStatisticsCalculator();
  renderMapControls();
  if (mapRuntime.ready) {
    ensureMapLayer();
    paintMapCanvas();
  }
}

function stateStatisticsCalculatorClearCountryPerspective() {
  state.stateStatisticsCalculatorCountryTag = "";
  state.stateStatisticsCalculatorIncludeSplitResources = false;
  state.stateStatisticsCalculatorDirty = true;
  renderStateStatisticsCalculator();
  renderMapControls();
  if (mapRuntime.ready) {
    ensureMapLayer();
    paintMapCanvas();
  }
}

function stateStatisticsCalculatorToggle(key) {
  if (!key || !byStateRegion.has(key)) return;
  if (state.stateStatisticsCalculatorSelected.has(key)) state.stateStatisticsCalculatorSelected.delete(key);
  else state.stateStatisticsCalculatorSelected.add(key);
  state.stateStatisticsCalculatorDirty = true;
  renderStateStatisticsCalculator();
  renderMapControls();
  if (mapRuntime.ready) {
    ensureMapLayer();
    paintMapCanvas();
  }
}

function stateStatisticsCalculatorStart() {
  state.stateStatisticsCalculatorApplied = new Set(state.stateStatisticsCalculatorSelected);
  state.stateStatisticsCalculatorDirty = false;
  if (state.stateStatisticsCalculatorHighlightResource) {
    const summary = summarizeStateRegions(
      [...state.stateStatisticsCalculatorApplied].map((k) => byStateRegion.get(k)).filter(Boolean),
      state.stateStatisticsCalculatorCountryTag || "",
      { includeSplitResources: state.stateStatisticsCalculatorIncludeSplitResources },
    );
    const hl = state.stateStatisticsCalculatorHighlightResource;
    if (!summary.cappedResources.has(hl) && !summary.discoverableResources.has(hl) && !summary.arableResources.has(hl)) {
      state.stateStatisticsCalculatorHighlightResource = "";
    }
  }
  renderStateStatisticsCalculator();
  renderMapControls();
  if (mapRuntime.ready) {
    ensureMapLayer();
    paintMapCanvas();
  }
}

function stateStatisticsCalculatorClear(event) {
  event?.preventDefault();
  event?.stopPropagation();
  clearStateStatisticsCalculatorState();
  renderStateStatisticsCalculator();
  renderMapControls();
  if (mapRuntime.ready) {
    ensureMapLayer();
    paintMapCanvas();
  }
}

function clearStateStatisticsCalculatorState() {
  state.stateStatisticsCalculatorSelected.clear();
  state.stateStatisticsCalculatorApplied.clear();
  state.stateStatisticsCalculatorSearch = "";
  state.stateStatisticsCalculatorCountryTag = "";
  state.stateStatisticsCalculatorCountrySearch = "";
  state.stateStatisticsCalculatorBatchSearch = "";
  state.stateStatisticsCalculatorDirty = false;
  state.stateStatisticsCalculatorIncludeSplitResources = false;
  state.stateStatisticsCalculatorHighlightResource = "";
  state.stateStatisticsCalculatorExpandedResources = new Set();
  state.stateStatisticsCalculatorSelectedExpanded = false;
}

function stateStatisticsRoutePath() {
  const params = new URLSearchParams();
  if (state.stateStatisticsCalculatorCountryTag) {
    params.set("country", state.stateStatisticsCalculatorCountryTag);
  }
  const active = state.stateStatisticsCalculatorApplied?.size
    ? [...state.stateStatisticsCalculatorApplied]
    : [...(state.stateStatisticsCalculatorSelected || [])];
  if (active.length && !state.stateStatisticsCalculatorCountryTag) {
    params.set("states", active.join(","));
  } else if (active.length && state.stateStatisticsCalculatorCountryTag) {
    const countryStates = new Set((byTag.get(state.stateStatisticsCalculatorCountryTag)?.startingStates || []).filter((k) => !isSeaStateRegion(byStateRegion.get(k))));
    const sameAsCountry = countryStates.size === active.length && active.every((k) => countryStates.has(k));
    if (!sameAsCountry) params.set("states", active.join(","));
  }
  if (state.stateStatisticsCalculatorIncludeSplitResources) {
    params.set("split", "1");
  }
  const qs = params.toString();
  return qs ? `/region/statistics?${qs}` : "/region/statistics";
}

function applyStateStatisticsQuery(query) {
  if (!query) return false;
  clearStateStatisticsCalculatorState();
  const countryTag = String(query.get("country") || "").trim().toUpperCase();
  if (countryTag && typeof byTag !== "undefined" && byTag.has(countryTag)) {
    state.stateStatisticsCalculatorCountryTag = countryTag;
  }
  if (query.get("split") === "1") {
    state.stateStatisticsCalculatorIncludeSplitResources = true;
  }
  if (query.has("states")) {
    const keys = (query.get("states") || "").split(",").map((s) => s.trim()).filter((k) => {
      const sr = byStateRegion.get(k);
      return Boolean(sr && !isSeaStateRegion(sr));
    });
    state.stateStatisticsCalculatorSelected = new Set(keys);
    state.stateStatisticsCalculatorApplied = new Set(keys);
    state.stateStatisticsCalculatorDirty = false;
  } else if (state.stateStatisticsCalculatorCountryTag) {
    stateStatisticsCalculatorInitializeFromCountry(state.stateStatisticsCalculatorCountryTag);
  }
  return true;
}

function stateStatisticsCalculatorRows() {
  const query = String(state.stateStatisticsCalculatorSearch || "").trim().toLocaleLowerCase();
  return landStateRegions
    .filter((row) => !query || stateStatisticsCalculatorSearchText(row).includes(query))
    .sort(sortStateRegions);
}

function stateStatisticsResourceRows(map, amountField, label) {
  return [...map.values()]
    .sort((left, right) => localizedCompare(stateStatisticsResourceLabel(left), stateStatisticsResourceLabel(right)))
    .map((item) => `<div class="state-statistics-resource-row"><span>${stateStatisticsResourceIconHtml(item)}${stateStatisticsResourceNameHtml(item)}</span><strong>${stateStatisticsResourceAmountLabel(item, item[amountField])}</strong></div>`)
    .join("") || `<span class="empty">${escapeHtml(t("ui.none", "无"))}</span>`;
}

function stateStatisticsRegionUnitLabel(count) {
  return Number(count) === 1
    ? t("board.stateStatistics.regionUnitSingle", "地块")
    : t("board.stateStatistics.regionUnit", "地块");
}

function stateStatisticsResourceAmountLabel(item, amount) {
  if (item?.kind !== "arable") return localizedNumber(amount);
  const count = item.regions?.length || 0;
  const key = count === 1 ? "board.stateStatistics.arableAmountSingle" : "board.stateStatistics.arableAmount";
  return escapeHtml(t(key, { amount: localizedNumber(amount), count: localizedNumber(count) }));
}

function stateStatisticsGroupedResourceRows(cappedResources, discoverableResources, arableResources) {
  const groups = new Map();
  const add = (item, amount, regions = [], kind = "resource") => {
    const group = stateStatisticsResourceGroupKey(item);
    const key = item.key;
    const rows = groups.get(group) || new Map();
    const current = rows.get(key) || { ...item, amount: 0, regions: [], byRegion: [], kind };
    current.amount += Number(amount) || 0;
    current.regions.push(...regions);
    if (Array.isArray(item.byRegion)) {
      current.byRegion = [...(current.byRegion || []), ...item.byRegion];
    }
    current.kind = kind;
    rows.set(key, current);
    groups.set(group, rows);
  };
  for (const item of cappedResources.values()) add(item, item.amount, item.regions);
  for (const item of discoverableResources.values()) add(item, item.deposit_amount, item.regions, "discoverable");
  for (const item of arableResources.values()) add(item, item.arableLand, item.regions, "arable");
  return [...groups.entries()].sort(([left], [right]) => ["mining", "forest", "fishing", "oil", "staples", "ranching", "plantations"].indexOf(left) - ["mining", "forest", "fishing", "oil", "staples", "ranching", "plantations"].indexOf(right)).map(([, rows]) => [...rows.values()].sort((left, right) => localizedCompare(stateStatisticsResourceLabel(left), stateStatisticsResourceLabel(right))));
}

function stateStatisticsGroupDisplayName(groupKey) {
  const labels = {
    mining: t("board.stateStatistics.group.mining", "矿产开采"),
    forest: t("board.stateStatistics.group.forest", "林业与橡胶"),
    fishing: t("board.stateStatistics.group.fishing", "渔业与捕鲸"),
    oil: t("board.stateStatistics.group.oil", "石油"),
    staples: t("board.stateStatistics.group.staples", "主粮农业"),
    ranching: t("board.stateStatistics.group.ranching", "畜牧与葡萄园"),
    plantations: t("board.stateStatistics.group.plantations", "经济作物种植园"),
  };
  return labels[groupKey] || groupKey;
}

function stateStatisticsRegionNames(keys) {
  return keys.map((key) => entityText(byStateRegion.get(key) || { key }) || key).join(t("ui.listSeparator", "、"));
}

function stateStatisticsGlobalTotals() {
  let population = 0;
  let arableLand = 0;
  for (const sr of landStateRegions || []) {
    population += Number(sr.starting_population) || 0;
    arableLand += Number(sr.arable_land) || 0;
  }
  return { population, arableLand, stateCount: (landStateRegions || []).length };
}

function stateStatisticsCopyShareLink(root) {
  const path = stateStatisticsRoutePath();
  const base = window.location.href.split("#")[0];
  navigator.clipboard?.writeText(`${base}#${path}`).catch(() => {});
  const toast = root?.querySelector("[data-state-statistics-toast]");
  if (toast) {
    toast.textContent = t("ui.copied", "已复制");
    toast.hidden = false;
    clearTimeout(stateStatisticsShareFeedbackTimer);
    stateStatisticsShareFeedbackTimer = setTimeout(() => { toast.hidden = true; }, 2000);
  }
}

function stateStatisticsCopySummaryText(root, summary, countryPopulation) {
  const applied = [...state.stateStatisticsCalculatorApplied].map((k) => byStateRegion.get(k)).filter(Boolean);
  const selectedCountry = state.stateStatisticsCalculatorCountryTag ? byTag.get(state.stateStatisticsCalculatorCountryTag) : null;
  const header = selectedCountry
    ? `${countryStartName(selectedCountry, selectedCountry.tag)} (${selectedCountry.tag})`
    : t("board.stateStatistics.title", "地域资源与人口统计");
  const lines = [
    `### ${header}`,
    `- ${t("board.stateStatistics.selected", "已选地域")}: ${applied.length}`,
    `- ${t("board.stateStatistics.population", "开局人口")}: ${localizedNumber(countryPopulation)}`,
    `- ${t("board.stateStatistics.arableLand", "可耕土地")}: ${localizedNumber(summary.arableLand)}`,
  ];
  const groups = stateStatisticsGroupedResourceRows(summary.cappedResources, summary.discoverableResources, summary.arableResources);
  for (const groupRows of groups) {
    for (const item of groupRows) {
      const label = stateStatisticsResourceLabel(item);
      const val = item.kind === "arable"
        ? `${localizedNumber(item.amount)} (${item.regions?.length || 0})`
        : localizedNumber(item.amount);
      lines.push(`- ${label}: ${val}`);
    }
  }
  navigator.clipboard?.writeText(lines.join("\n")).catch(() => {});
  const toast = root?.querySelector("[data-state-statistics-export-toast]");
  if (toast) {
    toast.hidden = false;
    clearTimeout(stateStatisticsExportFeedbackTimer);
    stateStatisticsExportFeedbackTimer = setTimeout(() => { toast.hidden = true; }, 2000);
  }
}

const stateStatisticsSectionOpen = { selection: true, search: false, batch: false, regions: false, owners: false };

function renderStateStatisticsBatchSectionHtml() {
  const countryViewEnabled = typeof siteViewAvailable !== "function" || siteViewAvailable("country");
  const countryLoading = countryViewEnabled && isStateStatisticsCountryChunkPending();
  const hasCountries = countryViewEnabled
    && typeof countries !== "undefined"
    && countries.some((country) => (country?.startingStates || []).length > 0);
  const showCountryTab = hasCountries || countryLoading;
  if (countryLoading) ensureStateStatisticsCountryChunkLoaded();
  let activeTab = state.stateStatisticsCalculatorBatchTab || (showCountryTab ? "country" : "strategic");
  if (!showCountryTab && activeTab === "country") activeTab = "strategic";
  const selectedCountry = state.stateStatisticsCalculatorCountryTag ? byTag.get(state.stateStatisticsCalculatorCountryTag) : null;
  const query = String(state.stateStatisticsCalculatorBatchSearch || "").trim().toLocaleLowerCase();
  let tabBody = "";
  if (activeTab === "country" && showCountryTab) {
    if (countryLoading && !hasCountries) {
      tabBody = `<span class="empty">${escapeHtml(t("ui.loadingPill", "正在加载资料"))}</span>`;
    } else {
      const countryQuery = String(state.stateStatisticsCalculatorCountrySearch || "").trim().toLocaleLowerCase();
      const matches = countryQuery
        ? countries
          .filter((country) => country?.tag && (country.startingStates || []).length > 0 && stateStatisticsCountrySearchText(country).includes(countryQuery))
          .sort((a, b) => {
            const as = a.existsAtStart === "是" || a.existsAtStart === true ? 0 : 1;
            const bs = b.existsAtStart === "是" || b.existsAtStart === true ? 0 : 1;
            if (as !== bs) return as - bs;
            return localizedCompare(entityText(a, "name", a.tag), entityText(b, "name", b.tag));
          })
          .slice(0, 8)
        : [];
      const candidatesHtml = matches.map((country) => {
        const landCount = (country.startingStates || []).filter((k) => !isSeaStateRegion(byStateRegion.get(k))).length;
        return `<div class="mt-batch-item">
          <div class="mt-batch-item-info">
            <span class="mt-batch-item-name"><span class="mt-tag-mono">${escapeHtml(country.tag)}</span> ${escapeHtml(countryStartName(country, country.tag))}</span>
            <span class="mt-batch-item-meta">${escapeHtml(t("board.stateStatistics.ownerRegionCount", { count: localizedNumber(landCount) }))}</span>
          </div>
          <div class="mt-batch-item-actions">
            <button type="button" class="mt-inline-btn" data-state-statistics-country-load="${escapeHtml(country.tag)}">${escapeHtml(t("board.stateStatistics.replaceLoad", "载入"))}</button>
            <button type="button" class="mt-inline-btn" data-state-statistics-country-append="${escapeHtml(country.tag)}">+ ${escapeHtml(t("board.stateStatistics.append", "追加"))}</button>
          </div>
        </div>`;
      }).join("");
      tabBody = `
        ${selectedCountry ? `<div class="mt-country-selected">
          <button type="button" class="mt-pill-btn mt-pill-country" data-state-statistics-clear-country title="${escapeHtml(t("board.stateStatistics.clearCountryHint", "点击退出国家视角"))}" aria-label="${escapeHtml(countryStartName(selectedCountry, selectedCountry.tag))}">
            <span class="mt-tag-mono">${escapeHtml(selectedCountry.tag)}</span>
            <span>${escapeHtml(countryStartName(selectedCountry, selectedCountry.tag))}</span>
            <span aria-hidden="true">×</span>
          </button>
          <button type="button" class="mt-switch-pill" data-state-statistics-toggle-split aria-pressed="${String(Boolean(state.stateStatisticsCalculatorIncludeSplitResources))}">
            <span class="mt-switch-indicator" aria-hidden="true"></span>
            <span>${escapeHtml(t("board.stateStatistics.includeSplitResources", "国家视角并入分属地域完整资源"))}</span>
          </button>
        </div>` : ""}
        <input class="mt-search-input" type="search" data-state-statistics-country-search value="${escapeHtml(state.stateStatisticsCalculatorCountrySearch)}" placeholder="${escapeHtml(t("board.stateStatistics.countrySearchPlaceholder", "搜索开局国家名或 TAG"))}" autocomplete="off">
        ${candidatesHtml ? `<div class="mt-batch-list">${candidatesHtml}</div>` : (countryQuery ? `<span class="empty">${escapeHtml(t("board.country.empty", "没有匹配结果。"))}</span>` : "")}
      `;
    }
  } else if (activeTab === "strategic") {
    const items = (typeof landStrategicRegions !== "undefined" ? landStrategicRegions : [])
      .filter((sr) => {
        if (!query) return true;
        const name = typeof strategicRegionName === "function" ? strategicRegionName(sr) : (entityText(sr) || sr.key);
        return `${name} ${sr.key}`.toLocaleLowerCase().includes(query);
      })
      .sort((a, b) => localizedCompare(typeof strategicRegionName === "function" ? strategicRegionName(a) : a.key, typeof strategicRegionName === "function" ? strategicRegionName(b) : b.key));
    const listHtml = items.map((sr) => {
      const landKeys = (sr.states || []).map((s) => s?.key || s).filter((k) => !isSeaStateRegion(byStateRegion.get(k)));
      const picked = landKeys.filter((k) => state.stateStatisticsCalculatorSelected.has(k)).length;
      const allPicked = landKeys.length > 0 && picked === landKeys.length;
      const name = typeof strategicRegionName === "function" ? strategicRegionName(sr) : (entityText(sr) || sr.key);
      return `<div class="mt-batch-item">
        <div class="mt-batch-item-info">
          <span class="mt-batch-item-name">${escapeHtml(name)}</span>
          <span class="mt-batch-item-meta">${escapeHtml(`${localizedNumber(picked)} / ${localizedNumber(landKeys.length)}`)}</span>
        </div>
        <div class="mt-batch-item-actions">
          <button type="button" class="mt-inline-btn${allPicked ? " is-active" : ""}" data-state-statistics-batch-strategic="${escapeHtml(sr.key)}" data-mode="${allPicked ? "remove" : "add"}">${escapeHtml(allPicked ? t("board.stateStatistics.remove", "移除") : t("board.stateStatistics.selectAll", "全选"))}</button>
        </div>
      </div>`;
    }).join("");
    tabBody = `
      <input class="mt-search-input" type="search" data-state-statistics-batch-search value="${escapeHtml(state.stateStatisticsCalculatorBatchSearch)}" placeholder="${escapeHtml(t("board.stateStatistics.batchSearchPlaceholder", "过滤区域名称"))}" autocomplete="off">
      <div class="mt-batch-list">${listHtml || `<span class="empty">${escapeHtml(t("ui.none", "无"))}</span>`}</div>
    `;
  } else {
    const items = (typeof landGeographicRegions !== "undefined" ? landGeographicRegions : [])
      .filter((gr) => {
        if (!query) return true;
        const name = entityText(gr) || gr.key;
        return `${name} ${gr.key}`.toLocaleLowerCase().includes(query);
      })
      .sort((a, b) => localizedCompare(entityText(a) || a.key, entityText(b) || b.key));
    const listHtml = items.map((gr) => {
      const landKeys = (typeof geographicRegionStateRegions === "function" ? geographicRegionStateRegions(gr) : [])
        .map((s) => s?.key)
        .filter((k) => k && !isSeaStateRegion(byStateRegion.get(k)));
      const picked = landKeys.filter((k) => state.stateStatisticsCalculatorSelected.has(k)).length;
      const allPicked = landKeys.length > 0 && picked === landKeys.length;
      return `<div class="mt-batch-item">
        <div class="mt-batch-item-info">
          <span class="mt-batch-item-name">${escapeHtml(entityText(gr) || gr.key)}</span>
          <span class="mt-batch-item-meta">${escapeHtml(`${localizedNumber(picked)} / ${localizedNumber(landKeys.length)}`)}</span>
        </div>
        <div class="mt-batch-item-actions">
          <button type="button" class="mt-inline-btn${allPicked ? " is-active" : ""}" data-state-statistics-batch-geographic="${escapeHtml(gr.key)}" data-mode="${allPicked ? "remove" : "add"}">${escapeHtml(allPicked ? t("board.stateStatistics.remove", "移除") : t("board.stateStatistics.selectAll", "全选"))}</button>
        </div>
      </div>`;
    }).join("");
    tabBody = `
      <input class="mt-search-input" type="search" data-state-statistics-batch-search value="${escapeHtml(state.stateStatisticsCalculatorBatchSearch)}" placeholder="${escapeHtml(t("board.stateStatistics.batchSearchPlaceholder", "过滤区域名称"))}" autocomplete="off">
      <div class="mt-batch-list">${listHtml || `<span class="empty">${escapeHtml(t("ui.none", "无"))}</span>`}</div>
    `;
  }
  const tabsHtml = `
    <div class="v3-segmented-track mt-batch-tabs${showCountryTab ? "" : " is-two-col"}" role="tablist">
      ${showCountryTab ? `<button type="button" class="v3-segmented-btn${activeTab === "country" ? " is-active" : ""}" data-state-statistics-batch-tab="country" aria-selected="${String(activeTab === "country")}"><span class="mt-tab-label">${escapeHtml(t("board.stateStatistics.tabCountry", "国家"))}</span></button>` : ""}
      <button type="button" class="v3-segmented-btn${activeTab === "strategic" ? " is-active" : ""}" data-state-statistics-batch-tab="strategic" aria-selected="${String(activeTab === "strategic")}"><span class="mt-tab-label">${escapeHtml(t("board.stateStatistics.tabStrategic", "战略区域"))}</span></button>
      <button type="button" class="v3-segmented-btn${activeTab === "geographic" ? " is-active" : ""}" data-state-statistics-batch-tab="geographic" aria-selected="${String(activeTab === "geographic")}"><span class="mt-tab-label">${escapeHtml(t("board.stateStatistics.tabGeographic", "地理区域"))}</span></button>
    </div>`;
  const batchTitle = showCountryTab
    ? t("board.stateStatistics.batchSelectTitle", "按国家 / 区域批量选择")
    : t("board.stateStatistics.batchSelectRegionTitle", "按区域批量选择");
  return `<details class="mt-details" data-state-statistics-batch-section${stateStatisticsSectionOpen.batch || selectedCountry ? " open" : ""}>
    <summary>
      <span class="mt-summary-left">
        <img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true">
        <h3>${escapeHtml(batchTitle)}</h3>
      </span>
      ${selectedCountry ? `<span class="mt-badge">${escapeHtml(selectedCountry.tag)}</span>` : ""}
    </summary>
    <div class="mt-details-body">
      ${tabsHtml}
      ${tabBody}
    </div>
  </details>`;
}

function renderStateStatisticsCalculator() {
  if (isStateStatisticsCountryChunkPending()) ensureStateStatisticsCountryChunkLoaded();
  const selected = [...state.stateStatisticsCalculatorSelected]
    .map((key) => byStateRegion.get(key))
    .filter(Boolean)
    .sort(sortStateRegions);
  const applied = [...state.stateStatisticsCalculatorApplied]
    .map((key) => byStateRegion.get(key))
    .filter(Boolean)
    .sort(sortStateRegions);
  const rows = stateStatisticsCalculatorRows();
  const selectedCountryTag = state.stateStatisticsCalculatorCountryTag || "";
  const summary = summarizeStateRegions(applied, selectedCountryTag, {
    includeSplitResources: state.stateStatisticsCalculatorIncludeSplitResources,
  });
  const countryPopulation = selectedCountryTag ? summary.countryPopulation.get(selectedCountryTag) || 0 : summary.population;
  const globalTotals = stateStatisticsGlobalTotals();
  const popShare = globalTotals.population > 0 ? (countryPopulation / globalTotals.population) * 100 : 0;
  const arableShare = globalTotals.arableLand > 0 ? (summary.arableLand / globalTotals.arableLand) * 100 : 0;

  const selectedLimit = 18;
  const showAllSelected = Boolean(state.stateStatisticsCalculatorSelectedExpanded);
  const visibleSelected = showAllSelected ? selected : selected.slice(0, selectedLimit);
  const selectedHtml = selected.length
    ? visibleSelected.map((row) => `<button type="button" class="state-statistics-selected-tag" data-state-statistics-selected="${escapeHtml(row.key)}" title="${escapeHtml(t("board.stateStatistics.removeSelectedHint", "点击移除"))}" aria-label="${escapeHtml(`${t("board.stateStatistics.remove", "移除")} ${entityText(row) || row.key}`)}">${escapeHtml(entityText(row) || row.key)} ×</button>`).join("")
      + (selected.length > selectedLimit
        ? `<button type="button" class="mt-inline-btn" data-state-statistics-toggle-selected-all>${escapeHtml(showAllSelected ? t("board.stateStatistics.collapseSelected", "收起") : t("board.stateStatistics.expandSelected", { count: localizedNumber(selected.length - selectedLimit) }))}</button>`
        : "")
    : `<span class="empty">${escapeHtml(t("board.stateStatistics.empty", "请选择地域"))}</span>`;

  const rowHtml = rows.slice(0, 220).map((row) => `<button type="button" class="state-statistics-region-row" data-state-statistics-region="${escapeHtml(row.key)}" aria-pressed="${String(state.stateStatisticsCalculatorSelected.has(row.key))}"><span>${escapeHtml(entityText(row) || row.key)}</span><small>${escapeHtml(row.key)}</small></button>`).join("");

  const highlightKey = state.stateStatisticsCalculatorHighlightResource || "";
  const expandedSet = state.stateStatisticsCalculatorExpandedResources || new Set();
  const resourceGroups = stateStatisticsGroupedResourceRows(summary.cappedResources, summary.discoverableResources, summary.arableResources);
  const resourceRows = resourceGroups.map((groupRows) => {
    const groupKey = stateStatisticsResourceGroupKey(groupRows[0]);
    const rowsHtml = groupRows.map((item) => {
      const isExpanded = expandedSet.has(item.key);
      const isHighlighted = highlightKey === item.key;
      const byRegion = [...(item.byRegion || [])].sort((a, b) => b.amount - a.amount);
      const totalAmt = item.amount || 1;
      const subText = item.kind === "discoverable" && (item.discovered_amount > 0 || item.undiscovered_amount > 0)
        ? t("board.stateStatistics.discoverableBreakdown", {
            discovered: localizedNumber(item.discovered_amount || 0),
            undiscovered: localizedNumber(item.undiscovered_amount || 0),
          })
        : "";
      const breakdownHtml = isExpanded && byRegion.length
        ? `<div class="mt-resource-breakdown">
            ${byRegion.slice(0, 12).map((entry) => {
              const sr = byStateRegion.get(entry.key) || { key: entry.key };
              const pct = Math.min(100, (entry.amount / totalAmt) * 100);
              return `<div class="mt-state-mini-row">
                <a href="#/state-region/${encodeURIComponent(entry.key)}">${escapeHtml(entityText(sr) || entry.key)}</a>
                <span class="mt-state-mini-meta">${escapeHtml(localizedNumber(entry.amount))} (${escapeHtml(`${pct.toFixed(1)}%`)})</span>
              </div>`;
            }).join("")}
          </div>`
        : "";
      return `<div class="mt-resource-item">
        <div class="state-statistics-resource-row">
          <span class="mt-resource-row-main">
            <button type="button" class="mt-resource-toggle-btn" data-state-statistics-toggle-resource="${escapeHtml(item.key)}" aria-expanded="${String(isExpanded)}">
              ${stateStatisticsResourceIconHtml(item)}${stateStatisticsResourceNameHtml(item)}
            </button>
          </span>
          <span class="mt-resource-row-actions">
            <span class="mt-resource-value">
              <strong>${stateStatisticsResourceAmountLabel(item, item.amount)}</strong>
              ${subText ? `<small class="mt-resource-sub">${escapeHtml(subText)}</small>` : ""}
            </span>
            <button type="button" class="mt-resource-map-btn${isHighlighted ? " is-active" : ""}" data-state-statistics-highlight-resource="${escapeHtml(item.key)}" aria-pressed="${String(isHighlighted)}" aria-label="${escapeHtml(t("board.stateStatistics.highlightMap", "在地图高亮"))}" title="${escapeHtml(t("board.stateStatistics.highlightMap", "在地图高亮"))}"><img class="lucide-icon" src="assets/lucide/icons/map-pin.svg" alt="" aria-hidden="true"></button>
          </span>
        </div>
        ${breakdownHtml}
      </div>`;
    }).join("");
    return `<div class="state-statistics-resource-group"><div class="mt-resource-group-label">${escapeHtml(stateStatisticsGroupDisplayName(groupKey))}</div>${rowsHtml}</div>`;
  }).join("") || `<span class="empty">${escapeHtml(applied.length ? t("ui.none", "无") : t("board.stateStatistics.resultEmptyHint", "在地图或上方选择地域后，点击“开始统计”查看人口与资源汇总。"))}</span>`;

  const splitRegions = summary.splitRegions || [];
  const stateStatisticsSplitRegionGroups = splitRegions.map((region) => {
    const regionTotalPop = region.owners.reduce((sum, o) => sum + (Number(o.population) || 0), 0) || 1;
    return `<details class="state-statistics-owner-group" data-state-statistics-split-region="${escapeHtml(region.key)}"><summary>${escapeHtml(entityText(byStateRegion.get(region.key) || { key: region.key }) || region.key)} <span class="state-statistics-split-label">${escapeHtml(t("board.stateStatistics.splitLabel", "分属地区"))}</span> <small>${localizedNumber(region.owners.length)} ${escapeHtml(t("board.stateStatistics.ownerCount", "国家"))}</small></summary><div class="state-statistics-resource-list">${region.owners.map((owner) => { const country = byTag.get(owner.tag) || { tag: owner.tag }; const name = countryStartName(country, owner.tag) || owner.tag; const pct = (owner.population / regionTotalPop) * 100; return `<div><div class="state-statistics-resource-row state-statistics-owner-row"><span class="state-statistics-owner-name"><span class="country-color state-statistics-owner-color" style="${colorStyle(country.colorHex)}" title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}"></span>${escapeHtml(name)}</span><strong>${localizedNumber(owner.population)} <small class="mt-resource-sub">${escapeHtml(`${pct.toFixed(1)}%`)}</small></strong></div><div class="mt-split-bar"><span style="width:${pct.toFixed(1)}%;background:${escapeHtml(country.colorHex || "#7fb08a")}"></span></div></div>`; }).join("")}</div></details>`;
  }).join("");
  const splitPopulationHtml = stateStatisticsSplitRegionGroups ? `<details class="state-statistics-split-population" data-state-statistics-split-population><summary><span class="mt-summary-left"><img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true"><span>${escapeHtml(t("board.stateStatistics.splitPopulation", "分属地区人口"))}</span></span><small>${localizedNumber(summary.splitStateCount)} ${escapeHtml(stateStatisticsRegionUnitLabel(summary.splitStateCount))}</small></summary><div class="state-statistics-owner-groups">${stateStatisticsSplitRegionGroups}</div></details>` : "";

  const regionSort = state.stateStatisticsCalculatorRegionSort || "population";
  const sortedRegions = [...(summary.regionRows || [])].sort((a, b) => regionSort === "arable" ? b.arableLand - a.arableLand : b.population - a.population);
  const regionRankingHtml = applied.length
    ? `<details class="mt-details" data-state-statistics-regions-ranking${stateStatisticsSectionOpen.regions ? " open" : ""}>
        <summary>
          <span class="mt-summary-left">
            <img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true">
            <h3>${escapeHtml(t("board.stateStatistics.regionRanking", "地域排行"))}</h3>
          </span>
          <span class="mt-badge">${escapeHtml(localizedNumber(applied.length))}</span>
        </summary>
        <div class="mt-details-body">
          <div class="mt-export-row">
            <button type="button" class="mt-inline-btn${regionSort === "population" ? " is-active" : ""}" data-state-statistics-region-sort="population" aria-pressed="${String(regionSort === "population")}">${escapeHtml(t("board.stateStatistics.sortByPop", "按人口"))}</button>
            <button type="button" class="mt-inline-btn${regionSort === "arable" ? " is-active" : ""}" data-state-statistics-region-sort="arable" aria-pressed="${String(regionSort === "arable")}">${escapeHtml(t("board.stateStatistics.sortByArable", "按耕地"))}</button>
          </div>
          <div class="mt-state-list">
            ${sortedRegions.slice(0, 20).map((row) => {
              const sr = byStateRegion.get(row.key) || { key: row.key };
              return `<div class="mt-state-mini-row">
                <a href="#/state-region/${encodeURIComponent(row.key)}">${escapeHtml(entityText(sr) || row.key)}</a>
                <span class="mt-state-mini-meta">${escapeHtml(regionSort === "arable" ? localizedNumber(row.arableLand) : localizedNumber(row.population))}</span>
              </div>`;
            }).join("")}
          </div>
        </div>
      </details>`
    : "";

  const countryPopEntries = [...summary.countryPopulation.entries()]
    .map(([tag, pop]) => ({ tag, pop, country: byTag.get(tag) || { tag }, regions: summary.startingOwners.get(tag)?.regions?.length || 0 }))
    .filter((entry) => entry.pop > 0)
    .sort((a, b) => b.pop - a.pop);
  const countryBreakdownHtml = countryPopEntries.length > 0 && typeof countries !== "undefined" && countries.length > 0
    ? `<details class="mt-details" data-state-statistics-country-breakdown${stateStatisticsSectionOpen.owners ? " open" : ""}>
        <summary>
          <span class="mt-summary-left">
            <img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true">
            <h3>${escapeHtml(t("board.stateStatistics.startingOwners", "开局归属国家"))}</h3>
          </span>
          <span class="mt-badge">${escapeHtml(localizedNumber(countryPopEntries.length))}</span>
        </summary>
        <div class="mt-details-body">
          <div class="mt-state-list">
            ${countryPopEntries.slice(0, 20).map((entry) => {
              const name = countryStartName(entry.country, entry.tag) || entry.tag;
              const share = summary.population > 0 ? (entry.pop / summary.population) * 100 : 0;
              const canLinkCountry = typeof siteRouteAvailable !== "function" || siteRouteAvailable("country");
              const countryLabelHtml = canLinkCountry
                ? `<a href="#/country/${encodeURIComponent(entry.tag)}">${escapeHtml(name)}</a>`
                : `<span>${escapeHtml(name)}</span>`;
              return `<div class="mt-state-mini-row">
                <span class="state-statistics-owner-name"><span class="country-color state-statistics-owner-color" style="${colorStyle(entry.country.colorHex)}" title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}"></span>${countryLabelHtml}</span>
                <span class="mt-state-mini-meta">${escapeHtml(`${localizedNumber(entry.pop)} (${share.toFixed(1)}%)`)}</span>
              </div>`;
            }).join("")}
          </div>
        </div>
      </details>`
    : "";

  const highlightBannerHtml = highlightKey
    ? `<div class="mt-highlight-banner" data-state-statistics-highlight-banner>
        <span>${escapeHtml(t("board.stateStatistics.highlightingResource", { resource: stateStatisticsResourceLabel({ key: highlightKey }) }))}</span>
        <button type="button" class="mt-inline-btn" data-state-statistics-clear-highlight>${escapeHtml(t("ui.close", "关闭"))}</button>
      </div>`
    : "";

  const guideOpen = Boolean(state.stateStatisticsCalculatorGuideOpen);
  const canClear = selected.length > 0 || applied.length > 0 || Boolean(selectedCountryTag);
  const isIdleEmpty = selected.length === 0 && !state.stateStatisticsCalculatorDirty;
  const root = els.stateStatisticsPanel || els.countryList;
  if (!root) return;
  root.className = "state-statistics-calculator-list";
  root.innerHTML = `<section class="state-statistics-calculator mt-shell" data-state-statistics-calculator>
    <div class="mt-header">
      <header class="detail-title state-statistics-calculator-title">
        <button type="button" class="detail-back-button" data-state-statistics-back aria-label="${escapeHtml(t("board.stateStatistics.back", "返回地域板块"))}"><img class="lucide-icon" src="assets/lucide/icons/arrow-left.svg" alt="" aria-hidden="true"></button>
        <div class="detail-title-main"><h2 title="${escapeHtml(t("board.stateStatistics.title", "地域资源与人口统计"))}">${escapeHtml(t("board.stateStatistics.title", "地域资源与人口统计"))}</h2></div>
      </header>
      <div class="mt-header-actions">
        <span class="mt-share-toast" data-state-statistics-toast hidden>${escapeHtml(t("ui.copied", "已复制"))}</span>
        <button type="button" class="mt-icon-btn" data-state-statistics-share aria-label="${escapeHtml(t("board.stateStatistics.share", "复制分享链接"))}" title="${escapeHtml(t("board.stateStatistics.share", "复制分享链接"))}"><img class="lucide-icon" src="assets/lucide/icons/link.svg" alt="" aria-hidden="true"></button>
        <button type="button" class="mt-icon-btn" data-state-statistics-guide-toggle aria-expanded="${String(guideOpen)}" aria-label="${escapeHtml(t("board.stateStatistics.guideToggle", "使用说明"))}" title="${escapeHtml(t("board.stateStatistics.guideToggle", "使用说明"))}"><img class="lucide-icon" src="assets/lucide/icons/circle-help.svg" alt="" aria-hidden="true"></button>
      </div>
    </div>

    <div class="mt-guide-card" data-state-statistics-guide-card${guideOpen ? "" : " hidden"}>
      <p class="state-statistics-description">${escapeHtml(t("board.stateStatistics.description", "选择地域后点击“开始统计”，汇总 1836 年开局人口、耕地、资源上限和可发现资源。"))}</p>
      <p class="state-statistics-guide" data-state-statistics-guide>${escapeHtml(t("board.stateStatistics.guide", "单击地图或列表选择地域；点击或右键移除已选地域；修改选择后需要再次点击开始统计。"))}</p>
    </div>

    <div class="mt-action-bar">
      <button type="button" class="culture-incorporation-start mt-primary-btn${state.stateStatisticsCalculatorDirty ? " is-dirty" : ""}${isIdleEmpty ? " is-idle-empty" : ""}" data-state-statistics-start${state.stateStatisticsCalculatorDirty ? ' aria-describedby="state-statistics-dirty"' : ""}>${escapeHtml(t("board.stateStatistics.start", "开始统计"))}</button>
      ${state.stateStatisticsCalculatorDirty ? `<p id="state-statistics-dirty" class="state-statistics-dirty" role="status">${escapeHtml(t("board.stateStatistics.dirty", "选择已改变，请重新统计。"))}</p>` : ""}
    </div>

    ${renderStateStatisticsBatchSectionHtml()}

    <details class="state-statistics-section" data-state-statistics-selection-section${stateStatisticsSectionOpen.selection ? " open" : ""}>
      <summary class="state-statistics-section-summary">
        <span class="mt-summary-left">
          <img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true">
          <h3>${escapeHtml(t("board.stateStatistics.selected", "已选地域"))}</h3>
          <span class="mt-badge" data-state-statistics-selected-count>${escapeHtml(localizedNumber(selected.length))}</span>
        </span>
        <button type="button" class="state-statistics-reset-button" data-state-statistics-clear${canClear ? "" : " disabled"} aria-label="${escapeHtml(t("board.stateStatistics.reset", "重置"))}" title="${escapeHtml(t("board.stateStatistics.reset", "重置"))}"><img class="lucide-icon" src="assets/lucide/icons/refresh-ccw.svg" alt="" aria-hidden="true"></button>
      </summary>
      <div class="mt-details-body state-statistics-selected">${selectedHtml}</div>
    </details>

    <details class="state-statistics-section" data-state-statistics-search-section${stateStatisticsSectionOpen.search ? " open" : ""}>
      <summary><span class="mt-summary-left"><img class="lucide-icon mt-summary-chevron" src="assets/lucide/icons/chevron-right.svg" alt="" aria-hidden="true"><h3>${escapeHtml(t("board.stateStatistics.search", "搜索地域"))}</h3></span></summary>
      <div class="mt-details-body">
        <input class="culture-incorporation-search" data-state-statistics-search type="search" value="${escapeHtml(state.stateStatisticsCalculatorSearch)}" placeholder="${escapeHtml(t("board.stateStatistics.searchPlaceholder", "名称或地域 ID"))}">
        <div class="state-statistics-region-list">${rowHtml || `<span class="empty">${escapeHtml(t("board.stateStatistics.noResults", "没有匹配地域"))}</span>`}</div>
      </div>
    </details>

    <section class="state-statistics-section state-statistics-result-emphasis${applied.length ? "" : " is-empty"}" data-state-statistics-result>
      <div class="mt-card-head">
        <div class="mt-card-title-group">
          <h3>${escapeHtml(t("board.stateStatistics.result", "统计结果"))}</h3>
          ${applied.length ? `<span class="mt-badge">${escapeHtml(localizedNumber(applied.length))}</span>` : ""}
        </div>
        ${applied.length ? `<div class="mt-header-actions">
          <span class="mt-share-toast" data-state-statistics-export-toast hidden>${escapeHtml(t("ui.copied", "已复制"))}</span>
          <button type="button" class="mt-inline-btn" data-state-statistics-export title="${escapeHtml(t("board.stateStatistics.copySummary", "复制摘要"))}"><img class="lucide-icon" src="assets/lucide/icons/copy.svg" alt="" aria-hidden="true" style="width:12px;height:12px"><span>${escapeHtml(t("board.stateStatistics.copySummary", "复制摘要"))}</span></button>
        </div>` : ""}
      </div>
      ${highlightBannerHtml}
      <div class="state-statistics-overview">
        <div>
          <span>${escapeHtml(t("board.stateStatistics.population", "开局人口"))}</span>
          <strong>${localizedNumber(countryPopulation)}${applied.length ? ` <small class="mt-resource-sub">${escapeHtml(`${popShare.toFixed(1)}% ${t("board.stateStatistics.ofGlobal", "全球占比")}`)}</small>` : ""}</strong>
        </div>
      </div>
      ${splitPopulationHtml}
      <div class="state-statistics-overview">
        <div>
          <span>${escapeHtml(t("board.stateStatistics.arableLand", "可耕土地"))}</span>
          <strong>${localizedNumber(summary.arableLand)}${applied.length ? ` <small class="mt-resource-sub">${escapeHtml(`${arableShare.toFixed(1)}% ${t("board.stateStatistics.ofGlobal", "全球占比")}`)}</small>` : ""}</strong>
        </div>
      </div>
      ${selectedCountryTag && summary.splitResourceExcluded ? `<p class="state-statistics-split-note">${escapeHtml(t("board.stateStatistics.splitResourceNote", "分属地域只计入人口；资源和可耕地仍按地域统计，无法按国家拆分。"))}</p>` : ""}
      <div class="state-statistics-resource-list">${resourceRows}</div>
    </section>

    ${regionRankingHtml}
    ${countryBreakdownHtml}
  </section>`;

  root.querySelector("[data-state-statistics-share]")?.addEventListener("click", () => stateStatisticsCopyShareLink(root));
  root.querySelector("[data-state-statistics-guide-toggle]")?.addEventListener("click", () => {
    state.stateStatisticsCalculatorGuideOpen = !state.stateStatisticsCalculatorGuideOpen;
    renderStateStatisticsCalculator();
  });
  root.querySelector("[data-state-statistics-export]")?.addEventListener("click", () => stateStatisticsCopySummaryText(root, summary, countryPopulation));
  root.querySelectorAll("[data-state-statistics-batch-tab]").forEach((button) => button.addEventListener("click", () => {
    state.stateStatisticsCalculatorBatchTab = button.dataset.stateStatisticsBatchTab;
    renderStateStatisticsCalculator();
  }));
  const bindImeSearch = (input, selector, assign) => {
    if (!input) return;
    const commit = () => {
      if (input.value === input.defaultValue) return;
      const caret = input.selectionStart;
      assign(input.value);
      renderStateStatisticsCalculator();
      const next = root.querySelector(selector);
      if (next) {
        next.focus();
        if (typeof caret === "number") next.setSelectionRange(caret, caret);
      }
    };
    bindSearchInput(input, commit);
  };
  bindImeSearch(root.querySelector("[data-state-statistics-country-search]"), "[data-state-statistics-country-search]", (v) => { state.stateStatisticsCalculatorCountrySearch = v; });
  bindImeSearch(root.querySelector("[data-state-statistics-batch-search]"), "[data-state-statistics-batch-search]", (v) => { state.stateStatisticsCalculatorBatchSearch = v; });
  root.querySelectorAll("[data-state-statistics-country-load]").forEach((button) => button.addEventListener("click", () => {
    const country = byTag.get(button.dataset.stateStatisticsCountryLoad);
    if (!country) return;
    stateStatisticsCalculatorApplyBatchKeys(country.startingStates || [], "replace", country.tag);
  }));
  root.querySelectorAll("[data-state-statistics-country-append]").forEach((button) => button.addEventListener("click", () => {
    const country = byTag.get(button.dataset.stateStatisticsCountryAppend);
    if (!country) return;
    stateStatisticsCalculatorApplyBatchKeys(country.startingStates || [], "add");
  }));
  root.querySelector("[data-state-statistics-clear-country]")?.addEventListener("click", stateStatisticsCalculatorClearCountryPerspective);
  root.querySelector("[data-state-statistics-toggle-split]")?.addEventListener("click", () => {
    state.stateStatisticsCalculatorIncludeSplitResources = !state.stateStatisticsCalculatorIncludeSplitResources;
    if (state.stateStatisticsCalculatorApplied.size > 0) {
      stateStatisticsCalculatorStart();
    } else {
      state.stateStatisticsCalculatorDirty = true;
      renderStateStatisticsCalculator();
    }
  });
  root.querySelectorAll("[data-state-statistics-batch-strategic]").forEach((button) => button.addEventListener("click", () => {
    const sr = byStrategicRegion.get(button.dataset.stateStatisticsBatchStrategic);
    if (!sr) return;
    const keys = (sr.states || []).map((s) => s?.key || s).filter(Boolean);
    stateStatisticsCalculatorApplyBatchKeys(keys, button.dataset.mode || "add");
  }));
  root.querySelectorAll("[data-state-statistics-batch-geographic]").forEach((button) => button.addEventListener("click", () => {
    const gr = byGeographicRegion.get(button.dataset.stateStatisticsBatchGeographic);
    if (!gr) return;
    const keys = (typeof geographicRegionStateRegions === "function" ? geographicRegionStateRegions(gr) : []).map((s) => s?.key).filter(Boolean);
    stateStatisticsCalculatorApplyBatchKeys(keys, button.dataset.mode || "add");
  }));
  root.querySelector("[data-state-statistics-toggle-selected-all]")?.addEventListener("click", () => {
    state.stateStatisticsCalculatorSelectedExpanded = !state.stateStatisticsCalculatorSelectedExpanded;
    renderStateStatisticsCalculator();
  });
  root.querySelectorAll("[data-state-statistics-toggle-resource]").forEach((button) => button.addEventListener("click", () => {
    const key = button.dataset.stateStatisticsToggleResource;
    if (!key) return;
    if (!(state.stateStatisticsCalculatorExpandedResources instanceof Set)) {
      state.stateStatisticsCalculatorExpandedResources = new Set();
    }
    if (state.stateStatisticsCalculatorExpandedResources.has(key)) state.stateStatisticsCalculatorExpandedResources.delete(key);
    else state.stateStatisticsCalculatorExpandedResources.add(key);
    renderStateStatisticsCalculator();
  }));
  root.querySelectorAll("[data-state-statistics-highlight-resource]").forEach((button) => button.addEventListener("click", () => {
    const key = button.dataset.stateStatisticsHighlightResource;
    state.stateStatisticsCalculatorHighlightResource = state.stateStatisticsCalculatorHighlightResource === key ? "" : key;
    renderStateStatisticsCalculator();
    renderMapControls();
    if (mapRuntime.ready) {
      ensureMapLayer();
      paintMapCanvas();
    }
  }));
  root.querySelector("[data-state-statistics-clear-highlight]")?.addEventListener("click", () => {
    state.stateStatisticsCalculatorHighlightResource = "";
    renderStateStatisticsCalculator();
    renderMapControls();
    if (mapRuntime.ready) {
      ensureMapLayer();
      paintMapCanvas();
    }
  });
  root.querySelectorAll("[data-state-statistics-region-sort]").forEach((button) => button.addEventListener("click", () => {
    state.stateStatisticsCalculatorRegionSort = button.dataset.stateStatisticsRegionSort || "population";
    renderStateStatisticsCalculator();
  }));
  root.querySelector("[data-state-statistics-batch-section]")?.addEventListener("toggle", (event) => { stateStatisticsSectionOpen.batch = event.target.open; });
  root.querySelector("[data-state-statistics-regions-ranking]")?.addEventListener("toggle", (event) => { stateStatisticsSectionOpen.regions = event.target.open; });
  root.querySelector("[data-state-statistics-country-breakdown]")?.addEventListener("toggle", (event) => { stateStatisticsSectionOpen.owners = event.target.open; });
  root.querySelectorAll("[data-state-statistics-region]").forEach((button) => button.addEventListener("click", () => stateStatisticsCalculatorToggle(button.dataset.stateStatisticsRegion)));
  root.querySelectorAll("[data-state-statistics-selected]").forEach((button) => {
    button.addEventListener("click", () => stateStatisticsCalculatorToggle(button.dataset.stateStatisticsSelected));
    button.addEventListener("contextmenu", (event) => { event.preventDefault(); stateStatisticsCalculatorToggle(button.dataset.stateStatisticsSelected); });
  });
  root.querySelector("[data-state-statistics-selection-section]")?.addEventListener("toggle", (event) => { stateStatisticsSectionOpen.selection = event.target.open; });
  root.querySelector("[data-state-statistics-search-section]")?.addEventListener("toggle", (event) => { stateStatisticsSectionOpen.search = event.target.open; });
  renderMapToolMobileNavigation("stateStatistics");
  root.querySelector("[data-state-statistics-start]")?.addEventListener("click", stateStatisticsCalculatorStart);
  root.querySelector("[data-state-statistics-clear]")?.addEventListener("click", stateStatisticsCalculatorClear);
  const searchInput = root.querySelector("[data-state-statistics-search]");
  bindSearchSubmitOnEnter(searchInput, (value) => { state.stateStatisticsCalculatorSearch = value; renderStateStatisticsCalculator(); });
  root.querySelector("[data-state-statistics-back]")?.addEventListener("click", async () => { clearStateStatisticsCalculatorState(); replaceHash("/region"); await applyHash(); render(); });
}
