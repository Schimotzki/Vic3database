let industryPlannerShareFeedbackTimer = 0;
let industryPlannerSearchIndexCache = { key: "", buildings: null, states: null, countries: null, companies: null };

function plannerT(key, fallback, args = {}) {
  const template = translateMessage(key, fallback);
  return String(template).replace(/\{(\w+)\}/g, (_, name) => renderTextSpec(args[name]));
}

function plannerJoinList(items) {
  const sep = (typeof localeRuntime !== "undefined" && localeRuntime.current === "en") ? ", " : "、";
  return (items || []).filter(Boolean).join(sep);
}

function plannerCalc() {
  return window.ECONOMY_CALC || null;
}

function plannerAvailable() {
  return Boolean(plannerCalc() && typeof buildings !== "undefined" && buildings.length > 0);
}

function plannerBuildingName(building) {
  if (!building) return "";
  return building.display_name || entityText(building, "name", entityText(building, "nameFallback", building.key || "")) || building.key;
}

function plannerGoodName(goodKey) {
  const good = typeof goodByKey !== "undefined" ? goodByKey.get(goodKey) : null;
  if (!good) return goodKey;
  return good.display_name || entityText(good, "name", good.key || goodKey) || goodKey;
}

function plannerPopName(popKey) {
  return translateMessage(`enum.popType.${popKey}`, popKey);
}

function plannerStateName(stateRegion) {
  if (!stateRegion) return "";
  return entityText(stateRegion, "name", stateRegion.key || "") || stateRegion.key;
}

function plannerCountryName(country) {
  if (!country) return "";
  return entityText(country, "name", country.tag || "") || country.tag;
}

function plannerPinyinTokens(text) {
  if (!text || !window.pinyinPro?.pinyin) return "";
  try {
    const arr = window.pinyinPro.pinyin(text, { toneType: "none", type: "array" });
    if (!Array.isArray(arr) || !arr.length) return "";
    const full = arr.join("");
    const initials = arr.map((seg) => seg[0] || "").join("");
    return `${full} ${initials}`;
  } catch {
    return "";
  }
}

function plannerFormatNumber(value, digits = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  const loc = typeof localeRuntime !== "undefined" && localeRuntime.current === "zh-Hans" ? "zh-CN" : (localeRuntime?.current || "en");
  return new Intl.NumberFormat(loc, {
    maximumFractionDigits: digits,
  }).format(num);
}

function plannerFormatSigned(value, digits = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  const absFormatted = plannerFormatNumber(Math.abs(num), digits);
  if (Math.abs(num) < 1e-6) return "0";
  return `${num > 0 ? "+" : "-"}${absFormatted}`;
}

function plannerFormatCompactMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  if (abs >= 1e6) return `${sign}${plannerFormatNumber(abs / 1e6, 2)}M`;
  if (abs >= 1e3) return `${sign}${plannerFormatNumber(abs / 1e3, 1)}K`;
  return `${sign}${plannerFormatNumber(abs, 0)}`;
}

function plannerFormatPercent(ratio, digits = 1) {
  const num = Number(ratio);
  if (!Number.isFinite(num)) return "—";
  return `${plannerFormatNumber(num * 100, digits)}%`;
}

function plannerCompanyName(company) {
  if (!company) return "";
  return entityText(company, "name", company.key || "");
}

function plannerBuildingGroupName(groupKey) {
  if (!groupKey) return "";
  const g = typeof buildingGroupByKey !== "undefined" ? buildingGroupByKey.get(groupKey) : null;
  if (g) return entityText(g, "name", groupKey);
  const b = (buildings || []).find((item) => item?.building_group?.key === groupKey);
  if (b?.building_group) return entityText(b.building_group, "name", groupKey);
  return groupKey;
}

function plannerGroupSampleBuildingsLabel(groupKey) {
  if (!groupKey) return "";
  const samples = (buildings || [])
    .filter((b) => b?.building_group?.key === groupKey)
    .slice(0, 2)
    .map((b) => plannerBuildingName(b))
    .filter(Boolean);
  return samples.length ? samples.join(" / ") : "";
}

function plannerNormalizeSearchText(text) {
  return String(text || "")
    .trim()
    .toLocaleLowerCase()
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-");
}

function plannerEnsureSearchIndexes() {
  const companyCount = typeof companies !== "undefined" ? companies.length : 0;
  const cacheKey = `${typeof loadedDataVersion !== "undefined" ? loadedDataVersion : ""}|${typeof localeRuntime !== "undefined" ? localeRuntime.current : ""}|${buildings.length}|${landStateRegions.length}|${companyCount}`;
  if (industryPlannerSearchIndexCache.key === cacheKey) return industryPlannerSearchIndexCache;

  const buildingIndex = new Map();
  for (const b of buildings || []) {
    const label = plannerBuildingName(b);
    const groupLabel = b.board_group ? (b.board_group.display_name || entityText(b.board_group, "name", b.board_group.key)) : "";
    const text = plannerNormalizeSearchText([label, plannerPinyinTokens(label), groupLabel, b.key].filter(Boolean).join(" "));
    buildingIndex.set(b.key, text);
  }

  const stateIndex = new Map();
  const startingStateCountByTag = new Map();
  for (const sr of landStateRegions || []) {
    const label = plannerStateName(sr);
    const owners = (sr.starting_owners || []).map((o) => {
      if (o?.tag) startingStateCountByTag.set(o.tag, (startingStateCountByTag.get(o.tag) || 0) + 1);
      const c = typeof byTag !== "undefined" ? byTag.get(o.tag) : null;
      return `${o.tag} ${plannerCountryName(c)}`;
    }).join(" ");
    const text = plannerNormalizeSearchText([label, plannerPinyinTokens(label), sr.key, owners].filter(Boolean).join(" "));
    stateIndex.set(sr.key, text);
  }

  const countryIndex = new Map();
  for (const c of countries || []) {
    if (!c?.tag) continue;
    const label = plannerCountryName(c);
    const text = plannerNormalizeSearchText([label, plannerPinyinTokens(label), c.tag].filter(Boolean).join(" "));
    countryIndex.set(c.tag, text);
  }

  const companyIndex = new Map();
  for (const c of (typeof companies !== "undefined" ? companies : [])) {
    if (!c?.key) continue;
    const label = plannerCompanyName(c);
    const text = plannerNormalizeSearchText([label, plannerPinyinTokens(label), c.key].filter(Boolean).join(" "));
    companyIndex.set(c.key, text);
  }

  industryPlannerSearchIndexCache = {
    key: cacheKey,
    buildings: buildingIndex,
    states: stateIndex,
    countries: countryIndex,
    companies: companyIndex,
    startingStateCountByTag,
  };
  return industryPlannerSearchIndexCache;
}

function plannerEnsureInitialized() {
  const p = state.industryPlanner;
  if (p.initialized || !plannerAvailable()) return;
  p.initialized = true;
  if (!p.entries.length) {
    plannerApplyPreset("ironConstruction", { syncRoute: false });
  }
}

function plannerCreateEntry(buildingKey, level = 1, customMethods = null, localThroughput = 0, locked = false, localOutputBonus = 0, localEmployeeBonus = 0) {
  const calc = plannerCalc();
  const building = buildingRecordByKey.get(buildingKey);
  if (!building || !calc) return null;
  const p = state.industryPlanner;
  const eraMax = p.techEraPreset ? Number(p.techEraPreset) : null;
  const activePrinciples = p.activePrinciples || [];
  let methodKeys;
  if (customMethods && customMethods.length) {
    methodKeys = calc.normalizeMethodKeysForBuilding(building, customMethods, productionMethodGroupByKey);
  } else {
    const base = calc.defaultMethodsForBuilding(building, productionMethodGroupByKey, productionMethodByKey, eraMax, technologyByKey, { scope: "base_only", activePrinciples });
    methodKeys = calc.applyTechEraPresetToEntry({
      building,
      currentMethodKeys: base,
      techEraMax: eraMax,
      automationMode: p.automationPreset || "keep",
      productionMethodGroupByKey,
      productionMethodByKey,
      technologyByKey,
      activePrinciples,
    });
  }
  const seq = p.nextEntrySeq || (p.entries.length + 1);
  p.nextEntrySeq = seq + 1;
  return {
    id: `planner_${buildingKey}_${seq}`,
    buildingKey,
    level: Math.max(0.01, Number(level) || 1),
    methodKeys,
    localThroughput: Number(localThroughput) || 0,
    localOutputBonus: Number(localOutputBonus) || 0,
    localEmployeeBonus: calc.normalizeEmployeeBonusPct ? calc.normalizeEmployeeBonusPct(localEmployeeBonus) : (Number(localEmployeeBonus) || 0),
    locked: Boolean(locked),
  };
}

function plannerPresetConfigs() {
  return [
    {
      id: "ironConstruction",
      labelKey: "board.economy.planner.preset.ironConstruction",
      fallback: "铁架建造起步",
      items: [
        { buildingKey: "building_construction_sector", level: 20, preferredMethods: ["pm_iron_frame_buildings"], locked: true },
      ],
    },
    {
      id: "steelHeavy",
      labelKey: "board.economy.planner.preset.steelHeavy",
      fallback: "钢架重工业链",
      items: [
        { buildingKey: "building_construction_sector", level: 10, preferredMethods: ["pm_steel_frame_buildings"], locked: true },
        { buildingKey: "building_steel_mill", level: 10, preferredMethods: ["pm_bessemer_process"], locked: false },
        { buildingKey: "building_tooling_workshop", level: 10, preferredMethods: ["pm_steel"], locked: false },
        { buildingKey: "building_motor_industry", level: 10, preferredMethods: [], locked: false },
      ],
    },
    {
      id: "electricModern",
      labelKey: "board.economy.planner.preset.electricModern",
      fallback: "电气化现代工业",
      items: [
        { buildingKey: "building_automotive_industry", level: 10, preferredMethods: [], locked: false },
        { buildingKey: "building_electrics_industry", level: 10, preferredMethods: [], locked: false },
        { buildingKey: "building_power_plant", level: 5, preferredMethods: [], locked: false },
        { buildingKey: "building_railway", level: 5, preferredMethods: [], locked: false },
      ],
    },
  ];
}

function plannerApplyPreset(presetId, options = {}) {
  const preset = plannerPresetConfigs().find((item) => item.id === presetId);
  if (!preset || !plannerAvailable()) return;
  const calc = plannerCalc();
  const p = state.industryPlanner;
  p.entries = [];
  p.lastSolvePreview = null;
  p.undoSnapshot = null;
  p.importedCompanyKeys = [];
  p.importedCompanyExtensions = {};
  p.importedCountryTag = "";
  const activePrinciples = p.activePrinciples || [];
  for (const spec of preset.items) {
    const building = buildingRecordByKey.get(spec.buildingKey);
    if (!building) continue;
    let methods = calc.defaultMethodsForBuilding(building, productionMethodGroupByKey, productionMethodByKey, null, null, { activePrinciples });
    if (spec.preferredMethods?.length) {
      const prefSet = new Set(spec.preferredMethods);
      methods = (building.production_method_group_keys || []).map((gk, idx) => {
        const opts = productionMethodGroupByKey.get(gk)?.production_method_keys || [];
        return opts.find((mk) => prefSet.has(mk)) || methods[idx] || opts[0];
      }).filter(Boolean);
    }
    const entry = plannerCreateEntry(spec.buildingKey, spec.level, methods, 0, spec.locked);
    if (entry) p.entries.push(entry);
  }
  if (!p.entries.length) {
    const fallbackPool = (buildings || []).filter((b) => !calc.isExcludedPlannerBuilding(b) && !calc.isSpecialPlannerBuilding(b));
    const preferred = fallbackPool.filter((b) => ["industry", "infrastructure", "resources"].includes(b.board_group?.key));
    for (const fb of (preferred.length ? preferred : fallbackPool).slice(0, 2)) {
      const entry = plannerCreateEntry(fb.key, 5);
      if (entry) p.entries.push(entry);
    }
  }
  if (options.syncRoute !== false) syncIndustryPlannerRoute();
}

function industryPlannerRoutePath() {
  const calc = plannerCalc();
  if (!calc || !plannerAvailable()) return "/building/planner";
  const params = calc.encodePlannerStateToQuery(state.industryPlanner, {
    buildingByKey: buildingRecordByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
  });
  const qs = params.toString();
  return qs ? `/building/planner?${qs}` : "/building/planner";
}

function syncIndustryPlannerRoute() {
  if (state.view === "building" && state.detailKind === "industryPlanner" && typeof replaceHash === "function") {
    replaceHash(industryPlannerRoutePath());
  }
}

function applyIndustryPlannerQuery(query) {
  const calc = plannerCalc();
  if (!calc || !plannerAvailable()) return false;
  const decoded = calc.decodePlannerQuery(query, {
    buildingByKey: buildingRecordByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    stateRegionByKey: typeof byStateRegion !== "undefined" ? byStateRegion : null,
    goodByKey: typeof goodByKey !== "undefined" ? goodByKey : null,
    technologyByKey: typeof technologyByKey !== "undefined" ? technologyByKey : null,
  });
  if (!decoded) return false;
  const p = state.industryPlanner;
  p.initialized = true;
  p.entries = decoded.entries;
  p.nextEntrySeq = decoded.entries.length + 1;
  p.globalThroughput = decoded.globalThroughput;
  p.globalOutputBonus = decoded.globalOutputBonus || 0;
  p.globalEmployeeBonus = decoded.globalEmployeeBonus || 0;
  p.economyOfScaleCap = decoded.economyOfScaleCap;
  p.selectedStateKeys = decoded.selectedStateKeys;
  p.statePanelOpen = decoded.selectedStateKeys.length > 0;
  p.priceOffsets = decoded.priceOffsets;
  p.advancedPanelOpen = Object.keys(decoded.priceOffsets || {}).length > 0 || decoded.avgWeeklyWage > 0;
  p.avgWeeklyWage = decoded.avgWeeklyWage;
  p.producerOverrides = decoded.producerOverrides;
  p.importedCompanyKeys = decoded.importedCompanyKeys;
  p.importedCompanyExtensions = decoded.importedCompanyExtensions || {};
  p.importedCountryTag = decoded.importedCountryTag || "";
  p.techEraPreset = decoded.techEraPreset || "";
  p.automationPreset = decoded.automationPreset || "keep";
  p.activeDecrees = decoded.activeDecrees || [];
  p.decreeTier = decoded.decreeTier || 20;
  p.countryRank = decoded.countryRank || "great_power";
  p.prestigeRank = Number.isFinite(Number(decoded.prestigeRank)) ? Number(decoded.prestigeRank) : 1;
  p.activePrinciples = decoded.activePrinciples || [];
  p.companyThroughputConfigs = decoded.companyThroughputConfigs || [];
  p.companyProsperityKeys = decoded.companyProsperityKeys || [];
  p.activeTechnologyKeys = decoded.activeTechnologyKeys || [];
  p.applyStateTraitsMode = decoded.applyStateTraitsMode || "auto";
  p.includeAutoSubsistence = Boolean(decoded.includeAutoSubsistence);
  p.buffsPanelOpen = Boolean(
    p.activeDecrees.length
    || p.activePrinciples.length
    || p.companyThroughputConfigs.length
    || p.companyProsperityKeys.length,
  );
  p.lastSolvePreview = null;
  p.undoSnapshot = null;
  p.openPmRowId = "";
  p.openPmGroupKey = "";
  if (decoded.importedCompanyKeys?.length && typeof window !== "undefined") {
    requestAnimationFrame(() => {
      window.scrollTo?.(0, 0);
      const res = document.querySelector(".results");
      if (res) res.scrollTop = 0;
    });
  }
  return true;
}

function plannerRerenderPreservingScroll() {
  const resultsEl = document.querySelector(".results");
  const gridEl = document.querySelector(".planner-add-grid");
  const resultsTop = resultsEl ? resultsEl.scrollTop : 0;
  const gridTop = gridEl ? gridEl.scrollTop : 0;
  render();
  const nextResults = document.querySelector(".results");
  const nextGrid = document.querySelector(".planner-add-grid");
  if (nextResults) nextResults.scrollTop = resultsTop;
  if (nextGrid) nextGrid.scrollTop = gridTop;
}

function plannerShouldApplyStateTraits(p, selectedRegions) {
  if (!selectedRegions?.length) return false;
  const mode = String(p?.applyStateTraitsMode || "auto");
  if (mode === "on") return true;
  if (mode === "off") return false;
  return selectedRegions.length === 1;
}

function plannerRankedCountryCount() {
  const calc = plannerCalc();
  if (typeof countries !== "undefined" && Array.isArray(countries) && countries.length) {
    let count = 0;
    for (const c of countries) {
      if (Number(c?.startingStateCount || 0) > 0 && c?.countryType !== "decentralized") {
        count += 1;
      }
    }
    if (count >= 20) return count;
  }
  return calc?.DEFAULT_RANKED_COUNTRY_COUNT || 291;
}

function plannerThroughputModifiersContext() {
  const p = state.industryPlanner;
  const selectedStateRegions = (p.selectedStateKeys || []).map((k) => byStateRegion.get(k)).filter(Boolean);
  return {
    activeDecrees: p.activeDecrees || [],
    decreeTier: p.decreeTier || 20,
    countryRank: p.countryRank || "great_power",
    prestigeRank: Number.isFinite(Number(p.prestigeRank)) ? Number(p.prestigeRank) : 1,
    rankedCountryCount: plannerRankedCountryCount(),
    activePrinciples: p.activePrinciples || [],
    companyThroughputConfigs: p.companyThroughputConfigs || [],
    companyProsperityKeys: p.companyProsperityKeys || [],
    companyByKey: typeof byCompany !== "undefined" ? byCompany : null,
    activeTechnologyKeys: p.activeTechnologyKeys || [],
    technologyByKey: typeof technologyByKey !== "undefined" ? technologyByKey : null,
    selectedStateRegions,
    applyStateTraits: plannerShouldApplyStateTraits(p, selectedStateRegions),
  };
}

function plannerEffectiveEntries(p, autoSubsistence) {
  const base = p?.entries || [];
  if (p?.includeAutoSubsistence && autoSubsistence?.entries?.length) {
    return [...base, ...autoSubsistence.entries];
  }
  return base;
}

function plannerComputeAll() {
  const calc = plannerCalc();
  const p = state.industryPlanner;
  if (!calc || !plannerAvailable()) return null;
  const tpMods = plannerThroughputModifiersContext();
  const selectedRegions = (p.selectedStateKeys || []).map((k) => byStateRegion.get(k)).filter(Boolean);
  const autoSubsistence = selectedRegions.length && calc.computeAutoSubsistenceSummary
    ? calc.computeAutoSubsistenceSummary({
        entries: p.entries,
        stateRegionsSelected: selectedRegions,
        buildingByKey: buildingRecordByKey,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        priceOffsets: p.priceOffsets,
        globalThroughput: p.globalThroughput,
        globalOutputBonus: p.globalOutputBonus || 0,
        globalEmployeeBonus: p.globalEmployeeBonus || 0,
        economyOfScaleCap: p.economyOfScaleCap,
        avgWeeklyWage: p.avgWeeklyWage,
        throughputModifiers: tpMods,
      })
    : null;
  const effectiveEntries = plannerEffectiveEntries(p, autoSubsistence);
  const summary = calc.computePlanSummary({
    entries: effectiveEntries,
    buildingByKey: buildingRecordByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    buildingGroupByKey,
    priceOffsets: p.priceOffsets,
    globalThroughput: p.globalThroughput,
    globalOutputBonus: p.globalOutputBonus || 0,
    globalEmployeeBonus: p.globalEmployeeBonus || 0,
    economyOfScaleCap: p.economyOfScaleCap,
    avgWeeklyWage: p.avgWeeklyWage,
    throughputModifiers: tpMods,
  });
  const stateCheck = calc.evaluateStateConstraints({
    entries: p.entries,
    stateRegionsSelected: selectedRegions,
    buildingByKey: buildingRecordByKey,
    totalEmployment: summary.totals.totalEmployment,
  });
  return { summary, stateCheck, selectedRegions, autoSubsistence, effectiveEntries };
}

function plannerEntryDisplayBadges(entries) {
  const totalsByKey = new Map();
  for (const e of entries || []) totalsByKey.set(e.buildingKey, (totalsByKey.get(e.buildingKey) || 0) + 1);
  const seenByKey = new Map();
  const badges = new Map();
  for (const e of entries || []) {
    if ((totalsByKey.get(e.buildingKey) || 0) <= 1) {
      badges.set(e.id, "");
      continue;
    }
    const idx = (seenByKey.get(e.buildingKey) || 0) + 1;
    seenByKey.set(e.buildingKey, idx);
    badges.set(e.id, `#${idx}`);
  }
  return badges;
}

const PLANNER_GROUP_DISPLAY_ORDER = Object.freeze({
  industry: 1,
  infrastructure: 2,
  resources: 3,
  agriculture: 4,
});

function plannerGroupDisplayOrder(groupKey, fallbackOrder = 999) {
  if (Object.prototype.hasOwnProperty.call(PLANNER_GROUP_DISPLAY_ORDER, groupKey)) {
    return PLANNER_GROUP_DISPLAY_ORDER[groupKey];
  }
  return 100 + Number(fallbackOrder || 999);
}

function plannerBuildingCatalogGroups() {
  const calc = plannerCalc();
  const groups = new Map();
  for (const b of buildings || []) {
    if (calc?.isExcludedPlannerBuilding?.(b)) continue;
    if (calc?.isSpecialPlannerBuilding?.(b)) continue;
    const gk = b.board_group?.key || "other";
    if (!groups.has(gk)) {
      groups.set(gk, {
        key: gk,
        name: b.board_group ? (b.board_group.display_name || entityText(b.board_group, "name", gk)) : plannerT("board.economy.group.other", "其他"),
        order: plannerGroupDisplayOrder(gk, b.board_group?.order),
      });
    }
  }
  return [...groups.values()].sort((a, b) => a.order - b.order);
}

function plannerFilteredBuildings() {
  const calc = plannerCalc();
  const p = state.industryPlanner;
  const indexes = plannerEnsureSearchIndexes();
  const query = plannerNormalizeSearchText(p.buildingSearch);
  const groupFilter = p.buildingGroupFilter || "all";
  const showSpecial = Boolean(p.showSpecialBuildings);

  return (buildings || [])
    .filter((b) => {
      if (calc.isExcludedPlannerBuilding(b)) return false;
      if (!showSpecial && calc.isSpecialPlannerBuilding(b)) return false;
      if (groupFilter !== "all" && (b.board_group?.key || "other") !== groupFilter) return false;
      if (query) {
        const idxText = indexes.buildings.get(b.key) || "";
        if (!idxText.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => (
      plannerGroupDisplayOrder(a.board_group?.key || "other", a.board_group?.order) - plannerGroupDisplayOrder(b.board_group?.key || "other", b.board_group?.order)
      || Number(a.board_group?.cluster_order || 999) - Number(b.board_group?.cluster_order || 999)
      || Number(a.board_group?.item_order || 999) - Number(b.board_group?.item_order || 999)
      || localizedCompare(plannerBuildingName(a), plannerBuildingName(b))
    ));
}

function plannerRenderBuildingCandidatesHtml(candidatesList = null) {
  const calc = plannerCalc();
  const p = state.industryPlanner;
  const candidates = candidatesList || plannerFilteredBuildings();

  if (!candidates.length) {
    return `<p class="planner-muted-note">${escapeHtml(plannerT("board.economy.planner.noMatchingBuildings", "没有匹配的建筑，请调整搜索词或分类。"))}</p>`;
  }
  const existingCounts = new Map();
  for (const e of p.entries) existingCounts.set(e.buildingKey, (existingCounts.get(e.buildingKey) || 0) + Number(e.level || 0));

  const renderChip = (b) => {
    const cost = calc.resolveBuildingConstructionCost(b);
    const activeLvl = existingCounts.get(b.key) || 0;
    const badge = activeLvl > 0 ? `<span class="planner-chip-lvl">${escapeHtml(plannerFormatNumber(activeLvl, 1))}</span>` : "";
    const chipLabel = plannerT("board.economy.planner.addBuildingTitle", "{name}（建造力 {cost}）", { name: plannerBuildingName(b), cost });
    return `<button type="button" class="planner-add-chip${activeLvl > 0 ? " is-active" : ""}" data-planner-add-building="${escapeHtml(b.key)}" title="${escapeHtml(chipLabel)}" aria-label="${escapeHtml(chipLabel)}">
      <img src="${economyAsset("buildings", b.key)}" alt="" aria-hidden="true">
      <span class="planner-add-chip-name">${escapeHtml(plannerBuildingName(b))}</span>
      <span class="planner-add-chip-cost">${escapeHtml(cost > 0 ? String(cost) : "—")}</span>
      ${badge}
    </button>`;
  };

  const showGroupHeaders = (p.buildingGroupFilter || "all") === "all" && !plannerNormalizeSearchText(p.buildingSearch);
  if (!showGroupHeaders) {
    return candidates.map(renderChip).join("");
  }

  const sections = [];
  const byGroup = new Map();
  for (const b of candidates) {
    const gk = b.board_group?.key || "other";
    if (!byGroup.has(gk)) {
      const gName = b.board_group ? (b.board_group.display_name || entityText(b.board_group, "name", gk)) : plannerT("board.economy.group.other", "其他");
      const entry = { key: gk, name: gName, items: [] };
      byGroup.set(gk, entry);
      sections.push(entry);
    }
    byGroup.get(gk).items.push(b);
  }

  return sections.map((sec) => {
    const head = `<div class="planner-add-group-head is-${escapeHtml(sec.key)}" data-planner-add-group-head="${escapeHtml(sec.key)}">
      <span class="planner-add-group-dot" aria-hidden="true"></span>
      <strong>${escapeHtml(sec.name)}</strong>
      <small>${sec.items.length}</small>
    </div>`;
    return `${head}${sec.items.map(renderChip).join("")}`;
  }).join("");
}

function plannerRenderEntryMetricsHtml(row) {
  const m = row.metrics;
  const prodText = m.productivity === null ? "—" : plannerFormatNumber(m.productivity, 1);
  const gdpText = plannerFormatCompactMoney(m.annualGdp);
  const tpPct = Math.round(m.totalThroughputBonus * 100);
  const tpLabel = tpPct === 0 ? "0%" : `${tpPct > 0 ? "+" : ""}${tpPct}%`;
  const parts = [];
  if (m.supportsScale) {
    parts.push(m.scaleBonus > 0
      ? plannerT("board.economy.planner.eosApplied", "规模 +{pct}%", { pct: plannerFormatNumber(m.scaleBonus * 100, 0) })
      : plannerT("board.economy.planner.eosEligible", "享规模经济"));
  } else {
    parts.push(plannerT("board.economy.planner.eosIneligible", "无规模经济"));
  }
  if (m.decreeBonus) parts.push(plannerT("board.economy.planner.decreeApplied", "法令 +{pct}%", { pct: plannerFormatNumber(m.decreeBonus * 100, 0) }));
  if (m.principleBonus) parts.push(plannerT("board.economy.planner.principleApplied", "原则 +{pct}%", { pct: plannerFormatNumber(m.principleBonus * 100, 0) }));
  if (m.companyOwnBonus) parts.push(plannerT("board.economy.planner.companyOwnApplied", "公司 +{pct}%", { pct: plannerFormatNumber(m.companyOwnBonus * 100, 0) }));
  if (m.companyProsperityBonus) parts.push(plannerT("board.economy.planner.companyProsperityApplied", "繁荣 +{pct}%", { pct: plannerFormatNumber(m.companyProsperityBonus * 100, 0) }));
  if (m.stateTraitBonus) {
    const pctVal = plannerFormatSigned(m.stateTraitBonus * 100, 0);
    parts.push(plannerT("board.economy.planner.stateTraitApplied", "州特质 {pct}%", { pct: pctVal }));
  }

  const expenseNote = m.pureConsumptionWeeklyExpense > 0
    ? `<span class="planner-entry-pill is-warn">${escapeHtml(plannerT("board.economy.planner.weeklyCostTag", "周物料支出 £{val}", { val: plannerFormatCompactMoney(m.pureConsumptionWeeklyExpense) }))}</span>`
    : `<span class="planner-entry-pill">${escapeHtml(plannerT("board.economy.planner.gdpShort", "GDP £{val}", { val: gdpText }))}</span>`;

  const customOutRatio = Number(m.globalOutputBonus || 0) + Number(m.localOutputBonus || 0);
  const localOutPill = Math.abs(customOutRatio) > 1e-6
    ? `<span class="planner-entry-pill is-muted">${escapeHtml(plannerT("board.economy.planner.localOutputApplied", "额外产出 {pct}%", { pct: plannerFormatSigned(customOutRatio * 100, 0) }))}</span>`
    : "";
  let empModPill = "";
  if (Math.abs(Number(m.totalEmployeeBonus || 0)) > 1e-6) {
    const empSrc = [];
    if (m.stateTraitEmployeeBonus) empSrc.push(`${plannerT("board.economy.planner.empSourceTrait", "地区特质")} ${plannerFormatSigned(m.stateTraitEmployeeBonus * 100, 1)}%`);
    if (m.companyProsperityEmployeeBonus) empSrc.push(`${plannerT("board.economy.planner.empSourceProsperity", "公司繁荣")} ${plannerFormatSigned(m.companyProsperityEmployeeBonus * 100, 1)}%`);
    if (m.technologyEmployeeBonus) empSrc.push(`${plannerT("board.economy.planner.empSourceTech", "科技")} ${plannerFormatSigned(m.technologyEmployeeBonus * 100, 1)}%`);
    if (m.globalEmployeeBonus) empSrc.push(`${plannerT("board.economy.planner.empSourceGlobal", "全局")} ${plannerFormatSigned(m.globalEmployeeBonus * 100, 1)}%`);
    if (m.localEmployeeBonus) empSrc.push(`${plannerT("board.economy.planner.empSourceLocal", "单建筑")} ${plannerFormatSigned(m.localEmployeeBonus * 100, 1)}%`);
    const empChipText = plannerT("board.economy.planner.empMultChip", "就业 {pct} (×{mult})", {
      pct: `${plannerFormatSigned(m.totalEmployeeBonus * 100, 1)}%`,
      mult: plannerFormatNumber(m.employmentMultiplier, 2),
    });
    const empTitle = empSrc.length ? `${plannerT("board.economy.planner.empBreakdownPrefix", "就业来源")}: ${empSrc.join(" + ")}` : empChipText;
    empModPill = `<span class="planner-entry-pill is-muted" title="${escapeHtml(empTitle)}">${escapeHtml(empChipText)}${empSrc.length ? ` · ${escapeHtml(empSrc.join(" + "))}` : ""}</span>`;
  }
  const goodOutputPills = Object.entries(m.goodOutputMults || {}).map(([gk, ratio]) => {
    const pctVal = plannerFormatSigned(Number(ratio || 0) * 100, 0);
    const sources = m.goodOutputSources?.[gk] || [];
    const hasProsperity = sources.includes("prosperity");
    const pillKey = hasProsperity ? "board.economy.planner.goodOutputBonusPill" : "board.economy.planner.goodOutputTraitPill";
    const pillFallback = hasProsperity ? "产出加成：{good} {pct}%" : "特质产出：{good} {pct}%";
    return `<span class="planner-entry-pill is-muted">${escapeHtml(plannerT(pillKey, pillFallback, { good: plannerGoodName(gk), pct: pctVal }))}</span>`;
  }).join("");

  return `${expenseNote}
    <span class="planner-entry-pill">${escapeHtml(plannerT("board.economy.planner.productivityShort", "人均 £{val}", { val: prodText }))}</span>
    <span class="planner-entry-pill">${escapeHtml(plannerT("board.economy.planner.workforceShort", "{val} 人", { val: plannerFormatCompactMoney(m.totalEmployment) }))}</span>${empModPill}
    <span class="planner-entry-pill">${escapeHtml(plannerT("board.economy.planner.cpShort", "建造 {val}", { val: plannerFormatNumber(m.constructionPoints, 0) }))}</span>
    <span class="planner-entry-pill is-muted">${escapeHtml(plannerT("board.economy.planner.tpEffective", "总吞吐 {tp}（{eos}）", { tp: tpLabel, eos: parts.join(" · ") }))}</span>${localOutPill}${goodOutputPills}`;
}

function plannerRenderEntryPmPickerHtml(entry, building) {
  const p = state.industryPlanner;
  const groups = building.production_method_group_keys || [];
  if (!groups.length) return `<span class="planner-muted-note">${escapeHtml(plannerT("board.economy.noProductionMethods", "无可选生产方式"))}</span>`;

  const selectedSet = new Set(entry.methodKeys || []);
  const stripHtml = `<div class="planner-pm-strip">${groups.map((gk) => {
    const g = productionMethodGroupByKey.get(gk);
    const opts = g?.production_method_keys || [];
    const activeKey = opts.find((mk) => selectedSet.has(mk)) || opts[0];
    const activePm = productionMethodByKey.get(activeKey);
    const groupName = entityText(g, "name", gk);
    const pmName = entityText(activePm, "name", activeKey);
    const expanded = p.openPmRowId === entry.id && p.openPmGroupKey === gk;
    const iconHtml = activePm?.icon?.site_path
      ? `<img src="${escapeHtml(activePm.icon.site_path)}" alt="" aria-hidden="true">`
      : `<span class="planner-pm-fallback">${escapeHtml(pmName.slice(0, 2))}</span>`;
    return `<button type="button" class="planner-pm-btn${expanded ? " is-open" : ""}" data-planner-pm-toggle="${escapeHtml(gk)}" data-planner-entry-id="${escapeHtml(entry.id)}" aria-expanded="${String(expanded)}" title="${escapeHtml(`${groupName}: ${pmName}`)}">
      ${iconHtml}
      <span>${escapeHtml(pmName)}</span>
    </button>`;
  }).join("")}</div>`;

  let drawerHtml = "";
  if (p.openPmRowId === entry.id && p.openPmGroupKey && groups.includes(p.openPmGroupKey)) {
    const g = productionMethodGroupByKey.get(p.openPmGroupKey);
    const opts = g?.production_method_keys || [];
    drawerHtml = `<div class="planner-pm-drawer">
      <div class="planner-pm-drawer-head">
        <strong>${escapeHtml(entityText(g, "name", p.openPmGroupKey))}</strong>
        <button type="button" class="planner-icon-btn" data-planner-pm-close aria-label="${escapeHtml(plannerT("ui.close", "关闭"))}">×</button>
      </div>
      <div class="planner-pm-options">${opts.map((mk) => {
        const pm = productionMethodByKey.get(mk);
        if (!pm) return "";
        const isActive = selectedSet.has(mk);
        const iconHtml = pm.icon?.site_path
          ? `<img src="${escapeHtml(pm.icon.site_path)}" alt="" aria-hidden="true">`
          : `<span class="planner-pm-fallback">•</span>`;
        const goodsPreview = (pm.effects || [])
          .filter((e) => !e.condition && e.scaling === "workforce_scaled" && /^goods_(input|output)_[a-z0-9_]+_add$/.test(e.key))
          .map((e) => {
            const isIn = e.key.startsWith("goods_input_");
            const gk = e.key.replace(/^goods_(input|output)_/, "").replace(/_add$/, "");
            return `<span class="planner-pm-good ${isIn ? "is-in" : "is-out"}">${isIn ? "-" : "+"}${escapeHtml(plannerFormatNumber(e.value, 1))} ${escapeHtml(plannerGoodName(gk))}</span>`;
          }).join("");
        return `<button type="button" class="planner-pm-option${isActive ? " is-active" : ""}" data-planner-pm-select="${escapeHtml(mk)}" data-planner-pm-group="${escapeHtml(p.openPmGroupKey)}" data-planner-entry-id="${escapeHtml(entry.id)}">
          ${iconHtml}
          <span class="planner-pm-option-copy">
            <strong>${escapeHtml(entityText(pm, "name", mk))}</strong>
            ${goodsPreview ? `<small>${goodsPreview}</small>` : ""}
          </span>
        </button>`;
      }).join("")}</div>
    </div>`;
  }
  return `${stripHtml}${drawerHtml}`;
}

function plannerRenderEntriesHtml(computed) {
  const rawRows = computed?.summary?.rows || [];
  if (!rawRows.length) {
    return `<div class="planner-empty-card">
      <p>${escapeHtml(plannerT("board.economy.planner.emptyEntries", "编队暂无建筑。请从上方搜索并添加建筑，或载入快捷工业模板。"))}</p>
    </div>`;
  }

  const calc = plannerCalc();
  const userRows = rawRows.filter((r) => !r.entry?.isAutoSubsistence);
  const autoSubRows = rawRows.filter((r) => r.entry?.isAutoSubsistence);
  const sortBy = state.industryPlanner.entriesSortBy || "order";
  const sortedUserRows = sortBy === "order" ? userRows : userRows.slice().sort((a, b) => {
    if (sortBy === "gdp") return (b.metrics.annualGdp || 0) - (a.metrics.annualGdp || 0);
    if (sortBy === "level") return (b.entry.level || 0) - (a.entry.level || 0);
    if (sortBy === "employment") return (b.metrics.totalEmployment || 0) - (a.metrics.totalEmployment || 0);
    return 0;
  });
  const rows = [...sortedUserRows, ...autoSubRows];

  const arableFree = computed?.autoSubsistence?.arableFree || 0;
  const hasBoundStates = (computed?.selectedRegions || []).length > 0;
  const badges = plannerEntryDisplayBadges(state.industryPlanner.entries);
  return rows.map((row) => {
    const { entry, building } = row;
    const bUrl = typeof buildAppUrl === "function" ? buildAppUrl(`/building/${encodeURIComponent(building.key)}`) : `#/building/${encodeURIComponent(building.key)}`;
    if (entry.isAutoSubsistence) {
      return `<article class="planner-entry-card is-auto-subsistence" data-planner-entry-card="${escapeHtml(entry.id)}" data-planner-auto-sub-card>
        <div class="planner-entry-top">
          <a class="planner-entry-title" href="${escapeHtml(bUrl)}">
            <img src="${economyAsset("buildings", building.key)}" alt="" aria-hidden="true">
            <span>${escapeHtml(plannerBuildingName(building))}</span>
            <span class="planner-auto-sub-badge">${escapeHtml(plannerT("board.economy.planner.autoSubsistenceTag", "自动自给"))}</span>
          </a>
          <strong class="planner-auto-sub-level">Lv.${escapeHtml(plannerFormatNumber(entry.level, 1))}</strong>
        </div>
        <div class="planner-auto-sub-note">${escapeHtml(plannerT("board.economy.planner.autoSubsistenceHint", "按州空余可耕地实时推算（不可手动改级或删除）"))}</div>
        <div class="planner-entry-metrics" data-planner-entry-metrics="${escapeHtml(entry.id)}">${plannerRenderEntryMetricsHtml(row)}</div>
      </article>`;
    }

    const seqBadge = badges.get(entry.id) ? `<span class="planner-seq-badge">${escapeHtml(badges.get(entry.id))}</span>` : "";
    const isPureSub = Boolean(calc?.PURE_SUBSISTENCE_GROUPS?.has(building?.building_group?.key || ""));
    const syncSubBtn = isPureSub && hasBoundStates
      ? `<button type="button" class="planner-mini-btn" data-planner-sync-subsistence-level="${escapeHtml(entry.id)}">${escapeHtml(plannerT("board.economy.planner.syncSubsistenceBtn", "同步空余耕地 ({free})", { free: plannerFormatNumber(arableFree, 1) }))}</button>`
      : "";
    return `<article class="planner-entry-card${entry.locked ? " is-locked" : ""}" data-planner-entry-card="${escapeHtml(entry.id)}">
      <div class="planner-entry-top">
        <a class="planner-entry-title" href="${escapeHtml(bUrl)}">
          <img src="${economyAsset("buildings", building.key)}" alt="" aria-hidden="true">
          <span>${escapeHtml(plannerBuildingName(building))}</span>
          ${seqBadge}
        </a>
        <div class="planner-entry-top-controls">
          <div class="planner-entry-level-ctrl">
            <button type="button" data-planner-step-level="-5" data-planner-entry-id="${escapeHtml(entry.id)}" title="-5">-5</button>
            <button type="button" data-planner-step-level="-1" data-planner-entry-id="${escapeHtml(entry.id)}" title="-1">-1</button>
            <input type="number" min="0.01" step="1" value="${escapeHtml(String(entry.level))}" data-planner-entry-level="${escapeHtml(entry.id)}" aria-label="${escapeHtml(plannerT("board.economy.planner.levelInputAria", "{name} 等级", { name: plannerBuildingName(building) }))}">
            <button type="button" data-planner-step-level="1" data-planner-entry-id="${escapeHtml(entry.id)}" title="+1">+1</button>
            <button type="button" data-planner-step-level="5" data-planner-entry-id="${escapeHtml(entry.id)}" title="+5">+5</button>
          </div>
          <div class="planner-entry-actions">
            ${syncSubBtn}
            <button type="button" class="planner-dup-btn" data-planner-duplicate-entry="${escapeHtml(entry.id)}" title="${escapeHtml(plannerT("board.economy.planner.duplicateTip", "复制为新行（拆不同生产方式）"))}">
              <img class="lucide-icon" src="assets/lucide/icons/copy-plus.svg" alt="" aria-hidden="true">
            </button>
            <button type="button" class="planner-lock-btn${entry.locked ? " is-active" : ""}" data-planner-toggle-lock="${escapeHtml(entry.id)}" aria-pressed="${String(Boolean(entry.locked))}" title="${escapeHtml(plannerT("board.economy.planner.lockTip", "锁定后，“一键配平上游”不会改动此建筑等级"))}">
              <img class="lucide-icon" src="assets/lucide/icons/${entry.locked ? "lock" : "unlock"}.svg" alt="" aria-hidden="true">
            </button>
            <button type="button" class="planner-remove-btn" data-planner-remove-entry="${escapeHtml(entry.id)}" aria-label="${escapeHtml(plannerT("board.economy.planner.removeBuilding", "移除"))}">×</button>
          </div>
        </div>
      </div>
      <div class="planner-entry-mid">
        <div class="planner-entry-pms">${plannerRenderEntryPmPickerHtml(entry, building)}</div>
        <div class="planner-entry-modifiers">
          <label class="planner-local-tp" title="${escapeHtml(plannerT("board.economy.planner.localThroughputTip", "单建筑额外吞吐量修正（%），同时放大投入与产出"))}">
            <span>${escapeHtml(plannerT("board.economy.planner.localTpLabel", "吞吐%"))}</span>
            <input type="number" min="-90" max="500" step="5" value="${escapeHtml(String(entry.localThroughput || 0))}" data-planner-entry-tp="${escapeHtml(entry.id)}">
          </label>
          <label class="planner-local-tp planner-local-output" title="${escapeHtml(plannerT("board.economy.planner.localOutputTip", "单建筑额外产出修正（%），仅放大产出不增加投入"))}">
            <span>${escapeHtml(plannerT("board.economy.planner.localOutputLabel", "产出%"))}</span>
            <input type="number" min="-90" max="500" step="5" value="${escapeHtml(String(entry.localOutputBonus || 0))}" data-planner-entry-output="${escapeHtml(entry.id)}">
          </label>
          <label class="planner-local-tp planner-local-emp" title="${escapeHtml(plannerT("board.economy.planner.localEmployeeTip", "单建筑就业修正 (%)，负数为减少雇佣人数（最低保底 -95%）"))}">
            <span>${escapeHtml(plannerT("board.economy.planner.localEmployeeLabel", "就业%"))}</span>
            <input type="text" inputmode="decimal" value="${escapeHtml(String(entry.localEmployeeBonus || 0))}" data-planner-entry-emp="${escapeHtml(entry.id)}">
          </label>
        </div>
      </div>
      <div class="planner-entry-metrics" data-planner-entry-metrics="${escapeHtml(entry.id)}">${plannerRenderEntryMetricsHtml(row)}</div>
    </article>`;
  }).join("");
}

function plannerRenderCompareBarHtml(computed) {
  const snap = state.industryPlanner.compareSnapshot;
  const tot = computed?.summary?.totals;
  if (!snap || !tot) return "";
  const formatDelta = (cur, prev, isMoney = true, isInt = false) => {
    if (cur === null || cur === undefined || prev === null || prev === undefined) return { text: "—", cls: "is-even" };
    const diff = Number(cur) - Number(prev);
    if (Math.abs(diff) < 1e-4) return { text: "0", cls: "is-even" };
    const sign = diff > 0 ? "+" : "-";
    const formatted = isInt ? plannerFormatNumber(Math.abs(diff), 0) : plannerFormatCompactMoney(Math.abs(diff));
    return {
      text: `${sign}${isMoney ? "£" : ""}${formatted}`,
      cls: diff > 0 ? "is-positive" : "is-negative",
    };
  };
  const items = [
    [plannerT("board.economy.planner.compareDeltaGdp", "Δ 年化 GDP"), formatDelta(tot.annualGdp, snap.totals.annualGdp, true)],
    [plannerT("board.economy.planner.compareDeltaCpGdp", "Δ 每百建造 GDP"), formatDelta(tot.gdpPer100Construction, snap.totals.gdpPer100Construction, true)],
    [plannerT("board.economy.planner.compareDeltaProd", "Δ 人均产值"), formatDelta(tot.averageProductivity, snap.totals.averageProductivity, true)],
    [plannerT("board.economy.planner.compareDeltaEmp", "Δ 雇佣"), formatDelta(tot.totalEmployment, snap.totals.totalEmployment, false, true)],
    [plannerT("board.economy.planner.compareDeltaCp", "Δ 建造力"), formatDelta(tot.totalConstructionPoints, snap.totals.totalConstructionPoints, false, true)],
  ];
  return `<div class="planner-compare-bar" data-planner-compare-bar>
    <div class="planner-compare-head">
      <strong>${escapeHtml(plannerT("board.economy.planner.compareTitle", "方案对比（vs {label}）", { label: snap.label }))}</strong>
      <div class="planner-compare-actions">
        <button type="button" class="planner-mini-btn" data-planner-save-snapshot>${escapeHtml(plannerT("board.economy.planner.updateSnapshot", "更新快照"))}</button>
        <button type="button" class="planner-mini-btn" data-planner-restore-snapshot>${escapeHtml(plannerT("board.economy.planner.restoreSnapshot", "恢复快照"))}</button>
        <button type="button" class="planner-icon-btn" data-planner-clear-snapshot aria-label="${escapeHtml(plannerT("ui.close", "关闭"))}">×</button>
      </div>
    </div>
    <div class="planner-compare-metrics">
      ${items.map(([label, d]) => `<div class="planner-compare-cell"><span>${escapeHtml(label)}</span><strong class="${d.cls}">${escapeHtml(d.text)}</strong></div>`).join("")}
    </div>
  </div>`;
}

function plannerRenderKpisHtml(computed) {
  const tot = computed?.summary?.totals;
  if (!tot) return "";
  const isAdvanced = Number(state.industryPlanner.avgWeeklyWage || 0) > 0
    || Object.values(state.industryPlanner.priceOffsets || {}).some((v) => Number(v) !== 0);

  const avgProd = tot.averageProductivity !== null ? `£${plannerFormatNumber(tot.averageProductivity, 1)}` : "—";
  const gdpPer100 = tot.gdpPer100Construction !== null ? `£${plannerFormatCompactMoney(tot.gdpPer100Construction)}` : "—";
  const gdpPerCap = tot.gdpPerCapita !== null ? `£${plannerFormatNumber(tot.gdpPerCapita, 1)}` : "—";
  const hqPct = plannerFormatPercent(tot.highQualificationShare, 1);
  const cpWeeks = tot.estimatedConstructionWeeks !== null
    ? plannerT("board.economy.planner.cpWeeks", "按本方案约 {weeks} 周完工", { weeks: plannerFormatNumber(tot.estimatedConstructionWeeks, 1) })
    : plannerT("board.economy.planner.cpOutputHint", "建造力产出 {val}/周", { val: plannerFormatNumber(tot.totalConstructionOutput, 1) });

  return `<div class="planner-kpi-grid">
    <article class="planner-kpi-card is-primary" title="${escapeHtml(plannerT("board.economy.planner.kpiGdpTip", "按全部正附加值建筑累加：Σ max(0, 周产出 - 周投入) × 52"))}">
      <span class="planner-kpi-label">${escapeHtml(isAdvanced ? plannerT("board.economy.planner.kpiGdpAdjusted", "年化 GDP（模拟价）") : plannerT("board.economy.planner.kpiGdp", "年化基准 GDP"))}</span>
      <strong class="planner-kpi-value">£${escapeHtml(plannerFormatCompactMoney(tot.annualGdp))}</strong>
      <small>${tot.pureConsumptionWeeklyExpense > 0
        ? escapeHtml(plannerT("board.economy.planner.kpiGdpSubWithGov", "周产出 £{out} · 产业原料 £{inp}（另财政物料 £{gov}）", {
            out: plannerFormatCompactMoney(tot.weeklyOutputValue),
            inp: plannerFormatCompactMoney(tot.productiveWeeklyInputValue ?? Math.max(0, tot.weeklyInputValue - tot.pureConsumptionWeeklyExpense)),
            gov: plannerFormatCompactMoney(tot.pureConsumptionWeeklyExpense),
          }))
        : escapeHtml(plannerT("board.economy.planner.kpiGdpSub", "周产出 £{out} · 周原料 £{inp}", {
            out: plannerFormatCompactMoney(tot.weeklyOutputValue),
            inp: plannerFormatCompactMoney(tot.weeklyInputValue),
          }))}</small>
    </article>
    <article class="planner-kpi-card" title="${escapeHtml(plannerT("board.economy.planner.kpiEfficiencyTip", "按建筑投入强度（建造力）与总雇佣人数折算的资本及人口效率"))}">
      <span class="planner-kpi-label">${escapeHtml(plannerT("board.economy.planner.kpiGdpPer100Cp", "每 100 建造力 GDP"))}</span>
      <strong class="planner-kpi-value">${escapeHtml(gdpPer100)}</strong>
      <small>${escapeHtml(plannerT("board.economy.planner.kpiGdpPerCap", "人均 GDP {val}", { val: gdpPerCap }))}</small>
    </article>
    <article class="planner-kpi-card" title="${escapeHtml(plannerT("board.economy.planner.kpiProductivityTip", "未扣工资时的单工人年净产值；填写估算周薪后下方显示估算周利润"))}">
      <span class="planner-kpi-label">${escapeHtml(plannerT("board.economy.planner.kpiProductivity", "平均人均年产值"))}</span>
      <strong class="planner-kpi-value">${escapeHtml(avgProd)}</strong>
      <small>${(() => {
        const hasGovExp = Number(tot.governmentWeeklyTotalExpense || 0) > 0;
        const hasGovGoods = Number(tot.pureConsumptionWeeklyExpense || 0) > 0;
        if (tot.estimatedWeeklyProfit !== null && tot.estimatedWeeklyProfit !== undefined) {
          return hasGovExp
            ? escapeHtml(plannerT("board.economy.planner.kpiProfitSubWithGov", "产业周利润 £{val} · 财政支出 £{gov}/周", {
                val: plannerFormatCompactMoney(tot.estimatedWeeklyProfit),
                gov: plannerFormatCompactMoney(tot.governmentWeeklyTotalExpense),
              }))
            : escapeHtml(plannerT("board.economy.planner.kpiProfitSub", "估算周利润 £{val}", { val: plannerFormatCompactMoney(tot.estimatedWeeklyProfit) }));
        }
        if (hasGovExp && Number(state.industryPlanner.avgWeeklyWage || 0) > 0) {
          return escapeHtml(plannerT("board.economy.planner.kpiGovCostOnlySub", "财政支出 £{gov}/周", {
            gov: plannerFormatCompactMoney(tot.governmentWeeklyTotalExpense),
          }));
        }
        return hasGovGoods
          ? escapeHtml(plannerT("board.economy.planner.kpiNetSubWithGov", "产业周净值 £{val}（另财政物料 £{gov}）", {
              val: plannerFormatCompactMoney(tot.productiveWeeklyNet ?? 0),
              gov: plannerFormatCompactMoney(tot.pureConsumptionWeeklyExpense),
            }))
          : escapeHtml(plannerT("board.economy.planner.kpiNetSub", "周净产值 £{val}", { val: plannerFormatCompactMoney(tot.weeklyNetValue) }));
      })()}</small>
    </article>
    <article class="planner-kpi-card">
      <span class="planner-kpi-label">${escapeHtml(plannerT("board.economy.planner.kpiEmployment", "总雇佣人数"))}</span>
      <strong class="planner-kpi-value">${escapeHtml(plannerFormatNumber(tot.totalEmployment, 0))}</strong>
      <small>${escapeHtml(plannerT("board.economy.planner.kpiHighQual", "高资质岗位占比 {pct}", { pct: hqPct }))}</small>
    </article>
    <article class="planner-kpi-card">
      <span class="planner-kpi-label">${escapeHtml(plannerT("board.economy.planner.kpiConstruction", "总建造力需求"))}</span>
      <strong class="planner-kpi-value">${escapeHtml(plannerFormatNumber(tot.totalConstructionPoints, 0))}</strong>
      <small>${escapeHtml(cpWeeks)}</small>
    </article>
  </div>${plannerRenderCompareBarHtml(computed)}`;
}

function plannerRenderSolvePreviewHtml() {
  const preview = state.industryPlanner.lastSolvePreview;
  if (!preview) return "";
  if (preview.alreadyBalanced) {
    return `<div class="planner-solve-preview is-balanced">
      <div class="planner-solve-head">
        <strong>${escapeHtml(plannerT("board.economy.planner.alreadyBalancedTitle", "产业链已完全自给平衡"))}</strong>
        <button type="button" class="planner-icon-btn" data-planner-dismiss-preview>×</button>
      </div>
      <p>${escapeHtml(plannerT("board.economy.planner.alreadyBalancedDesc", "当前所有可由上游建筑生产的商品均无净赤字。"))}</p>
    </div>`;
  }

  const warningText = preview.warnings.map((w) => {
    if (w === "leontief_singular") return plannerT("board.economy.planner.warnSingular", "部分生产路线存在线性奇异或自耗闭环，未能完全收敛。");
    if (w === "leontief_divergent") return plannerT("board.economy.planner.warnDivergent", "投入产出矩阵自耗系数过高导致发散，请检查所选生产方式。");
    return w;
  });

  const unresolvedText = (preview.unresolvedDeficits || []).map((d) => {
    const gName = plannerGoodName(d.goodKey);
    if (d.reason === "locked_producer") {
      return plannerT("board.economy.planner.unresolvedLocked", "{good}（缺口 {qty}，其上游建筑已被锁定）", { good: gName, qty: plannerFormatNumber(d.deficit, 1) });
    }
    if (d.reason === "no_producer") {
      return plannerT("board.economy.planner.unresolvedNoProducer", "{good}（缺口 {qty}，当前数据下无常规生产建筑）", { good: gName, qty: plannerFormatNumber(d.deficit, 1) });
    }
    return plannerT("board.economy.planner.unresolvedResidual", "{good}（剩余缺口 {qty}）", { good: gName, qty: plannerFormatNumber(d.deficit, 1) });
  });

  const calc = plannerCalc();
  const baseDefaultsCache = new Map();
  const itemsHtml = (preview.additions || []).map((add) => {
    const name = plannerBuildingName(add.building);
    let pmDiffNames = [];
    if (calc && add.building && Array.isArray(add.methodKeys)) {
      if (!baseDefaultsCache.has(add.buildingKey)) {
        baseDefaultsCache.set(
          add.buildingKey,
          calc.defaultMethodsForBuilding(add.building, productionMethodGroupByKey, productionMethodByKey),
        );
      }
      const baseMethods = baseDefaultsCache.get(add.buildingKey) || [];
      const groups = add.building.production_method_group_keys || [];
      for (let i = 0; i < add.methodKeys.length; i += 1) {
        const mk = add.methodKeys[i];
        const gk = groups[i];
        const kind = calc.classifyProductionMethodGroup(gk, i, productionMethodGroupByKey, productionMethodByKey);
        if (kind === "secondary" && mk && mk !== baseMethods[i]) {
          pmDiffNames.push(entityText(productionMethodByKey.get(mk), "name", mk));
        }
      }
    }
    const titleLabel = pmDiffNames.length ? `${name} · ${pmDiffNames.join(" / ")}` : name;
    const unavailTag = add.availableInStates === false
      ? ` <span class="planner-solve-unavail-tag">${escapeHtml(plannerT("board.economy.planner.solveUnavailableInStateTag", "所选州不可建（需外州供给）"))}</span>`
      : "";
    const reasons = plannerJoinList(add.reasonGoods.map((gk) => plannerGoodName(gk)));
    const exactNum = Number(add.exactDelta || 0);
    const detailText = exactNum <= 1e-6
      ? plannerT("board.economy.planner.solveItemDetailRounding", "补足 {goods} · 现 {cur} 级 → 建议 +{rounded} 级（整数配平联动）", {
          goods: reasons,
          cur: plannerFormatNumber(add.currentLevel, 1),
          rounded: add.roundedDelta,
        })
      : plannerT("board.economy.planner.solveItemDetail", "补足 {goods} · 现 {cur} 级 → 建议 +{rounded} 级（精确 +{exact}）", {
          goods: reasons,
          cur: plannerFormatNumber(add.currentLevel, 1),
          rounded: add.roundedDelta,
          exact: exactNum < 0.01 ? "<0.01" : plannerFormatNumber(exactNum, 2),
        });
    return `<div class="planner-solve-item${add.availableInStates === false ? " is-unavailable-state" : ""}">
      <img src="${economyAsset("buildings", add.buildingKey)}" alt="" aria-hidden="true">
      <div class="planner-solve-item-copy">
        <div class="planner-solve-item-title"><strong>${escapeHtml(titleLabel)}</strong>${unavailTag}</div>
        <small>${escapeHtml(detailText)}</small>
      </div>
    </div>`;
  }).join("");

  return `<div class="planner-solve-preview">
    <div class="planner-solve-head">
      <strong>${escapeHtml(plannerT("board.economy.planner.solvePreviewTitle", "列昂惕夫投入产出配平方案（迭代 {iter} 轮）", { iter: preview.iterations }))}</strong>
      <button type="button" class="planner-icon-btn" data-planner-dismiss-preview>×</button>
    </div>
    ${itemsHtml ? `<div class="planner-solve-list">${itemsHtml}</div>` : ""}
    ${warningText.length ? `<p class="planner-solve-warn">${escapeHtml(warningText.join(" "))}</p>` : ""}
    ${unresolvedText.length ? `<p class="planner-solve-warn">${escapeHtml(plannerT("board.economy.planner.unresolvedPrefix", "未能自动补齐：") + unresolvedText.join("；"))}</p>` : ""}
    <div class="planner-solve-actions">
      ${preview.additions?.length ? `<button type="button" class="planner-btn-primary" data-planner-apply-solve="rounded">${escapeHtml(plannerT("board.economy.planner.applyRounded", "应用整数方案（推荐）"))}</button>
      <button type="button" class="planner-btn-secondary" data-planner-apply-solve="exact">${escapeHtml(plannerT("board.economy.planner.applyExact", "应用精确小数"))}</button>` : ""}
      <button type="button" class="planner-btn-ghost" data-planner-dismiss-preview>${escapeHtml(plannerT("ui.cancel", "取消"))}</button>
    </div>
  </div>`;
}

function plannerRenderGoodsBalanceHtml(computed) {
  const calc = plannerCalc();
  const p = state.industryPlanner;
  const rows = computed?.summary?.goodsBalance || [];
  const filter = p.goodsFilter || "all";
  const filtered = rows.filter((r) => {
    if (filter === "deficit") return r.net < -1e-6;
    if (filter === "surplus") return r.net > 1e-6;
    return true;
  });

  const deficitCount = rows.filter((r) => r.net < -1e-6).length;
  const catalog = calc.buildGoodProducerCatalog({
    buildings,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    techEraMax: p.techEraPreset ? Number(p.techEraPreset) : null,
    technologyByKey,
    automationMode: p.automationPreset || "keep",
    activePrinciples: p.activePrinciples || [],
    stateRegionsSelected: computed?.selectedRegions || [],
  });

  const routeOptions = [...catalog.entries()]
    .filter(([, list]) => list.length > 1)
    .filter(([gk]) => rows.some((r) => r.goodKey === gk) || p.producerOverrides?.[gk]);

  const routeHtml = routeOptions.length ? `<details class="planner-subfold" data-planner-routes-panel${p.routesPanelOpen ? " open" : ""}>
    <summary>${escapeHtml(plannerT("board.economy.planner.producerRoutesTitle", "多产线商品默认上游（{count} 项可切换）", { count: routeOptions.length }))}</summary>
    <div class="planner-routes-grid">${routeOptions.map(([gk, list]) => {
      const currentVal = p.producerOverrides?.[gk] || list[0].routeId;
      return `<label class="planner-route-item">
        <span><img src="${economyAsset("goods", gk)}" alt="" aria-hidden="true">${escapeHtml(plannerGoodName(gk))}</span>
        <select data-planner-producer-override="${escapeHtml(gk)}">${list.map((opt) => {
          const pmObj = opt.switchedMethodKey ? productionMethodByKey.get(opt.switchedMethodKey) : null;
          const pmSuffix = pmObj ? ` · ${entityText(pmObj, "name", opt.switchedMethodKey)}` : "";
          const unavailSuffix = opt.availableInStates === false
            ? ` ${plannerT("board.economy.planner.routeUnavailableHere", "（当地不可建）")}`
            : "";
          const selected = opt.routeId === currentVal || opt.buildingKey === currentVal;
          return `<option value="${escapeHtml(opt.routeId)}"${selected ? " selected" : ""}>${escapeHtml(plannerBuildingName(opt.building) + pmSuffix)} (+${escapeHtml(plannerFormatNumber(opt.netPerLevel, 1))})${escapeHtml(unavailSuffix)}</option>`;
        }).join("")}</select>
      </label>`;
    }).join("")}</div>
  </details>` : "";

  const tableHtml = filtered.length ? `<div class="planner-goods-table-wrap"><table class="planner-goods-table">
    <thead>
      <tr>
        <th>${escapeHtml(plannerT("board.economy.planner.colGood", "商品"))}</th>
        <th>${escapeHtml(plannerT("board.economy.planner.colInput", "消耗"))}</th>
        <th>${escapeHtml(plannerT("board.economy.planner.colOutput", "产出"))}</th>
        <th>${escapeHtml(plannerT("board.economy.planner.colNet", "净供需"))}</th>
        <th>${escapeHtml(plannerT("board.economy.planner.colValue", "周价值"))}</th>
        <th></th>
      </tr>
    </thead>
    <tbody>
      ${filtered.map((r) => {
        const gUrl = typeof buildAppUrl === "function" ? buildAppUrl(`/goods/${encodeURIComponent(r.goodKey)}`) : `#/goods/${encodeURIComponent(r.goodKey)}`;
        const netClass = r.net < -1e-6 ? "is-deficit" : (r.net > 1e-6 ? "is-surplus" : "is-even");
        const isNonBalanced = Boolean(calc.NON_BALANCED_GOODS?.has(r.goodKey));
        const localBadge = r.isLocal ? `<span class="planner-local-tag" title="${escapeHtml(plannerT("board.economy.planner.localGoodTip", "地方商品无法跨州市场调配"))}">${escapeHtml(plannerT("board.economy.planner.localGoodTag", "地方"))}</span>` : "";
        const derivedBadge = isNonBalanced ? `<span class="planner-derived-tag" title="${escapeHtml(plannerT("board.economy.planner.urbanDerivedTip", "服务主要由城镇中心衍生，本模拟器不参与自动配平"))}">${escapeHtml(plannerT("board.economy.planner.urbanDerivedTag", "城镇衍生"))}</span>` : "";
        const canTopUp = r.net < -1e-6 && !isNonBalanced && (catalog.get(r.goodKey) || []).length > 0;
        return `<tr class="${netClass}">
          <td><a class="planner-good-link" href="${escapeHtml(gUrl)}"><img src="${economyAsset("goods", r.goodKey)}" alt="" aria-hidden="true"><span>${escapeHtml(plannerGoodName(r.goodKey))}</span></a>${localBadge}${derivedBadge}</td>
          <td>${escapeHtml(plannerFormatNumber(r.input, 1))}</td>
          <td>${escapeHtml(plannerFormatNumber(r.output, 1))}</td>
          <td class="planner-net-cell ${netClass}">${escapeHtml(plannerFormatSigned(r.net, 1))}</td>
          <td>£${escapeHtml(plannerFormatSigned(r.netValue, 0))}</td>
          <td>${canTopUp ? `<button type="button" class="planner-mini-btn" data-planner-topup-good="${escapeHtml(r.goodKey)}" data-planner-topup-amt="${escapeHtml(String(-r.net))}">${escapeHtml(plannerT("board.economy.planner.topUp", "补足"))}</button>` : ""}</td>
        </tr>`;
      }).join("")}
    </tbody>
  </table></div>` : `<p class="planner-muted-note">${escapeHtml(plannerT("board.economy.planner.noGoodsRows", "当前筛选下没有商品记录。"))}</p>`;

  return `<section class="planner-panel" data-planner-goods-panel>
    <div class="planner-panel-head">
      <div>
        <h3>${escapeHtml(plannerT("board.economy.planner.goodsBalanceTitle", "商品净供需平衡"))}</h3>
        <small>${escapeHtml(deficitCount > 0
          ? (deficitCount === 1
              ? plannerT("board.economy.planner.deficitBadgeOne", "存在 1 项商品赤字")
              : plannerT("board.economy.planner.deficitBadge", "存在 {count} 项商品赤字", { count: deficitCount }))
          : plannerT("board.economy.planner.balancedBadge", "全部商品无赤字"))}</small>
      </div>
      <div class="planner-panel-actions">
        ${p.undoSnapshot ? `<button type="button" class="planner-btn-ghost" data-planner-undo-solve>${escapeHtml(plannerT("board.economy.planner.undoSolve", "撤销配平"))}</button>` : ""}
        <button type="button" class="planner-btn-primary" data-planner-solve-leontief>${escapeHtml(plannerT("board.economy.planner.solveUpstream", "一键配平上游"))}</button>
      </div>
    </div>
    ${plannerRenderSolvePreviewHtml()}
    <div class="planner-filter-pills">
      ${[
        ["all", plannerT("board.economy.planner.filterAll", "全部 ({count})", { count: rows.length })],
        ["deficit", plannerT("board.economy.planner.filterDeficit", "仅赤字 ({count})", { count: deficitCount })],
        ["surplus", plannerT("board.economy.planner.filterSurplus", "仅盈余 ({count})", { count: rows.filter((r) => r.net > 1e-6).length })],
      ].map(([key, label]) => `<button type="button" class="planner-pill-btn${filter === key ? " is-active" : ""}" data-planner-goods-filter="${key}">${escapeHtml(label)}</button>`).join("")}
    </div>
    ${routeHtml}
    ${tableHtml}
  </section>`;
}

function plannerRenderEfficiencyRankingHtml(computed) {
  const rows = computed?.summary?.rows || [];
  const totalGdp = computed?.summary?.totals?.annualGdp || 0;
  const sortBy = state.industryPlanner.efficiencySortBy || "gdp";
  const badges = plannerEntryDisplayBadges(state.industryPlanner.entries);

  const metricValue = (m) => {
    if (sortBy === "gdpPer100Cp") return m.gdpPer100Construction ?? -1;
    if (sortBy === "productivity") return m.productivity ?? -1e9;
    if (sortBy === "employment") return m.totalEmployment ?? 0;
    return m.annualGdp ?? 0;
  };

  const sorted = rows.slice().sort((a, b) => metricValue(b.metrics) - metricValue(a.metrics));
  const maxVal = sorted.length ? Math.max(1, ...sorted.map((r) => Math.max(0, metricValue(r.metrics)))) : 1;

  const formatPrimary = (m) => {
    if (sortBy === "gdpPer100Cp") return m.gdpPer100Construction === null ? "—" : `£${plannerFormatCompactMoney(m.gdpPer100Construction)}`;
    if (sortBy === "productivity") return m.productivity === null ? "—" : `£${plannerFormatNumber(m.productivity, 1)}`;
    if (sortBy === "employment") return `${plannerFormatNumber(m.totalEmployment, 0)}`;
    const share = totalGdp > 0 ? ` (${plannerFormatPercent(m.annualGdp / totalGdp, 1)})` : "";
    return `£${plannerFormatCompactMoney(m.annualGdp)}${share}`;
  };

  return `<section class="planner-panel" data-planner-ranking-panel>
    <div class="planner-panel-head">
      <div>
        <h3>${escapeHtml(plannerT("board.economy.planner.rankingTitle", "建筑效益与 GDP 贡献排行"))}</h3>
        <small>${escapeHtml(plannerT("board.economy.planner.rankingSub", "对比编队内各厂矿的增值贡献、建造力回报与人均效率"))}</small>
      </div>
    </div>
    <div class="planner-filter-pills">
      ${[
        ["gdp", plannerT("board.economy.planner.rankByGdp", "年化 GDP")],
        ["gdpPer100Cp", plannerT("board.economy.planner.rankByCp", "每 100 建造力 GDP")],
        ["productivity", plannerT("board.economy.planner.rankByProd", "人均年产值")],
        ["employment", plannerT("board.economy.planner.rankByEmp", "雇佣人数")],
      ].map(([key, label]) => `<button type="button" class="planner-pill-btn${sortBy === key ? " is-active" : ""}" data-planner-rank-sort="${key}">${escapeHtml(label)}</button>`).join("")}
    </div>
    ${sorted.length ? `<div class="planner-rank-list">${sorted.map((row) => {
      const val = Math.max(0, metricValue(row.metrics));
      const barPct = maxVal > 0 ? (val / maxVal) * 100 : 0;
      const seq = badges.get(row.entry.id);
      return `<div class="planner-rank-row">
        <div class="planner-rank-meta">
          <span class="planner-rank-name"><img src="${economyAsset("buildings", row.building.key)}" alt="" aria-hidden="true">${escapeHtml(plannerBuildingName(row.building))}${seq ? ` <em>${escapeHtml(seq)}</em>` : ""} <small>Lv.${escapeHtml(plannerFormatNumber(row.entry.level, 1))}</small></span>
          <strong>${escapeHtml(formatPrimary(row.metrics))}</strong>
        </div>
        <div class="planner-bar-track"><span class="planner-bar-fill" style="width:${Math.min(100, Math.max(val > 0 ? 2 : 0, barPct)).toFixed(1)}%"></span></div>
      </div>`;
    }).join("")}</div>` : `<p class="planner-muted-note">${escapeHtml(plannerT("ui.none", "无"))}</p>`}
  </section>`;
}

function plannerRenderEmploymentHtml(computed) {
  const summary = computed?.summary;
  if (!summary) return "";
  const pops = summary.employmentByPop || [];
  const total = summary.totals.totalEmployment || 0;
  return `<section class="planner-panel">
    <div class="planner-panel-head">
      <div>
        <h3>${escapeHtml(plannerT("board.economy.planner.employmentTitle", "人群职业结构"))}</h3>
        <small>${escapeHtml(plannerT("board.economy.planner.employmentSub", "总计 {total} 人 · 关键高资质职业 {hq} 人（{pct}）", {
          total: plannerFormatNumber(total, 0),
          hq: plannerFormatNumber(summary.totals.highQualificationCount, 0),
          pct: plannerFormatPercent(summary.totals.highQualificationShare, 1),
        }))}</small>
      </div>
    </div>
    ${pops.length ? `<div class="planner-pop-list">${pops.map((row) => {
      const pct = total > 0 ? (row.count / total) * 100 : 0;
      return `<div class="planner-pop-row${row.isHighQualification ? " is-hq" : ""}">
        <div class="planner-pop-meta">
          <span class="planner-pop-name"><img src="${economyAsset("pops", row.popKey)}" alt="" aria-hidden="true">${escapeHtml(plannerPopName(row.popKey))}${row.isHighQualification ? `<em class="planner-hq-dot">${escapeHtml(plannerT("board.economy.planner.hqBadge", "资质重点"))}</em>` : ""}</span>
          <span>${escapeHtml(plannerFormatNumber(row.count, 0))} (${escapeHtml(plannerFormatNumber(pct, 1))}%)</span>
        </div>
        <div class="planner-bar-track"><span class="planner-bar-fill" style="width:${Math.min(100, Math.max(2, pct)).toFixed(1)}%"></span></div>
      </div>`;
    }).join("")}</div>` : `<p class="planner-muted-note">${escapeHtml(plannerT("ui.none", "无"))}</p>`}
  </section>`;
}

function plannerComputeInfraRailwayPlan(computed) {
  const calc = plannerCalc();
  const tot = computed?.summary?.totals;
  const p = state.industryPlanner;
  if (!calc || !tot || tot.netInfrastructure >= -1e-4) return null;
  return calc.computeRailwayLevelsForInfraDeficit({
    deficitInfra: -tot.netInfrastructure,
    buildingByKey: buildingRecordByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    buildingGroupByKey,
    technologyByKey,
    techEraMax: p.techEraPreset ? Number(p.techEraPreset) : null,
    automationMode: p.automationPreset || "keep",
    activePrinciples: p.activePrinciples || [],
    stateInfrastructureMult: tot.stateInfrastructureMult || 0,
    entries: p.entries || [],
  });
}

function plannerRenderByproductsHtml(computed) {
  const tot = computed?.summary?.totals;
  if (!tot) return "";
  const railwayPlan = plannerComputeInfraRailwayPlan(computed);
  const netInfra = Number(tot.netInfrastructure || 0);
  const infraClass = netInfra < -1e-4 ? "is-infra-deficit" : (netInfra > 1e-4 ? "is-infra-ok" : "");
  const infraDisplay = plannerT("board.economy.planner.bpInfraBalanceVal", "{sup} 供 / {use} 耗（净 {net}）", {
    sup: plannerFormatNumber(tot.totalInfrastructureSupply, 1),
    use: plannerFormatNumber(tot.totalInfrastructureUsage, 1),
    net: plannerFormatSigned(netInfra, 1),
  });
  const items = [
    [plannerT("board.economy.planner.bpConstruction", "建造力产出"), plannerFormatNumber(tot.totalConstructionOutput, 1), ""],
    [plannerT("board.economy.planner.bpStateConstrMult", "州建造效率加成"), plannerFormatPercent(tot.totalStateConstructionMult, 1), ""],
    [plannerT("board.economy.planner.bpInfraBalance", "基础设施净余额"), infraDisplay, infraClass],
    [plannerT("board.economy.planner.bpPollution", "污染排放"), plannerFormatSigned(tot.totalPollution, 1), ""],
    [plannerT("board.economy.planner.bpBureaucracy", "行政力产出"), plannerFormatSigned(tot.totalBureaucracy, 1), ""],
    [plannerT("board.economy.planner.bpInnovation", "每周创新力"), plannerFormatSigned(tot.totalInnovation, 1), ""],
    [plannerT("board.economy.planner.bpMinting", "铸币收入"), plannerFormatSigned(tot.totalMinting, 1), ""],
    [plannerT("board.economy.planner.bpPrestige", "威望产出"), plannerFormatSigned(tot.totalPrestige, 1), ""],
  ];
  const fixBtn = railwayPlan && railwayPlan.levelsNeeded > 0
    ? `<button type="button" class="planner-mini-btn planner-infra-fix-btn" data-planner-topup-infra>+${railwayPlan.levelsNeeded} ${escapeHtml(plannerT("board.economy.planner.fixInfraRail", "铁路补基建"))}</button>`
    : "";
  return `<section class="planner-panel">
    <div class="planner-panel-head">
      <h3>${escapeHtml(plannerT("board.economy.planner.byproductsTitle", "副产物与国家/州级修正"))}</h3>
      ${fixBtn ? `<div class="planner-byproducts-head-actions">${fixBtn}</div>` : ""}
    </div>
    <dl class="planner-byproducts-grid">${items.map(([label, val, cls]) => `<div class="${cls}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(val)}</dd></div>`).join("")}</dl>
  </section>`;
}

function plannerRenderAdvancedSimHtml(computed) {
  const p = state.industryPlanner;
  const rows = computed?.summary?.goodsBalance || [];
  const tot = computed?.summary?.totals;
  const activeOffsets = Object.values(p.priceOffsets || {}).filter((v) => Number(v) !== 0).length;
  const isOpen = Boolean(p.advancedPanelOpen || activeOffsets > 0 || Number(p.avgWeeklyWage || 0) > 0);
  const profitText = tot?.estimatedWeeklyProfit !== null && tot?.estimatedWeeklyProfit !== undefined
    ? `£${plannerFormatCompactMoney(tot.estimatedWeeklyProfit)}`
    : plannerT("board.economy.planner.profitUnset", "未设周薪");
  return `<details class="planner-panel planner-advanced-fold" data-planner-advanced-panel${isOpen ? " open" : ""}>
    <summary class="planner-panel-head">
      <div>
        <h3>${escapeHtml(plannerT("board.economy.planner.advancedTitle", "高级模拟：价格偏移与工资测算"))}</h3>
        <small>${escapeHtml(plannerT("board.economy.planner.advancedHint", "默认采用基准价（0%）；展开可调节价格波动（-75% ~ +75%）与估算平均周薪"))}</small>
      </div>
    </summary>
    <div class="planner-advanced-body">
      ${tot ? `<div class="planner-adv-live-summary">
        <span>${escapeHtml(plannerT("board.economy.planner.advLiveGdpLabel", "当前模拟 GDP"))}：<strong data-planner-adv-gdp>£${escapeHtml(plannerFormatCompactMoney(tot.annualGdp))}</strong></span>
        <span>${escapeHtml(plannerT("board.economy.planner.advLiveProfitLabel", "估算周利润"))}：<strong data-planner-adv-profit>${escapeHtml(profitText)}</strong></span>
        ${(Number(tot.pureConsumptionWeeklyExpense || 0) > 0 || Number(tot.governmentEmployment || 0) > 0)
          ? `<span>${escapeHtml(plannerT("board.economy.planner.advLiveGovCostLabel", "财政物料与薪资"))}：<strong data-planner-adv-gov-cost>£${escapeHtml(plannerFormatCompactMoney(tot.governmentWeeklyTotalExpense ?? tot.pureConsumptionWeeklyExpense ?? 0))}</strong></span>`
          : ""}
      </div>` : ""}
      <div class="planner-wage-row">
        <label>
          <span>${escapeHtml(plannerT("board.economy.planner.avgWeeklyWage", "估算平均周薪（£/人/周）"))}</span>
          <input type="number" min="0" max="50" step="0.01" value="${Number(p.avgWeeklyWage || 0) > 0 ? escapeHtml(String(p.avgWeeklyWage)) : ""}" placeholder="${escapeHtml(plannerT("board.economy.planner.wagePlaceholder", "未设（如 0.08）"))}" data-planner-wage>
          <small class="planner-wage-scale-hint">${escapeHtml(plannerT("board.economy.planner.wageScaleHint", "维3常规工人年薪约 £1 ~ £10，折合周薪约 £0.02 ~ £0.20/人/周"))}</small>
        </label>
        <button type="button" class="planner-btn-ghost" data-planner-reset-prices>${escapeHtml(plannerT("board.economy.planner.resetPrices", "重置为基准价"))}</button>
      </div>
      ${rows.length ? `<div class="planner-price-grid">${rows.map((r) => {
        const offset = Number(p.priceOffsets?.[r.goodKey] || 0);
        const effPrice = plannerFormatNumber(r.effectivePrice, 1);
        return `<div class="planner-price-row">
          <div class="planner-price-label">
            <img src="${economyAsset("goods", r.goodKey)}" alt="" aria-hidden="true">
            <span>${escapeHtml(plannerGoodName(r.goodKey))}</span>
            <small data-planner-price-val="${escapeHtml(r.goodKey)}">£${escapeHtml(effPrice)}${r.fixedPrice ? ` (${escapeHtml(plannerT("board.economy.planner.fixedPriceTag", "固定价"))})` : ""}</small>
          </div>
          <div class="planner-price-ctrl">
            <input type="range" min="-75" max="75" step="5" value="${escapeHtml(String(offset))}" data-planner-price-offset="${escapeHtml(r.goodKey)}"${r.fixedPrice ? " disabled" : ""}>
            <span data-planner-price-pct="${escapeHtml(r.goodKey)}">${escapeHtml(offset > 0 ? `+${offset}%` : `${offset}%`)}</span>
          </div>
        </div>`;
      }).join("")}</div>` : `<p class="planner-muted-note">${escapeHtml(plannerT("board.economy.planner.noPriceGoods", "先添加建筑后可调整相关商品价格。"))}</p>`}
    </div>
  </details>`;
}

function plannerRenderStateCandidatesHtml() {
  const p = state.industryPlanner;
  const query = plannerNormalizeSearchText(p.stateSearch);
  if (!query) return "";
  const indexes = plannerEnsureSearchIndexes();
  const selectedSet = new Set(p.selectedStateKeys || []);

  const countryMatches = (countries || [])
    .filter((c) => c?.tag && (indexes.startingStateCountByTag?.get(c.tag) || 0) > 0 && (indexes.countries.get(c.tag) || "").includes(query))
    .slice(0, 4);

  const stateMatches = (landStateRegions || [])
    .filter((sr) => !selectedSet.has(sr.key) && (indexes.states.get(sr.key) || "").includes(query))
    .slice(0, 8);

  if (!countryMatches.length && !stateMatches.length) {
    return `<p class="planner-muted-note">${escapeHtml(plannerT("board.economy.planner.noStateMatches", "未找到匹配的州或国家。"))}</p>`;
  }

  const countryHtml = countryMatches.map((c) => {
    const ownedCount = indexes.startingStateCountByTag?.get(c.tag) || 0;
    return `<button type="button" class="planner-state-cand is-country" data-planner-bind-country-states="${escapeHtml(c.tag)}">
      <span class="cs-tag-mono">${escapeHtml(c.tag)}</span>
      <span>${escapeHtml(plannerT("board.economy.planner.bindCountryStatesCount", "加入 {name} 开局全部州（{count} 州）", { name: plannerCountryName(c), count: ownedCount }))}</span>
    </button>`;
  }).join("");

  const stateHtml = stateMatches.map((sr) => {
    return `<button type="button" class="planner-state-cand" data-planner-add-state="${escapeHtml(sr.key)}">
      <span>${escapeHtml(plannerStateName(sr))}</span>
      <small>${escapeHtml(plannerT("board.economy.planner.statePreviewMeta", "人口 {pop} · 可耕地 {arable}", {
        pop: plannerFormatCompactMoney(sr.starting_population || 0),
        arable: sr.arable_land || 0,
      }))}</small>
    </button>`;
  }).join("");

  return `${countryHtml}${stateHtml}`;
}

function plannerRenderStateConstraintHtml(computed) {
  const p = state.industryPlanner;
  const check = computed?.stateCheck;
  const selectedRegions = computed?.selectedRegions || [];
  const isOpen = Boolean(p.statePanelOpen || selectedRegions.length > 0);

  const selectedChips = selectedRegions.map((sr) => {
    return `<button type="button" class="planner-bound-state-chip" data-planner-remove-state="${escapeHtml(sr.key)}">
      <span>${escapeHtml(plannerStateName(sr))}</span>
      <span aria-hidden="true">×</span>
    </button>`;
  }).join("");

  let bodyHtml = "";
  if (check) {
    const popPct = check.population > 0 ? (check.totalEmployment / check.population) * 100 : 100;
    const arablePct = check.arableLand > 0 ? (check.arableUsed / check.arableLand) * 100 : (check.arableUsed > 0 ? 100 : 0);
    const statusText = (status) => {
      if (status === "over") return plannerT("board.economy.planner.statusOver", "超限");
      if (status === "unavailable") return plannerT("board.economy.planner.statusUnavailable", "无此资源");
      if (status === "tight") return plannerT("board.economy.planner.statusTight", "偏紧");
      return plannerT("board.economy.planner.statusOk", "充裕");
    };

    const multiStateNote = check.stateCount > 1
      ? `<p class="planner-multi-state-note">${escapeHtml(plannerT("board.economy.planner.multiStateNote", "多州联合校验按资源与人口总和计算；游戏内规模经济与地方商品（电力/运输/服务）按单州独立结算。"))}</p>`
      : "";

    const unavailableChecks = check.resourceChecks.filter((rc) => rc.status === "unavailable").map((rc) => {
      const b = buildingRecordByKey.get(rc.buildingKey);
      return `<div class="planner-check-row is-unavailable">
        <div class="planner-check-head">
          <span><img src="${economyAsset("buildings", rc.buildingKey)}" alt="" aria-hidden="true">${escapeHtml(plannerBuildingName(b))}</span>
          <strong>${escapeHtml(plannerFormatNumber(rc.used, 1))} / 0 · ${escapeHtml(statusText("unavailable"))}</strong>
        </div>
        <div class="planner-bar-track"><span class="planner-bar-fill is-unavailable" style="width:100%"></span></div>
      </div>`;
    }).join("");

    const availableRows = (check.availableResources || []).map((res) => {
      const b = buildingRecordByKey.get(res.buildingKey);
      const pct = res.limit > 0 ? (res.used / res.limit) * 100 : 0;
      const discTag = res.isDiscoverable ? `<em class="planner-disc-tag">${escapeHtml(plannerT("board.economy.planner.discoverableTag", "待勘探"))}</em>` : "";
      return `<div class="planner-state-res-row is-${escapeHtml(res.status)}">
        <div class="planner-state-res-main">
          <div class="planner-check-head">
            <span><img src="${economyAsset("buildings", res.buildingKey)}" alt="" aria-hidden="true">${escapeHtml(plannerBuildingName(b))}${discTag}</span>
            <strong>${escapeHtml(plannerFormatNumber(res.used, 1))} / ${escapeHtml(String(res.limit))} (${escapeHtml(plannerT("board.economy.planner.remainingLabel", "余 {val}", { val: plannerFormatNumber(res.remaining, 1) }))}) · ${escapeHtml(statusText(res.status))}</strong>
          </div>
          <div class="planner-bar-track"><span class="planner-bar-fill is-${escapeHtml(res.status)}" style="width:${Math.min(100, Math.max(res.used > 0 ? 2 : 0, pct)).toFixed(1)}%"></span></div>
        </div>
        <div class="planner-state-res-actions">
          <button type="button" class="planner-mini-btn${res.status === "over" ? " is-over-action" : ""}" data-planner-state-add-res="${escapeHtml(res.buildingKey)}">+1</button>
          ${res.remaining > 0 ? `<button type="button" class="planner-mini-btn" data-planner-state-fill-res="${escapeHtml(res.buildingKey)}" data-planner-state-fill-target="${escapeHtml(String(res.limit))}">${escapeHtml(plannerT("board.economy.planner.fillCap", "拉满"))}</button>` : ""}
        </div>
      </div>`;
    }).join("");

    const calc = plannerCalc();
    const levelByBuilding = new Map();
    for (const entry of p.entries || []) {
      levelByBuilding.set(entry.buildingKey, (levelByBuilding.get(entry.buildingKey) || 0) + Number(entry.level || 0));
    }
    const arableRemaining = Math.max(0, check.arableLand - check.arableUsed);
    const arableItems = (check.availableArableBuildings || [])
      .map((bKey) => buildingRecordByKey.get(bKey))
      .filter((b) => b && !calc?.SUBSISTENCE_BUILDING_GROUPS?.has(b.building_group?.key || ""));
    const arableGridHtml = arableItems.length
      ? `<div class="planner-state-arable-list">
          <div class="planner-state-arable-head">
            <h4>${escapeHtml(plannerT("board.economy.planner.stateArableHeading", "州内可建农业建筑（余 {rem} 可耕地 · 点按 +1）", { rem: plannerFormatNumber(arableRemaining, 1) }))}</h4>
          </div>
          <div class="planner-state-arable-grid">${arableItems.map((b) => {
            const activeLvl = levelByBuilding.get(b.key) || 0;
            return `<button type="button" class="planner-state-arable-chip${activeLvl > 0 ? " is-active" : ""}" data-planner-state-add-arable="${escapeHtml(b.key)}">
              <img src="${economyAsset("buildings", b.key)}" alt="" aria-hidden="true">
              <span>${escapeHtml(plannerBuildingName(b))}</span>
              ${activeLvl > 0 ? `<em class="planner-chip-lvl">${escapeHtml(plannerFormatNumber(activeLvl, 1))}</em>` : ""}
              <small>+1</small>
            </button>`;
          }).join("")}</div>
        </div>`
      : "";

    const arableWarning = check.arableUnsupported.length
      ? `<p class="planner-solve-warn">${escapeHtml(plannerT("board.economy.planner.arableUnsupported", "所选州不支持以下农业建筑：{names}", {
          names: plannerJoinList(check.arableUnsupported.map((k) => plannerBuildingName(buildingRecordByKey.get(k)))),
        }))}</p>`
      : "";

    const stateTpMods = calc?.extractStateTraitThroughputModifiers ? calc.extractStateTraitThroughputModifiers(selectedRegions) : [];
    const stateOutMods = calc?.extractStateTraitGoodOutputModifiers ? calc.extractStateTraitGoodOutputModifiers(selectedRegions) : [];
    const stateEmpMods = calc?.extractStateTraitEmployeeModifiers ? calc.extractStateTraitEmployeeModifiers(selectedRegions) : [];
    const stateInfraConstrMods = calc?.extractStateTraitInfraAndConstructionModifiers
      ? calc.extractStateTraitInfraAndConstructionModifiers(selectedRegions)
      : [];
    const hasTraitEffects = stateTpMods.length > 0 || stateOutMods.length > 0 || stateEmpMods.length > 0 || stateInfraConstrMods.length > 0;
    const traitsApplied = plannerShouldApplyStateTraits(p, selectedRegions);
    const traitsHtml = check.traits.length
      ? `<div class="planner-traits-block">
          <div class="planner-traits-row"><span>${escapeHtml(plannerT("board.economy.planner.stateTraitsLabel", "地区特质："))}</span>${check.traits.map((tr) => {
            const name = entityText(tr, "name", tr.key);
            const mods = (tr.modifiers || []).map((mod) => entityText(mod, "summary", "")).filter(Boolean);
            const shortMod = mods.slice(0, 2).join("；");
            return `<span class="planner-trait-pill" title="${escapeHtml(mods.join("；"))}">${escapeHtml(name)}${shortMod ? ` · ${escapeHtml(shortMod)}` : ""}</span>`;
          }).join("")}</div>
          ${hasTraitEffects ? `<label class="planner-state-traits-toggle">
            <input type="checkbox"${traitsApplied ? " checked" : ""} data-planner-toggle-state-traits>
            <span>${escapeHtml(stateEmpMods.length > 0
              ? plannerT("board.economy.planner.applyStateTraitsWithEmpLabel", "计入地区特质加成（吞吐 {tpCount} · 产出 {outCount} · 就业 {empCount} · 基建/建造 {stateCount}；单州默认开启）", {
                  tpCount: stateTpMods.length,
                  outCount: stateOutMods.length,
                  empCount: stateEmpMods.length,
                  stateCount: stateInfraConstrMods.length,
                })
              : (stateInfraConstrMods.length > 0
                ? plannerT("board.economy.planner.applyStateTraitsFullLabel", "计入地区特质加成（吞吐 {tpCount} · 产出 {outCount} · 基建/建造 {stateCount}；单州默认开启）", {
                    tpCount: stateTpMods.length,
                    outCount: stateOutMods.length,
                    stateCount: stateInfraConstrMods.length,
                  })
                : plannerT("board.economy.planner.applyStateTraitsWithOutputLabel", "计入地区特质加成（吞吐量 {tpCount} 条 · 产出乘数 {outCount} 条；单州默认开启，多州默认关闭以免跨州混算）", {
                    tpCount: stateTpMods.length,
                    outCount: stateOutMods.length,
                  })))}</span>
          </label>` : `<small class="planner-traits-note">${escapeHtml(plannerT("board.economy.planner.stateTraitsNoTpNote", "所选州特质不涉及直接吞吐量修正（基础设施/价格接入特质仅作展示）"))}</small>`}
        </div>`
      : "";

    const tot = computed?.summary?.totals;
    const infraSupply = Number(tot?.totalInfrastructureSupply || 0);
    const infraUsage = Number(tot?.totalInfrastructureUsage || 0);
    const infraNet = Number(tot?.netInfrastructure || 0);
    const infraPct = infraSupply > 0 ? (infraUsage / infraSupply) * 100 : (infraUsage > 0 ? 100 : 0);
    const infraStatus = infraNet < -1e-4 ? "over" : (infraPct > 85 ? "tight" : "ok");
    const stateRailPlan = plannerComputeInfraRailwayPlan(computed);

    const autoSub = computed?.autoSubsistence;
    let subsistenceHtml = "";
    if (autoSub && autoSub.arableLand > 0) {
      const subRows = autoSub.summary?.rows || [];
      const subGoods = (autoSub.summary?.goodsBalance || []).filter((g) => g.output > 1e-4);
      const subBuildingsHtml = subRows.map((sr) => {
        const bName = plannerBuildingName(sr.building);
        return `<div class="planner-subsistence-row">
          <span class="planner-subsistence-name"><img src="${economyAsset("buildings", sr.building.key)}" alt="" aria-hidden="true"><strong>${escapeHtml(bName)}</strong> <em>Lv.${escapeHtml(plannerFormatNumber(sr.entry.level, 1))}</em></span>
          <span class="planner-subsistence-meta">${escapeHtml(plannerT("board.economy.planner.subsistenceEmpCount", "{emp} 雇佣", { emp: plannerFormatCompactMoney(sr.metrics.totalEmployment) }))} · GDP £${escapeHtml(plannerFormatCompactMoney(sr.metrics.annualGdp))}</span>
        </div>`;
      }).join("");
      const subGoodsHtml = subGoods.map((g) => `<span class="planner-industry-pill">${escapeHtml(plannerGoodName(g.goodKey))} +${escapeHtml(plannerFormatNumber(g.output, 1))}</span>`).join("");
      subsistenceHtml = `<div class="planner-subsistence-box" data-planner-subsistence-box>
        <div class="planner-subsistence-head">
          <strong>${escapeHtml(plannerT("board.economy.planner.subsistenceBoxTitle", "空余可耕地自给农场估算"))}</strong>
          <span>${escapeHtml(plannerT("board.economy.planner.subsistenceFreeLand", "空余可耕地 {free} / {total}", {
            free: plannerFormatNumber(autoSub.arableFree, 1),
            total: plannerFormatNumber(autoSub.arableLand, 0),
          }))}</span>
        </div>
        ${subBuildingsHtml ? `<div class="planner-subsistence-buildings">${subBuildingsHtml}</div>` : ""}
        ${subGoodsHtml ? `<div class="planner-subsistence-goods">${subGoodsHtml}</div>` : ""}
        <label class="planner-subsistence-toggle">
          <input type="checkbox"${p.includeAutoSubsistence ? " checked" : ""} data-planner-toggle-auto-subsistence>
          <span>${escapeHtml(plannerT("board.economy.planner.subsistenceToggleLabel", "将空余可耕地自给产出并入总供需、GDP 与上游配平"))}</span>
        </label>
      </div>`;
    }

    bodyHtml = `<div class="planner-state-checks">
      ${multiStateNote}
      <div class="planner-check-row is-${escapeHtml(check.populationStatus)}">
        <div class="planner-check-head">
          <span>${escapeHtml(plannerT("board.economy.planner.checkPopulation", "就业人数 / 州总人口（参考适龄上限 25%：{cap}）", { cap: plannerFormatCompactMoney(check.estimatedWorkforceCap) }))}</span>
          <strong>${escapeHtml(plannerFormatCompactMoney(check.totalEmployment))} / ${escapeHtml(plannerFormatCompactMoney(check.population))} · ${escapeHtml(statusText(check.populationStatus))}</strong>
        </div>
        <div class="planner-bar-track"><span class="planner-bar-fill is-${escapeHtml(check.populationStatus)}" style="width:${Math.min(100, Math.max(2, popPct)).toFixed(1)}%"></span></div>
      </div>
      <div class="planner-check-row is-${escapeHtml(check.arableStatus)}">
        <div class="planner-check-head">
          <span>${escapeHtml(plannerT("board.economy.planner.checkArable", "农业占用 / 可耕地"))}</span>
          <strong>${escapeHtml(plannerFormatNumber(check.arableUsed, 1))} / ${escapeHtml(String(check.arableLand))} · ${escapeHtml(statusText(check.arableStatus))}</strong>
        </div>
        <div class="planner-bar-track"><span class="planner-bar-fill is-${escapeHtml(check.arableStatus)}" style="width:${Math.min(100, Math.max(check.arableUsed > 0 ? 2 : 0, arablePct)).toFixed(1)}%"></span></div>
      </div>
      ${subsistenceHtml}
      <div class="planner-check-row is-${escapeHtml(infraStatus)}">
        <div class="planner-check-head">
          <span>${escapeHtml(plannerT("board.economy.planner.checkInfra", "基础设施占用 / 供给"))}</span>
          <span class="planner-infra-check-right">
            <strong>${escapeHtml(plannerFormatNumber(infraUsage, 1))} / ${escapeHtml(plannerFormatNumber(infraSupply, 1))} (${escapeHtml(plannerT("board.economy.planner.infraNetTag", "净 {val}", { val: plannerFormatSigned(infraNet, 1) }))}) · ${escapeHtml(statusText(infraStatus))}</strong>
            ${stateRailPlan && stateRailPlan.levelsNeeded > 0 ? `<button type="button" class="planner-mini-btn planner-infra-fix-btn" data-planner-topup-infra>+${stateRailPlan.levelsNeeded} ${escapeHtml(plannerT("board.economy.planner.fixInfraShort", "铁路"))}</button>` : ""}
          </span>
        </div>
        <div class="planner-bar-track"><span class="planner-bar-fill is-${escapeHtml(infraStatus)}" style="width:${Math.min(100, Math.max(infraUsage > 0 ? 2 : 0, infraPct)).toFixed(1)}%"></span></div>
      </div>
      ${unavailableChecks}
      ${availableRows ? `<div class="planner-state-res-list"><h4>${escapeHtml(plannerT("board.economy.planner.stateResourcesHeading", "州内可建资源上限与余量（可直接加厂）"))}</h4>${availableRows}</div>` : ""}
      ${arableGridHtml}
      ${arableWarning}
      ${traitsHtml}
    </div>`;
  }

  return `<details class="planner-panel planner-state-panel" data-planner-state-panel${isOpen ? " open" : ""}>
    <summary class="planner-panel-head">
      <div>
        <h3>${escapeHtml(plannerT("board.economy.planner.stateBindingTitle", "绑定具体州 · 资源与人口上限校验"))}</h3>
        <small>${escapeHtml(selectedRegions.length
          ? (selectedRegions.length === 1
              ? plannerT("board.economy.planner.stateBindingCountOne", "已绑定 1 个州")
              : plannerT("board.economy.planner.stateBindingCount", "已绑定 {count} 个州", { count: selectedRegions.length }))
          : plannerT("board.economy.planner.stateBindingEmpty", "可选：绑定一个或多个州，实时校验矿产上限、可耕地与劳动力"))}</small>
      </div>
    </summary>
    <div class="planner-state-body">
      <div class="planner-state-search-row">
        <input type="search" value="${escapeHtml(p.stateSearch || "")}" data-planner-state-search placeholder="${escapeHtml(plannerT("board.economy.planner.stateSearchPlaceholder", "搜州名/拼音或国家 TAG（如 山西、Silesia、PRU）…"))}" aria-label="${escapeHtml(plannerT("board.economy.planner.stateSearchPlaceholder", "搜州名/拼音或国家 TAG"))}">
        ${selectedRegions.length ? `<button type="button" class="planner-btn-ghost" data-planner-clear-states>${escapeHtml(plannerT("board.economy.planner.clearStates", "清空州"))}</button>` : ""}
      </div>
      <div class="planner-state-candidates" data-planner-state-candidates>${plannerRenderStateCandidatesHtml()}</div>
      ${selectedChips ? `<div class="planner-bound-states">${selectedChips}</div>` : ""}
      ${bodyHtml}
    </div>
  </details>`;
}

function plannerRenderGuideHtml() {
  const p = state.industryPlanner;
  if (!p.guideOpen) return "";
  return `<section class="planner-panel planner-guide-fold" data-planner-guide-panel>
    <div class="planner-panel-head">
      <div>
        <h3>${escapeHtml(plannerT("board.economy.planner.guideTitle", "使用说明与计算口径"))}</h3>
        <small>${escapeHtml(plannerT("board.economy.planner.guideSummary", "4 步完成产业链规划：选厂或模板 → 设时代/法令/原则/公司增益 → 一键配平上游 → 绑定州校验并分享"))}</small>
      </div>
      <button type="button" class="planner-icon-btn" data-planner-toggle-guide aria-label="${escapeHtml(plannerT("ui.close", "关闭"))}">×</button>
    </div>
    <div class="planner-guide-grid">
      <div class="planner-guide-steps">
        <div class="planner-guide-item">
          <strong>${escapeHtml(plannerT("board.economy.planner.guideStep1Title", "1. 编排厂矿与生产方式"))}</strong>
          <p>${escapeHtml(plannerT("board.economy.planner.guideStep1Body", "从模板起步或点选建筑加厂；同名建筑可点「复制拆行」并行模拟不同工艺。不需要配平改动的终端厂点击锁头锁定等级。"))}</p>
        </div>
        <div class="planner-guide-item">
          <strong>${escapeHtml(plannerT("board.economy.planner.guideStep2Title", "2. 批量时代、法令、原则与公司"))}</strong>
          <p>${escapeHtml(plannerT("board.economy.planner.guideStep2Body", "顶栏区分「主工艺时代」与「省人自动化」，矿井炸药等增产方式随时代自动激活；下方可叠加州法令、国家集团原则、按位阶排名自动计算的垄断公司与繁荣效果。"))}</p>
        </div>
        <div class="planner-guide-item">
          <strong>${escapeHtml(plannerT("board.economy.planner.guideStep3Title", "3. 列昂惕夫投入产出配平上游"))}</strong>
          <p>${escapeHtml(plannerT("board.economy.planner.guideStep3Body", "右侧「一键配平上游」会自动结合规模经济、法令、原则与公司加成求解煤/铁/工具/电力等闭环上游（服务为城镇衍生品不配平），支持预览与撤销。"))}</p>
        </div>
        <div class="planner-guide-item">
          <strong>${escapeHtml(plannerT("board.economy.planner.guideStep4Title", "4. 绑定具体州与复制分享"))}</strong>
          <p>${escapeHtml(plannerT("board.economy.planner.guideStep4Body", "绑定一个或多个州可校验矿产上限、可耕地与劳动力并直接 +1/拉满；所有编队、PM、原则与公司增益都会实时编码进 URL，可复制链接直达分享。"))}</p>
        </div>
      </div>
      <p class="planner-guide-formula">${escapeHtml(plannerT("board.economy.planner.guideFormula", "口径说明：年化基准 GDP = Σ max(0, 周产出值 - 周投入值) × 52；建造部门等纯消耗建筑不贡献负 GDP；吞吐量加成（全局 + 单厂 + 规模经济 + 法令 + 集团原则 + 公司）按加算乘法缩放商品投入产出，不影响就业人数。"))}</p>
    </div>
  </section>`;
}

function plannerRecommendedCompanyMatchSet() {
  const p = state.industryPlanner;
  const entryBKeys = new Set();
  const entryGKeys = new Set();
  const entryOutputGoodKeys = new Set();
  for (const entry of p.entries || []) {
    if (!entry?.buildingKey) continue;
    entryBKeys.add(entry.buildingKey);
    const b = buildingRecordByKey.get(entry.buildingKey);
    if (b?.building_group?.key) entryGKeys.add(b.building_group.key);
    for (const mk of entry.methodKeys || []) {
      const pm = productionMethodByKey.get(mk);
      for (const eff of pm?.effects || []) {
        if (eff.condition || eff.scaling !== "workforce_scaled") continue;
        const m = String(eff.key || "").match(/^goods_output_([a-z0-9_]+)_add$/);
        if (m && Number(eff.value) > 0) entryOutputGoodKeys.add(m[1]);
      }
    }
  }
  return { entryBKeys, entryGKeys, entryOutputGoodKeys };
}

function plannerCompanyMatchesEntries(company, entryBKeys) {
  if (!company || !entryBKeys.size) return false;
  const refs = [
    ...(company.building_types || []),
    ...(company.extension_building_types || []),
  ];
  return refs.some((ref) => {
    const k = typeof ref === "string" ? ref : ref?.key;
    return k && entryBKeys.has(k);
  });
}

function plannerRenderCompanyOwnCandidatesHtml() {
  const p = state.industryPlanner;
  const query = plannerNormalizeSearchText(p.companyOwnSearch);
  if (typeof companies === "undefined") return "";
  const activeSet = new Set((p.companyThroughputConfigs || []).map((c) => c.companyKey));
  let matches = [];
  let isRecommended = false;

  if (!query) {
    const { entryBKeys } = plannerRecommendedCompanyMatchSet();
    matches = (companies || [])
      .filter((c) => c?.key && !activeSet.has(c.key) && plannerCompanyMatchesEntries(c, entryBKeys))
      .slice(0, 6);
    if (!matches.length) {
      matches = (companies || []).filter((c) => c?.key && !activeSet.has(c.key)).slice(0, 4);
    }
    isRecommended = matches.length > 0;
  } else {
    const indexes = plannerEnsureSearchIndexes();
    matches = (companies || [])
      .filter((c) => c?.key && !activeSet.has(c.key) && (indexes.companies.get(c.key) || "").includes(query))
      .slice(0, 8);
  }

  if (!matches.length) {
    return query
      ? `<p class="planner-muted-note">${escapeHtml(plannerT("board.economy.planner.noCompanyMatches", "未找到匹配的公司。"))}</p>`
      : "";
  }
  const heading = isRecommended
    ? `<div class="planner-cand-subhead">${escapeHtml(plannerT("board.economy.planner.companyRecommendSubhead", "按当前编队推荐（也可搜索全部公司）："))}</div>`
    : "";
  const itemsHtml = matches.map((c) => {
    const fixedNames = plannerJoinList((c.building_types || [])
      .map((ref) => typeof ref === "string" ? ref : ref?.key)
      .filter(Boolean)
      .map((bk) => plannerBuildingName(buildingRecordByKey.get(bk) || { key: bk }))
      .slice(0, 3));
    return `<button type="button" class="planner-company-cand" data-planner-add-company-own="${escapeHtml(c.key)}">
      ${typeof companyIconHtml === "function" ? companyIconHtml(c) : ""}
      <span>${escapeHtml(plannerCompanyName(c))}</span>
      ${fixedNames ? `<small>${escapeHtml(fixedNames)}</small>` : ""}
    </button>`;
  }).join("");
  return `${heading}${itemsHtml}`;
}

function plannerRenderCompanyProsperityCandidatesHtml() {
  const calc = plannerCalc();
  const p = state.industryPlanner;
  const query = plannerNormalizeSearchText(p.companyProsperitySearch);
  if (typeof companies === "undefined" || !calc) return "";
  const activeSet = new Set(p.companyProsperityKeys || []);
  let matches = [];
  let isRecommended = false;

  if (!query) {
    const { entryBKeys, entryGKeys, entryOutputGoodKeys } = plannerRecommendedCompanyMatchSet();
    const withMods = (companies || []).filter((c) => c?.key && !activeSet.has(c.key) && calc.extractCompanyProsperityThroughputModifiers(c).length > 0);
    matches = withMods
      .filter((c) => {
        const mods = calc.extractCompanyProsperityThroughputModifiers(c);
        return mods.some((m) => (
          ((m.kind === "building" || m.kind === "building_employee") && entryBKeys.has(m.target))
          || ((m.kind === "group" || m.kind === "group_employee") && entryGKeys.has(m.target))
          || (m.kind === "good_output" && entryOutputGoodKeys.has(m.target))
        ));
      })
      .slice(0, 6);
    if (!matches.length) matches = withMods.slice(0, 4);
    isRecommended = matches.length > 0;
  } else {
    const indexes = plannerEnsureSearchIndexes();
    matches = (companies || [])
      .filter((c) => {
        if (!c?.key || activeSet.has(c.key)) return false;
        const mods = calc.extractCompanyProsperityThroughputModifiers(c);
        if (!mods.length) return false;
        return (indexes.companies.get(c.key) || "").includes(query);
      })
      .slice(0, 8);
  }

  if (!matches.length) {
    return query
      ? `<p class="planner-muted-note">${escapeHtml(plannerT("board.economy.planner.noProsperityCompanyMatches", "未找到含吞吐量或商品产出繁荣效果的公司。"))}</p>`
      : "";
  }
  const heading = isRecommended
    ? `<div class="planner-cand-subhead">${escapeHtml(plannerT("board.economy.planner.prosperityRecommendSubhead", "按当前编队推荐（也可搜索全部公司）："))}</div>`
    : "";
  const itemsHtml = matches.map((c) => {
    const mods = calc.extractCompanyProsperityThroughputModifiers(c);
    const modPreviewParts = mods.slice(0, 3).map((m) => {
      const pctStr = `${plannerFormatSigned(m.valuePct, 0)}%`;
      if (m.kind === "good_output") {
        return `${plannerGoodName(m.target)} ${pctStr}`;
      }
      if (m.kind === "group_employee" || m.kind === "building_employee") {
        return `${plannerT("board.economy.planner.empModTag", "就业")} ${pctStr}`;
      }
      return pctStr;
    });
    if (mods.length > 3) modPreviewParts.push("…");
    const modPreview = modPreviewParts.join(" / ");
    return `<button type="button" class="planner-company-cand" data-planner-add-company-prosperity="${escapeHtml(c.key)}">
      ${typeof companyIconHtml === "function" ? companyIconHtml(c) : ""}
      <span>${escapeHtml(plannerCompanyName(c))}</span>
      <small>${escapeHtml(modPreview)}</small>
    </button>`;
  }).join("");
  return `${heading}${itemsHtml}`;
}

function plannerPrincipleLabelAndDesc(pr) {
  const map = {
    companies: {
      name: plannerT("board.economy.planner.principle.companies", "公司"),
      desc: plannerT("board.economy.planner.principle.companiesDesc", "公司自身吞吐 +10%（1~3级）"),
    },
    internal_trade: {
      name: plannerT("board.economy.planner.principle.internalTrade", "内部贸易"),
      desc: plannerT("board.economy.planner.principle.internalTradeDesc", "公司 +5% · 港口 +10% · 基建 +10%"),
    },
    transport: {
      name: plannerT("board.economy.planner.principle.transport", "交通基础设施"),
      desc: plannerT("board.economy.planner.principle.transportDesc", "规模上限 +10%（非0时）· 港口 +20% · 铁路原则PM"),
    },
    food_standardization: {
      name: plannerT("board.economy.planner.principle.foodStd", "食品标准化"),
      desc: plannerT("board.economy.planner.principle.foodStdDesc", "农业吞吐 +10% · 解锁食品厂原则3 PM"),
    },
    military_industry: {
      name: plannerT("board.economy.planner.principle.militaryInd", "军工业"),
      desc: plannerT("board.economy.planner.principle.militaryIndDesc", "军工与汽车/造船吞吐 +10%"),
    },
    construction: {
      name: plannerT("board.economy.planner.principle.construction", "建造"),
      desc: plannerT("board.economy.planner.principle.constructionDesc", "州建造效率 +10% · 建造部门基建消耗 -75%"),
    },
  };
  return map[pr.id] || { name: pr.id, desc: "" };
}

function plannerRankPresetLabel(preset) {
  const labels = {
    great_power: plannerT("board.economy.planner.rank.greatPower", "列强"),
    major_power: plannerT("board.economy.planner.rank.majorPower", "主要强国"),
    minor_power: plannerT("board.economy.planner.rank.minorPower", "次强国"),
    insignificant_power: plannerT("board.economy.planner.rank.insignificant", "末流强国"),
    unrecognized_major_power: plannerT("board.economy.planner.rank.unrecognizedMajor", "未受承认主要强国"),
    unrecognized_regional_power: plannerT("board.economy.planner.rank.unrecognizedRegional", "未受承认地区强国"),
    unrecognized_power: plannerT("board.economy.planner.rank.unrecognized", "未受承认"),
  };
  return labels[preset.id] || preset.id;
}

function plannerBuffsSummaryBadgeText() {
  const calc = plannerCalc();
  const p = state.industryPlanner;
  const activeDecreesCount = (p.activeDecrees || []).length;
  const activePrinciplesCount = (p.activePrinciples || []).length;
  const activeOwnCount = (p.companyThroughputConfigs || []).length;
  const activeProsperityCount = (p.companyProsperityKeys || []).length;
  const rankedCount = plannerRankedCountryCount();
  const autoInfo = calc
    ? calc.computeCountryCompanyThroughputPct({ prestigeRank: p.prestigeRank, activePrinciples: p.activePrinciples || [], rankedCountryCount: rankedCount })
    : { totalPct: 30 };
  const autoPct = Math.round(Number(autoInfo.totalPct || 0) * 10) / 10;
  const parts = [];
  if (activeDecreesCount > 0) parts.push(plannerT("board.economy.planner.buffSumDecree", "法令 {n}", { n: activeDecreesCount }));
  if (activePrinciplesCount > 0) parts.push(plannerT("board.economy.planner.buffSumPrinciple", "集团原则 {n}", { n: activePrinciplesCount }));
  if (activeOwnCount > 0) parts.push(plannerT("board.economy.planner.buffSumOwn", "公司自身 {n}", { n: activeOwnCount }));
  if (activeProsperityCount > 0) parts.push(plannerT("board.economy.planner.buffSumProsperity", "繁荣 {n}", { n: activeProsperityCount }));
  const prefix = parts.length
    ? plannerT("board.economy.planner.buffSumActive", "已启用：{items}", { items: parts.join(" · ") })
    : plannerT("board.economy.planner.buffSumEmpty", "暂未启用法令/原则/公司加成");
  return `${prefix} · ${plannerT("board.economy.planner.autoCompanyTpTag", "自动公司吞吐 +{pct}%", { pct: plannerFormatNumber(autoPct, 1) })}`;
}

function plannerRenderCompanyBuffsHtml() {
  const calc = plannerCalc();
  const p = state.industryPlanner;
  const decrees = [
    { id: "manufacturing", label: plannerT("board.economy.planner.decreeMfg", "鼓励制造业"), scope: plannerT("board.economy.planner.decreeMfgScope", "工业（轻/重/军工）") },
    { id: "agriculture", label: plannerT("board.economy.planner.decreeAgri", "鼓励农业"), scope: plannerT("board.economy.planner.decreeAgriScope", "农业/种植园/畜牧") },
    { id: "resources", label: plannerT("board.economy.planner.decreeRes", "鼓励资源开采"), scope: plannerT("board.economy.planner.decreeResScope", "矿/林/渔/鲸/油/胶") },
  ];
  const activeDecreeSet = new Set(p.activeDecrees || []);
  const tier = Number(p.decreeTier) === 25 ? 25 : 20;
  const activePrincipleSet = new Set(p.activePrinciples || []);
  const rankedCountryCount = plannerRankedCountryCount();
  const autoCompanyInfo = calc
    ? calc.computeCountryCompanyThroughputPct({ prestigeRank: p.prestigeRank, activePrinciples: p.activePrinciples || [], rankedCountryCount })
    : { totalPct: 30, basePct: 10, rankPct: 20, principlePct: 0, rankedCountryCount };
  const autoCompanyPctRounded = Math.round(Number(autoCompanyInfo.totalPct || 0) * 10) / 10;

  const isBuffsOpen = Boolean(
    p.buffsPanelOpen
    || activeDecreeSet.size > 0
    || activePrincipleSet.size > 0
    || (p.companyThroughputConfigs || []).length > 0
    || (p.companyProsperityKeys || []).length > 0,
  );

  const singleStateDecreeConflict = (p.selectedStateKeys || []).length === 1 && activeDecreeSet.size > 1;
  const decreeHtml = `<div class="planner-decree-strip">
    <div class="planner-decree-head">
      <div class="planner-decree-title">
        <strong>${escapeHtml(plannerT("board.economy.planner.decreeTitle", "州法令吞吐量加成（按分类生效）"))}</strong>
        <small>${escapeHtml(plannerT("board.economy.planner.decreeHint", "按分类直接施加州法令吞吐量加成并参与求解（原版单州内三项互斥，多州规划可分州并存）"))}</small>
      </div>
      <div class="planner-pill-row">
        <button type="button" class="planner-pill-btn${tier === 20 ? " is-active" : ""}" data-planner-decree-tier="20">+20% ${escapeHtml(plannerT("board.economy.planner.decreeTierStd", "标准"))}</button>
        <button type="button" class="planner-pill-btn${tier === 25 ? " is-active" : ""}" data-planner-decree-tier="25">+25% ${escapeHtml(plannerT("board.economy.planner.decreeTierUp", "强化"))}</button>
      </div>
    </div>
    <div class="planner-decree-chips">
      ${decrees.map((d) => {
        const active = activeDecreeSet.has(d.id);
        return `<button type="button" class="planner-decree-btn${active ? " is-active" : ""}" data-planner-toggle-decree="${escapeHtml(d.id)}" aria-pressed="${String(active)}">
          <strong>${escapeHtml(d.label)} ${active ? `+${tier}%` : ""}</strong>
          <small>${escapeHtml(d.scope)}</small>
        </button>`;
      }).join("")}
    </div>
    ${singleStateDecreeConflict ? `<p class="planner-decree-conflict-note" data-planner-decree-conflict-note>${escapeHtml(plannerT("board.economy.planner.decreeSingleStateConflict", "提示：已绑定单个州且同时激活了多项鼓励法令——原版同一州内制造业 / 农业 / 资源法令互斥，仅规划多个州时可分别生效。"))}</p>` : ""}
  </div>`;

  const maxPrinciples = calc?.MAX_POWER_BLOC_PRINCIPLES || 4;
  const principlesList = Object.values(calc?.POWER_BLOC_PRINCIPLES || {});
  const principlesReachedLimit = activePrincipleSet.size >= maxPrinciples;
  const principlesHtml = principlesList.length ? `<div class="planner-principles-strip">
    <div class="planner-decree-head">
      <div class="planner-decree-title">
        <strong>${escapeHtml(plannerT("board.economy.planner.principlesTitleLimit", "国家集团原则（Power Bloc · 已选 {count} / {max}）", { count: activePrincipleSet.size, max: maxPrinciples }))}</strong>
        <small>${escapeHtml(plannerT("board.economy.planner.principlesHint", "可点选激活影响公司吞吐、规模经济上限、建造效率、农业/军工吞吐及原则专属生产方式"))}</small>
      </div>
    </div>
    <div class="planner-principles-grid">
      ${principlesList.map((pr) => {
        const active = activePrincipleSet.has(pr.id);
        const lockedByCap = !active && principlesReachedLimit;
        const copy = plannerPrincipleLabelAndDesc(pr);
        return `<button type="button" class="planner-principle-btn${active ? " is-active" : ""}${lockedByCap ? " is-limit-reached" : ""}" data-planner-toggle-principle="${escapeHtml(pr.id)}" aria-pressed="${String(active)}"${lockedByCap ? ` disabled title="${escapeHtml(plannerT("board.economy.planner.principlesLimitTip", "游戏内国家集团最多同时激活 4 项原则，请先取消其他原则"))}"` : ""}>
          <strong>${escapeHtml(copy.name)}</strong>
          <small>${escapeHtml(copy.desc)}</small>
        </button>`;
      }).join("")}
    </div>
  </div>` : "";

  const rankPresets = Object.values(calc?.COUNTRY_RANK_PRESETS || {});
  const rankBarHtml = `<div class="planner-company-rank-bar">
    <div class="planner-rank-controls">
      <span class="planner-rank-label" title="${escapeHtml(plannerT("board.economy.planner.countryRankHint", "快捷预设典型威望排名；原版公司吞吐仅由威望排名与集团原则决定"))}">${escapeHtml(plannerT("board.economy.planner.countryRankLabel", "位阶排名预设"))}</span>
      <div class="planner-pill-row">
        ${rankPresets.map((rp) => `<button type="button" class="planner-pill-btn${(p.countryRank || "great_power") === rp.id ? " is-active" : ""}" data-planner-country-rank="${escapeHtml(rp.id)}">${escapeHtml(plannerRankPresetLabel(rp))}</button>`).join("")}
      </div>
      <label class="planner-prestige-input">
        <span>${escapeHtml(plannerT("board.economy.planner.prestigeRankLabel", "威望排名"))}</span>
        <input type="number" min="1" max="${escapeHtml(String(rankedCountryCount))}" step="1" value="${escapeHtml(String(p.prestigeRank ?? 1))}" data-planner-prestige-rank>
      </label>
    </div>
    <div class="planner-rank-formula" data-planner-rank-formula>
      <strong>${escapeHtml(plannerT("board.economy.planner.autoCompanyFormula", "公司自动吞吐 +{total}%（基础 +{base}% + 排名 +{rank}% / {countries} 国 + 原则 +{prin}%）", {
        total: plannerFormatNumber(autoCompanyPctRounded, 1),
        base: plannerFormatNumber(autoCompanyInfo.basePct, 0),
        rank: plannerFormatNumber(autoCompanyInfo.rankPct, 1),
        countries: rankedCountryCount,
        prin: plannerFormatNumber(autoCompanyInfo.principlePct, 0),
      }))}</strong>
    </div>
  </div>`;

  const ownCardsHtml = (p.companyThroughputConfigs || []).map((cfg) => {
    const company = typeof byCompany !== "undefined" ? byCompany.get(cfg.companyKey) : null;
    if (!company) return "";
    const fixedNames = (company.building_types || [])
      .map((ref) => typeof ref === "string" ? ref : ref?.key)
      .filter(Boolean)
      .map((bk) => plannerBuildingName(buildingRecordByKey.get(bk) || { key: bk }));
    const extOptions = (company.extension_building_types || [])
      .map((ref) => typeof ref === "string" ? ref : ref?.key)
      .filter(Boolean);
    const selectedExtSet = new Set(cfg.selectedExtensions || []);
    const isAuto = cfg.useAutoBonus !== false;
    const displayPct = isAuto ? autoCompanyPctRounded : Number(cfg.bonusPct ?? autoCompanyPctRounded);
    const ownershipPct = Math.round(Math.max(0, Math.min(100, Number(cfg.ownershipPct ?? 100))));
    return `<div class="planner-buff-item" data-planner-company-card="${escapeHtml(cfg.companyKey)}">
      <div class="planner-buff-item-head">
        <span class="planner-buff-item-title">${typeof companyIconHtml === "function" ? companyIconHtml(company) : ""}<strong>${escapeHtml(plannerCompanyName(company))}</strong></span>
        <button type="button" class="planner-icon-btn" data-planner-remove-company-own="${escapeHtml(cfg.companyKey)}" aria-label="${escapeHtml(plannerT("board.economy.planner.removeBuilding", "移除"))}">×</button>
      </div>
      <div class="planner-buff-pct-row">
        <div class="planner-pill-row">
          <button type="button" class="planner-pill-btn${isAuto ? " is-active" : ""}" data-planner-set-company-auto="${escapeHtml(cfg.companyKey)}">${escapeHtml(plannerT("board.economy.planner.followCountryAuto", "跟随国家 +{pct}%", { pct: plannerFormatNumber(autoCompanyPctRounded, 1) }))}</button>
          ${[10, 20, 30, 40].map((v) => `<button type="button" class="planner-pill-btn${!isAuto && Math.abs(displayPct - v) < 1e-6 ? " is-active" : ""}" data-planner-set-company-own-pct="${v}" data-company-key="${escapeHtml(cfg.companyKey)}">+${v}%</button>`).join("")}
        </div>
        <label class="planner-buff-pct-input" title="${escapeHtml(plannerT("board.economy.planner.companyBonusPctTip", "公司自身吞吐基础加成（%）"))}">
          <input type="number" min="-90" max="500" step="1" value="${escapeHtml(String(displayPct))}" data-planner-company-own-pct="${escapeHtml(cfg.companyKey)}">
          <span>%</span>
        </label>
        <label class="planner-ownership-input" title="${escapeHtml(plannerT("board.economy.planner.companyOwnershipTip", "公司实际持股占比（默认 100% 全资；游戏内按持股比例折算）"))}">
          <span>${escapeHtml(plannerT("board.economy.planner.companyOwnershipLabel", "持股"))}</span>
          <input type="number" min="0" max="100" step="10" value="${escapeHtml(String(ownershipPct))}" data-planner-company-ownership="${escapeHtml(cfg.companyKey)}">
          <span>%</span>
        </label>
      </div>
      <div class="planner-buff-scope">
        <small>${escapeHtml(plannerT("board.economy.planner.companyFixedScope", "固定涵盖：{names}", { names: plannerJoinList(fixedNames) || plannerT("ui.none", "无") }))}</small>
        ${extOptions.length ? `<div class="planner-buff-ext-list">
          <span>${escapeHtml(plannerT("board.economy.planner.companyExtScope", "可选扩展："))}</span>
          ${extOptions.map((extKey) => {
            const b = buildingRecordByKey.get(extKey);
            const checked = selectedExtSet.has(extKey);
            return `<label class="planner-buff-ext-check">
              <input type="checkbox"${checked ? " checked" : ""} data-planner-toggle-company-ext="${escapeHtml(extKey)}" data-company-key="${escapeHtml(cfg.companyKey)}">
              <span>${escapeHtml(plannerBuildingName(b || { key: extKey }))}</span>
            </label>`;
          }).join("")}
        </div>` : ""}
      </div>
    </div>`;
  }).join("");

  const prosperityCardsHtml = (p.companyProsperityKeys || []).map((ck) => {
    const company = typeof byCompany !== "undefined" ? byCompany.get(ck) : null;
    if (!company || !calc) return "";
    const mods = calc.extractCompanyProsperityThroughputModifiers(company);
    return `<div class="planner-buff-item">
      <div class="planner-buff-item-head">
        <span class="planner-buff-item-title">${typeof companyIconHtml === "function" ? companyIconHtml(company) : ""}<strong>${escapeHtml(plannerCompanyName(company))}</strong></span>
        <button type="button" class="planner-icon-btn" data-planner-remove-company-prosperity="${escapeHtml(ck)}" aria-label="${escapeHtml(plannerT("board.economy.planner.removeBuilding", "移除"))}">×</button>
      </div>
      <div class="planner-buff-mod-tags">
        ${mods.map((m) => {
          let targetLabel;
          const isEmp = m.kind === "group_employee" || m.kind === "building_employee";
          if (m.kind === "good_output") {
            targetLabel = plannerGoodName(m.target);
          } else if (m.kind === "building" || m.kind === "building_employee") {
            targetLabel = plannerBuildingName(buildingRecordByKey.get(m.target) || { key: m.target });
          } else {
            const groupName = plannerBuildingGroupName(m.target);
            const samples = plannerGroupSampleBuildingsLabel(m.target);
            targetLabel = samples && samples !== groupName ? `${groupName}（${samples}）` : groupName;
          }
          const suffix = isEmp ? ` ${plannerT("board.economy.planner.empModTag", "就业")}` : "";
          return `<span class="planner-industry-pill">${escapeHtml(targetLabel)}${escapeHtml(suffix)} ${escapeHtml(plannerFormatSigned(m.valuePct, 0))}%</span>`;
        }).join("")}
      </div>
    </div>`;
  }).join("");

  return `<details class="planner-subpanel-fold" data-planner-buffs-panel${isBuffsOpen ? " open" : ""}>
    <summary class="planner-subpanel-summary">
      <strong>${escapeHtml(plannerT("board.economy.planner.buffsFoldTitle", "州法令、国家集团原则与公司吞吐量加成"))}</strong>
      <small data-planner-buffs-summary-badge>${escapeHtml(plannerBuffsSummaryBadgeText())}</small>
    </summary>
    <div class="planner-subpanel-body">
      ${decreeHtml}
      ${principlesHtml}
      ${rankBarHtml}
      <div class="planner-buffs-grid">
        <div class="planner-buff-box">
          <div class="planner-buff-box-head">
            <strong>${escapeHtml(plannerT("board.economy.planner.companyOwnTitle", "公司自身吞吐量加成"))}</strong>
            <small>${escapeHtml(plannerT("board.economy.planner.companyOwnHint", "按公司涵盖建筑叠加；默认按 100% 全资与国家排名/集团原则计算，可调持股比例"))}</small>
          </div>
          <input type="search" value="${escapeHtml(p.companyOwnSearch || "")}" data-planner-company-own-search placeholder="${escapeHtml(plannerT("board.economy.planner.companyOwnSearchPlaceholder", "搜索公司名/拼音添加（如 克虏伯、西门子）…"))}" aria-label="${escapeHtml(plannerT("board.economy.planner.companyOwnTitle", "公司自身吞吐量加成"))}">
          <div class="planner-company-candidates" data-planner-company-own-candidates>${plannerRenderCompanyOwnCandidatesHtml()}</div>
          ${ownCardsHtml ? `<div class="planner-buff-items">${ownCardsHtml}</div>` : `<p class="planner-muted-note">${escapeHtml(plannerT("board.economy.planner.companyOwnEmpty", "尚未启用公司吞吐量加成；可点上方推荐或搜索添加，也可从公司建筑组合器带入。"))}</p>`}
        </div>
        <div class="planner-buff-box">
          <div class="planner-buff-box-head">
            <strong>${escapeHtml(plannerT("board.economy.planner.companyProsperityTitle", "公司繁荣吞吐量加成"))}</strong>
            <small>${escapeHtml(plannerT("board.economy.planner.companyProsperityHint", "引入公司繁荣度满值时的吞吐量繁荣效果（含行业/建筑加成）"))}</small>
          </div>
          <input type="search" value="${escapeHtml(p.companyProsperitySearch || "")}" data-planner-company-prosperity-search placeholder="${escapeHtml(plannerT("board.economy.planner.companyProsperitySearchPlaceholder", "搜索含吞吐量繁荣效果的公司（如 盎格鲁-波斯石油、克虏伯）…"))}" aria-label="${escapeHtml(plannerT("board.economy.planner.companyProsperityTitle", "公司繁荣吞吐量加成"))}">
          <div class="planner-company-candidates" data-planner-company-prosperity-candidates>${plannerRenderCompanyProsperityCandidatesHtml()}</div>
          ${prosperityCardsHtml ? `<div class="planner-buff-items">${prosperityCardsHtml}</div>` : `<p class="planner-muted-note">${escapeHtml(plannerT("board.economy.planner.companyProsperityEmpty", "尚未启用公司繁荣吞吐效果；点上方推荐或搜索添加后自动匹配对应建筑与分类。"))}</p>`}
        </div>
      </div>
    </div>
  </details>`;
}

function plannerRenderImportedBannerHtml() {
  const calc = plannerCalc();
  const p = state.industryPlanner;
  const keys = p.importedCompanyKeys || [];
  if (!keys.length || typeof byCompany === "undefined") return "";
  const names = keys.map((k) => {
    const c = byCompany.get(k);
    return c ? entityText(c, "name", k) : k;
  });
  const countryTag = p.importedCountryTag && typeof byTag !== "undefined" && byTag.has(p.importedCountryTag) ? p.importedCountryTag : "";
  const countryObj = countryTag ? byTag.get(countryTag) : null;
  let bindCountryBtn = "";
  if (countryObj) {
    const owned = (landStateRegions || []).filter((sr) => (sr.starting_owners || []).some((o) => o.tag === countryTag));
    const selectedSet = new Set(p.selectedStateKeys || []);
    const allBound = owned.length > 0 && owned.every((sr) => selectedSet.has(sr.key));
    bindCountryBtn = allBound
      ? `<button type="button" class="planner-mini-btn is-active" disabled>${escapeHtml(plannerT("board.economy.planner.boundCountryStatesDone", "已加入 {name} 开局 {count} 个州 ✓", { name: plannerCountryName(countryObj), count: owned.length }))}</button>`
      : `<button type="button" class="planner-mini-btn" data-planner-bind-country-states="${escapeHtml(countryTag)}">${escapeHtml(plannerT("board.economy.planner.bindCountryStates", "加入 {name} 开局全部州", { name: plannerCountryName(countryObj) }))}</button>`;
  }

  const activeOwnSet = new Set((p.companyThroughputConfigs || []).map((c) => c.companyKey));
  const ownAllActive = keys.every((ck) => activeOwnSet.has(ck));
  const ownBtn = ownAllActive
    ? `<button type="button" class="planner-mini-btn is-active" data-planner-toggle-imported-own>${escapeHtml(plannerT("board.economy.planner.revertImportedOwn", "撤销导入公司自身吞吐"))}</button>`
    : `<button type="button" class="planner-mini-btn" data-planner-toggle-imported-own>${escapeHtml(plannerT("board.economy.planner.applyImportedOwn", "启用导入公司自身吞吐"))}</button>`;

  const prosperityEligible = calc
    ? keys.filter((ck) => calc.extractCompanyProsperityThroughputModifiers(byCompany.get(ck)).length > 0)
    : [];
  const activeProsperitySet = new Set(p.companyProsperityKeys || []);
  const prosperityAllActive = prosperityEligible.length > 0 && prosperityEligible.every((ck) => activeProsperitySet.has(ck));
  const prosperityBtn = prosperityEligible.length
    ? (prosperityAllActive
        ? `<button type="button" class="planner-mini-btn is-active" data-planner-toggle-imported-prosperity>${escapeHtml(plannerT("board.economy.planner.revertImportedProsperity", "撤销导入公司繁荣吞吐"))}</button>`
        : `<button type="button" class="planner-mini-btn" data-planner-toggle-imported-prosperity>${escapeHtml(plannerT("board.economy.planner.applyImportedProsperity", "启用导入公司繁荣吞吐"))}</button>`)
    : "";

  return `<div class="planner-import-banner">
    <div class="planner-import-copy">
      <span>${escapeHtml(plannerT("board.economy.planner.importedFromCompany", "已从公司建筑组合器带入关联建筑（来自：{companies}）", { companies: names.join("、") }))}</span>
      <div class="planner-import-actions">${ownBtn}${prosperityBtn}${bindCountryBtn}</div>
    </div>
    <button type="button" class="planner-icon-btn" data-planner-clear-import-banner>×</button>
  </div>`;
}

function plannerSyncRightColScrollHint() {
  const rightCol = document.querySelector("[data-planner-right-col]");
  if (!rightCol) return;
  const hasMore = rightCol.scrollHeight > rightCol.clientHeight + 6
    && (rightCol.scrollTop + rightCol.clientHeight) < (rightCol.scrollHeight - 6);
  rightCol.classList.toggle("has-scroll-more", hasMore);
}

function renderIndustryPlannerBoard() {
  if (!plannerAvailable()) {
    els.countryList.className = "country-list economy-shell planner-shell";
    els.countryList.innerHTML = `<p class="empty">${escapeHtml(plannerT("board.economy.planner.unavailable", "当前数据集暂无建筑数据。"))}</p>`;
    els.detail.innerHTML = "";
    return;
  }

  plannerEnsureInitialized();
  const p = state.industryPlanner;
  const computed = plannerComputeAll();
  const catGroups = plannerBuildingCatalogGroups();
  const filteredBuildings = plannerFilteredBuildings();
  const presets = plannerPresetConfigs();

  els.resultCount.textContent = "";
  els.activeHint.textContent = "";
  els.detail.innerHTML = "";
  els.countryList.className = "country-list economy-shell planner-shell";

  els.countryList.innerHTML = `<section class="planner-workbench" data-planner-workbench>
    <header class="planner-header">
      <div class="planner-header-top">
        <div class="planner-header-copy">
          <div class="planner-title-row"><h2>${escapeHtml(plannerT("nav.industryPlanner", "产业链规划器"))}</h2><span class="planner-beta-badge" title="${escapeHtml(plannerT("board.economy.planner.betaTip", "Beta 试运行版本：核心计算已对齐原版 1.15.3，欢迎试用并附带「复制分享链接」反馈建议"))}">Beta</span></div>
          <p>${escapeHtml(plannerT("board.economy.planner.subtitle", "计划经济模拟器 · 自由编排厂矿等级与生产方式，列昂惕夫投入产出求解上游配比与基准 GDP"))}</p>
        </div>
        <div class="planner-header-primary-actions">
          <button type="button" class="planner-btn-ghost${p.guideOpen ? " is-active" : ""}" data-planner-toggle-guide>${escapeHtml(plannerT("board.economy.planner.guideBtn", "使用说明"))}</button>
          <button type="button" class="planner-btn-ghost${p.compareSnapshot ? " is-active" : ""}" data-planner-save-snapshot>${escapeHtml(p.compareSnapshot ? plannerT("board.economy.planner.updateSnapshot", "更新快照") : plannerT("board.economy.planner.saveSnapshot", "保存对比快照"))}</button>
          <button type="button" class="planner-btn-ghost" data-planner-copy-summary>${escapeHtml(plannerT("board.economy.planner.copySummaryBtn", "复制摘要"))}</button>
          <button type="button" class="planner-btn-secondary" data-planner-share>${escapeHtml(plannerT("board.economy.planner.share", "复制分享链接"))}</button>
          <button type="button" class="planner-btn-ghost" data-planner-clear-all>${escapeHtml(plannerT("board.economy.planner.clearAll", "清空编队"))}</button>
        </div>
      </div>
      <div class="planner-header-subbar">
        <div class="planner-preset-strip">
          ${presets.map((pr) => `<button type="button" class="planner-btn-ghost" data-planner-preset="${escapeHtml(pr.id)}">${escapeHtml(plannerT(pr.labelKey, pr.fallback))}</button>`).join("")}
        </div>
        <div class="planner-batch-controls">
          <select class="planner-era-select" data-planner-tech-era aria-label="${escapeHtml(plannerT("board.economy.planner.techEraAria", "按科技时代批量设主工艺"))}">
            <option value="">${escapeHtml(plannerT("board.economy.planner.techEraPrompt", "主工艺时代…"))}</option>
            ${[1, 2, 3, 4, 5].map((era) => `<option value="${era}"${String(p.techEraPreset) === String(era) ? " selected" : ""}>${escapeHtml(plannerT("board.economy.planner.techEraOption", "时代 {era}（主工艺）", { era }))}</option>`).join("")}
          </select>
          <select class="planner-era-select" data-planner-auto-preset aria-label="${escapeHtml(plannerT("board.economy.planner.autoPresetAria", "批量设置省人自动化"))}">
            <option value="keep"${p.automationPreset === "keep" ? " selected" : ""}>${escapeHtml(plannerT("board.economy.planner.autoKeep", "自动化：保持"))}</option>
            <option value="off"${p.automationPreset === "off" ? " selected" : ""}>${escapeHtml(plannerT("board.economy.planner.autoOff", "自动化：全关"))}</option>
            <option value="era"${p.automationPreset === "era" ? " selected" : ""}>${escapeHtml(plannerT("board.economy.planner.autoEra", "自动化：按时代开"))}</option>
          </select>
        </div>
      </div>
    </header>
    ${plannerRenderGuideHtml()}
    ${plannerRenderImportedBannerHtml()}
    <div data-planner-kpis>${plannerRenderKpisHtml(computed)}</div>
    <section class="planner-panel planner-buffs-panel">
      <div class="planner-control-row">
        <label class="planner-slider-label">
          <span>${escapeHtml(plannerT("board.economy.planner.globalThroughput", "全局吞吐量加成"))}</span>
          <div class="planner-slider-inputs">
            <input type="range" min="-50" max="200" step="5" value="${escapeHtml(String(p.globalThroughput || 0))}" data-planner-global-tp-range>
            <input type="number" min="-90" max="500" step="5" value="${escapeHtml(String(p.globalThroughput || 0))}" data-planner-global-tp-num>
            <span>%</span>
          </div>
        </label>
        <label class="planner-slider-label">
          <span>${escapeHtml(plannerT("board.economy.planner.globalOutput", "全局产出加成（仅产出）"))}</span>
          <div class="planner-slider-inputs">
            <input type="range" min="-50" max="200" step="5" value="${escapeHtml(String(p.globalOutputBonus || 0))}" data-planner-global-out-range>
            <input type="number" min="-90" max="500" step="5" value="${escapeHtml(String(p.globalOutputBonus || 0))}" data-planner-global-out-num>
            <span>%</span>
          </div>
        </label>
        <div class="planner-eos-group">
          <span>${escapeHtml(plannerT("board.economy.planner.eosCap", "规模经济上限"))}</span>
          <div class="planner-eos-controls">
            <div class="planner-pill-row">
              ${[0, 20, 30, 50].map((cap) => `<button type="button" class="planner-pill-btn${Number(p.economyOfScaleCap) === cap ? " is-active" : ""}" data-planner-eos-cap="${cap}">${cap === 0 ? escapeHtml(plannerT("board.economy.planner.eosOff", "关闭")) : `${cap}%`}</button>`).join("")}
            </div>
            <label class="planner-eos-custom">
              <input type="number" min="0" max="500" step="5" value="${escapeHtml(String(Number(p.economyOfScaleCap) || 0))}" data-planner-eos-cap-input aria-label="${escapeHtml(plannerT("board.economy.planner.eosCapCustom", "自定义规模经济上限"))}">
              <span>%</span>
            </label>
          </div>
          ${(() => {
            const calc = plannerCalc();
            const baseCap = Number(p.economyOfScaleCap) || 0;
            const effCap = calc?.effectiveEconomyOfScaleCap ? calc.effectiveEconomyOfScaleCap(baseCap, p.activePrinciples || []) : baseCap;
            return effCap > baseCap
              ? `<small class="planner-wage-scale-hint" data-planner-eff-eos-note>${escapeHtml(plannerT("board.economy.planner.eosWithPrinciple", "含交通原则 → 实际 {eff}%", { eff: effCap }))}</small>`
              : "";
          })()}
        </div>
      </div>
      ${(() => {
        const calc = plannerCalc();
        const empPresets = [0, -5, -10, -15, -25, -35, -50];
        const activeTechSet = new Set(p.activeTechnologyKeys || []);
        const planBuildings = [...new Set((p.entries || []).map((e) => e.buildingKey).filter(Boolean))]
          .map((bk) => buildingRecordByKey.get(bk))
          .filter(Boolean);
        const matchedTechs = [];
        if (calc?.extractTechnologyEmployeeModifiers && typeof technologyByKey !== "undefined" && technologyByKey instanceof Map) {
          for (const tech of technologyByKey.values()) {
            const mods = calc.extractTechnologyEmployeeModifiers(tech);
            if (!mods.length) continue;
            const hitMods = mods.filter((mod) => planBuildings.some((b) =>
              (mod.kind === "building_employee" && mod.target === b.key)
              || (mod.kind === "group_employee" && calc.buildingBelongsToGroup(b, mod.target, buildingGroupByKey))));
            if (!hitMods.length && !activeTechSet.has(tech.key)) continue;
            const showMods = hitMods.length ? hitMods : mods;
            matchedTechs.push({ tech, showMods });
          }
        }
        const techRowHtml = matchedTechs.length
          ? `<div class="planner-pill-row" style="margin-top:8px;">
              <span style="font-size:12px;opacity:.8;">${escapeHtml(plannerT("board.economy.planner.empTechSources", "匹配减就业科技"))}</span>
              ${matchedTechs.map(({ tech, showMods }) => {
                const active = activeTechSet.has(tech.key);
                const pct = showMods[0]?.valuePct || 0;
                const digits = Math.abs(pct - Math.round(pct)) > 1e-6 ? 1 : 0;
                return `<button type="button" class="planner-pill-btn${active ? " is-active" : ""}" data-planner-toggle-emp-tech="${escapeHtml(tech.key)}" aria-pressed="${String(active)}">${escapeHtml(entityText(tech, "name", tech.key))} ${escapeHtml(plannerFormatSigned(pct, digits))}%</button>`;
              }).join("")}
            </div>`
          : "";
        return `<div class="planner-emp-global-bar" style="margin-top:10px;padding-top:10px;border-top:1px solid rgba(185,174,150,0.2);">
          <div class="planner-pill-row" style="gap:8px;flex-wrap:wrap;align-items:center;">
            <label class="planner-local-tp" style="gap:6px;">
              <span>${escapeHtml(plannerT("board.economy.planner.globalEmployeeBonus", "全局就业修正 (%) · 负数为减就业"))}</span>
              <input type="text" inputmode="decimal" style="width:68px;" value="${escapeHtml(String(p.globalEmployeeBonus || 0))}" data-planner-global-emp-num>
              <span>%</span>
            </label>
            ${empPresets.map((pct) => `<button type="button" class="planner-pill-btn${Number(p.globalEmployeeBonus || 0) === pct ? " is-active" : ""}" data-planner-global-emp-preset="${pct}">${pct === 0 ? "0%" : `${pct}%`}</button>`).join("")}
          </div>
          ${techRowHtml}
        </div>`;
      })()}
      ${plannerRenderCompanyBuffsHtml()}
    </section>
    <div class="planner-columns">
      <div class="planner-left-col">
        <section class="planner-panel planner-add-panel">
          <div class="planner-add-toolbar">
            <input type="search" value="${escapeHtml(p.buildingSearch || "")}" data-planner-building-search placeholder="${escapeHtml(plannerT("board.economy.planner.buildingSearchPlaceholder", "搜索建筑名、拼音或 key 添加…"))}" aria-label="${escapeHtml(plannerT("board.economy.planner.buildingSearchPlaceholder", "搜索建筑添加"))}">
            <label class="planner-check-inline">
              <input type="checkbox"${p.showSpecialBuildings ? " checked" : ""} data-planner-show-special>
              <span>${escapeHtml(plannerT("board.economy.planner.showSpecial", "含自给农/哥萨克"))}</span>
            </label>
            <button type="button" class="planner-mini-btn" data-planner-toggle-add-catalog aria-expanded="${String(!p.addCatalogCollapsed)}">${escapeHtml(p.addCatalogCollapsed
              ? plannerT("board.economy.planner.expandCatalog", "展开目录")
              : plannerT("board.economy.planner.collapseCatalog", "收起目录"))}</button>
          </div>
          ${(() => {
            const hideBody = Boolean(p.addCatalogCollapsed && !plannerNormalizeSearchText(p.buildingSearch));
            const gridMode = p.addGridMode === "grid" ? "grid" : "square";
            return `<div class="planner-add-subbar" data-planner-add-subbar${hideBody ? " hidden" : ""}>
              <div class="planner-group-tabs">
                <button type="button" class="planner-pill-btn${p.buildingGroupFilter === "all" ? " is-active" : ""}" data-planner-building-group="all">${escapeHtml(plannerT("board.economy.planner.allGroups", "全部"))}</button>
                ${catGroups.map((g) => `<button type="button" class="planner-pill-btn${p.buildingGroupFilter === g.key ? " is-active" : ""}" data-planner-building-group="${escapeHtml(g.key)}">${escapeHtml(g.name)}</button>`).join("")}
              </div>
              <div class="planner-catalog-meta">
                <span data-planner-catalog-count>${escapeHtml(plannerT("board.economy.planner.catalogCount", "共 {count} 项", { count: filteredBuildings.length }))}</span>
                <div class="planner-grid-mode-switch" role="group" aria-label="${escapeHtml(plannerT("board.economy.planner.addGridModeAria", "添加网格视图"))}">
                  <button type="button" class="planner-mini-btn${gridMode === "grid" ? " is-active" : ""}" data-planner-add-grid-mode="grid">${escapeHtml(plannerT("board.economy.planner.addGridModeGrid", "等宽网格"))}</button>
                  <button type="button" class="planner-mini-btn${gridMode === "square" ? " is-active" : ""}" data-planner-add-grid-mode="square">${escapeHtml(plannerT("board.economy.planner.addGridModeSquare", "1:1 图标格"))}</button>
                </div>
              </div>
            </div>
            <div class="planner-add-grid ${gridMode === "square" ? "is-square" : "is-grid"}" data-planner-building-candidates${hideBody ? " hidden" : ""}>${plannerRenderBuildingCandidatesHtml(filteredBuildings)}</div>`;
          })()}
        </section>

        <section class="planner-panel planner-entries-panel">
          <div class="planner-panel-head">
            <h3>${escapeHtml(p.entries.length === 1
              ? plannerT("board.economy.planner.entriesTitleOne", "建筑编队（1 行）")
              : plannerT("board.economy.planner.entriesTitle", "建筑编队（{count} 行）", { count: p.entries.length }))}</h3>
            ${p.entries.length ? `<div class="planner-scale-group">
              <span>${escapeHtml(plannerT("board.economy.planner.scaleChainLabel", "整链倍率"))}</span>
              ${[0.5, 2, 5].map((f) => `<button type="button" class="planner-mini-btn" data-planner-scale-all="${f}">×${f}</button>`).join("")}
              ${p.undoSnapshot ? `<button type="button" class="planner-mini-btn" data-planner-undo-solve>${escapeHtml(plannerT("board.economy.planner.undoQuick", "撤销"))}</button>` : ""}
            </div>` : ""}
          </div>
          ${p.entries.length ? (() => {
            const sortBy = p.entriesSortBy || "order";
            const allLocked = p.entries.every((item) => item.locked);
            const allUnlocked = p.entries.every((item) => !item.locked);
            return `<div class="planner-entries-toolbar">
              <div class="planner-entries-sort-row">
                <span>${escapeHtml(plannerT("board.economy.planner.entriesSortLabel", "排序："))}</span>
                ${[
                  ["order", plannerT("board.economy.planner.sortOrder", "添加顺序")],
                  ["gdp", plannerT("board.economy.planner.sortGdp", "年化 GDP")],
                  ["level", plannerT("board.economy.planner.sortLevel", "等级")],
                  ["employment", plannerT("board.economy.planner.sortEmp", "雇佣")],
                ].map(([k, lbl]) => `<button type="button" class="planner-mini-btn${sortBy === k ? " is-active" : ""}" data-planner-entries-sort="${k}">${escapeHtml(lbl)}</button>`).join("")}
              </div>
              <div class="planner-entries-lock-row">
                <button type="button" class="planner-mini-btn${allLocked ? " is-active" : ""}" data-planner-lock-all>${escapeHtml(plannerT("board.economy.planner.lockAllBtn", "全锁"))}</button>
                <button type="button" class="planner-mini-btn${allUnlocked ? " is-active" : ""}" data-planner-unlock-all>${escapeHtml(plannerT("board.economy.planner.unlockAllBtn", "全解锁"))}</button>
              </div>
            </div>`;
          })() : ""}
          <div class="planner-entries-list" data-planner-entries>${plannerRenderEntriesHtml(computed)}</div>
        </section>

        <div data-planner-state-box>${plannerRenderStateConstraintHtml(computed)}</div>
      </div>

      <div class="planner-right-col" data-planner-right-col>
        ${plannerRenderGoodsBalanceHtml(computed)}
        ${plannerRenderEfficiencyRankingHtml(computed)}
        ${plannerRenderEmploymentHtml(computed)}
        ${plannerRenderByproductsHtml(computed)}
        ${plannerRenderAdvancedSimHtml(computed)}
      </div>
    </div>
  </section>`;
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(plannerSyncRightColScrollHint);
  }
}

function plannerSyncCatalogBuildingBadges() {
  const p = state.industryPlanner;
  const existingCounts = new Map();
  for (const e of p.entries || []) {
    const lvl = Number(e.level || 0);
    if (lvl > 0) existingCounts.set(e.buildingKey, (existingCounts.get(e.buildingKey) || 0) + lvl);
  }
  for (const chip of document.querySelectorAll("[data-planner-add-building]")) {
    const bKey = chip.dataset.plannerAddBuilding;
    const activeLvl = existingCounts.get(bKey) || 0;
    chip.classList.toggle("is-active", activeLvl > 0);
    let badge = chip.querySelector(".planner-chip-lvl");
    if (activeLvl > 0) {
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "planner-chip-lvl";
        chip.appendChild(badge);
      }
      badge.textContent = plannerFormatNumber(activeLvl, 1);
    } else if (badge) {
      badge.remove();
    }
  }
}

function plannerRefreshMetricsOnly(entryId = "") {
  const computed = plannerComputeAll();
  if (!computed) return;
  const kpiHost = document.querySelector("[data-planner-kpis]");
  if (kpiHost) kpiHost.innerHTML = plannerRenderKpisHtml(computed);
  plannerSyncCatalogBuildingBadges();

  if (entryId) {
    const row = computed.summary.rows.find((r) => r.entry.id === entryId);
    const metricsHost = document.querySelector(`[data-planner-entry-metrics="${CSS.escape(entryId)}"]`);
    if (row && metricsHost) metricsHost.innerHTML = plannerRenderEntryMetricsHtml(row);
    for (const subRow of computed.summary.rows) {
      if (!subRow.entry?.isAutoSubsistence) continue;
      const card = document.querySelector(`[data-planner-entry-card="${CSS.escape(subRow.entry.id)}"]`);
      if (!card) continue;
      const lvlEl = card.querySelector(".planner-auto-sub-level");
      if (lvlEl) lvlEl.textContent = `Lv.${plannerFormatNumber(subRow.entry.level, 1)}`;
      const mEl = card.querySelector(`[data-planner-entry-metrics="${CSS.escape(subRow.entry.id)}"]`);
      if (mEl) mEl.innerHTML = plannerRenderEntryMetricsHtml(subRow);
    }
  } else {
    for (const row of computed.summary.rows) {
      const metricsHost = document.querySelector(`[data-planner-entry-metrics="${CSS.escape(row.entry.id)}"]`);
      if (metricsHost) metricsHost.innerHTML = plannerRenderEntryMetricsHtml(row);
    }
  }

  const rightCol = document.querySelector("[data-planner-right-col]");
  if (rightCol) {
    rightCol.innerHTML = `${plannerRenderGoodsBalanceHtml(computed)}${plannerRenderEfficiencyRankingHtml(computed)}${plannerRenderEmploymentHtml(computed)}${plannerRenderByproductsHtml(computed)}${plannerRenderAdvancedSimHtml(computed)}`;
    plannerSyncRightColScrollHint();
  }

  const stateBox = document.querySelector("[data-planner-state-box]");
  if (stateBox) {
    stateBox.innerHTML = plannerRenderStateConstraintHtml(computed);
  }
}

function plannerRefreshGoodsAndKpisOnly() {
  const computed = plannerComputeAll();
  if (!computed) return;
  const kpiHost = document.querySelector("[data-planner-kpis]");
  if (kpiHost) kpiHost.innerHTML = plannerRenderKpisHtml(computed);
  const advGdpEl = document.querySelector("[data-planner-adv-gdp]");
  if (advGdpEl && computed.summary?.totals) {
    advGdpEl.textContent = `£${plannerFormatCompactMoney(computed.summary.totals.annualGdp)}`;
  }
  const advProfitEl = document.querySelector("[data-planner-adv-profit]");
  if (advProfitEl && computed.summary?.totals) {
    const prof = computed.summary.totals.estimatedWeeklyProfit;
    advProfitEl.textContent = prof !== null && prof !== undefined
      ? `£${plannerFormatCompactMoney(prof)}`
      : plannerT("board.economy.planner.profitUnset", "未设周薪");
  }
  const advGovCostEl = document.querySelector("[data-planner-adv-gov-cost]");
  if (advGovCostEl && computed.summary?.totals) {
    advGovCostEl.textContent = `£${plannerFormatCompactMoney(computed.summary.totals.governmentWeeklyTotalExpense ?? computed.summary.totals.pureConsumptionWeeklyExpense ?? 0)}`;
  }
  for (const row of computed.summary?.goodsBalance || []) {
    const priceValEl = document.querySelector(`[data-planner-price-val="${CSS.escape(row.goodKey)}"]`);
    if (priceValEl) {
      const effPrice = plannerFormatNumber(row.effectivePrice, 1);
      priceValEl.textContent = row.fixedPrice
        ? `£${effPrice} (${plannerT("board.economy.planner.fixedPriceTag", "固定价")})`
        : `£${effPrice}`;
    }
  }
  const goodsHost = document.querySelector("[data-planner-goods-panel]");
  if (goodsHost) goodsHost.outerHTML = plannerRenderGoodsBalanceHtml(computed);
  const rankHost = document.querySelector("[data-planner-ranking-panel]");
  if (rankHost) rankHost.outerHTML = plannerRenderEfficiencyRankingHtml(computed);
  for (const row of computed.summary.rows) {
    const metricsHost = document.querySelector(`[data-planner-entry-metrics="${CSS.escape(row.entry.id)}"]`);
    if (metricsHost) metricsHost.innerHTML = plannerRenderEntryMetricsHtml(row);
  }
}

async function setIndustryPlannerView() {
  if (!economyBoardAvailable("building")) return;
  changeBoard("building", "industryPlanner");
  state.selectedBuilding = "";
  replaceHash("/building/planner");
  await ensureDataChunksForRoute();
  plannerEnsureInitialized();
  syncIndustryPlannerRoute();
  render();
}

function plannerBuildMarkdownSummary(computed) {
  const tot = computed?.summary?.totals;
  const rows = computed?.summary?.rows || [];
  const goods = computed?.summary?.goodsBalance || [];
  const p = state.industryPlanner;
  if (!tot) return "";
  const lines = [];
  lines.push(`# ${plannerT("nav.industryPlanner", "产业链规划器")}`);
  lines.push("");
  const gdpSubText = tot.pureConsumptionWeeklyExpense > 0
    ? plannerT("board.economy.planner.kpiGdpSubWithGov", "周产出 £{out} · 产业原料 £{inp}（另财政物料 £{gov}）", {
        out: plannerFormatCompactMoney(tot.weeklyOutputValue),
        inp: plannerFormatCompactMoney(tot.productiveWeeklyInputValue ?? Math.max(0, tot.weeklyInputValue - tot.pureConsumptionWeeklyExpense)),
        gov: plannerFormatCompactMoney(tot.pureConsumptionWeeklyExpense),
      })
    : plannerT("board.economy.planner.kpiGdpSub", "周产出 £{out} · 周原料 £{inp}", {
        out: plannerFormatCompactMoney(tot.weeklyOutputValue),
        inp: plannerFormatCompactMoney(tot.weeklyInputValue),
      });
  lines.push(`- **${plannerT("board.economy.planner.kpiGdp", "年化基准 GDP")}**: £${plannerFormatCompactMoney(tot.annualGdp)} (${gdpSubText})`);
  lines.push(`- **${plannerT("board.economy.planner.kpiGdpPer100Cp", "每 100 建造力 GDP")}**: £${plannerFormatCompactMoney(tot.gdpPer100Construction)} | **${plannerT("board.economy.planner.kpiProductivity", "平均人均年产值")}**: £${plannerFormatNumber(tot.averageProductivity, 1)}`);
  lines.push(`- **${plannerT("board.economy.planner.kpiEmployment", "总雇佣人数")}**: ${plannerFormatNumber(tot.totalEmployment, 0)} | **${plannerT("board.economy.planner.kpiConstruction", "总建造力需求")}**: ${plannerFormatNumber(tot.totalConstructionPoints, 0)}`);
  lines.push(`- **${plannerT("board.economy.planner.bpInfraBalance", "基础设施净余额")}**: ${plannerFormatNumber(tot.totalInfrastructureSupply, 1)} / ${plannerFormatNumber(tot.totalInfrastructureUsage, 1)} (${plannerFormatSigned(tot.netInfrastructure, 1)})`);
  if ((p.selectedStateKeys || []).length) {
    const stateNames = plannerJoinList(p.selectedStateKeys.map((sk) => plannerStateName(byStateRegion.get(sk) || { key: sk })));
    lines.push(`- **${plannerT("board.economy.planner.stateBindingTitle", "绑定州")}**: ${stateNames}`);
  }
  lines.push("");
  lines.push(`## ${rows.length === 1
    ? plannerT("board.economy.planner.entriesTitleOne", "建筑编队（1 行）")
    : plannerT("board.economy.planner.entriesTitle", "建筑编队（{count} 行）", { count: rows.length })}`);
  for (const r of rows) {
    const pmNames = (r.metrics.methodKeys || []).map((mk) => entityText(productionMethodByKey.get(mk), "name", mk)).join(" / ");
    const tpPct = Math.round((r.metrics.totalThroughputBonus || 0) * 100);
    lines.push(`- ${plannerBuildingName(r.building)} × ${plannerFormatNumber(r.entry.level, 1)} (${pmNames || "-"}) | ${tpPct >= 0 ? "+" : ""}${tpPct}% | GDP £${plannerFormatCompactMoney(r.metrics.annualGdp)}`);
  }
  const keyGoods = goods.filter((g) => Math.abs(g.net) > 1e-4).slice(0, 12);
  if (keyGoods.length) {
    lines.push("");
    lines.push(`## ${plannerT("board.economy.planner.goodsBalanceTitle", "商品净供需平衡")}`);
    for (const g of keyGoods) {
      lines.push(`- ${plannerGoodName(g.goodKey)}: ${plannerFormatSigned(g.net, 1)} (£${plannerFormatSigned(g.netValue, 0)})`);
    }
  }
  return lines.join("\n");
}

function bindIndustryPlannerInteractions() {
  if (window.__industryPlannerInteractionsBound) return;
  window.__industryPlannerInteractionsBound = true;

  document.addEventListener("scroll", (event) => {
    if (event.target?.matches?.("[data-planner-right-col]")) {
      plannerSyncRightColScrollHint();
    }
  }, true);

  window.addEventListener("resize", () => {
    if (state.view === "building" && state.detailKind === "industryPlanner") {
      plannerSyncRightColScrollHint();
    }
  });

  document.addEventListener("toggle", (event) => {
    if (state.view !== "building" || state.detailKind !== "industryPlanner") return;
    const target = event.target;
    if (!(target instanceof HTMLDetailsElement)) return;
    const p = state.industryPlanner;
    if (target.matches("[data-planner-state-panel]")) p.statePanelOpen = target.open;
    else if (target.matches("[data-planner-advanced-panel]")) p.advancedPanelOpen = target.open;
    else if (target.matches("[data-planner-routes-panel]")) p.routesPanelOpen = target.open;
    else if (target.matches("[data-planner-buffs-panel]")) p.buffsPanelOpen = target.open;
  }, true);

  document.addEventListener("click", (event) => {
    if (state.view !== "building" || state.detailKind !== "industryPlanner") return;
    const calc = plannerCalc();
    const p = state.industryPlanner;
    if (!calc) return;

    if (event.target.closest("[data-planner-toggle-guide]")) {
      p.guideOpen = !p.guideOpen;
      plannerRerenderPreservingScroll();
      return;
    }

    const decreeBtn = event.target.closest("[data-planner-toggle-decree]");
    if (decreeBtn) {
      const decId = decreeBtn.dataset.plannerToggleDecree;
      const set = new Set(p.activeDecrees || []);
      if (set.has(decId)) set.delete(decId);
      else set.add(decId);
      p.activeDecrees = [...set];
      p.buffsPanelOpen = true;
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const tierBtn = event.target.closest("[data-planner-decree-tier]");
    if (tierBtn) {
      p.decreeTier = Number(tierBtn.dataset.plannerDecreeTier) === 25 ? 25 : 20;
      p.buffsPanelOpen = true;
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-save-snapshot]")) {
      const computed = plannerComputeAll();
      const tot = computed?.summary?.totals;
      if (tot) {
        p.compareSnapshot = {
          label: p.entries.length === 1
            ? plannerT("board.economy.planner.snapshotDefaultLabelOne", "对比快照（1 行）")
            : plannerT("board.economy.planner.snapshotDefaultLabel", "对比快照（{count} 行）", { count: p.entries.length }),
          totals: {
            annualGdp: tot.annualGdp,
            gdpPer100Construction: tot.gdpPer100Construction,
            averageProductivity: tot.averageProductivity,
            totalEmployment: tot.totalEmployment,
            totalConstructionPoints: tot.totalConstructionPoints,
          },
          state: {
            entries: p.entries.map((e) => ({ ...e, methodKeys: (e.methodKeys || []).slice() })),
            globalThroughput: p.globalThroughput,
            globalOutputBonus: p.globalOutputBonus || 0,
            globalEmployeeBonus: p.globalEmployeeBonus || 0,
            economyOfScaleCap: p.economyOfScaleCap,
            activeDecrees: (p.activeDecrees || []).slice(),
            decreeTier: p.decreeTier,
            activePrinciples: (p.activePrinciples || []).slice(),
            countryRank: p.countryRank,
            prestigeRank: p.prestigeRank,
            selectedStateKeys: (p.selectedStateKeys || []).slice(),
            applyStateTraitsMode: p.applyStateTraitsMode || "auto",
            includeAutoSubsistence: Boolean(p.includeAutoSubsistence),
            techEraPreset: p.techEraPreset || "",
            automationPreset: p.automationPreset || "keep",
            companyThroughputConfigs: (p.companyThroughputConfigs || []).map((c) => ({ ...c, selectedExtensions: (c.selectedExtensions || []).slice() })),
            companyProsperityKeys: (p.companyProsperityKeys || []).slice(),
            activeTechnologyKeys: (p.activeTechnologyKeys || []).slice(),
            priceOffsets: { ...(p.priceOffsets || {}) },
            avgWeeklyWage: p.avgWeeklyWage || 0,
          },
        };
        plannerRerenderPreservingScroll();
      }
      return;
    }

    if (event.target.closest("[data-planner-restore-snapshot]") && p.compareSnapshot?.state) {
      const snapState = p.compareSnapshot.state;
      p.entries = snapState.entries.map((e) => ({ ...e, methodKeys: (e.methodKeys || []).slice() }));
      p.globalThroughput = snapState.globalThroughput || 0;
      p.globalOutputBonus = snapState.globalOutputBonus || 0;
      p.globalEmployeeBonus = snapState.globalEmployeeBonus || 0;
      p.economyOfScaleCap = snapState.economyOfScaleCap ?? 20;
      p.activeDecrees = (snapState.activeDecrees || []).slice();
      p.decreeTier = snapState.decreeTier || 20;
      p.activePrinciples = (snapState.activePrinciples || []).slice();
      p.countryRank = snapState.countryRank || "great_power";
      p.prestigeRank = snapState.prestigeRank ?? 1;
      p.selectedStateKeys = (snapState.selectedStateKeys || []).slice();
      p.applyStateTraitsMode = snapState.applyStateTraitsMode || "auto";
      p.includeAutoSubsistence = Boolean(snapState.includeAutoSubsistence);
      p.techEraPreset = snapState.techEraPreset || "";
      p.automationPreset = snapState.automationPreset || "keep";
      p.companyThroughputConfigs = (snapState.companyThroughputConfigs || []).map((c) => ({ ...c, selectedExtensions: (c.selectedExtensions || []).slice() }));
      p.companyProsperityKeys = (snapState.companyProsperityKeys || []).slice();
      p.activeTechnologyKeys = (snapState.activeTechnologyKeys || []).slice();
      p.priceOffsets = { ...(snapState.priceOffsets || {}) };
      p.avgWeeklyWage = snapState.avgWeeklyWage || 0;
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-clear-snapshot]")) {
      p.compareSnapshot = null;
      plannerRerenderPreservingScroll();
      return;
    }

    const scaleAllBtn = event.target.closest("[data-planner-scale-all]");
    if (scaleAllBtn && p.entries.length) {
      const factor = Number(scaleAllBtn.dataset.plannerScaleAll || 1);
      if (Number.isFinite(factor) && factor > 0) {
        p.undoSnapshot = p.entries.map((item) => ({ ...item, methodKeys: item.methodKeys.slice() }));
        for (const item of p.entries) {
          item.level = Math.max(0.01, Math.round(Number(item.level || 0) * factor * 100) / 100);
        }
        p.lastSolvePreview = null;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    const principleBtn = event.target.closest("[data-planner-toggle-principle]");
    if (principleBtn) {
      const pid = principleBtn.dataset.plannerTogglePrinciple;
      const set = new Set(p.activePrinciples || []);
      const maxP = calc.MAX_POWER_BLOC_PRINCIPLES || 4;
      if (set.has(pid)) {
        set.delete(pid);
      } else {
        if (set.size >= maxP) return;
        set.add(pid);
      }
      p.activePrinciples = [...set];
      p.buffsPanelOpen = true;
      for (const entry of p.entries) {
        const building = buildingRecordByKey.get(entry.buildingKey);
        if (!building) continue;
        const eraDefaultMethods = p.techEraPreset
          ? calc.defaultMethodsForBuilding(
              building,
              productionMethodGroupByKey,
              productionMethodByKey,
              Number(p.techEraPreset),
              technologyByKey,
              { scope: "base_only", activePrinciples: p.activePrinciples },
            )
          : null;
        entry.methodKeys = (entry.methodKeys || []).map((mk, idx) => {
          const gk = (building.production_method_group_keys || [])[idx];
          if (!calc.isPrincipleLockedMethod?.(mk, p.activePrinciples)) return mk;
          if (eraDefaultMethods?.[idx] && !calc.isPrincipleLockedMethod(eraDefaultMethods[idx], p.activePrinciples)) {
            return eraDefaultMethods[idx];
          }
          const rawOpts = productionMethodGroupByKey.get(gk)?.production_method_keys || [];
          const lockPos = rawOpts.indexOf(mk);
          const legalOpts = rawOpts.filter((opt) => !calc.isPrincipleLockedMethod(opt, p.activePrinciples));
          const earlierLegal = rawOpts.filter((opt, oi) => (lockPos < 0 || oi <= lockPos) && !calc.isPrincipleLockedMethod(opt, p.activePrinciples));
          return earlierLegal[earlierLegal.length - 1] || legalOpts[legalOpts.length - 1] || mk;
        });
      }
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const rankBtn = event.target.closest("[data-planner-country-rank]");
    if (rankBtn) {
      const rankId = rankBtn.dataset.plannerCountryRank;
      const preset = calc.COUNTRY_RANK_PRESETS?.[rankId];
      if (preset) {
        p.countryRank = preset.id;
        p.prestigeRank = preset.defaultPrestigeRank;
        p.buffsPanelOpen = true;
        p.lastSolvePreview = null;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    const addCompanyOwnBtn = event.target.closest("[data-planner-add-company-own]");
    if (addCompanyOwnBtn) {
      const ck = addCompanyOwnBtn.dataset.plannerAddCompanyOwn;
      if (ck && !(p.companyThroughputConfigs || []).some((c) => c.companyKey === ck)) {
        const preExt = p.importedCompanyExtensions?.[ck] || [];
        p.companyThroughputConfigs = [
          ...(p.companyThroughputConfigs || []),
          { companyKey: ck, useAutoBonus: true, bonusPct: null, ownershipPct: 100, selectedExtensions: Array.isArray(preExt) ? preExt.slice() : [] },
        ];
        p.companyOwnSearch = "";
        p.buffsPanelOpen = true;
        p.lastSolvePreview = null;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    const removeCompanyOwnBtn = event.target.closest("[data-planner-remove-company-own]");
    if (removeCompanyOwnBtn) {
      const ck = removeCompanyOwnBtn.dataset.plannerRemoveCompanyOwn;
      p.companyThroughputConfigs = (p.companyThroughputConfigs || []).filter((c) => c.companyKey !== ck);
      p.buffsPanelOpen = true;
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const setCompanyAutoBtn = event.target.closest("[data-planner-set-company-auto]");
    if (setCompanyAutoBtn) {
      const ck = setCompanyAutoBtn.dataset.plannerSetCompanyAuto;
      const cfg = (p.companyThroughputConfigs || []).find((c) => c.companyKey === ck);
      if (cfg) {
        cfg.useAutoBonus = true;
        cfg.bonusPct = null;
        p.buffsPanelOpen = true;
        p.lastSolvePreview = null;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    const setCompanyPctBtn = event.target.closest("[data-planner-set-company-own-pct]");
    if (setCompanyPctBtn) {
      const ck = setCompanyPctBtn.dataset.companyKey;
      const pct = Number(setCompanyPctBtn.dataset.plannerSetCompanyOwnPct || 0);
      const cfg = (p.companyThroughputConfigs || []).find((c) => c.companyKey === ck);
      if (cfg && Number.isFinite(pct)) {
        cfg.useAutoBonus = false;
        cfg.bonusPct = pct;
        p.buffsPanelOpen = true;
        p.lastSolvePreview = null;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    const addCompanyProsperityBtn = event.target.closest("[data-planner-add-company-prosperity]");
    if (addCompanyProsperityBtn) {
      const ck = addCompanyProsperityBtn.dataset.plannerAddCompanyProsperity;
      if (ck && !(p.companyProsperityKeys || []).includes(ck)) {
        p.companyProsperityKeys = [...(p.companyProsperityKeys || []), ck];
        p.companyProsperitySearch = "";
        p.lastSolvePreview = null;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    const removeCompanyProsperityBtn = event.target.closest("[data-planner-remove-company-prosperity]");
    if (removeCompanyProsperityBtn) {
      const ck = removeCompanyProsperityBtn.dataset.plannerRemoveCompanyProsperity;
      p.companyProsperityKeys = (p.companyProsperityKeys || []).filter((k) => k !== ck);
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const addBtn = event.target.closest("[data-planner-add-building]");
    if (addBtn) {
      const bKey = addBtn.dataset.plannerAddBuilding;
      const existing = p.entries.find((item) => item.buildingKey === bKey && !item.locked);
      if (existing) {
        existing.level = Math.round((Number(existing.level || 0) + 1) * 100) / 100;
      } else {
        const created = plannerCreateEntry(bKey, 1);
        if (created) p.entries.push(created);
      }
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const dupBtn = event.target.closest("[data-planner-duplicate-entry]");
    if (dupBtn) {
      const src = p.entries.find((item) => item.id === dupBtn.dataset.plannerDuplicateEntry);
      if (!src) return;
      const created = plannerCreateEntry(src.buildingKey, src.level, src.methodKeys, src.localThroughput, false, src.localOutputBonus || 0, src.localEmployeeBonus || 0);
      if (created) {
        const idx = p.entries.indexOf(src);
        p.entries.splice(idx + 1, 0, created);
      }
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const stepBtn = event.target.closest("[data-planner-step-level]");
    if (stepBtn) {
      const entry = p.entries.find((item) => item.id === stepBtn.dataset.plannerEntryId);
      if (!entry) return;
      const delta = Number(stepBtn.dataset.plannerStepLevel || 0);
      entry.level = Math.max(0.01, Math.round((Number(entry.level || 0) + delta) * 100) / 100);
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const removeBtn = event.target.closest("[data-planner-remove-entry]");
    if (removeBtn) {
      const id = removeBtn.dataset.plannerRemoveEntry;
      p.entries = p.entries.filter((item) => item.id !== id);
      if (p.openPmRowId === id) { p.openPmRowId = ""; p.openPmGroupKey = ""; }
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const lockBtn = event.target.closest("[data-planner-toggle-lock]");
    if (lockBtn) {
      const entry = p.entries.find((item) => item.id === lockBtn.dataset.plannerToggleLock);
      if (!entry) return;
      entry.locked = !entry.locked;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const pmToggleBtn = event.target.closest("[data-planner-pm-toggle]");
    if (pmToggleBtn) {
      const rowId = pmToggleBtn.dataset.plannerEntryId;
      const groupKey = pmToggleBtn.dataset.plannerPmToggle;
      if (p.openPmRowId === rowId && p.openPmGroupKey === groupKey) {
        p.openPmRowId = "";
        p.openPmGroupKey = "";
      } else {
        p.openPmRowId = rowId;
        p.openPmGroupKey = groupKey;
      }
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-pm-close]")) {
      p.openPmRowId = "";
      p.openPmGroupKey = "";
      plannerRerenderPreservingScroll();
      return;
    }

    const pmSelectBtn = event.target.closest("[data-planner-pm-select]");
    if (pmSelectBtn) {
      const rowId = pmSelectBtn.dataset.plannerEntryId;
      const groupKey = pmSelectBtn.dataset.plannerPmGroup;
      const methodKey = pmSelectBtn.dataset.plannerPmSelect;
      const entry = p.entries.find((item) => item.id === rowId);
      const building = entry ? buildingRecordByKey.get(entry.buildingKey) : null;
      if (!entry || !building) return;
      const opts = productionMethodGroupByKey.get(groupKey)?.production_method_keys || [];
      const optSet = new Set(opts);
      const next = (entry.methodKeys || []).filter((mk) => !optSet.has(mk));
      next.push(methodKey);
      entry.methodKeys = calc.normalizeMethodKeysForBuilding(building, next, productionMethodGroupByKey);
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const eosBtn = event.target.closest("[data-planner-eos-cap]");
    if (eosBtn) {
      p.economyOfScaleCap = Number(eosBtn.dataset.plannerEosCap || 0);
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const grpBtn = event.target.closest("[data-planner-building-group]");
    if (grpBtn) {
      p.buildingGroupFilter = grpBtn.dataset.plannerBuildingGroup || "all";
      plannerRerenderPreservingScroll();
      return;
    }

    const addGridModeBtn = event.target.closest("[data-planner-add-grid-mode]");
    if (addGridModeBtn) {
      p.addGridMode = addGridModeBtn.dataset.plannerAddGridMode === "grid" ? "grid" : "square";
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-toggle-add-catalog]")) {
      p.addCatalogCollapsed = !p.addCatalogCollapsed;
      plannerRerenderPreservingScroll();
      return;
    }

    const goodsFilterBtn = event.target.closest("[data-planner-goods-filter]");
    if (goodsFilterBtn) {
      p.goodsFilter = goodsFilterBtn.dataset.plannerGoodsFilter || "all";
      plannerRerenderPreservingScroll();
      return;
    }

    const rankSortBtn = event.target.closest("[data-planner-rank-sort]");
    if (rankSortBtn) {
      p.efficiencySortBy = rankSortBtn.dataset.plannerRankSort || "gdp";
      plannerRerenderPreservingScroll();
      return;
    }

    const globalEmpPresetBtn = event.target.closest("[data-planner-global-emp-preset]");
    if (globalEmpPresetBtn) {
      const val = calc.normalizeEmployeeBonusPct ? calc.normalizeEmployeeBonusPct(globalEmpPresetBtn.dataset.plannerGlobalEmpPreset) : (Number(globalEmpPresetBtn.dataset.plannerGlobalEmpPreset) || 0);
      p.globalEmployeeBonus = val;
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const empTechBtn = event.target.closest("[data-planner-toggle-emp-tech]");
    if (empTechBtn) {
      const tk = empTechBtn.dataset.plannerToggleEmpTech;
      if (tk) {
        const cur = Array.isArray(p.activeTechnologyKeys) ? p.activeTechnologyKeys : [];
        p.activeTechnologyKeys = cur.includes(tk) ? cur.filter((k) => k !== tk) : [...cur, tk];
        p.lastSolvePreview = null;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    if (event.target.closest("[data-planner-solve-leontief]")) {
      const selectedRegions = (p.selectedStateKeys || []).map((k) => byStateRegion.get(k)).filter(Boolean);
      p.lastSolvePreview = calc.solveLeontiefUpstream({
        entries: p.entries,
        buildingByKey: buildingRecordByKey,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        technologyByKey,
        techEraMax: p.techEraPreset ? Number(p.techEraPreset) : null,
        automationMode: p.automationPreset || "keep",
        globalThroughput: p.globalThroughput,
        globalOutputBonus: p.globalOutputBonus || 0,
        globalEmployeeBonus: p.globalEmployeeBonus || 0,
        economyOfScaleCap: p.economyOfScaleCap,
        avgWeeklyWage: p.avgWeeklyWage || 0,
        priceOffsets: p.priceOffsets,
        producerOverrides: p.producerOverrides,
        throughputModifiers: plannerThroughputModifiersContext(),
        stateRegionsSelected: selectedRegions,
        includeAutoSubsistence: Boolean(p.includeAutoSubsistence),
      });
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-dismiss-preview]")) {
      p.lastSolvePreview = null;
      plannerRerenderPreservingScroll();
      return;
    }

    const applySolveBtn = event.target.closest("[data-planner-apply-solve]");
    if (applySolveBtn && p.lastSolvePreview?.additions?.length) {
      p.undoSnapshot = p.entries.map((item) => ({ ...item, methodKeys: item.methodKeys.slice() }));
      const useRounded = applySolveBtn.dataset.plannerApplySolve !== "exact";
      p.entries = calc.applyAdditionsToEntries(p.entries, p.lastSolvePreview.additions, useRounded);
      p.nextEntrySeq = p.entries.length + 10;
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-undo-solve]") && p.undoSnapshot) {
      p.entries = p.undoSnapshot.map((item) => ({ ...item, methodKeys: item.methodKeys.slice() }));
      p.undoSnapshot = null;
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const topUpBtn = event.target.closest("[data-planner-topup-good]");
    if (topUpBtn) {
      const gk = topUpBtn.dataset.plannerTopupGood;
      const amt = Number(topUpBtn.dataset.plannerTopupAmt || 0);
      const selectedRegions = (p.selectedStateKeys || []).map((k) => byStateRegion.get(k)).filter(Boolean);
      const topUp = calc.computeSingleGoodTopUp({
        goodKey: gk,
        deficitAmount: amt,
        entries: p.entries,
        buildingByKey: buildingRecordByKey,
        productionMethodGroupByKey,
        productionMethodByKey,
        goodByKey,
        buildingGroupByKey,
        technologyByKey,
        techEraMax: p.techEraPreset ? Number(p.techEraPreset) : null,
        automationMode: p.automationPreset || "keep",
        globalThroughput: p.globalThroughput,
        globalOutputBonus: p.globalOutputBonus || 0,
        economyOfScaleCap: p.economyOfScaleCap,
        producerOverrides: p.producerOverrides,
        throughputModifiers: plannerThroughputModifiersContext(),
        stateRegionsSelected: selectedRegions,
        includeAutoSubsistence: Boolean(p.includeAutoSubsistence),
      });
      if (topUp) {
        p.entries = calc.applyAdditionsToEntries(p.entries, [topUp], true);
        p.nextEntrySeq = p.entries.length + 10;
        p.lastSolvePreview = null;
        p.undoSnapshot = null;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    const stateAddBtn = event.target.closest("[data-planner-state-add-res], [data-planner-state-add-arable]");
    if (stateAddBtn) {
      const bKey = stateAddBtn.dataset.plannerStateAddRes || stateAddBtn.dataset.plannerStateAddArable;
      const existing = p.entries.find((item) => item.buildingKey === bKey && !item.locked);
      if (existing) existing.level = Math.round((Number(existing.level || 0) + 1) * 100) / 100;
      else {
        const created = plannerCreateEntry(bKey, 1);
        if (created) p.entries.push(created);
      }
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const stateFillResBtn = event.target.closest("[data-planner-state-fill-res]");
    if (stateFillResBtn) {
      const bKey = stateFillResBtn.dataset.plannerStateFillRes;
      const limit = Number(stateFillResBtn.dataset.plannerStateFillTarget || 0);
      if (limit <= 0) return;
      const usedOther = p.entries
        .filter((item) => item.buildingKey === bKey)
        .reduce((acc, item) => acc + Number(item.level || 0), 0);
      const delta = limit - usedOther;
      if (delta <= 0) return;
      const existing = p.entries.find((item) => item.buildingKey === bKey && !item.locked);
      if (existing) {
        existing.level = Math.round((Number(existing.level || 0) + delta) * 100) / 100;
      } else {
        const created = plannerCreateEntry(bKey, delta);
        if (created) p.entries.push(created);
      }
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const presetBtn = event.target.closest("[data-planner-preset]");
    if (presetBtn) {
      plannerApplyPreset(presetBtn.dataset.plannerPreset);
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-clear-all]")) {
      p.entries = [];
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      p.importedCompanyKeys = [];
      p.importedCompanyExtensions = {};
      p.importedCountryTag = "";
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-reset-prices]")) {
      p.priceOffsets = {};
      p.avgWeeklyWage = 0;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

function plannerCopyTextSafe(text) {
  const val = String(text || "");
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(val).catch(() => {});
  }
}

    if (event.target.closest("[data-planner-copy-summary]")) {
      const btn = event.target.closest("[data-planner-copy-summary]");
      const computed = plannerComputeAll();
      const md = plannerBuildMarkdownSummary(computed);
      window.__lastPlannerMarkdownSummary = md;
      plannerCopyTextSafe(md);
      const orig = btn.dataset.originalLabel || btn.textContent;
      btn.dataset.originalLabel = orig;
      btn.textContent = plannerT("board.economy.planner.summaryCopied", "已复制摘要 ✓");
      setTimeout(() => {
        if (btn.isConnected) btn.textContent = orig;
      }, 1800);
      return;
    }

    if (event.target.closest("[data-planner-topup-infra]")) {
      const computed = plannerComputeAll();
      const plan = plannerComputeInfraRailwayPlan(computed);
      if (plan && plan.levelsNeeded > 0) {
        p.undoSnapshot = p.entries.map((item) => ({ ...item, methodKeys: item.methodKeys.slice() }));
        const existingRail = plan.targetEntryId
          ? p.entries.find((item) => item.id === plan.targetEntryId && !item.locked)
          : null;
        if (existingRail) {
          existingRail.level = Math.round((Number(existingRail.level || 0) + plan.levelsNeeded) * 100) / 100;
        } else {
          const created = plannerCreateEntry("building_railway", plan.levelsNeeded, plan.methodKeys, 0, false);
          if (created) p.entries.push(created);
        }
        p.lastSolvePreview = null;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    const entriesSortBtn = event.target.closest("[data-planner-entries-sort]");
    if (entriesSortBtn) {
      p.entriesSortBy = entriesSortBtn.dataset.plannerEntriesSort || "order";
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-lock-all]")) {
      for (const item of p.entries) item.locked = true;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-unlock-all]")) {
      for (const item of p.entries) item.locked = false;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const shareBtn = event.target.closest("[data-planner-share]");
    if (shareBtn) {
      if (typeof copyShareUrlToClipboard === "function") {
        void copyShareUrlToClipboard(shareBtn, industryPlannerRoutePath());
      } else {
        const url = typeof buildAppUrl === "function"
          ? new URL(buildAppUrl(industryPlannerRoutePath()), window.location.href).href
          : window.location.href;
        plannerCopyTextSafe(url);
        const orig = shareBtn.dataset.originalLabel || shareBtn.textContent;
        shareBtn.dataset.originalLabel = orig;
        shareBtn.textContent = plannerT("board.company.shareCopied", "已复制链接");
        clearTimeout(industryPlannerShareFeedbackTimer);
        industryPlannerShareFeedbackTimer = setTimeout(() => {
          if (shareBtn.isConnected) shareBtn.textContent = orig;
        }, 1800);
      }
      return;
    }

    const syncSubBtn = event.target.closest("[data-planner-sync-subsistence-level]");
    if (syncSubBtn) {
      const id = syncSubBtn.dataset.plannerSyncSubsistenceLevel;
      const entry = p.entries.find((item) => item.id === id);
      const selectedRegions = (p.selectedStateKeys || []).map((k) => byStateRegion.get(k)).filter(Boolean);
      if (entry && selectedRegions.length && calc.computeAutoSubsistenceEntries) {
        const subInfo = calc.computeAutoSubsistenceEntries({
          entries: p.entries,
          stateRegionsSelected: selectedRegions,
          buildingByKey: buildingRecordByKey,
          productionMethodGroupByKey,
          productionMethodByKey,
        });
        entry.level = Math.max(0.01, Number(subInfo.arableFree) || 1);
        p.lastSolvePreview = null;
        p.undoSnapshot = null;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    const addStateBtn = event.target.closest("[data-planner-add-state]");
    if (addStateBtn) {
      const sk = addStateBtn.dataset.plannerAddState;
      if (sk && byStateRegion.has(sk) && !p.selectedStateKeys.includes(sk)) {
        p.selectedStateKeys.push(sk);
        p.applyStateTraitsMode = "auto";
        p.stateSearch = "";
        p.statePanelOpen = true;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    const bindCountryBtn = event.target.closest("[data-planner-bind-country-states]");
    if (bindCountryBtn) {
      const tag = bindCountryBtn.dataset.plannerBindCountryStates;
      const owned = (landStateRegions || []).filter((sr) => (sr.starting_owners || []).some((o) => o.tag === tag));
      const set = new Set(p.selectedStateKeys);
      for (const sr of owned) set.add(sr.key);
      p.selectedStateKeys = [...set];
      p.applyStateTraitsMode = "auto";
      p.stateSearch = "";
      p.statePanelOpen = true;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-toggle-imported-own]")) {
      const keys = p.importedCompanyKeys || [];
      const activeSet = new Set((p.companyThroughputConfigs || []).map((c) => c.companyKey));
      const allActive = keys.length > 0 && keys.every((ck) => activeSet.has(ck));
      if (allActive) {
        const keySet = new Set(keys);
        p.companyThroughputConfigs = (p.companyThroughputConfigs || []).filter((c) => !keySet.has(c.companyKey));
      } else {
        const nextConfigs = (p.companyThroughputConfigs || []).slice();
        for (const ck of keys) {
          if (activeSet.has(ck)) continue;
          const exts = p.importedCompanyExtensions?.[ck] || [];
          nextConfigs.push({
            companyKey: ck,
            useAutoBonus: true,
            bonusPct: null,
            ownershipPct: 100,
            selectedExtensions: Array.isArray(exts) ? exts.slice() : [],
          });
        }
        p.companyThroughputConfigs = nextConfigs;
      }
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-toggle-imported-prosperity]")) {
      const keys = (p.importedCompanyKeys || []).filter((ck) => calc.extractCompanyProsperityThroughputModifiers(byCompany.get(ck)).length > 0);
      const activeSet = new Set(p.companyProsperityKeys || []);
      const allActive = keys.length > 0 && keys.every((ck) => activeSet.has(ck));
      if (allActive) {
        const keySet = new Set(keys);
        p.companyProsperityKeys = (p.companyProsperityKeys || []).filter((k) => !keySet.has(k));
      } else {
        const next = new Set(p.companyProsperityKeys || []);
        for (const ck of keys) next.add(ck);
        p.companyProsperityKeys = [...next];
      }
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const removeStateBtn = event.target.closest("[data-planner-remove-state]");
    if (removeStateBtn) {
      const sk = removeStateBtn.dataset.plannerRemoveState;
      p.selectedStateKeys = p.selectedStateKeys.filter((k) => k !== sk);
      p.applyStateTraitsMode = "auto";
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-clear-states]")) {
      p.selectedStateKeys = [];
      p.applyStateTraitsMode = "auto";
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    if (event.target.closest("[data-planner-clear-import-banner]")) {
      p.importedCompanyKeys = [];
      p.importedCompanyExtensions = {};
      p.importedCountryTag = "";
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
    }
  });

  document.addEventListener("input", (event) => {
    if (state.view !== "building" || state.detailKind !== "industryPlanner") return;
    const p = state.industryPlanner;

    const bSearch = event.target.closest("[data-planner-building-search]");
    if (bSearch) {
      p.buildingSearch = bSearch.value || "";
      const list = plannerFilteredBuildings();
      const hideBody = Boolean(p.addCatalogCollapsed && !plannerNormalizeSearchText(p.buildingSearch));
      const subbar = document.querySelector("[data-planner-add-subbar]");
      if (subbar) subbar.hidden = hideBody;
      const host = document.querySelector("[data-planner-building-candidates]");
      if (host) {
        host.hidden = hideBody;
        host.innerHTML = plannerRenderBuildingCandidatesHtml(list);
      }
      const countEl = document.querySelector("[data-planner-catalog-count]");
      if (countEl) countEl.textContent = plannerT("board.economy.planner.catalogCount", "共 {count} 项", { count: list.length });
      return;
    }

    const cOwnSearch = event.target.closest("[data-planner-company-own-search]");
    if (cOwnSearch) {
      p.companyOwnSearch = cOwnSearch.value || "";
      const host = document.querySelector("[data-planner-company-own-candidates]");
      if (host) host.innerHTML = plannerRenderCompanyOwnCandidatesHtml();
      return;
    }

    const cProsSearch = event.target.closest("[data-planner-company-prosperity-search]");
    if (cProsSearch) {
      p.companyProsperitySearch = cProsSearch.value || "";
      const host = document.querySelector("[data-planner-company-prosperity-candidates]");
      if (host) host.innerHTML = plannerRenderCompanyProsperityCandidatesHtml();
      return;
    }

    const prestigeInput = event.target.closest("[data-planner-prestige-rank]");
    if (prestigeInput) {
      const raw = Math.round(Number(prestigeInput.value));
      if (!Number.isFinite(raw) || raw < 1) return;
      const rankedCountryCount = plannerRankedCountryCount();
      p.prestigeRank = Math.max(1, Math.min(rankedCountryCount, raw));
      const calc = plannerCalc();
      const matchedPreset = Object.values(calc?.COUNTRY_RANK_PRESETS || {}).find((rp) => rp.defaultPrestigeRank === p.prestigeRank);
      p.countryRank = matchedPreset ? matchedPreset.id : "custom";
      for (const btn of document.querySelectorAll("[data-planner-country-rank]")) {
        btn.classList.toggle("is-active", btn.dataset.plannerCountryRank === p.countryRank);
      }
      const autoInfo = calc
        ? calc.computeCountryCompanyThroughputPct({ prestigeRank: p.prestigeRank, activePrinciples: p.activePrinciples || [], rankedCountryCount })
        : { totalPct: 30, basePct: 10, rankPct: 20, principlePct: 0, rankedCountryCount };
      const autoRounded = Math.round(Number(autoInfo.totalPct || 0) * 10) / 10;
      const formulaEl = document.querySelector("[data-planner-rank-formula] strong");
      if (formulaEl) {
        formulaEl.textContent = plannerT("board.economy.planner.autoCompanyFormula", "公司自动吞吐 +{total}%（基础 +{base}% + 排名 +{rank}% / {countries} 国 + 原则 +{prin}%）", {
          total: plannerFormatNumber(autoRounded, 1),
          base: plannerFormatNumber(autoInfo.basePct, 0),
          rank: plannerFormatNumber(autoInfo.rankPct, 1),
          countries: rankedCountryCount,
          prin: plannerFormatNumber(autoInfo.principlePct, 0),
        });
      }
      const badgeEl = document.querySelector("[data-planner-buffs-summary-badge]");
      if (badgeEl) badgeEl.textContent = plannerBuffsSummaryBadgeText();
      for (const cfg of p.companyThroughputConfigs || []) {
        if (cfg.useAutoBonus !== false) {
          const card = document.querySelector(`[data-planner-company-card="${CSS.escape(cfg.companyKey)}"]`);
          if (card) {
            const autoBtn = card.querySelector("[data-planner-set-company-auto]");
            if (autoBtn) autoBtn.textContent = plannerT("board.economy.planner.followCountryAuto", "跟随国家 +{pct}%", { pct: plannerFormatNumber(autoRounded, 1) });
            const numInput = card.querySelector("[data-planner-company-own-pct]");
            if (numInput) numInput.value = String(autoRounded);
          }
        }
      }
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly();
      return;
    }

    const cOwnPct = event.target.closest("[data-planner-company-own-pct]");
    if (cOwnPct) {
      const ck = cOwnPct.dataset.plannerCompanyOwnPct;
      const val = Number(cOwnPct.value);
      const cfg = (p.companyThroughputConfigs || []).find((c) => c.companyKey === ck);
      if (cfg && Number.isFinite(val)) {
        cfg.useAutoBonus = false;
        cfg.bonusPct = Math.max(-90, Math.min(500, val));
        const card = cOwnPct.closest("[data-planner-company-card]");
        if (card) {
          const autoBtn = card.querySelector("[data-planner-set-company-auto]");
          if (autoBtn) autoBtn.classList.remove("is-active");
          for (const btn of card.querySelectorAll("[data-planner-set-company-own-pct]")) {
            btn.classList.toggle("is-active", Math.abs(Number(btn.dataset.plannerSetCompanyOwnPct) - cfg.bonusPct) < 1e-6);
          }
        }
        p.lastSolvePreview = null;
        syncIndustryPlannerRoute();
        plannerRefreshMetricsOnly();
      }
      return;
    }

    const cOwnShare = event.target.closest("[data-planner-company-ownership]");
    if (cOwnShare) {
      const ck = cOwnShare.dataset.plannerCompanyOwnership;
      const val = Number(cOwnShare.value);
      const cfg = (p.companyThroughputConfigs || []).find((c) => c.companyKey === ck);
      if (cfg && Number.isFinite(val)) {
        cfg.ownershipPct = Math.round(Math.max(0, Math.min(100, val)));
        p.lastSolvePreview = null;
        syncIndustryPlannerRoute();
        plannerRefreshMetricsOnly();
      }
      return;
    }

    const sSearch = event.target.closest("[data-planner-state-search]");
    if (sSearch) {
      p.stateSearch = sSearch.value || "";
      const host = document.querySelector("[data-planner-state-candidates]");
      if (host) host.innerHTML = plannerRenderStateCandidatesHtml();
      return;
    }

    const tpRange = event.target.closest("[data-planner-global-tp-range]");
    const tpNum = event.target.closest("[data-planner-global-tp-num]");
    if (tpRange || tpNum) {
      const val = Number((tpRange || tpNum).value);
      if (!Number.isFinite(val)) return;
      p.globalThroughput = Math.max(-90, Math.min(500, val));
      const sibling = document.querySelector(tpRange ? "[data-planner-global-tp-num]" : "[data-planner-global-tp-range]");
      if (sibling) sibling.value = String(p.globalThroughput);
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly();
      return;
    }

    const outRange = event.target.closest("[data-planner-global-out-range]");
    const outNum = event.target.closest("[data-planner-global-out-num]");
    if (outRange || outNum) {
      const val = Number((outRange || outNum).value);
      if (!Number.isFinite(val)) return;
      p.globalOutputBonus = Math.max(-90, Math.min(500, val));
      const sibling = document.querySelector(outRange ? "[data-planner-global-out-num]" : "[data-planner-global-out-range]");
      if (sibling) sibling.value = String(p.globalOutputBonus);
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly();
      return;
    }

    const globalEmpNum = event.target.closest("[data-planner-global-emp-num]");
    if (globalEmpNum) {
      const raw = String(globalEmpNum.value || "").trim();
      if (raw === "-" || raw === "+" || raw === "." || raw === "-." || raw === "+.") return;
      const calc = plannerCalc();
      const parsed = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(parsed)) return;
      p.globalEmployeeBonus = calc?.normalizeEmployeeBonusPct ? calc.normalizeEmployeeBonusPct(parsed) : Math.max(-95, Math.min(500, parsed));
      document.querySelectorAll("[data-planner-global-emp-preset]").forEach((btn) => {
        btn.classList.toggle("is-active", Number(btn.dataset.plannerGlobalEmpPreset) === p.globalEmployeeBonus);
      });
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly();
      return;
    }

    const eosInput = event.target.closest("[data-planner-eos-cap-input]");
    if (eosInput) {
      const raw = String(eosInput.value || "").trim();
      const val = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(val)) return;
      p.economyOfScaleCap = Math.max(0, Math.min(500, val));
      document.querySelectorAll("[data-planner-eos-cap]").forEach((btn) => {
        btn.classList.toggle("is-active", Number(btn.dataset.plannerEosCap) === p.economyOfScaleCap);
      });
      const calc = plannerCalc();
      const noteEl = document.querySelector("[data-planner-eff-eos-note]");
      if (noteEl && calc?.effectiveEconomyOfScaleCap) {
        const effCap = calc.effectiveEconomyOfScaleCap(p.economyOfScaleCap, p.activePrinciples || []);
        noteEl.textContent = effCap > p.economyOfScaleCap
          ? plannerT("board.economy.planner.eosWithPrinciple", "含交通原则 → 实际 {eff}%", { eff: effCap })
          : "";
      }
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly();
      return;
    }

    const lvlInput = event.target.closest("[data-planner-entry-level]");
    if (lvlInput) {
      const id = lvlInput.dataset.plannerEntryLevel;
      const entry = p.entries.find((item) => item.id === id);
      if (!entry) return;
      const raw = String(lvlInput.value || "").trim();
      const val = Number(raw);
      if (raw === "" || !Number.isFinite(val) || val <= 0) {
        entry.level = 0;
        p.lastSolvePreview = null;
        p.undoSnapshot = null;
        plannerRefreshMetricsOnly(id);
        return;
      }
      entry.level = val;
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly(id);
      return;
    }

    const entryTp = event.target.closest("[data-planner-entry-tp]");
    if (entryTp) {
      const id = entryTp.dataset.plannerEntryTp;
      const entry = p.entries.find((item) => item.id === id);
      const val = Number(entryTp.value);
      if (!entry || !Number.isFinite(val)) return;
      entry.localThroughput = Math.max(-90, Math.min(500, val));
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly(id);
      return;
    }

    const entryOut = event.target.closest("[data-planner-entry-output]");
    if (entryOut) {
      const id = entryOut.dataset.plannerEntryOutput;
      const entry = p.entries.find((item) => item.id === id);
      const val = Number(entryOut.value);
      if (!entry || !Number.isFinite(val)) return;
      entry.localOutputBonus = Math.max(-90, Math.min(500, val));
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly(id);
      return;
    }

    const entryEmp = event.target.closest("[data-planner-entry-emp]");
    if (entryEmp) {
      const id = entryEmp.dataset.plannerEntryEmp;
      const entry = p.entries.find((item) => item.id === id);
      if (!entry) return;
      const raw = String(entryEmp.value || "").trim();
      if (raw === "-" || raw === "+" || raw === "." || raw === "-." || raw === "+.") return;
      const parsed = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(parsed)) return;
      const calc = plannerCalc();
      entry.localEmployeeBonus = calc?.normalizeEmployeeBonusPct ? calc.normalizeEmployeeBonusPct(parsed) : Math.max(-95, Math.min(500, parsed));
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly(id);
      return;
    }

    const priceSlider = event.target.closest("[data-planner-price-offset]");
    if (priceSlider) {
      const gk = priceSlider.dataset.plannerPriceOffset;
      const pct = Number(priceSlider.value || 0);
      if (pct === 0) delete p.priceOffsets[gk];
      else p.priceOffsets[gk] = pct;
      const pctLabel = document.querySelector(`[data-planner-price-pct="${CSS.escape(gk)}"]`);
      if (pctLabel) pctLabel.textContent = pct > 0 ? `+${pct}%` : `${pct}%`;
      syncIndustryPlannerRoute();
      plannerRefreshGoodsAndKpisOnly();
      return;
    }

    const wageInput = event.target.closest("[data-planner-wage]");
    if (wageInput) {
      const trimmed = String(wageInput.value || "").trim();
      if (!trimmed) {
        p.avgWeeklyWage = 0;
        syncIndustryPlannerRoute();
        plannerRefreshGoodsAndKpisOnly();
        return;
      }
      const val = Number(trimmed);
      if (!Number.isFinite(val) || val < 0) return;
      p.avgWeeklyWage = Math.min(50, val);
      syncIndustryPlannerRoute();
      plannerRefreshGoodsAndKpisOnly();
    }
  });

  document.addEventListener("focusout", (event) => {
    if (state.view !== "building" || state.detailKind !== "industryPlanner") return;
    const p = state.industryPlanner;
    const globalEmpNum = event.target.closest("[data-planner-global-emp-num]");
    if (globalEmpNum) {
      const calc = plannerCalc();
      const raw = String(globalEmpNum.value || "").trim();
      const parsed = Number(raw);
      const next = raw === "" || !Number.isFinite(parsed)
        ? 0
        : (calc?.normalizeEmployeeBonusPct ? calc.normalizeEmployeeBonusPct(parsed) : Math.max(-95, Math.min(500, parsed)));
      p.globalEmployeeBonus = next;
      globalEmpNum.value = String(next);
      document.querySelectorAll("[data-planner-global-emp-preset]").forEach((btn) => {
        btn.classList.toggle("is-active", Number(btn.dataset.plannerGlobalEmpPreset) === next);
      });
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly();
      return;
    }
    const entryEmp = event.target.closest("[data-planner-entry-emp]");
    if (entryEmp) {
      const id = entryEmp.dataset.plannerEntryEmp;
      const entry = p.entries.find((item) => item.id === id);
      if (!entry) return;
      const calc = plannerCalc();
      const raw = String(entryEmp.value || "").trim();
      const parsed = Number(raw);
      const next = raw === "" || !Number.isFinite(parsed)
        ? 0
        : (calc?.normalizeEmployeeBonusPct ? calc.normalizeEmployeeBonusPct(parsed) : Math.max(-95, Math.min(500, parsed)));
      entry.localEmployeeBonus = next;
      entryEmp.value = String(next);
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly(id);
      return;
    }
    const lvlInput = event.target.closest("[data-planner-entry-level]");
    if (!lvlInput) return;
    const id = lvlInput.dataset.plannerEntryLevel;
    const entry = p.entries.find((item) => item.id === id);
    if (!entry) return;
    const raw = String(lvlInput.value || "").trim();
    const val = Number(raw);
    if (raw === "" || !Number.isFinite(val) || val <= 0) {
      entry.level = 1;
      lvlInput.value = "1";
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRefreshMetricsOnly(id);
    }
  });

  document.addEventListener("change", (event) => {
    if (state.view !== "building" || state.detailKind !== "industryPlanner") return;
    const calc = plannerCalc();
    const p = state.industryPlanner;
    if (!calc) return;

    const showSpecial = event.target.closest("[data-planner-show-special]");
    if (showSpecial) {
      p.showSpecialBuildings = Boolean(showSpecial.checked);
      const list = plannerFilteredBuildings();
      const host = document.querySelector("[data-planner-building-candidates]");
      if (host) host.innerHTML = plannerRenderBuildingCandidatesHtml(list);
      const countEl = document.querySelector("[data-planner-catalog-count]");
      if (countEl) countEl.textContent = plannerT("board.economy.planner.catalogCount", "共 {count} 项", { count: list.length });
      return;
    }

    const traitsToggle = event.target.closest("[data-planner-toggle-state-traits]");
    if (traitsToggle) {
      p.applyStateTraitsMode = traitsToggle.checked ? "on" : "off";
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const autoSubToggle = event.target.closest("[data-planner-toggle-auto-subsistence]");
    if (autoSubToggle) {
      p.includeAutoSubsistence = Boolean(autoSubToggle.checked);
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const extCheck = event.target.closest("[data-planner-toggle-company-ext]");
    if (extCheck) {
      const extKey = extCheck.dataset.plannerToggleCompanyExt;
      const ck = extCheck.dataset.companyKey;
      const cfg = (p.companyThroughputConfigs || []).find((c) => c.companyKey === ck);
      if (cfg && extKey) {
        const set = new Set(cfg.selectedExtensions || []);
        if (extCheck.checked) set.add(extKey);
        else set.delete(extKey);
        cfg.selectedExtensions = [...set];
        p.lastSolvePreview = null;
        syncIndustryPlannerRoute();
        plannerRerenderPreservingScroll();
      }
      return;
    }

    const eraSelect = event.target.closest("[data-planner-tech-era]");
    const autoSelect = event.target.closest("[data-planner-auto-preset]");
    if (eraSelect || autoSelect) {
      if (eraSelect) p.techEraPreset = eraSelect.value;
      if (autoSelect) p.automationPreset = autoSelect.value || "keep";
      const eraNum = p.techEraPreset ? Number(p.techEraPreset) : null;
      for (const entry of p.entries) {
        const building = buildingRecordByKey.get(entry.buildingKey);
        if (!building) continue;
        entry.methodKeys = calc.applyTechEraPresetToEntry({
          building,
          currentMethodKeys: entry.methodKeys,
          techEraMax: eraNum,
          automationMode: p.automationPreset || "keep",
          productionMethodGroupByKey,
          productionMethodByKey,
          technologyByKey,
          activePrinciples: p.activePrinciples || [],
        });
      }
      p.lastSolvePreview = null;
      p.undoSnapshot = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
      return;
    }

    const routeSelect = event.target.closest("[data-planner-producer-override]");
    if (routeSelect) {
      const gk = routeSelect.dataset.plannerProducerOverride;
      const routeVal = routeSelect.value;
      if (gk && routeVal) p.producerOverrides[gk] = routeVal;
      p.lastSolvePreview = null;
      syncIndustryPlannerRoute();
      plannerRerenderPreservingScroll();
    }
  });
}

window.__industryPlannerDebug = () => {
  if (!plannerAvailable()) return null;
  const computed = plannerComputeAll();
  const p = state.industryPlanner;
  return {
    entryCount: p.entries.length,
    entries: p.entries,
    activeDecrees: p.activeDecrees || [],
    decreeTier: p.decreeTier || 20,
    countryRank: p.countryRank || "great_power",
    prestigeRank: p.prestigeRank ?? 1,
    activePrinciples: p.activePrinciples || [],
    buffsPanelOpen: Boolean(p.buffsPanelOpen),
    applyStateTraitsMode: p.applyStateTraitsMode || "auto",
    applyStateTraits: plannerShouldApplyStateTraits(p, (p.selectedStateKeys || []).map((k) => byStateRegion.get(k)).filter(Boolean)),
    includeAutoSubsistence: Boolean(p.includeAutoSubsistence),
    autoSubsistence: computed?.autoSubsistence || null,
    entriesSortBy: p.entriesSortBy || "order",
    hasCompareSnapshot: Boolean(p.compareSnapshot),
    infra: computed?.summary?.totals ? {
      usage: computed.summary.totals.totalInfrastructureUsage,
      supply: computed.summary.totals.totalInfrastructureSupply,
      net: computed.summary.totals.netInfrastructure,
    } : null,
    companyThroughputConfigs: p.companyThroughputConfigs || [],
    companyProsperityKeys: p.companyProsperityKeys || [],
    totals: computed?.summary?.totals || null,
    goodsBalance: computed?.summary?.goodsBalance?.map((r) => ({ key: r.goodKey, net: r.net })) || [],
    stateCheck: computed?.stateCheck || null,
  };
};

bindIndustryPlannerInteractions();
