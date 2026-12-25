let outputCalcShareFeedbackTimer = 0;
let outputCalcSearchIndexCache = { key: "", buildings: null, states: null, companies: null, prosperityCompanies: null };

function outCalcT(key, fallback, args = {}) {
  const template = typeof translateMessage === "function" ? translateMessage(key, fallback) : fallback;
  return String(template).replace(/\{(\w+)\}/g, (_, name) => (typeof renderTextSpec === "function" ? renderTextSpec(args[name]) : String(args[name] ?? "")));
}

function outCalcEngine() {
  return window.ECONOMY_CALC || null;
}

function outCalcAvailable() {
  return Boolean(outCalcEngine() && typeof buildings !== "undefined" && buildings.length > 0);
}

function outCalcLucide(name) {
  return `<img class="lucide-icon outcalc-lucide" src="assets/lucide/icons/${escapeHtml(name)}.svg" alt="" aria-hidden="true">`;
}

function outCalcState() {
  if (!state.outputCalculator) {
    state.outputCalculator = {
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
      compareTargetIndex: 1,
      openPmGroupKey: "",
      goodsDetailsOpen: true,
      empDetailsOpen: false,
    };
  }
  return state.outputCalculator;
}

function outCalcBuildingName(building) {
  if (!building) return "";
  return building.display_name || entityText(building, "name", entityText(building, "nameFallback", building.key || "")) || building.key;
}

function outCalcGoodName(goodKey) {
  const good = typeof goodByKey !== "undefined" ? goodByKey.get(goodKey) : null;
  if (!good) return goodKey;
  return good.display_name || entityText(good, "name", good.key || goodKey) || goodKey;
}

function outCalcPopName(popKey) {
  return translateMessage(`enum.popType.${popKey}`, popKey);
}

function outCalcStateName(stateRegion) {
  if (!stateRegion) return "";
  return entityText(stateRegion, "name", stateRegion.key || "") || stateRegion.key;
}

function outCalcCompanyName(company) {
  if (!company) return "";
  return entityText(company, "name", company.key || "") || company.key;
}

function outCalcFormatNumber(value, digits = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  const loc = typeof localeRuntime !== "undefined" && localeRuntime.current === "zh-Hans" ? "zh-CN" : (localeRuntime?.current || "en");
  return new Intl.NumberFormat(loc, { maximumFractionDigits: digits }).format(num);
}

function outCalcFormatSigned(value, digits = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  if (Math.abs(num) < 1e-6) return "0";
  return `${num > 0 ? "+" : "−"}${outCalcFormatNumber(Math.abs(num), digits)}`;
}

function outCalcFormatMoney(value, digits = 1) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  const abs = Math.abs(num);
  const sign = num < 0 ? "−" : "";
  if (abs >= 1e6) return `${sign}£${outCalcFormatNumber(abs / 1e6, 2)}M`;
  if (abs >= 1e4) return `${sign}£${outCalcFormatNumber(abs / 1e3, 1)}K`;
  return `${sign}£${outCalcFormatNumber(abs, digits)}`;
}

function outCalcFormatSignedMoney(value, digits = 1) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  if (Math.abs(num) < 1e-6) return "±£0";
  const abs = Math.abs(num);
  const sign = num > 0 ? "+" : "−";
  if (abs >= 1e6) return `${sign}£${outCalcFormatNumber(abs / 1e6, 2)}M`;
  if (abs >= 1e4) return `${sign}£${outCalcFormatNumber(abs / 1e3, 1)}K`;
  return `${sign}£${outCalcFormatNumber(abs, digits)}`;
}

function outCalcFormatPct(ratio, digits = 1) {
  const num = Number(ratio);
  if (!Number.isFinite(num)) return "—";
  return `${outCalcFormatNumber(num * 100, digits)}%`;
}

function outCalcFormatSignedPct(ratio, digits = 1) {
  const num = Number(ratio);
  if (!Number.isFinite(num)) return "—";
  if (Math.abs(num) < 1e-6) return "0%";
  return `${num > 0 ? "+" : "−"}${outCalcFormatNumber(Math.abs(num) * 100, digits)}%`;
}

function outCalcPinyin(text) {
  if (!text || !window.pinyinPro?.pinyin) return "";
  try {
    const arr = window.pinyinPro.pinyin(text, { toneType: "none", type: "array" });
    if (!Array.isArray(arr) || !arr.length) return "";
    return `${arr.join("")} ${arr.map((seg) => seg[0] || "").join("")}`;
  } catch {
    return "";
  }
}

function outCalcNormalizeSearch(text) {
  return String(text || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function outCalcSearchIndex() {
  const locale = typeof localeRuntime !== "undefined" ? localeRuntime.current : "zh-Hans";
  const cacheKey = [
    locale,
    typeof buildings !== "undefined" ? buildings.length : 0,
    typeof stateRegions !== "undefined" ? stateRegions.length : 0,
    typeof companies !== "undefined" ? companies.length : 0,
  ].join("|");
  if (outputCalcSearchIndexCache.key === cacheKey) return outputCalcSearchIndexCache;

  const calc = outCalcEngine();
  const buildingRows = (typeof buildings !== "undefined" ? buildings : []).map((b) => {
    const name = outCalcBuildingName(b);
    const groupName = economyDisplayName(b.building_group) || "";
    const hay = outCalcNormalizeSearch([name, b.key, groupName, outCalcPinyin(name)].filter(Boolean).join(" "));
    return { item: b, hay };
  });

  const stateRows = (typeof stateRegions !== "undefined" ? stateRegions : []).map((sr) => {
    const name = outCalcStateName(sr);
    const hay = outCalcNormalizeSearch([name, sr.key, outCalcPinyin(name)].filter(Boolean).join(" "));
    return { item: sr, hay };
  });

  const companyRows = (typeof companies !== "undefined" ? companies : []).map((co) => {
    const name = outCalcCompanyName(co);
    const hay = outCalcNormalizeSearch([name, co.key, outCalcPinyin(name)].filter(Boolean).join(" "));
    return { item: co, hay };
  });

  const prosperityCompanies = companyRows.filter(({ item }) => {
    const mods = calc?.extractCompanyProsperityThroughputModifiers?.(item);
    return Array.isArray(mods) && mods.length > 0;
  });

  outputCalcSearchIndexCache = {
    key: cacheKey,
    buildings: buildingRows,
    states: stateRows,
    companies: companyRows,
    prosperityCompanies,
  };
  return outputCalcSearchIndexCache;
}

function outCalcDefaultBuildingKey() {
  const preferred = ["building_tooling_workshop", "building_steel_mills", "building_textile_mills", "building_iron_mine"];
  for (const key of preferred) {
    if (buildingRecordByKey.has(key)) return key;
  }
  const calc = outCalcEngine();
  const firstProd = (buildings || []).find((b) => !calc?.isExcludedPlannerBuilding?.(b));
  return firstProd?.key || buildings[0]?.key || "";
}

function outCalcCreateScenario(buildingKey, overrides = {}) {
  const calc = outCalcEngine();
  const oc = outCalcState();
  const bKey = buildingKey && buildingRecordByKey.has(buildingKey) ? buildingKey : outCalcDefaultBuildingKey();
  const building = buildingRecordByKey.get(bKey);
  const methodKeys = overrides.methodKeys
    ? calc.normalizeMethodKeysForBuilding(building, overrides.methodKeys, productionMethodGroupByKey)
    : calc.defaultMethodsForBuilding(building, productionMethodGroupByKey, productionMethodByKey);
  const seq = oc.nextSeq++;
  return {
    id: `out_${seq}`,
    buildingKey: bKey,
    level: Math.max(1, Math.round(Number(overrides.level) || 1)),
    methodKeys,
    localThroughput: Number(overrides.localThroughput || 0) || 0,
    localOutputBonus: Number(overrides.localOutputBonus || 0) || 0,
    localEmployeeBonus: Number(overrides.localEmployeeBonus || 0) || 0,
    goodOutputBonuses: overrides.goodOutputBonuses && typeof overrides.goodOutputBonuses === "object" ? { ...overrides.goodOutputBonuses } : {},
    economyOfScaleCap: overrides.economyOfScaleCap !== undefined ? Number(overrides.economyOfScaleCap) : 20,
    activeDecrees: Array.isArray(overrides.activeDecrees) ? [...overrides.activeDecrees] : [],
    selectedStateKey: overrides.selectedStateKey || "",
    companyKey: overrides.companyKey || "",
    companyUseAutoBonus: overrides.companyUseAutoBonus !== false,
    companyBonusPct: overrides.companyBonusPct ?? null,
    companyOwnershipPct: overrides.companyOwnershipPct !== undefined ? Number(overrides.companyOwnershipPct) : 100,
    companyProsperityKeys: Array.isArray(overrides.companyProsperityKeys) ? [...overrides.companyProsperityKeys] : [],
    activeTechnologyKeys: Array.isArray(overrides.activeTechnologyKeys) ? [...overrides.activeTechnologyKeys] : [],
  };
}

function outputCalcEnsureInitialized() {
  const oc = outCalcState();
  if (!outCalcAvailable()) return;
  if (oc.initialized && oc.scenarios.length) return;
  const bKey = outCalcDefaultBuildingKey();
  if (!bKey) return;
  oc.scenarios = [outCalcCreateScenario(bKey, { level: 1 })];
  oc.activeIndex = 0;
  oc.baselineIndex = 0;
  oc.compareTargetIndex = 1;
  oc.initialized = true;
}

function outputCalcRoutePath() {
  const calc = outCalcEngine();
  if (!calc || !outCalcAvailable()) return "/building/output";
  const oc = outCalcState();
  const params = calc.encodeOutputCalcStateToQuery(oc, {
    buildingByKey: buildingRecordByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
  });
  const qs = params.toString();
  return qs ? `/building/output?${qs}` : "/building/output";
}

function syncOutputCalcRoute() {
  if (state.view === "building" && state.detailKind === "outputCalculator" && typeof replaceHash === "function") {
    replaceHash(outputCalcRoutePath());
  }
}

function applyOutputCalcQuery(query) {
  const calc = outCalcEngine();
  if (!calc || !outCalcAvailable()) return;
  const decoded = calc.decodeOutputCalcQuery(query, {
    buildingByKey: buildingRecordByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    stateRegionByKey: typeof byStateRegion !== "undefined" ? byStateRegion : null,
    technologyByKey: typeof byTechnology !== "undefined" ? byTechnology : null,
  });
  const oc = outCalcState();
  if (decoded.scenarios.length) {
    oc.scenarios = decoded.scenarios;
    oc.nextSeq = decoded.scenarios.length + 1;
  } else {
    oc.scenarios = [outCalcCreateScenario(outCalcDefaultBuildingKey(), { level: 1 })];
    oc.nextSeq = 2;
  }
  oc.priceOffsets = decoded.priceOffsets || {};
  oc.globalThroughput = decoded.globalThroughput || 0;
  oc.globalOutputBonus = decoded.globalOutputBonus || 0;
  oc.globalEmployeeBonus = decoded.globalEmployeeBonus || 0;
  oc.avgWeeklyWage = decoded.avgWeeklyWage || 0;
  oc.decreeTier = decoded.decreeTier === 25 ? 25 : 20;
  oc.countryRank = decoded.countryRank || "great_power";
  oc.prestigeRank = decoded.prestigeRank || 1;
  oc.activePrinciples = decoded.activePrinciples || [];
  oc.baselineIndex = Math.min(oc.scenarios.length - 1, Math.max(0, decoded.baselineIndex || 0));
  oc.activeIndex = Math.min(oc.scenarios.length - 1, Math.max(0, decoded.activeIndex || 0));
  oc.compareTargetIndex = oc.scenarios.length > 1 ? (oc.baselineIndex === 0 ? 1 : 0) : 0;
  oc.initialized = true;
}

async function setOutputCalculatorView(options = {}) {
  if (!economyBoardAvailable("building")) return;
  changeBoard("building", "outputCalculator");
  state.selectedBuilding = "";
  if (options.buildingKey) {
    const params = new URLSearchParams();
    params.set("b", options.buildingKey);
    if (options.level && Number(options.level) > 1) params.set("lvl", String(Math.round(Number(options.level))));
    if (Array.isArray(options.methodKeys) && options.methodKeys.length) {
      params.set("pm", options.methodKeys.join(","));
    }
    const route = `/building/output?${params.toString()}`;
    if (typeof pushHash === "function") pushHash(route);
    else replaceHash(route);
    await ensureDataChunksForRoute();
    applyOutputCalcQuery(params);
  } else {
    if (typeof pushHash === "function") pushHash("/building/output");
    else replaceHash("/building/output");
    await ensureDataChunksForRoute();
    outputCalcEnsureInitialized();
  }
  syncOutputCalcRoute();
  render();
}

function outCalcBuildMetricsArgs(scenario) {
  const oc = outCalcState();
  const building = buildingRecordByKey.get(scenario.buildingKey);
  if (!building) return null;
  const selectedState = scenario.selectedStateKey && typeof byStateRegion !== "undefined"
    ? byStateRegion.get(scenario.selectedStateKey)
    : null;
  const throughputModifiers = {
    activeDecrees: scenario.activeDecrees || [],
    decreeTier: oc.decreeTier || 20,
    activePrinciples: oc.activePrinciples || [],
    countryRank: oc.countryRank || "great_power",
    prestigeRank: oc.prestigeRank || 1,
    totalRankedCountries: typeof countries !== "undefined" && countries.length ? countries.length : 291,
    companyThroughputConfigs: scenario.companyKey
      ? [(() => {
          const co = typeof byCompany !== "undefined" ? byCompany.get(scenario.companyKey) : null;
          const extKeys = (co?.extension_building_types || []).map((ref) => (typeof ref === "string" ? ref : ref?.key)).filter(Boolean);
          return {
            companyKey: scenario.companyKey,
            useAutoBonus: scenario.companyUseAutoBonus !== false,
            bonusPct: scenario.companyBonusPct,
            ownershipPct: scenario.companyOwnershipPct ?? 100,
            selectedExtensions: extKeys.includes(scenario.buildingKey) ? [scenario.buildingKey] : [],
          };
        })()]
      : [],
    companyProsperityKeys: scenario.companyProsperityKeys || [],
    companyByKey: typeof byCompany !== "undefined" ? byCompany : null,
    activeTechnologyKeys: scenario.activeTechnologyKeys || [],
    technologyByKey: typeof byTechnology !== "undefined" ? byTechnology : null,
    selectedStateRegions: selectedState ? [selectedState] : [],
    applyStateTraits: Boolean(selectedState),
  };
  return {
    building,
    level: scenario.level,
    methodKeys: scenario.methodKeys,
    productionMethodGroupByKey,
    productionMethodByKey,
    goodByKey,
    buildingGroupByKey: typeof buildingGroupByKey !== "undefined" ? buildingGroupByKey : null,
    priceOffsets: oc.priceOffsets || {},
    globalThroughput: oc.globalThroughput || 0,
    globalOutputBonus: oc.globalOutputBonus || 0,
    globalEmployeeBonus: oc.globalEmployeeBonus || 0,
    localThroughput: scenario.localThroughput || 0,
    localOutputBonus: scenario.localOutputBonus || 0,
    localEmployeeBonus: scenario.localEmployeeBonus || 0,
    goodOutputBonuses: scenario.goodOutputBonuses || null,
    economyOfScaleCap: scenario.economyOfScaleCap ?? 20,
    avgWeeklyWage: oc.avgWeeklyWage || 0,
    throughputModifiers,
  };
}

function outCalcComputeAll() {
  const calc = outCalcEngine();
  const oc = outCalcState();
  if (!calc || !oc.scenarios.length) return { results: [], allGoods: [] };
  const results = oc.scenarios.map((scenario, index) => {
    const args = outCalcBuildMetricsArgs(scenario);
    const metrics = args ? calc.computeBuildingMetrics(args) : null;
    return { index, scenario, building: args?.building || null, args, metrics };
  });
  const baseIdx = Math.min(results.length - 1, Math.max(0, oc.baselineIndex || 0));
  const baseResult = results[baseIdx] || results[0];
  for (const r of results) {
    r.isBaseline = r.index === baseIdx;
    r.diff = (!r.isBaseline && baseResult?.metrics && r.metrics)
      ? calc.computeScenarioDiff(baseResult.metrics, r.metrics)
      : null;
  }
  const goodSet = new Set();
  for (const r of results) {
    if (!r.metrics) continue;
    for (const gk of r.metrics.inputs.keys()) goodSet.add(gk);
    for (const gk of r.metrics.outputs.keys()) goodSet.add(gk);
  }
  const allGoods = [...goodSet].sort((a, b) => localizedCompare(outCalcGoodName(a), outCalcGoodName(b)));
  return { results, baseResult, allGoods };
}

function outCalcSlotLetter(idx) {
  return ["A", "B", "C", "D"][idx] || String(idx + 1);
}

function outCalcDeltaHtml(val, formatter, invertColor = false) {
  if (!Number.isFinite(val)) return "";
  if (Math.abs(val) < 1e-6) return `<span class="outcalc-delta is-neutral">0</span>`;
  const isGood = invertColor ? val < 0 : val > 0;
  const cls = isGood ? "is-pos" : "is-neg";
  return `<span class="outcalc-delta ${cls}">${escapeHtml(formatter(val))}</span>`;
}

function outCalcDecreeLabel(id) {
  const labels = {
    manufacturing: outCalcT("board.economy.planner.decreeMfg", "鼓励制造业"),
    agriculture: outCalcT("board.economy.planner.decreeAgri", "鼓励农业"),
    resources: outCalcT("board.economy.planner.decreeRes", "鼓励资源开采"),
  };
  return labels[id] || id;
}

function outCalcPrincipleLabel(id) {
  const labels = {
    companies: outCalcT("board.economy.planner.principle.companies", "公司"),
    internal_trade: outCalcT("board.economy.planner.principle.internalTrade", "内部贸易"),
    transport: outCalcT("board.economy.planner.principle.transport", "交通基础设施"),
    food_standardization: outCalcT("board.economy.planner.principle.foodStd", "食品标准化"),
    military_industry: outCalcT("board.economy.planner.principle.militaryInd", "军工业"),
    construction: outCalcT("board.economy.planner.principle.construction", "建造"),
  };
  return labels[id] || id;
}

function outCalcRankLabel(id) {
  const labels = {
    great_power: outCalcT("board.economy.planner.rank.greatPower", "列强"),
    major_power: outCalcT("board.economy.planner.rank.majorPower", "主要强国"),
    minor_power: outCalcT("board.economy.planner.rank.minorPower", "次强国"),
    insignificant_power: outCalcT("board.economy.planner.rank.insignificant", "末流强国"),
    unrecognized_major_power: outCalcT("board.economy.planner.rank.unrecognizedMajor", "未受承认主要强国"),
    unrecognized_regional_power: outCalcT("board.economy.planner.rank.unrecognizedRegional", "未受承认地区强国"),
    unrecognized_power: outCalcT("board.economy.planner.rank.unrecognized", "未受承认"),
  };
  return labels[id] || id;
}

// Pure non-link token renderer for PM goods & workforce so clicking inside PM options never navigates away
function outCalcRenderPmGoodTokenHtml(effect, direction) {
  const goodKey = effect.key.match(/^goods_(?:input|output)_([a-z0-9_]+)_add$/)?.[1] || "";
  const good = goodByKey.get(goodKey);
  const name = economyDisplayName(good) || goodKey;
  const rawValue = Number(effect.value || 0);
  const netValue = (direction === "input" ? -1 : 1) * rawValue;
  const sign = rawValue < 0 ? "−" : direction === "output" ? "+" : "";
  const change = netValue < 0 ? "is-neg" : "is-pos";
  const numStr = outCalcFormatNumber(Math.abs(rawValue), 1);
  return `<span class="outcalc-pm-token ${change}" title="${escapeHtml(`${sign}${numStr} ${name}`)}"><b>${sign}</b><img src="${economyAsset("goods", goodKey)}" alt="" aria-hidden="true"><span>${escapeHtml(numStr)}</span></span>`;
}

function outCalcRenderPmGoodsHtml(inputs, outputs) {
  if (!inputs.length && !outputs.length) return "";
  const inHtml = inputs.map((e) => outCalcRenderPmGoodTokenHtml(e, "input")).join("");
  const outHtml = outputs.map((e) => outCalcRenderPmGoodTokenHtml(e, "output")).join("");
  return `<span class="outcalc-pm-flow">${inHtml}${inHtml && outHtml ? '<span class="outcalc-pm-arrow" aria-hidden="true">→</span>' : ""}${outHtml}</span>`;
}

function outCalcRenderPmWorkforceHtml(workforce) {
  if (!workforce.length) return "";
  return `<span class="outcalc-pm-pops">${workforce.map((e) => {
    const key = e.key.match(/^building_employment_(.+)_add$/)?.[1] || "";
    const val = Number(e.value || 0);
    const text = `${val < 0 ? "−" : "+"}${outCalcFormatNumber(Math.abs(val), 0)}`;
    return `<span class="outcalc-pm-token is-pop" title="${escapeHtml(`${text} ${outCalcPopName(key)}`)}"><img src="${economyAsset("pops", key)}" alt="" aria-hidden="true"><span>${escapeHtml(text)}</span></span>`;
  }).join("")}</span>`;
}

function outCalcRenderSlotBarHtml(computed) {
  const oc = outCalcState();
  const slots = computed.results.map((r) => {
    const letter = outCalcSlotLetter(r.index);
    const active = r.index === oc.activeIndex;
    const bName = outCalcBuildingName(r.building);
    const prodText = r.metrics?.productivity !== null && r.metrics?.productivity !== undefined
      ? `£${outCalcFormatNumber(r.metrics.productivity, 1)}`
      : "—";
    return `<div class="outcalc-slot${active ? " is-active" : ""}${r.isBaseline ? " is-baseline" : ""}" data-outcalc-slot="${r.index}">
      <button type="button" class="outcalc-slot-main" data-outcalc-select-slot="${r.index}" aria-pressed="${String(active)}">
        <span class="outcalc-slot-badge">${escapeHtml(letter)}</span>
        ${r.building ? `<img class="outcalc-entity-icon" src="${economyAsset("buildings", r.building.key)}" alt="" aria-hidden="true">` : ""}
        <span class="outcalc-slot-info">
          <strong>${escapeHtml(bName)}${r.isBaseline ? ` <em class="outcalc-base-tag">${escapeHtml(outCalcT("board.economy.outputCalc.baselineBadge", "基准"))}</em>` : ""}</strong>
          <small data-outcalc-slot-sub="${r.index}">Lv.${escapeHtml(outCalcFormatNumber(r.scenario.level, 0))} · ${escapeHtml(prodText)}/${escapeHtml(outCalcT("board.economy.outputCalc.perWorkerYearShort", "人/年"))}</small>
        </span>
      </button>
      <div class="outcalc-slot-actions">
        ${!r.isBaseline ? `<button type="button" class="outcalc-icon-btn" data-outcalc-set-baseline="${r.index}" title="${escapeHtml(outCalcT("board.economy.outputCalc.setBaseline", "设为基准"))}">${escapeHtml(outCalcT("board.economy.outputCalc.setBaselineShort", "基准"))}</button>` : ""}
        ${oc.scenarios.length > 1 ? `<button type="button" class="outcalc-icon-btn is-danger" data-outcalc-remove-slot="${r.index}" aria-label="${escapeHtml(outCalcT("board.economy.outputCalc.removeScenario", "删除方案"))}">${outCalcLucide("x")}</button>` : ""}
      </div>
    </div>`;
  }).join("");

  const canAdd = oc.scenarios.length < 4;
  return `<section class="outcalc-toolbar" aria-label="${escapeHtml(outCalcT("board.economy.outputCalc.scenariosAria", "对比方案列表"))}">
    <div class="outcalc-toolbar-head">
      <div class="outcalc-title-group">
        <h2>${escapeHtml(outCalcT("nav.outputCalculator", "产值计算器"))}</h2>
        <p>${escapeHtml(outCalcT("board.economy.outputCalc.subtitle", "按单建筑精算物价波动、规模经济与吞吐修正，支持多方案并排对比差值与临界价格。"))}</p>
      </div>
      <div class="outcalc-toolbar-actions">
        <button type="button" class="outcalc-btn is-mobile-jump" data-outcalc-jump-results>${outCalcLucide("arrow-down")}<span>${escapeHtml(outCalcT("board.economy.outputCalc.jumpResults", "查看汇总"))}</span></button>
        <button type="button" class="outcalc-btn is-primary" data-outcalc-clone-slot${canAdd ? "" : " disabled"}>${outCalcLucide("copy")}<span>${escapeHtml(outCalcT("board.economy.outputCalc.cloneCompare", "复制当前方案对比"))}</span></button>
        <button type="button" class="outcalc-btn" data-outcalc-share>${outCalcLucide("link")}<span>${escapeHtml(outCalcT("board.economy.outputCalc.share", "复制分享链接"))}</span></button>
        <button type="button" class="outcalc-btn" data-outcalc-send-planner>${outCalcLucide("factory")}<span>${escapeHtml(outCalcT("board.economy.outputCalc.sendToPlanner", "送入产业链规划器"))}</span></button>
        <span class="outcalc-share-toast" data-outcalc-share-toast hidden></span>
      </div>
    </div>
    <div class="outcalc-slots-list">${slots}</div>
  </section>`;
}

function outCalcRenderBuildingPickerHtml(activeResult) {
  const oc = outCalcState();
  const calc = outCalcEngine();
  const query = outCalcNormalizeSearch(oc.buildingSearch);
  const groupFilter = oc.buildingGroupFilter || "all";
  const idx = outCalcSearchIndex();
  const groups = new Map();
  for (const b of buildings || []) {
    if (calc?.isExcludedPlannerBuilding?.(b)) continue;
    const g = b.board_group || { key: "other", display_name: t("board.economy.group.other"), order: 999 };
    if (!groups.has(g.key)) groups.set(g.key, g);
  }
  const sortedGroups = [...groups.values()].sort((a, b) => Number(a.order || 999) - Number(b.order || 999));

  const matched = (idx.buildings || [])
    .filter(({ item, hay }) => {
      if (calc?.isExcludedPlannerBuilding?.(item)) return false;
      if (typeof matchesVictorianCenturyChange === "function" && !matchesVictorianCenturyChange(item)) return false;
      if (groupFilter !== "all" && (item.board_group?.key || "other") !== groupFilter) return false;
      if (query && !hay.includes(query)) return false;
      return true;
    })
    .map(({ item }) => item);

  const activeBuilding = activeResult?.building;
  return `<section class="outcalc-card outcalc-building-card">
    <div class="outcalc-card-head">
      <div class="outcalc-active-building-title">
        ${activeBuilding ? `<img class="outcalc-building-icon" src="${economyAsset("buildings", activeBuilding.key)}" alt="" aria-hidden="true">` : ""}
        <div>
          <h3>${escapeHtml(outCalcT("board.economy.outputCalc.editingSlot", "正在编辑：方案 {slot}", { slot: outCalcSlotLetter(oc.activeIndex) }))} · ${escapeHtml(outCalcBuildingName(activeBuilding))}</h3>
          <small>${escapeHtml(economyDisplayName(activeBuilding?.building_group) || "")} · ${escapeHtml(outCalcT("board.economy.outputCalc.unitCp", "建造力 {cp}/级", { cp: outCalcFormatNumber(activeResult?.metrics?.unitConstructionCost, 0) }))}</small>
        </div>
      </div>
      <button type="button" class="outcalc-btn" data-outcalc-toggle-picker aria-expanded="${String(oc.buildingPickerOpen)}">${outCalcLucide(oc.buildingPickerOpen ? "chevron-up" : "chevron-down")}<span>${escapeHtml(oc.buildingPickerOpen ? outCalcT("board.economy.outputCalc.closePicker", "收起建筑列表") : outCalcT("board.economy.outputCalc.switchBuilding", "切换建筑"))}</span></button>
    </div>
    ${oc.buildingPickerOpen ? `<div class="outcalc-picker-body">
      <div class="outcalc-picker-toolbar">
        <input type="search" class="outcalc-input" data-outcalc-building-search value="${escapeHtml(oc.buildingSearch)}" placeholder="${escapeHtml(outCalcT("board.economy.outputCalc.searchBuildingPlaceholder", "搜索建筑名称、拼音或标识…"))}">
        <div class="outcalc-pill-row">
          <button type="button" class="outcalc-pill is-neutral${groupFilter === "all" ? " is-active" : ""}" data-outcalc-group-filter="all" aria-pressed="${String(groupFilter === "all")}">${escapeHtml(outCalcT("ui.all", "全部"))}</button>
          ${sortedGroups.map((g) => `<button type="button" class="outcalc-pill is-neutral${groupFilter === g.key ? " is-active" : ""}" data-outcalc-group-filter="${escapeHtml(g.key)}" aria-pressed="${String(groupFilter === g.key)}">${escapeHtml(economyDisplayName(g))}</button>`).join("")}
        </div>
      </div>
      <div class="outcalc-building-grid">
        ${matched.map((b) => `<button type="button" class="outcalc-building-option${b.key === activeBuilding?.key ? " is-selected" : ""}" data-outcalc-pick-building="${escapeHtml(b.key)}" aria-pressed="${String(b.key === activeBuilding?.key)}">
          <img class="outcalc-entity-icon" src="${economyAsset("buildings", b.key)}" alt="" aria-hidden="true" decoding="async">
          <span>${escapeHtml(outCalcBuildingName(b))}</span>
        </button>`).join("") || `<p class="outcalc-muted">${escapeHtml(outCalcT("ui.none", "无"))}</p>`}
      </div>
    </div>` : ""}
  </section>`;
}

function outCalcRenderPmSectionHtml(activeResult) {
  const oc = outCalcState();
  const building = activeResult?.building;
  const scenario = activeResult?.scenario;
  if (!building || !scenario) return "";

  const methodGroups = (building.production_method_group_keys || [])
    .map((k) => productionMethodGroupByKey.get(k))
    .filter(Boolean);
  const selectedByGroup = new Map();
  methodGroups.forEach((group, idx) => {
    const mk = scenario.methodKeys[idx] || group.production_method_keys?.[0];
    selectedByGroup.set(group.key, productionMethodByKey.get(mk) || null);
  });

  const stripHtml = methodGroups.map((group) => {
    const method = selectedByGroup.get(group.key);
    const isOpen = oc.openPmGroupKey === group.key;
    if (!method) return "";
    return `<button type="button" class="outcalc-pm-chip${isOpen ? " is-open" : ""}" data-outcalc-pm-group-toggle="${escapeHtml(group.key)}" aria-expanded="${String(isOpen)}" title="${escapeHtml(`${economyDisplayName(group)}: ${economyDisplayName(method)}`)}">
      ${productionMethodIconHtml(method)}
      <span><small>${escapeHtml(economyDisplayName(group))}</small><strong>${escapeHtml(economyDisplayName(method))}</strong></span>
    </button>`;
  }).join("");

  const openGroup = methodGroups.find((g) => g.key === oc.openPmGroupKey) || null;
  const openGroupIdx = openGroup ? methodGroups.indexOf(openGroup) : -1;
  const openPanelHtml = openGroup ? `<div class="outcalc-pm-options">
    <div class="outcalc-pm-options-head">
      <strong>${escapeHtml(economyDisplayName(openGroup))}</strong>
      <button type="button" class="outcalc-icon-btn" data-outcalc-pm-group-toggle="${escapeHtml(openGroup.key)}" aria-label="${escapeHtml(t("board.economy.closeDetail", "关闭"))}">${outCalcLucide("x")}</button>
    </div>
    <div class="outcalc-pm-option-list">
      ${(openGroup.production_method_keys || []).map((mk) => {
        const method = productionMethodByKey.get(mk);
        if (!method) return "";
        const selected = scenario.methodKeys[openGroupIdx] === mk;
        const effects = method.effects || [];
        const inputs = effects.filter((e) => e.scaling === "workforce_scaled" && /^goods_input_[a-z0-9_]+_add$/.test(e.key));
        const outputs = effects.filter((e) => e.scaling === "workforce_scaled" && /^goods_output_[a-z0-9_]+_add$/.test(e.key));
        const workforce = effects.filter((e) => e.scaling === "level_scaled" && /^building_employment_.+_add$/.test(e.key));
        return `<button type="button" class="outcalc-pm-option${selected ? " is-selected" : ""}" data-outcalc-pm-select="${escapeHtml(mk)}" data-outcalc-pm-group-idx="${openGroupIdx}" aria-pressed="${String(selected)}">
          <span class="outcalc-pm-option-title">${productionMethodIconHtml(method)}<strong>${escapeHtml(economyDisplayName(method))}</strong></span>
          <span class="outcalc-pm-option-meta">${outCalcRenderPmGoodsHtml(inputs, outputs)}${outCalcRenderPmWorkforceHtml(workforce)}</span>
        </button>`;
      }).join("")}
    </div>
  </div>` : "";

  return `<section class="outcalc-card">
    <div class="outcalc-card-head">
      <h3>${escapeHtml(outCalcT("board.economy.productionMethods", "生产方式"))}</h3>
      <div class="outcalc-era-presets">
        <span>${escapeHtml(outCalcT("board.economy.outputCalc.eraPreset", "时代预设"))}</span>
        ${[1, 2, 3, 4, 5].map((era) => `<button type="button" class="outcalc-mini-btn" data-outcalc-apply-era="${era}">${escapeHtml(outCalcT("board.economy.outputCalc.eraShort", "T{era}", { era }))}</button>`).join("")}
        <button type="button" class="outcalc-mini-btn" data-outcalc-apply-auto="off">${escapeHtml(outCalcT("board.economy.outputCalc.autoOff", "关自动化"))}</button>
        <button type="button" class="outcalc-mini-btn" data-outcalc-apply-auto="era">${escapeHtml(outCalcT("board.economy.outputCalc.autoMax", "开最高自动化"))}</button>
      </div>
    </div>
    <div class="outcalc-pm-strip">${stripHtml || `<p class="outcalc-muted">${escapeHtml(outCalcT("board.economy.noProductionMethods", "该建筑没有可选生产方式。"))}</p>`}</div>
    ${openPanelHtml}
  </section>`;
}

function outCalcRenderThroughputSectionHtml(activeResult) {
  const oc = outCalcState();
  const calc = outCalcEngine();
  const scenario = activeResult?.scenario;
  const m = activeResult?.metrics;
  if (!scenario || !m) return "";

  const parts = [outCalcT("board.economy.outputCalc.tpBase", "基础 100%")];
  if (m.scaleBonus) parts.push(`${outCalcT("board.economy.outputCalc.tpScale", "规模")} ${outCalcFormatSignedPct(m.scaleBonus, 0)}`);
  if (oc.globalThroughput) parts.push(`${outCalcT("board.economy.outputCalc.tpGlobal", "全局")} ${outCalcFormatSigned(oc.globalThroughput, 1)}%`);
  if (scenario.localThroughput) parts.push(`${outCalcT("board.economy.outputCalc.tpLocal", "局部")} ${outCalcFormatSigned(scenario.localThroughput, 1)}%`);
  if (m.decreeBonus) parts.push(`${outCalcT("board.economy.outputCalc.tpDecree", "法令")} ${outCalcFormatSignedPct(m.decreeBonus, 1)}`);
  if (m.companyOwnBonus) parts.push(`${outCalcT("board.economy.outputCalc.tpCompany", "公司")} ${outCalcFormatSignedPct(m.companyOwnBonus, 1)}`);
  if (m.companyProsperityBonus) parts.push(`${outCalcT("board.economy.outputCalc.tpProsperity", "繁荣")} ${outCalcFormatSignedPct(m.companyProsperityBonus, 1)}`);
  if (m.principleBonus) parts.push(`${outCalcT("board.economy.outputCalc.tpPrinciple", "集团原则")} ${outCalcFormatSignedPct(m.principleBonus, 1)}`);
  if (m.stateTraitBonus) parts.push(`${outCalcT("board.economy.outputCalc.tpTrait", "地区特质")} ${outCalcFormatSignedPct(m.stateTraitBonus, 1)}`);

  const goodOutEntries = Object.entries(m.goodOutputMults || {});
  const outputNoteParts = [];
  if (m.totalEmployeeBonus) {
    const empSrc = [];
    if (m.stateTraitEmployeeBonus) empSrc.push(`${outCalcT("board.economy.outputCalc.tpTrait", "地区特质")} ${outCalcFormatSignedPct(m.stateTraitEmployeeBonus, 1)}`);
    if (m.companyProsperityEmployeeBonus) empSrc.push(`${outCalcT("board.economy.outputCalc.tpProsperity", "繁荣")} ${outCalcFormatSignedPct(m.companyProsperityEmployeeBonus, 1)}`);
    if (m.technologyEmployeeBonus) empSrc.push(`${outCalcT("board.economy.outputCalc.tpTech", "科技")} ${outCalcFormatSignedPct(m.technologyEmployeeBonus, 1)}`);
    if (m.globalEmployeeBonus) empSrc.push(`${outCalcT("board.economy.outputCalc.globalEmployeeShort", "全局")} ${outCalcFormatSignedPct(m.globalEmployeeBonus, 1)}`);
    if (m.localEmployeeBonus) empSrc.push(`${outCalcT("board.economy.outputCalc.localEmployeeShort", "单厂")} ${outCalcFormatSignedPct(m.localEmployeeBonus, 1)}`);
    outputNoteParts.push(`${outCalcT("board.economy.outputCalc.empMultShort", "就业修正")} ${outCalcFormatSignedPct(m.totalEmployeeBonus, 1)}${empSrc.length ? ` (${empSrc.join(" + ")})` : ""}`);
  }
  if (m.globalOutputBonus) {
    outputNoteParts.push(`${outCalcT("board.economy.outputCalc.globalOutputShort", "全局产出")} ${outCalcFormatSignedPct(m.globalOutputBonus, 1)}`);
  }
  if (m.localOutputBonus) {
    outputNoteParts.push(`${outCalcT("board.economy.outputCalc.localOutputShort", "方案产出")} ${outCalcFormatSignedPct(m.localOutputBonus, 1)}`);
  }
  if (goodOutEntries.length) {
    outputNoteParts.push(`${outCalcT("board.economy.outputCalc.stateGoodOutputBonus", "单商品产出修正：")} ${goodOutEntries.map(([gk, ratio]) => `${outCalcGoodName(gk)} ${outCalcFormatSignedPct(ratio, 1)}`).join(" · ")}`);
  }
  const goodOutNote = outputNoteParts.length
    ? `<div class="outcalc-good-mult-note">${escapeHtml(outputNoteParts.join(" · "))}</div>`
    : "";

  const outputGoodKeys = [...(m.perLevelOutputs?.keys() || [])];
  const hasManualGoodOut = outputGoodKeys.some((gk) => Number(scenario.goodOutputBonuses?.[gk] || 0) !== 0);
  const showPerGoodOutputControls = outputGoodKeys.length >= 2 || (outputGoodKeys.length >= 1 && hasManualGoodOut);
  const perGoodOutputHtml = showPerGoodOutputControls
    ? `<div class="outcalc-per-good-output">
        <div class="outcalc-buff-head">
          <strong>${escapeHtml(outCalcT("board.economy.outputCalc.perGoodOutputTitle", "分商品额外产出 (%) · 本方案"))}</strong>
          ${hasManualGoodOut ? `<button type="button" class="outcalc-mini-btn" data-outcalc-clear-good-out>${escapeHtml(outCalcT("board.economy.outputCalc.clearPerGoodOutput", "归零"))}</button>` : ""}
        </div>
        <div class="outcalc-param-grid is-compact">
          ${outputGoodKeys.map((gk) => {
            const curVal = Number(scenario.goodOutputBonuses?.[gk] || 0) || 0;
            return `<div class="outcalc-field">
              <label class="outcalc-good-label"><img class="outcalc-entity-icon" src="${economyAsset("goods", gk)}" alt="" aria-hidden="true"><span>${escapeHtml(outCalcGoodName(gk))} (%)</span></label>
              <input type="number" min="-90" max="500" step="5" class="outcalc-input" data-outcalc-good-out="${escapeHtml(gk)}" value="${escapeHtml(String(curVal))}">
            </div>`;
          }).join("")}
        </div>
      </div>`
    : "";

  const idx = outCalcSearchIndex();
  const stateQuery = outCalcNormalizeSearch(oc.stateSearch);
  const matchedStates = oc.buffsOpen
    ? (idx.states || []).filter(({ hay }) => !stateQuery || hay.includes(stateQuery)).slice(0, 36).map(({ item }) => item)
    : [];

  const coQuery = outCalcNormalizeSearch(oc.companySearch);
  const matchedCompanies = oc.buffsOpen
    ? (idx.companies || []).filter(({ item, hay }) => {
        if (coQuery && !hay.includes(coQuery)) return false;
        if (coQuery) return true;
        const refs = [...(item.building_types || []), ...(item.extension_building_types || [])];
        return refs.some((ref) => (typeof ref === "string" ? ref : ref?.key) === scenario.buildingKey);
      }).slice(0, 28).map(({ item }) => item)
    : [];

  const prosQuery = outCalcNormalizeSearch(oc.prosperitySearch);
  const bgMap = typeof buildingGroupByKey !== "undefined" ? buildingGroupByKey : null;
  const outputGoodSet = new Set(outputGoodKeys);
  const matchedProsperity = oc.buffsOpen
    ? (idx.prosperityCompanies || []).filter(({ item, hay }) => {
        if (prosQuery) return hay.includes(prosQuery);
        const mods = calc.extractCompanyProsperityThroughputModifiers(item) || [];
        return mods.some((mod) => ((mod.kind === "building" || mod.kind === "building_employee") && mod.target === scenario.buildingKey)
          || ((mod.kind === "group" || mod.kind === "group_employee") && calc.buildingBelongsToGroup(activeResult.building, mod.target, bgMap))
          || (mod.kind === "good_output" && outputGoodSet.has(mod.goodKey || mod.target)));
      }).slice(0, 24).map(({ item }) => item)
    : [];

  const autoCoInfo = calc.computeCountryCompanyThroughputPct({
    prestigeRank: oc.prestigeRank || 1,
    activePrinciples: oc.activePrinciples || [],
    rankedCountryCount: typeof countries !== "undefined" && countries.length ? countries.length : 291,
  });
  const autoCoPct = Number(autoCoInfo?.totalPct || 0);

  return `<section class="outcalc-card">
    <div class="outcalc-card-head">
      <h3>${escapeHtml(outCalcT("board.economy.outputCalc.levelAndThroughput", "等级与吞吐加成"))}</h3>
      <span class="outcalc-tp-badge">×${escapeHtml(outCalcFormatNumber(m.throughputMultiplier, 2))}</span>
    </div>
    <p class="outcalc-tp-formula">${escapeHtml(parts.join(" + "))}</p>
    ${goodOutNote}

    <div class="outcalc-param-grid">
      <div class="outcalc-field">
        <label for="outcalcLevelInput">${escapeHtml(outCalcT("board.economy.outputCalc.buildingLevel", "建筑等级"))}</label>
        <div class="outcalc-inline-input">
          <input id="outcalcLevelInput" type="number" min="1" max="9999" step="1" class="outcalc-input" data-outcalc-level value="${escapeHtml(String(scenario.level))}">
          <div class="outcalc-quick-btns">
            ${[1, 10, 20, 30, 50].map((lv) => `<button type="button" class="outcalc-mini-btn${scenario.level === lv ? " is-active" : ""}" data-outcalc-quick-level="${lv}">${lv}</button>`).join("")}
          </div>
        </div>
      </div>

      <div class="outcalc-field">
        <label for="outcalcEosCapInput">${escapeHtml(outCalcT("board.economy.outputCalc.eosCap", "规模经济上限 (%)"))}${m.supportsScale ? "" : ` <small>(${escapeHtml(outCalcT("board.economy.outputCalc.noEos", "此建筑无规模经济"))})</small>`}</label>
        <div class="outcalc-inline-input">
          <input id="outcalcEosCapInput" type="number" min="0" max="500" step="5" class="outcalc-input" data-outcalc-eos-cap-input value="${escapeHtml(String(scenario.economyOfScaleCap ?? 20))}">
          <div class="outcalc-quick-btns">
            ${[0, 20, 30, 50].map((cap) => `<button type="button" class="outcalc-mini-btn${Number(scenario.economyOfScaleCap) === cap ? " is-active" : ""}" data-outcalc-eos-cap="${cap}">${cap}%</button>`).join("")}
          </div>
        </div>
      </div>

      <div class="outcalc-field">
        <label for="outcalcLocalTpInput">${escapeHtml(outCalcT("board.economy.outputCalc.localThroughput", "本方案额外吞吐 (%)"))}</label>
        <input id="outcalcLocalTpInput" type="number" min="-90" max="500" step="5" class="outcalc-input" data-outcalc-local-tp value="${escapeHtml(String(scenario.localThroughput || 0))}">
      </div>

      <div class="outcalc-field">
        <label for="outcalcLocalOutInput">${escapeHtml(outCalcT("board.economy.outputCalc.localOutput", "本方案额外产出 (%) · 仅加产出"))}</label>
        <input id="outcalcLocalOutInput" type="number" min="-90" max="500" step="5" class="outcalc-input" data-outcalc-local-out value="${escapeHtml(String(scenario.localOutputBonus || 0))}">
      </div>

      <div class="outcalc-field">
        <label for="outcalcGlobalTpInput">${escapeHtml(outCalcT("board.economy.outputCalc.globalThroughput", "全局吞吐 (%) · 全方案共享"))}</label>
        <input id="outcalcGlobalTpInput" type="number" min="-90" max="500" step="5" class="outcalc-input" data-outcalc-global-tp value="${escapeHtml(String(oc.globalThroughput || 0))}">
      </div>

      <div class="outcalc-field">
        <label for="outcalcGlobalOutInput">${escapeHtml(outCalcT("board.economy.outputCalc.globalOutput", "全局产出 (%) · 全方案共享"))}</label>
        <input id="outcalcGlobalOutInput" type="number" min="-90" max="500" step="5" class="outcalc-input" data-outcalc-global-out value="${escapeHtml(String(oc.globalOutputBonus || 0))}">
      </div>

      <div class="outcalc-field">
        <label for="outcalcLocalEmpInput">${escapeHtml(outCalcT("board.economy.outputCalc.localEmployeeBonus", "单厂就业修正 (%) · 负数为减就业"))}</label>
        <input id="outcalcLocalEmpInput" type="number" min="-95" max="500" step="5" class="outcalc-input" data-outcalc-local-emp value="${escapeHtml(String(scenario.localEmployeeBonus || 0))}">
      </div>

      <div class="outcalc-field">
        <label for="outcalcGlobalEmpInput">${escapeHtml(outCalcT("board.economy.outputCalc.globalEmployeeBonus", "全局就业修正 (%) · 全方案共享"))}</label>
        <input id="outcalcGlobalEmpInput" type="number" min="-95" max="500" step="5" class="outcalc-input" data-outcalc-global-emp value="${escapeHtml(String(oc.globalEmployeeBonus || 0))}">
      </div>
    </div>
    ${perGoodOutputHtml}

    <div class="outcalc-buffs-wrap">
      <button type="button" class="outcalc-collapse-btn" data-outcalc-toggle-buffs aria-expanded="${String(oc.buffsOpen)}">
        <span class="outcalc-collapse-label">${outCalcLucide("sliders-horizontal")}<span>${escapeHtml(outCalcT("board.economy.outputCalc.inGameSources", "展开游戏内吞吐来源（法令 / 公司 / 国家集团原则 / 地区特质）"))}</span></span>
        ${outCalcLucide(oc.buffsOpen ? "chevron-up" : "chevron-down")}
      </button>
      ${oc.buffsOpen ? `<div class="outcalc-buffs-body">
        <div class="outcalc-buff-group">
          <div class="outcalc-buff-head">
            <strong>${escapeHtml(outCalcT("board.economy.outputCalc.decrees", "州鼓励法令（本方案）"))}</strong>
            <div class="outcalc-quick-btns">
              <button type="button" class="outcalc-mini-btn${oc.decreeTier === 20 ? " is-active" : ""}" data-outcalc-decree-tier="20">+20%</button>
              <button type="button" class="outcalc-mini-btn${oc.decreeTier === 25 ? " is-active" : ""}" data-outcalc-decree-tier="25">+25%</button>
            </div>
          </div>
          <div class="outcalc-pill-row">
            ${Object.keys(calc.THROUGHPUT_DECREES || {}).map((id) => {
              const on = (scenario.activeDecrees || []).includes(id);
              return `<button type="button" class="outcalc-pill is-decree${on ? " is-active" : ""}" data-outcalc-toggle-decree="${escapeHtml(id)}" aria-pressed="${String(on)}">${escapeHtml(outCalcDecreeLabel(id))}</button>`;
            }).join("")}
          </div>
        </div>

        <div class="outcalc-buff-group">
          <div class="outcalc-buff-head">
            <strong>${escapeHtml(outCalcT("board.economy.outputCalc.principles", "国家集团原则（全方案共享，最多 4 项）"))}</strong>
          </div>
          <div class="outcalc-pill-row">
            ${Object.keys(calc.POWER_BLOC_PRINCIPLES || {}).map((id) => {
              const on = (oc.activePrinciples || []).includes(id);
              return `<button type="button" class="outcalc-pill is-diplomacy${on ? " is-active" : ""}" data-outcalc-toggle-principle="${escapeHtml(id)}" aria-pressed="${String(on)}">${escapeHtml(outCalcPrincipleLabel(id))}</button>`;
            }).join("")}
          </div>
        </div>

        <div class="outcalc-buff-group">
          <div class="outcalc-buff-head">
            <strong>${escapeHtml(outCalcT("board.economy.outputCalc.companyBuff", "公司吞吐（本方案）"))}</strong>
            <small>${escapeHtml(outCalcT("board.economy.outputCalc.autoCompanyHint", "按位阶自动算：+{pct}%", { pct: outCalcFormatNumber(autoCoPct, 1) }))}</small>
          </div>
          <div class="outcalc-param-grid is-compact">
            <div class="outcalc-field">
              <label>${escapeHtml(outCalcT("board.economy.outputCalc.countryRank", "国家位阶"))}</label>
              <select class="outcalc-input" data-outcalc-country-rank>
                ${Object.keys(calc.COUNTRY_RANK_PRESETS || {}).map((rk) => `<option value="${escapeHtml(rk)}"${oc.countryRank === rk ? " selected" : ""}>${escapeHtml(outCalcRankLabel(rk))}</option>`).join("")}
              </select>
            </div>
            <div class="outcalc-field">
              <label>${escapeHtml(outCalcT("board.economy.outputCalc.prestigeRank", "威望排名"))}</label>
              <input type="number" min="1" max="500" class="outcalc-input" data-outcalc-prestige-rank value="${escapeHtml(String(oc.prestigeRank || 1))}">
            </div>
            <div class="outcalc-field">
              <label>${escapeHtml(outCalcT("board.economy.outputCalc.companySelect", "所属公司"))}</label>
              <input type="search" class="outcalc-input" data-outcalc-company-search value="${escapeHtml(oc.companySearch)}" placeholder="${escapeHtml(outCalcT("board.economy.outputCalc.searchCompany", "筛选适用公司…"))}">
            </div>
            <div class="outcalc-field">
              <label>${escapeHtml(outCalcT("board.economy.outputCalc.companyOwnership", "公司持股比例 (%)"))}</label>
              <input type="number" min="0" max="100" step="5" class="outcalc-input" data-outcalc-company-own value="${escapeHtml(String(scenario.companyOwnershipPct ?? 100))}">
            </div>
          </div>
          <div class="outcalc-pill-row">
            <button type="button" class="outcalc-pill is-neutral${!scenario.companyKey ? " is-active" : ""}" data-outcalc-select-company="" aria-pressed="${String(!scenario.companyKey)}">${escapeHtml(outCalcT("ui.none", "无"))}</button>
            ${scenario.companyKey && typeof byCompany !== "undefined" && byCompany.has(scenario.companyKey)
              ? `<button type="button" class="outcalc-pill is-industry is-active" data-outcalc-select-company="${escapeHtml(scenario.companyKey)}" aria-pressed="true">${escapeHtml(outCalcCompanyName(byCompany.get(scenario.companyKey)))}</button>`
              : ""}
            ${matchedCompanies.filter((co) => co.key !== scenario.companyKey).map((co) => `<button type="button" class="outcalc-pill is-industry" data-outcalc-select-company="${escapeHtml(co.key)}" aria-pressed="false">${escapeHtml(outCalcCompanyName(co))}</button>`).join("")}
          </div>
        </div>

        <div class="outcalc-buff-group">
          <div class="outcalc-buff-head">
            <strong>${escapeHtml(outCalcT("board.economy.outputCalc.prosperityBuff", "公司繁荣吞吐（本方案）"))}</strong>
            ${(scenario.companyProsperityKeys || []).length ? `<button type="button" class="outcalc-mini-btn" data-outcalc-clear-prosperity>${escapeHtml(outCalcT("board.economy.outputCalc.clearProsperity", "清除繁荣"))}</button>` : ""}
          </div>
          <input type="search" class="outcalc-input" data-outcalc-prosperity-search value="${escapeHtml(oc.prosperitySearch || "")}" placeholder="${escapeHtml(outCalcT("board.economy.outputCalc.searchProsperity", "搜索提供繁荣吞吐的公司…"))}">
          <div class="outcalc-pill-row outcalc-state-pills">
            ${(scenario.companyProsperityKeys || []).map((ck) => {
              const co = typeof byCompany !== "undefined" ? byCompany.get(ck) : null;
              return co ? `<button type="button" class="outcalc-pill is-industry is-active" data-outcalc-toggle-prosperity="${escapeHtml(ck)}" aria-pressed="true">${escapeHtml(outCalcCompanyName(co))}</button>` : "";
            }).join("")}
            ${matchedProsperity.filter((co) => !(scenario.companyProsperityKeys || []).includes(co.key)).map((co) => `<button type="button" class="outcalc-pill is-industry" data-outcalc-toggle-prosperity="${escapeHtml(co.key)}" aria-pressed="false">${escapeHtml(outCalcCompanyName(co))}</button>`).join("")}
            ${!(scenario.companyProsperityKeys || []).length && !matchedProsperity.length ? `<span class="outcalc-muted">${escapeHtml(outCalcT("board.economy.outputCalc.noProsperityMatch", "当前建筑无匹配繁荣吞吐公司，可输入名称搜索"))}</span>` : ""}
          </div>
        </div>

        <div class="outcalc-buff-group">
          <div class="outcalc-buff-head">
            <strong>${escapeHtml(outCalcT("board.economy.outputCalc.stateTrait", "所在地区特质（本方案）"))}</strong>
            ${scenario.selectedStateKey ? `<button type="button" class="outcalc-mini-btn" data-outcalc-select-state="">${escapeHtml(outCalcT("board.economy.outputCalc.clearState", "清除地区"))}</button>` : ""}
          </div>
          <input type="search" class="outcalc-input" data-outcalc-state-search value="${escapeHtml(oc.stateSearch)}" placeholder="${escapeHtml(outCalcT("board.economy.outputCalc.searchState", "搜索州名/拼音以套用地区特质…"))}">
          <div class="outcalc-pill-row outcalc-state-pills">
            ${scenario.selectedStateKey && typeof byStateRegion !== "undefined" && byStateRegion.has(scenario.selectedStateKey)
              ? `<button type="button" class="outcalc-pill is-geo is-active" data-outcalc-select-state="${escapeHtml(scenario.selectedStateKey)}" aria-pressed="true">${escapeHtml(outCalcStateName(byStateRegion.get(scenario.selectedStateKey)))}</button>`
              : ""}
            ${matchedStates.filter((sr) => sr.key !== scenario.selectedStateKey).slice(0, 18).map((sr) => `<button type="button" class="outcalc-pill is-geo" data-outcalc-select-state="${escapeHtml(sr.key)}" aria-pressed="false">${escapeHtml(outCalcStateName(sr))}</button>`).join("")}
          </div>
          ${(() => {
            const selState = scenario.selectedStateKey && typeof byStateRegion !== "undefined" ? byStateRegion.get(scenario.selectedStateKey) : null;
            if (!selState) return "";
            const traits = selState.traits || [];
            if (!traits.length) {
              return `<div class="outcalc-good-mult-note">${escapeHtml(outCalcT("board.economy.outputCalc.selectedStateNoTraits", "该地区无特殊地区特质"))}</div>`;
            }
            const pills = traits.map((tr) => {
              const trName = entityText(tr, "name", tr.key);
              const mods = (tr.modifiers || []).map((mod) => entityText(mod, "summary", "")).filter(Boolean);
              return `<span class="outcalc-trait-tag" title="${escapeHtml(mods.join("；"))}">${escapeHtml(trName)}${mods.length ? ` · ${escapeHtml(mods.slice(0, 2).join("；"))}` : ""}</span>`;
            }).join(" ");
            return `<div class="outcalc-good-mult-note outcalc-selected-traits"><span>${escapeHtml(outCalcT("board.economy.outputCalc.selectedStateTraits", "所选地区特质："))}</span> ${pills}</div>`;
          })()}
        </div>
      </div>` : ""}
    </div>
  </section>`;
}

function outCalcRenderPricesSectionHtml(computed) {
  const oc = outCalcState();
  const calc = outCalcEngine();
  const allGoods = computed.allGoods || [];
  const hasNonZero = allGoods.some((gk) => Number(oc.priceOffsets?.[gk] || 0) !== 0);

  const rowsHtml = allGoods.map((gk) => {
    const good = goodByKey.get(gk);
    const basePrice = Number(good?.price || 0);
    const offset = Math.round(Number(oc.priceOffsets?.[gk] || 0));
    const effPrice = calc.effectiveGoodPrice(good, oc.priceOffsets);
    const cls = offset > 0 ? "is-high" : offset < 0 ? "is-low" : "";
    return `<div class="outcalc-price-row ${cls}" data-outcalc-price-row="${escapeHtml(gk)}">
      <div class="outcalc-price-meta">
        <span class="outcalc-good-label">
          <img class="outcalc-entity-icon" src="${economyAsset("goods", gk)}" alt="" aria-hidden="true">
          <strong>${escapeHtml(outCalcGoodName(gk))}</strong>
        </span>
        <span class="outcalc-price-val" data-outcalc-price-val="${escapeHtml(gk)}">£${escapeHtml(outCalcFormatNumber(basePrice, 0))} → <strong>£${escapeHtml(outCalcFormatNumber(effPrice, 1))}</strong> <em>(${offset > 0 ? "+" : ""}${offset}%)</em></span>
      </div>
      <div class="outcalc-price-controls">
        <input type="range" min="-75" max="75" step="5" value="${offset}" data-outcalc-price-slider="${escapeHtml(gk)}" aria-label="${escapeHtml(outCalcGoodName(gk))}">
        <div class="outcalc-quick-btns">
          ${[-50, -25, 0, 25, 50].map((v) => `<button type="button" class="outcalc-mini-btn${offset === v ? " is-active" : ""}" data-outcalc-price-quick="${escapeHtml(gk)}" data-outcalc-price-val-btn="${v}">${v > 0 ? `+${v}` : v}%</button>`).join("")}
        </div>
      </div>
    </div>`;
  }).join("");

  return `<section class="outcalc-card">
    <div class="outcalc-card-head">
      <div>
        <h3>${escapeHtml(outCalcT("board.economy.outputCalc.marketPrices", "相关商品价格调节"))}</h3>
        <small>${escapeHtml(outCalcT("board.economy.outputCalc.marketPricesSub", "仅列出当前方案涉及的投入与产出商品，全方案联动生效"))}</small>
      </div>
      <button type="button" class="outcalc-mini-btn" data-outcalc-reset-prices${hasNonZero ? "" : " hidden"}>${outCalcLucide("rotate-ccw")}<span>${escapeHtml(outCalcT("board.economy.outputCalc.resetPrices", "全部归零"))}</span></button>
    </div>
    <div class="outcalc-price-list">${rowsHtml || `<p class="outcalc-muted">${escapeHtml(outCalcT("board.economy.outputCalc.noGoods", "当前建筑无投入或产出商品。"))}</p>`}</div>
    <div class="outcalc-wage-row">
      <label for="outcalcWageInput">${escapeHtml(outCalcT("board.economy.outputCalc.avgWage", "可选：平均周薪 (£/人/周)"))}</label>
      <input id="outcalcWageInput" type="number" min="0" max="500" step="0.5" class="outcalc-input" data-outcalc-wage value="${escapeHtml(String(oc.avgWeeklyWage || 0))}">
      <small>${escapeHtml(outCalcT("board.economy.outputCalc.avgWageHint", "填 0 仅算产值/GDP；填正数后额外计算预估周利润"))}</small>
    </div>
  </section>`;
}

// Layer 1: 0.5-second Glance KPI Strip for the active scenario (with delta vs baseline if comparing)
function outCalcRenderKpiStripHtml(computed) {
  const oc = outCalcState();
  const active = computed.results[oc.activeIndex] || computed.results[0];
  if (!active?.metrics) return "";
  const m = active.metrics;
  const d = active.diff;
  const showProfit = Number(oc.avgWeeklyWage || 0) > 0;
  const slotTag = outCalcT("board.economy.outputCalc.kpiSlotLabel", "方案 {slot}", { slot: outCalcSlotLetter(active.index) });

  const cards = [
    {
      label: outCalcT("board.economy.outputCalc.metricProductivity", "人均年产值（生产力）"),
      val: m.productivity === null ? "—" : `£${outCalcFormatNumber(m.productivity, 2)}`,
      sub: `${slotTag} · ${outCalcT("board.economy.outputCalc.perWorkerYearShort", "人/年")}`,
      delta: d ? outCalcDeltaHtml(d.productivity, (v) => outCalcFormatSigned(v, 2)) : "",
      accent: true,
    },
    {
      label: outCalcT("board.economy.outputCalc.metricGdpPer100Cp", "每 100 建造力年化 GDP"),
      val: m.gdpPer100Construction === null ? "—" : outCalcFormatMoney(m.gdpPer100Construction, 1),
      sub: `${outCalcT("board.economy.outputCalc.metricCp", "总建造力花费")} ${outCalcFormatNumber(m.constructionPoints, 0)}`,
      delta: d ? outCalcDeltaHtml(d.gdpPer100Construction, (v) => outCalcFormatSignedMoney(v, 1)) : "",
    },
    showProfit
      ? {
          label: outCalcT("board.economy.outputCalc.metricWeeklyProfit", "预估周利润（扣工资后）"),
          val: outCalcFormatMoney(m.estimatedWeeklyProfit, 1),
          sub: `${outCalcT("board.economy.outputCalc.metricWeeklyNet", "每周净增值")} ${outCalcFormatMoney(m.weeklyNetValue, 1)}`,
          delta: d ? outCalcDeltaHtml(d.estimatedWeeklyProfit, (v) => outCalcFormatSignedMoney(v, 1)) : "",
        }
      : {
          label: outCalcT("board.economy.outputCalc.metricWeeklyNet", "每周净增值（产出 − 投入）"),
          val: outCalcFormatMoney(m.weeklyNetValue, 1),
          sub: `${outCalcT("board.economy.outputCalc.metricAnnualGdp", "总年化 GDP")} ${outCalcFormatMoney(m.annualGdp, 0)}`,
          delta: d ? outCalcDeltaHtml(d.weeklyNetValue, (v) => outCalcFormatSignedMoney(v, 1)) : "",
        },
  ];

  return `<section class="outcalc-kpi-strip" aria-label="${escapeHtml(outCalcT("board.economy.outputCalc.resultTitle", "精算结果"))}">
    ${cards.map((c) => `<article class="outcalc-kpi-card${c.accent ? " is-primary" : ""}">
      <span class="outcalc-kpi-label">${escapeHtml(c.label)}</span>
      <strong class="outcalc-kpi-value">${escapeHtml(c.val)}</strong>
      <div class="outcalc-kpi-foot">
        <small>${escapeHtml(c.sub)}</small>
        ${c.delta}
      </div>
    </article>`).join("")}
  </section>`;
}

function outCalcRenderKpiCompareHtml(computed) {
  const oc = outCalcState();
  const results = computed.results || [];
  if (!results.length) return "";
  const showProfit = Number(oc.avgWeeklyWage || 0) > 0;
  const multi = results.length > 1;

  const metricRows = [
    {
      label: outCalcT("board.economy.outputCalc.metricProductivity", "人均年产值（生产力）"),
      value: (m) => (m.productivity === null ? "—" : `£${outCalcFormatNumber(m.productivity, 2)}`),
      diff: (d) => outCalcDeltaHtml(d.productivity, (v) => `${outCalcFormatSigned(v, 2)}`),
      highlight: true,
    },
    {
      label: outCalcT("board.economy.outputCalc.metricGdpPer100Cp", "每 100 建造力年化 GDP"),
      value: (m) => (m.gdpPer100Construction === null ? "—" : outCalcFormatMoney(m.gdpPer100Construction, 1)),
      diff: (d) => outCalcDeltaHtml(d.gdpPer100Construction, (v) => outCalcFormatSignedMoney(v, 1)),
      highlight: true,
    },
    {
      label: outCalcT("board.economy.outputCalc.metricAnnualGdp", "总年化 GDP"),
      value: (m) => outCalcFormatMoney(m.annualGdp, 0),
      diff: (d) => outCalcDeltaHtml(d.annualGdp, (v) => outCalcFormatSignedMoney(v, 0)),
    },
    {
      label: outCalcT("board.economy.outputCalc.metricGdpPerLevel", "单级年化 GDP"),
      value: (m) => outCalcFormatMoney(m.level > 0 ? m.annualGdp / m.level : 0, 0),
      diff: (d) => outCalcDeltaHtml(d.annualGdpPerLevel, (v) => outCalcFormatSignedMoney(v, 0)),
    },
    {
      label: outCalcT("board.economy.outputCalc.metricWeeklyNet", "每周净增值（产出 − 投入）"),
      value: (m) => outCalcFormatMoney(m.weeklyNetValue, 1),
      diff: (d) => outCalcDeltaHtml(d.weeklyNetValue, (v) => outCalcFormatSignedMoney(v, 1)),
    },
    {
      label: outCalcT("board.economy.outputCalc.metricWeeklyOutIn", "每周产出 / 投入"),
      value: (m) => `${outCalcFormatMoney(m.weeklyOutputValue, 1)} / ${outCalcFormatMoney(m.weeklyInputValue, 1)}`,
      diff: (d) => `${outCalcDeltaHtml(d.weeklyOutputValue, (v) => outCalcFormatSignedMoney(v, 1))} / ${outCalcDeltaHtml(d.weeklyInputValue, (v) => outCalcFormatSignedMoney(v, 1), true)}`,
    },
    ...(showProfit ? [{
      label: outCalcT("board.economy.outputCalc.metricWeeklyProfit", "预估周利润（扣工资后）"),
      value: (m) => outCalcFormatMoney(m.estimatedWeeklyProfit, 1),
      diff: (d) => outCalcDeltaHtml(d.estimatedWeeklyProfit, (v) => outCalcFormatSignedMoney(v, 1)),
      highlight: true,
    }] : []),
    {
      label: outCalcT("board.economy.outputCalc.metricEmployment", "总雇佣人数"),
      value: (m) => outCalcFormatNumber(m.totalEmployment, 0),
      diff: (d) => outCalcDeltaHtml(d.totalEmployment, (v) => outCalcFormatSigned(v, 0), true),
    },
    {
      label: outCalcT("board.economy.outputCalc.metricCp", "总建造力花费"),
      value: (m) => outCalcFormatNumber(m.constructionPoints, 0),
      diff: (d) => outCalcDeltaHtml(d.constructionPoints, (v) => outCalcFormatSigned(v, 0), true),
    },
    {
      label: outCalcT("board.economy.outputCalc.metricThroughput", "有效吞吐倍率"),
      value: (m) => `×${outCalcFormatNumber(m.throughputMultiplier, 2)}`,
      diff: (d) => outCalcDeltaHtml(d.totalThroughputBonus, (v) => outCalcFormatSignedPct(v, 1)),
    },
    {
      label: outCalcT("board.economy.outputCalc.metricInfra", "基础设施消耗"),
      value: (m) => outCalcFormatNumber(m.infrastructureUsage, 1),
      diff: (d) => outCalcDeltaHtml(d.infrastructureUsage, (v) => outCalcFormatSigned(v, 1), true),
    },
  ];

  return `<section class="outcalc-card">
    <div class="outcalc-card-head">
      <h3>${escapeHtml(multi ? outCalcT("board.economy.outputCalc.compareTitle", "核心指标对比") : outCalcT("board.economy.outputCalc.detailMetrics", "详细指标"))}</h3>
      ${multi ? `<small>${escapeHtml(outCalcT("board.economy.outputCalc.compareHint", "差值均相对于基准方案 {slot}", { slot: outCalcSlotLetter(oc.baselineIndex) }))}</small>` : ""}
    </div>
    <div class="outcalc-table-wrap">
      <table class="outcalc-compare-table">
        <thead>
          <tr>
            <th>${escapeHtml(outCalcT("board.economy.outputCalc.metricCol", "指标"))}</th>
            ${results.map((r) => `<th class="${r.index === oc.activeIndex ? "is-active-col" : ""}${r.isBaseline ? " is-baseline-col" : ""}">
              <span class="outcalc-th-slot">${escapeHtml(outCalcSlotLetter(r.index))} · ${escapeHtml(outCalcBuildingName(r.building))}</span>
              <small>Lv.${escapeHtml(outCalcFormatNumber(r.scenario.level, 0))}${r.isBaseline ? ` · ${escapeHtml(outCalcT("board.economy.outputCalc.baselineBadge", "基准"))}` : ""}</small>
            </th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${metricRows.map((row) => `<tr class="${row.highlight ? "is-highlight" : ""}">
            <th scope="row">${escapeHtml(row.label)}</th>
            ${results.map((r) => `<td>
              <strong class="outcalc-cell-main">${escapeHtml(row.value(r.metrics))}</strong>
              ${r.diff ? `<div class="outcalc-cell-diff">${row.diff(r.diff)}</div>` : ""}
            </td>`).join("")}
          </tr>`).join("")}
        </tbody>
      </table>
    </div>
  </section>`;
}

function outCalcRenderGoodsBreakdownHtml(computed) {
  const oc = outCalcState();
  const calc = outCalcEngine();
  const results = computed.results || [];
  const allGoods = computed.allGoods || [];
  if (!results.length || !allGoods.length) return "";

  return `<details class="outcalc-card outcalc-details" data-outcalc-details-goods${oc.goodsDetailsOpen !== false ? " open" : ""}>
    <summary class="outcalc-details-summary">
      <h3>${escapeHtml(outCalcT("board.economy.outputCalc.goodsBreakdown", "投入与产出商品明细（每周）"))}</h3>
      ${outCalcLucide("chevron-down")}
    </summary>
    <div class="outcalc-table-wrap">
      <table class="outcalc-compare-table is-compact">
        <thead>
          <tr>
            <th>${escapeHtml(outCalcT("board.economy.outputCalc.goodCol", "商品"))}</th>
            ${results.map((r) => `<th>${escapeHtml(outCalcSlotLetter(r.index))} · ${escapeHtml(outCalcBuildingName(r.building))}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${allGoods.map((gk) => {
            const good = goodByKey.get(gk);
            const price = calc.effectiveGoodPrice(good, oc.priceOffsets);
            const baseMetrics = computed.baseResult?.metrics;
            const baseNet = (baseMetrics?.outputs?.get(gk) || 0) - (baseMetrics?.inputs?.get(gk) || 0);
            return `<tr>
              <th scope="row">
                <span class="outcalc-good-label">
                  <img class="outcalc-entity-icon" src="${economyAsset("goods", gk)}" alt="" aria-hidden="true">
                  <span>${escapeHtml(outCalcGoodName(gk))} <small>(£${escapeHtml(outCalcFormatNumber(price, 1))})</small></span>
                </span>
              </th>
              ${results.map((r) => {
                const inp = r.metrics.inputs.get(gk) || 0;
                const out = r.metrics.outputs.get(gk) || 0;
                const net = out - inp;
                const val = net * price;
                const deltaNet = !r.isBaseline ? net - baseNet : null;
                if (Math.abs(inp) < 1e-6 && Math.abs(out) < 1e-6) {
                  return `<td><span class="outcalc-muted">—</span>${deltaNet !== null && Math.abs(deltaNet) > 1e-4 ? `<div class="outcalc-cell-diff">${outCalcDeltaHtml(deltaNet, (v) => outCalcFormatSigned(v, 1))}</div>` : ""}</td>`;
                }
                const cls = net > 0 ? "is-pos" : net < 0 ? "is-neg" : "";
                return `<td>
                  <strong class="outcalc-cell-main ${cls}">${escapeHtml(outCalcFormatSigned(net, 1))}</strong>
                  <small class="outcalc-cell-sub">${escapeHtml(outCalcFormatSignedMoney(val, 1))}</small>
                  ${deltaNet !== null && Math.abs(deltaNet) > 1e-4 ? `<div class="outcalc-cell-diff">${outCalcDeltaHtml(deltaNet, (v) => `${outCalcFormatSigned(v, 1)}`)}</div>` : ""}
                </td>`;
              }).join("")}
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>
  </details>`;
}

function outCalcRenderEmploymentBreakdownHtml(computed) {
  const results = computed.results || [];
  if (!results.length) return "";
  const popSet = new Set();
  for (const r of results) {
    for (const pk of r.metrics?.employment?.keys() || []) popSet.add(pk);
  }
  const pops = [...popSet];
  if (!pops.length) return "";
  const oc = outCalcState();
  const baseEmp = computed.baseResult?.metrics?.employment;

  return `<details class="outcalc-card outcalc-details" data-outcalc-details-emp${oc.empDetailsOpen ? " open" : ""}>
    <summary class="outcalc-details-summary">
      <h3>${escapeHtml(outCalcT("board.economy.outputCalc.employmentBreakdown", "职业雇佣构成"))}</h3>
      ${outCalcLucide("chevron-down")}
    </summary>
    <div class="outcalc-table-wrap">
      <table class="outcalc-compare-table is-compact">
        <thead>
          <tr>
            <th>${escapeHtml(outCalcT("board.economy.outputCalc.popCol", "职业"))}</th>
            ${results.map((r) => `<th>${escapeHtml(outCalcSlotLetter(r.index))} · ${escapeHtml(outCalcBuildingName(r.building))}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${pops.map((pk) => {
            const baseCnt = baseEmp?.get(pk) || 0;
            return `<tr>
              <th scope="row">
                <span class="outcalc-good-label">
                  <img class="outcalc-entity-icon" src="${economyAsset("pops", pk)}" alt="" aria-hidden="true">
                  <span>${escapeHtml(outCalcPopName(pk))}</span>
                </span>
              </th>
              ${results.map((r) => {
                const cnt = r.metrics.employment.get(pk) || 0;
                const delta = !r.isBaseline ? cnt - baseCnt : null;
                return `<td>
                  <strong class="outcalc-cell-main">${cnt > 0 ? escapeHtml(outCalcFormatNumber(cnt, 0)) : "—"}</strong>
                  ${delta !== null && Math.abs(delta) > 0.5 ? `<div class="outcalc-cell-diff">${outCalcDeltaHtml(delta, (v) => outCalcFormatSigned(v, 0), true)}</div>` : ""}
                </td>`;
              }).join("")}
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>
  </details>`;
}

function outCalcRenderThresholdsHtml(computed) {
  const oc = outCalcState();
  const calc = outCalcEngine();
  const allGoods = computed.allGoods || [];
  if (!allGoods.length || !computed.baseResult?.args) return "";

  const focusGood = allGoods.includes(oc.sensitivityGoodKey) ? oc.sensitivityGoodKey : allGoods[0];
  const otherResults = computed.results.filter((r) => !r.isBaseline);
  let targetResult = otherResults.find((r) => r.index === oc.compareTargetIndex) || otherResults[0] || null;

  const th = calc.computeGoodPriceThresholds({
    baseArgs: computed.baseResult.args,
    targetArgs: targetResult?.args || null,
    goodKey: focusGood,
  });
  if (!th) return "";

  const fmtPoint = (pt) => {
    if (!pt) return outCalcT("board.economy.outputCalc.thresholdNone", "无明显变化（对该商品价格不敏感或平行）");
    const pctStr = `${pt.pct > 0 ? "+" : ""}${outCalcFormatNumber(pt.pct, 1)}%`;
    if (!pt.inRange) {
      return outCalcT("board.economy.outputCalc.thresholdOutOfRange", "理论临界点 {pct}（超出游戏 ±75% 价格范围）", { pct: pctStr });
    }
    const good = goodByKey.get(focusGood);
    const priceAt = Number(good?.price || 0) * (1 + pt.pct / 100);
    return outCalcT("board.economy.outputCalc.thresholdInRange", "{pct}（折合 £{price}）", {
      pct: pctStr,
      price: outCalcFormatNumber(priceAt, 1),
    });
  };

  return `<section class="outcalc-card">
    <div class="outcalc-card-head">
      <div>
        <h3>${escapeHtml(outCalcT("board.economy.outputCalc.thresholdTitle", "价格临界点测算"))}</h3>
        <small>${escapeHtml(outCalcT("board.economy.outputCalc.thresholdSub", "固定其余商品价格不变，单独变动所选商品价格时的盈亏与反超点"))}</small>
      </div>
    </div>
    <div class="outcalc-pill-row">
      ${allGoods.map((gk) => `<button type="button" class="outcalc-pill is-industry${gk === focusGood ? " is-active" : ""}" data-outcalc-sens-good="${escapeHtml(gk)}" aria-pressed="${String(gk === focusGood)}">
        <img class="outcalc-entity-icon" src="${economyAsset("goods", gk)}" alt="" aria-hidden="true"><span>${escapeHtml(outCalcGoodName(gk))}</span>
      </button>`).join("")}
    </div>
    ${otherResults.length > 1 ? `<div class="outcalc-threshold-target-row">
      <span>${escapeHtml(outCalcT("board.economy.outputCalc.compareAgainst", "对比对象："))}</span>
      ${otherResults.map((r) => `<button type="button" class="outcalc-mini-btn${targetResult?.index === r.index ? " is-active" : ""}" data-outcalc-sens-target="${r.index}">${escapeHtml(outCalcSlotLetter(r.index))} · ${escapeHtml(outCalcBuildingName(r.building))}</button>`).join("")}
    </div>` : ""}
    <dl class="outcalc-threshold-list">
      <div>
        <dt>${escapeHtml(outCalcT(th.useProfit ? "board.economy.outputCalc.breakEvenProfit" : "board.economy.outputCalc.breakEvenNet", "基准方案 {slot} 净增值归零价", { slot: outCalcSlotLetter(computed.baseResult.index) }))}</dt>
        <dd>${escapeHtml(fmtPoint(th.baseBreakEven))}</dd>
      </div>
      ${targetResult ? `<div>
        <dt>${escapeHtml(outCalcT("board.economy.outputCalc.crossoverProd", "方案 {a} 与 {b} 人均产值相等价", { a: outCalcSlotLetter(computed.baseResult.index), b: outCalcSlotLetter(targetResult.index) }))}</dt>
        <dd>${escapeHtml(fmtPoint(th.crossoverProductivity))}</dd>
      </div>
      <div>
        <dt>${escapeHtml(outCalcT("board.economy.outputCalc.crossoverCp", "方案 {a} 与 {b} 每百建造力 GDP 相等价", { a: outCalcSlotLetter(computed.baseResult.index), b: outCalcSlotLetter(targetResult.index) }))}</dt>
        <dd>${escapeHtml(fmtPoint(th.crossoverGdpPer100Cp))}</dd>
      </div>` : ""}
    </dl>
    ${(() => {
      if (allGoods.length < 2 || !calc.computeDualGoodPriceGrid) return "";
      const rowGood = allGoods.includes(oc.matrixRowGoodKey) ? oc.matrixRowGoodKey : allGoods[0];
      const colGood = allGoods.includes(oc.matrixColGoodKey) && oc.matrixColGoodKey !== rowGood
        ? oc.matrixColGoodKey
        : allGoods.find((gk) => gk !== rowGood) || allGoods[1];
      const grid = calc.computeDualGoodPriceGrid({
        baseArgs: computed.baseResult.args,
        targetArgs: targetResult?.args || null,
        rowGoodKey: rowGood,
        colGoodKey: colGood,
      });
      if (!grid) return "";
      const baseSlot = outCalcSlotLetter(computed.baseResult.index);
      const targetSlot = targetResult ? outCalcSlotLetter(targetResult.index) : "";
      const metricNote = grid.hasTarget
        ? outCalcT("board.economy.outputCalc.matrixLegendCompare", "单元格为方案 {b} 减方案 {a} 人均产值差（正绿 {b} 胜，负红 {a} 胜）", { a: baseSlot, b: targetSlot })
        : outCalcT(grid.useProfit ? "board.economy.outputCalc.matrixLegendProfit" : "board.economy.outputCalc.matrixLegendSingle", "单元格为方案 {a} 的人均产值（或估算周利润）", { a: baseSlot });
      const fmtPct = (v) => (v > 0 ? `+${v}%` : `${v}%`);
      const renderCell = (cell) => {
        const originCls = cell.rowPct === 0 && cell.colPct === 0 ? " is-origin" : "";
        if (grid.hasTarget) {
          const cls = cell.winner === "target" ? "is-pos" : (cell.winner === "base" ? "is-neg" : "is-neutral");
          const winTag = cell.winner === "target" ? targetSlot : (cell.winner === "base" ? baseSlot : "=");
          const deltaTxt = cell.delta === null ? "—" : `${cell.delta > 0 ? "+" : ""}${outCalcFormatNumber(cell.delta, 1)}`;
          return `<td class="outcalc-matrix-cell ${cls}${originCls}"><span class="outcalc-matrix-win">${escapeHtml(winTag)}</span><span class="outcalc-matrix-val">${escapeHtml(deltaTxt)}</span></td>`;
        }
        const cls = cell.winner === "pos" ? "is-pos" : (cell.winner === "neg" ? "is-neg" : "is-neutral");
        const valTxt = cell.value === null ? "—" : (cell.metric === "productivity" ? `£${outCalcFormatNumber(cell.value, 1)}` : outCalcFormatMoney(cell.value, 1));
        return `<td class="outcalc-matrix-cell ${cls}${originCls}"><span class="outcalc-matrix-val">${escapeHtml(valTxt)}</span></td>`;
      };
      return `<div class="outcalc-matrix-block">
        <div class="outcalc-matrix-head">
          <div>
            <h4>${escapeHtml(outCalcT("board.economy.outputCalc.matrixTitle", "双商品联动价格矩阵（5×5）"))}</h4>
            <small>${escapeHtml(metricNote)}</small>
          </div>
          <div class="outcalc-matrix-axes">
            <label><span>${escapeHtml(outCalcT("board.economy.outputCalc.matrixRowAxis", "行"))}</span><select class="outcalc-select" data-outcalc-matrix-row data-current-good="${escapeHtml(rowGood)}">${allGoods.map((gk) => `<option value="${escapeHtml(gk)}"${gk === rowGood ? " selected" : ""}>${escapeHtml(outCalcGoodName(gk))}</option>`).join("")}</select></label>
            <label><span>${escapeHtml(outCalcT("board.economy.outputCalc.matrixColAxis", "列"))}</span><select class="outcalc-select" data-outcalc-matrix-col data-current-good="${escapeHtml(colGood)}">${allGoods.map((gk) => `<option value="${escapeHtml(gk)}"${gk === colGood ? " selected" : ""}>${escapeHtml(outCalcGoodName(gk))}</option>`).join("")}</select></label>
          </div>
        </div>
        <div class="outcalc-matrix-wrap">
          <table class="outcalc-matrix-table">
            <thead>
              <tr>
                <th class="outcalc-matrix-corner">${escapeHtml(outCalcGoodName(rowGood))} \\ ${escapeHtml(outCalcGoodName(colGood))}</th>
                ${grid.steps.map((s) => `<th>${escapeHtml(fmtPct(s))}</th>`).join("")}
              </tr>
            </thead>
            <tbody>
              ${grid.rows.map((r) => `<tr>
                <th>${escapeHtml(fmtPct(r.rowPct))}</th>
                ${r.cells.map(renderCell).join("")}
              </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>`;
    })()}
  </section>`;
}

function outCalcRenderResultsColumnInnerHtml(computed) {
  return `
    ${outCalcRenderKpiStripHtml(computed)}
    ${outCalcRenderKpiCompareHtml(computed)}
    ${outCalcRenderThresholdsHtml(computed)}
    ${outCalcRenderGoodsBreakdownHtml(computed)}
    ${outCalcRenderEmploymentBreakdownHtml(computed)}
  `;
}

function outCalcBindResultsPaneEvents(resultsHost) {
  if (!resultsHost) return;
  const oc = outCalcState();
  resultsHost.querySelectorAll("[data-outcalc-sens-good]").forEach((btn) => {
    btn.addEventListener("click", () => {
      oc.sensitivityGoodKey = btn.dataset.outcalcSensGood || "";
      outCalcRefreshResultsOnly();
    });
  });
  resultsHost.querySelectorAll("[data-outcalc-sens-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      oc.compareTargetIndex = Number(btn.dataset.outcalcSensTarget) || 0;
      outCalcRefreshResultsOnly();
    });
  });
  const rowSel = resultsHost.querySelector("[data-outcalc-matrix-row]");
  const colSel = resultsHost.querySelector("[data-outcalc-matrix-col]");
  rowSel?.addEventListener("change", (e) => {
    const prevRow = rowSel.dataset.currentGood || oc.matrixRowGoodKey || "";
    const prevCol = colSel?.dataset.currentGood || oc.matrixColGoodKey || "";
    const nextRow = e.target.value || "";
    if (nextRow && nextRow === prevCol) oc.matrixColGoodKey = prevRow;
    else if (prevCol) oc.matrixColGoodKey = prevCol;
    oc.matrixRowGoodKey = nextRow;
    outCalcRefreshResultsOnly();
  });
  colSel?.addEventListener("change", (e) => {
    const prevRow = rowSel?.dataset.currentGood || oc.matrixRowGoodKey || "";
    const prevCol = colSel.dataset.currentGood || oc.matrixColGoodKey || "";
    const nextCol = e.target.value || "";
    if (nextCol && nextCol === prevRow) oc.matrixRowGoodKey = prevCol;
    else if (prevRow) oc.matrixRowGoodKey = prevRow;
    oc.matrixColGoodKey = nextCol;
    outCalcRefreshResultsOnly();
  });
  const goodsDet = resultsHost.querySelector("[data-outcalc-details-goods]");
  goodsDet?.addEventListener("toggle", () => { oc.goodsDetailsOpen = goodsDet.open; });
  const empDet = resultsHost.querySelector("[data-outcalc-details-emp]");
  empDet?.addEventListener("toggle", () => { oc.empDetailsOpen = empDet.open; });
}

// Fast partial refresh for slider drags so the slider DOM is never destroyed mid-drag
function outCalcRefreshResultsOnly(changedGoodKey = "") {
  const root = els.countryList.querySelector(".outcalc-shell");
  if (!root) return;
  const oc = outCalcState();
  const calc = outCalcEngine();
  const computed = outCalcComputeAll();

  if (changedGoodKey) {
    const good = goodByKey.get(changedGoodKey);
    const basePrice = Number(good?.price || 0);
    const offset = Math.round(Number(oc.priceOffsets?.[changedGoodKey] || 0));
    const effPrice = calc.effectiveGoodPrice(good, oc.priceOffsets);
    const valEl = root.querySelector(`[data-outcalc-price-val="${CSS.escape(changedGoodKey)}"]`);
    if (valEl) {
      valEl.innerHTML = `£${escapeHtml(outCalcFormatNumber(basePrice, 0))} → <strong>£${escapeHtml(outCalcFormatNumber(effPrice, 1))}</strong> <em>(${offset > 0 ? "+" : ""}${offset}%)</em>`;
    }
    const rowEl = root.querySelector(`[data-outcalc-price-row="${CSS.escape(changedGoodKey)}"]`);
    if (rowEl) {
      rowEl.classList.toggle("is-high", offset > 0);
      rowEl.classList.toggle("is-low", offset < 0);
    }
    root.querySelectorAll(`[data-outcalc-price-quick="${CSS.escape(changedGoodKey)}"]`).forEach((b) => {
      b.classList.toggle("is-active", Number(b.dataset.outcalcPriceValBtn) === offset);
    });
    const resetBtn = root.querySelector("[data-outcalc-reset-prices]");
    if (resetBtn) {
      const hasNonZero = (computed.allGoods || []).some((gk) => Number(oc.priceOffsets?.[gk] || 0) !== 0);
      resetBtn.hidden = !hasNonZero;
    }
  }

  for (const r of computed.results) {
    const subEl = root.querySelector(`[data-outcalc-slot-sub="${r.index}"]`);
    if (subEl) {
      const prodText = r.metrics?.productivity !== null && r.metrics?.productivity !== undefined
        ? `£${outCalcFormatNumber(r.metrics.productivity, 1)}`
        : "—";
      subEl.textContent = `Lv.${outCalcFormatNumber(r.scenario.level, 0)} · ${prodText}/${outCalcT("board.economy.outputCalc.perWorkerYearShort", "人/年")}`;
    }
  }

  const resultsHost = root.querySelector("[data-outcalc-results-pane]");
  if (resultsHost) {
    const prevGoods = resultsHost.querySelector("[data-outcalc-details-goods]");
    const prevEmp = resultsHost.querySelector("[data-outcalc-details-emp]");
    if (prevGoods) oc.goodsDetailsOpen = prevGoods.open;
    if (prevEmp) oc.empDetailsOpen = prevEmp.open;
    resultsHost.innerHTML = outCalcRenderResultsColumnInnerHtml(computed);
    outCalcBindResultsPaneEvents(resultsHost);
  }
}

function renderOutputCalculatorBoard() {
  if (!outCalcAvailable()) {
    els.countryList.innerHTML = `<section class="outcalc-shell"><p class="outcalc-muted">${escapeHtml(t("ui.loadingPill", "正在加载数据，请稍候…"))}</p></section>`;
    els.detail.innerHTML = "";
    return;
  }
  outputCalcEnsureInitialized();
  const oc = outCalcState();
  oc.activeIndex = Math.min(oc.scenarios.length - 1, Math.max(0, oc.activeIndex || 0));
  oc.baselineIndex = Math.min(oc.scenarios.length - 1, Math.max(0, oc.baselineIndex || 0));

  const computed = outCalcComputeAll();
  const activeResult = computed.results[oc.activeIndex] || computed.results[0];

  els.countryList.innerHTML = `<section class="outcalc-shell" aria-label="${escapeHtml(outCalcT("nav.outputCalculator", "产值计算器"))}">
    <div class="outcalc-workbench">
      ${outCalcRenderSlotBarHtml(computed)}
      <div class="outcalc-main-grid">
        <div class="outcalc-col-left">
          ${outCalcRenderBuildingPickerHtml(activeResult)}
          ${outCalcRenderPmSectionHtml(activeResult)}
          ${outCalcRenderThroughputSectionHtml(activeResult)}
          ${outCalcRenderPricesSectionHtml(computed)}
        </div>
        <div class="outcalc-col-right" data-outcalc-results-pane>
          ${outCalcRenderResultsColumnInnerHtml(computed)}
        </div>
      </div>
    </div>
  </section>`;

  els.detail.innerHTML = "";
  els.resultCount.textContent = "";
  els.activeHint.textContent = "";
  bindOutputCalculatorEvents();
}

function outCalcCommitAndRender(options = {}) {
  if (options.syncRoute !== false) syncOutputCalcRoute();
  renderOutputCalculatorBoard();
}

function outCalcOpenInPlanner() {
  const oc = outCalcState();
  const calc = outCalcEngine();
  if (!calc || !oc.scenarios.length) return;
  const entries = oc.scenarios.map((s, idx) => ({
    id: `planner_${s.buildingKey}_${idx + 1}`,
    buildingKey: s.buildingKey,
    level: s.level,
    methodKeys: s.methodKeys,
    localThroughput: s.localThroughput || 0,
    localOutputBonus: s.localOutputBonus || 0,
    localEmployeeBonus: s.localEmployeeBonus || 0,
    locked: false,
  }));
  const active = oc.scenarios[oc.activeIndex] || oc.scenarios[0];
  const mergedTechKeys = [...new Set(oc.scenarios.flatMap((s) => s.activeTechnologyKeys || []).filter(Boolean))];
  const companyThroughputConfigs = active?.companyKey
    ? [(() => {
        const co = typeof byCompany !== "undefined" ? byCompany.get(active.companyKey) : null;
        const extKeys = (co?.extension_building_types || []).map((ref) => (typeof ref === "string" ? ref : ref?.key)).filter(Boolean);
        return {
          companyKey: active.companyKey,
          useAutoBonus: active.companyUseAutoBonus !== false,
          bonusPct: active.companyBonusPct,
          ownershipPct: active.companyOwnershipPct ?? 100,
          selectedExtensions: extKeys.includes(active.buildingKey) ? [active.buildingKey] : [],
        };
      })()]
    : [];
  const params = calc.encodePlannerStateToQuery({
    entries,
    globalThroughput: oc.globalThroughput || 0,
    globalOutputBonus: oc.globalOutputBonus || 0,
    globalEmployeeBonus: oc.globalEmployeeBonus || 0,
    economyOfScaleCap: active?.economyOfScaleCap ?? 20,
    selectedStateKeys: active?.selectedStateKey ? [active.selectedStateKey] : [],
    priceOffsets: oc.priceOffsets || {},
    avgWeeklyWage: oc.avgWeeklyWage || 0,
    activeDecrees: active?.activeDecrees || [],
    decreeTier: oc.decreeTier || 20,
    activePrinciples: oc.activePrinciples || [],
    countryRank: oc.countryRank || "great_power",
    prestigeRank: oc.prestigeRank || 1,
    companyThroughputConfigs,
    companyProsperityKeys: active?.companyProsperityKeys || [],
    activeTechnologyKeys: mergedTechKeys,
  }, {
    buildingByKey: buildingRecordByKey,
    productionMethodGroupByKey,
    productionMethodByKey,
  });
  const target = `/building/planner${params.toString() ? `?${params.toString()}` : ""}`;
  if (typeof pushHash === "function") pushHash(target);
  else replaceHash(target);
  void (async () => {
    await ensureDataChunksForRoute();
    await applyHash();
    render();
  })();
}

function bindOutputCalculatorEvents() {
  const root = els.countryList.querySelector(".outcalc-shell");
  if (!root) return;
  const oc = outCalcState();
  const calc = outCalcEngine();
  const activeScenario = () => oc.scenarios[oc.activeIndex] || oc.scenarios[0];

  outCalcBindResultsPaneEvents(root.querySelector("[data-outcalc-results-pane]"));

  root.querySelector("[data-outcalc-jump-results]")?.addEventListener("click", () => {
    root.querySelector("[data-outcalc-results-pane]")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  root.querySelectorAll("[data-outcalc-select-slot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      oc.activeIndex = Number(btn.dataset.outcalcSelectSlot) || 0;
      oc.openPmGroupKey = "";
      outCalcCommitAndRender();
    });
  });

  root.querySelectorAll("[data-outcalc-set-baseline]").forEach((btn) => {
    btn.addEventListener("click", () => {
      oc.baselineIndex = Number(btn.dataset.outcalcSetBaseline) || 0;
      outCalcCommitAndRender();
    });
  });

  root.querySelectorAll("[data-outcalc-remove-slot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.outcalcRemoveSlot);
      if (oc.scenarios.length <= 1 || !Number.isFinite(idx)) return;
      oc.scenarios.splice(idx, 1);
      if (oc.activeIndex >= oc.scenarios.length) oc.activeIndex = oc.scenarios.length - 1;
      if (oc.baselineIndex >= oc.scenarios.length) oc.baselineIndex = 0;
      outCalcCommitAndRender();
    });
  });

  root.querySelector("[data-outcalc-clone-slot]")?.addEventListener("click", () => {
    if (oc.scenarios.length >= 4) return;
    const src = activeScenario();
    if (!src) return;
    const cloned = outCalcCreateScenario(src.buildingKey, {
      level: src.level,
      methodKeys: [...src.methodKeys],
      localThroughput: src.localThroughput,
      localOutputBonus: src.localOutputBonus || 0,
      localEmployeeBonus: src.localEmployeeBonus || 0,
      goodOutputBonuses: { ...(src.goodOutputBonuses || {}) },
      economyOfScaleCap: src.economyOfScaleCap,
      activeDecrees: [...(src.activeDecrees || [])],
      selectedStateKey: src.selectedStateKey,
      companyKey: src.companyKey,
      companyUseAutoBonus: src.companyUseAutoBonus,
      companyBonusPct: src.companyBonusPct,
      companyOwnershipPct: src.companyOwnershipPct,
      companyProsperityKeys: [...(src.companyProsperityKeys || [])],
      activeTechnologyKeys: [...(src.activeTechnologyKeys || [])],
    });
    oc.scenarios.push(cloned);
    oc.activeIndex = oc.scenarios.length - 1;
    oc.compareTargetIndex = oc.activeIndex;
    outCalcCommitAndRender();
  });

  root.querySelector("[data-outcalc-share]")?.addEventListener("click", async () => {
    syncOutputCalcRoute();
    const url = window.location.href;
    const toast = root.querySelector("[data-outcalc-share-toast]");
    try {
      await navigator.clipboard.writeText(url);
      if (toast) {
        toast.textContent = outCalcT("board.economy.outputCalc.copied", "已复制链接");
        toast.hidden = false;
        clearTimeout(outputCalcShareFeedbackTimer);
        outputCalcShareFeedbackTimer = setTimeout(() => { toast.hidden = true; }, 2200);
      }
    } catch {
      if (toast) {
        toast.textContent = outCalcT("board.economy.outputCalc.copyFallback", "请直接复制地址栏链接");
        toast.hidden = false;
      }
    }
  });

  root.querySelector("[data-outcalc-send-planner]")?.addEventListener("click", () => {
    outCalcOpenInPlanner();
  });

  root.querySelector("[data-outcalc-toggle-picker]")?.addEventListener("click", () => {
    oc.buildingPickerOpen = !oc.buildingPickerOpen;
    renderOutputCalculatorBoard();
  });

  const bindImeSearch = (selector, prop) => {
    const input = root.querySelector(selector);
    if (!input) return;
    const apply = () => {
      const selStart = input.selectionStart;
      const selEnd = input.selectionEnd;
      oc[prop] = input.value;
      renderOutputCalculatorBoard();
      const next = els.countryList.querySelector(selector);
      if (next) {
        next.focus();
        if (typeof selStart === "number" && typeof selEnd === "number") {
          next.setSelectionRange(Math.min(selStart, next.value.length), Math.min(selEnd, next.value.length));
        }
      }
    };
    if (typeof bindSearchInput === "function") {
      bindSearchInput(input, apply);
    } else {
      let composing = false;
      input.addEventListener("compositionstart", () => { composing = true; });
      input.addEventListener("compositionend", () => { composing = false; apply(); });
      input.addEventListener("input", () => { if (!composing) apply(); });
    }
  };

  bindImeSearch("[data-outcalc-building-search]", "buildingSearch");
  bindImeSearch("[data-outcalc-company-search]", "companySearch");
  bindImeSearch("[data-outcalc-prosperity-search]", "prosperitySearch");
  bindImeSearch("[data-outcalc-state-search]", "stateSearch");

  root.querySelectorAll("[data-outcalc-group-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      oc.buildingGroupFilter = btn.dataset.outcalcGroupFilter || "all";
      renderOutputCalculatorBoard();
    });
  });

  root.querySelectorAll("[data-outcalc-pick-building]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const bKey = btn.dataset.outcalcPickBuilding;
      const b = buildingRecordByKey.get(bKey);
      const s = activeScenario();
      if (!b || !s) return;
      s.buildingKey = bKey;
      s.methodKeys = calc.defaultMethodsForBuilding(b, productionMethodGroupByKey, productionMethodByKey);
      s.companyKey = "";
      s.goodOutputBonuses = {};
      oc.openPmGroupKey = "";
      oc.buildingPickerOpen = false;
      outCalcCommitAndRender();
    });
  });

  root.querySelectorAll("[data-outcalc-pm-group-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const gk = btn.dataset.outcalcPmGroupToggle;
      oc.openPmGroupKey = oc.openPmGroupKey === gk ? "" : gk;
      renderOutputCalculatorBoard();
    });
  });

  const pruneStaleGoodOutputBonuses = (s) => {
    if (!s?.goodOutputBonuses || !Object.keys(s.goodOutputBonuses).length) return;
    const b = buildingRecordByKey.get(s.buildingKey);
    if (!b) return;
    const normalized = calc.normalizeMethodKeysForBuilding(b, s.methodKeys, productionMethodGroupByKey);
    const comb = calc.combineProductionMethods(normalized.map((k) => productionMethodByKey.get(k)).filter(Boolean));
    const next = {};
    for (const [gk, v] of Object.entries(s.goodOutputBonuses)) {
      if (comb.outputsPerLevel.has(gk) && Number(v) !== 0) next[gk] = v;
    }
    s.goodOutputBonuses = next;
  };

  root.querySelectorAll("[data-outcalc-pm-select]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = activeScenario();
      const mk = btn.dataset.outcalcPmSelect;
      const gIdx = Number(btn.dataset.outcalcPmGroupIdx);
      if (!s || !mk || !Number.isFinite(gIdx)) return;
      const next = [...s.methodKeys];
      next[gIdx] = mk;
      s.methodKeys = next;
      pruneStaleGoodOutputBonuses(s);
      outCalcCommitAndRender();
    });
  });

  root.querySelectorAll("[data-outcalc-apply-era]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = activeScenario();
      const era = Number(btn.dataset.outcalcApplyEra);
      const b = s ? buildingRecordByKey.get(s.buildingKey) : null;
      if (!s || !b || !era) return;
      s.methodKeys = calc.applyTechEraPresetToEntry({
        building: b,
        currentMethodKeys: s.methodKeys,
        productionMethodGroupByKey,
        productionMethodByKey,
        technologyByKey,
        techEraMax: era,
        automationMode: "keep",
        activePrinciples: oc.activePrinciples || [],
      });
      pruneStaleGoodOutputBonuses(s);
      outCalcCommitAndRender();
    });
  });

  root.querySelectorAll("[data-outcalc-apply-auto]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = activeScenario();
      const mode = btn.dataset.outcalcApplyAuto;
      const b = s ? buildingRecordByKey.get(s.buildingKey) : null;
      if (!s || !b) return;
      s.methodKeys = calc.applyTechEraPresetToEntry({
        building: b,
        currentMethodKeys: s.methodKeys,
        productionMethodGroupByKey,
        productionMethodByKey,
        technologyByKey,
        techEraMax: mode === "era" ? 5 : null,
        automationMode: mode,
        activePrinciples: oc.activePrinciples || [],
      });
      pruneStaleGoodOutputBonuses(s);
      outCalcCommitAndRender();
    });
  });

  root.querySelector("[data-outcalc-level]")?.addEventListener("change", (e) => {
    const s = activeScenario();
    if (!s) return;
    s.level = Math.max(1, Math.min(9999, Math.round(Number(e.target.value) || 1)));
    outCalcCommitAndRender();
  });

  root.querySelectorAll("[data-outcalc-quick-level]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = activeScenario();
      if (!s) return;
      s.level = Number(btn.dataset.outcalcQuickLevel) || 1;
      outCalcCommitAndRender();
    });
  });

  root.querySelectorAll("[data-outcalc-eos-cap]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = activeScenario();
      if (!s) return;
      s.economyOfScaleCap = Number(btn.dataset.outcalcEosCap) || 0;
      outCalcCommitAndRender();
    });
  });

  root.querySelector("[data-outcalc-eos-cap-input]")?.addEventListener("change", (e) => {
    const s = activeScenario();
    if (!s) return;
    s.economyOfScaleCap = Math.max(0, Math.min(500, Number(e.target.value) || 0));
    outCalcCommitAndRender();
  });

  root.querySelector("[data-outcalc-local-tp]")?.addEventListener("change", (e) => {
    const s = activeScenario();
    if (!s) return;
    s.localThroughput = Math.max(-90, Math.min(500, Number(e.target.value) || 0));
    outCalcCommitAndRender();
  });

  root.querySelector("[data-outcalc-local-out]")?.addEventListener("change", (e) => {
    const s = activeScenario();
    if (!s) return;
    s.localOutputBonus = Math.max(-90, Math.min(500, Number(e.target.value) || 0));
    outCalcCommitAndRender();
  });

  root.querySelector("[data-outcalc-global-tp]")?.addEventListener("change", (e) => {
    oc.globalThroughput = Math.max(-90, Math.min(500, Number(e.target.value) || 0));
    outCalcCommitAndRender();
  });

  root.querySelector("[data-outcalc-global-out]")?.addEventListener("change", (e) => {
    oc.globalOutputBonus = Math.max(-90, Math.min(500, Number(e.target.value) || 0));
    outCalcCommitAndRender();
  });

  root.querySelector("[data-outcalc-local-emp]")?.addEventListener("change", (e) => {
    const s = activeScenario();
    if (!s) return;
    s.localEmployeeBonus = Math.max(-95, Math.min(500, Number(e.target.value) || 0));
    outCalcCommitAndRender();
  });

  root.querySelector("[data-outcalc-global-emp]")?.addEventListener("change", (e) => {
    oc.globalEmployeeBonus = Math.max(-95, Math.min(500, Number(e.target.value) || 0));
    outCalcCommitAndRender();
  });

  root.querySelectorAll("[data-outcalc-good-out]").forEach((input) => {
    input.addEventListener("change", (e) => {
      const s = activeScenario();
      const gk = input.dataset.outcalcGoodOut;
      if (!s || !gk) return;
      const val = Math.max(-90, Math.min(500, Number(e.target.value) || 0));
      const next = { ...(s.goodOutputBonuses || {}) };
      if (val === 0) delete next[gk];
      else next[gk] = val;
      s.goodOutputBonuses = next;
      outCalcCommitAndRender();
    });
  });

  root.querySelector("[data-outcalc-clear-good-out]")?.addEventListener("click", () => {
    const s = activeScenario();
    if (!s) return;
    s.goodOutputBonuses = {};
    outCalcCommitAndRender();
  });

  root.querySelector("[data-outcalc-toggle-buffs]")?.addEventListener("click", () => {
    oc.buffsOpen = !oc.buffsOpen;
    renderOutputCalculatorBoard();
  });

  root.querySelectorAll("[data-outcalc-decree-tier]").forEach((btn) => {
    btn.addEventListener("click", () => {
      oc.decreeTier = Number(btn.dataset.outcalcDecreeTier) === 25 ? 25 : 20;
      outCalcCommitAndRender();
    });
  });

  root.querySelectorAll("[data-outcalc-toggle-decree]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = activeScenario();
      if (!s) return;
      const id = btn.dataset.outcalcToggleDecree;
      const set = new Set(s.activeDecrees || []);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      s.activeDecrees = [...set];
      outCalcCommitAndRender();
    });
  });

  root.querySelectorAll("[data-outcalc-toggle-principle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.outcalcTogglePrinciple;
      const set = new Set(oc.activePrinciples || []);
      if (set.has(id)) set.delete(id);
      else if (set.size < (calc.MAX_POWER_BLOC_PRINCIPLES || 4)) set.add(id);
      oc.activePrinciples = [...set];
      outCalcCommitAndRender();
    });
  });

  root.querySelector("[data-outcalc-country-rank]")?.addEventListener("change", (e) => {
    const rk = e.target.value;
    oc.countryRank = rk;
    const defPrk = calc.COUNTRY_RANK_PRESETS?.[rk]?.defaultPrestigeRank;
    if (defPrk) oc.prestigeRank = defPrk;
    outCalcCommitAndRender();
  });

  root.querySelector("[data-outcalc-prestige-rank]")?.addEventListener("change", (e) => {
    oc.prestigeRank = Math.max(1, Math.min(500, Math.round(Number(e.target.value) || 1)));
    outCalcCommitAndRender();
  });

  root.querySelector("[data-outcalc-company-own]")?.addEventListener("change", (e) => {
    const s = activeScenario();
    if (!s) return;
    s.companyOwnershipPct = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
    outCalcCommitAndRender();
  });

  root.querySelectorAll("[data-outcalc-select-company]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = activeScenario();
      if (!s) return;
      s.companyKey = btn.dataset.outcalcSelectCompany || "";
      outCalcCommitAndRender();
    });
  });

  root.querySelectorAll("[data-outcalc-toggle-prosperity]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = activeScenario();
      if (!s) return;
      const ck = btn.dataset.outcalcToggleProsperity;
      const set = new Set(s.companyProsperityKeys || []);
      if (set.has(ck)) set.delete(ck);
      else set.add(ck);
      s.companyProsperityKeys = [...set];
      outCalcCommitAndRender();
    });
  });

  root.querySelector("[data-outcalc-clear-prosperity]")?.addEventListener("click", () => {
    const s = activeScenario();
    if (!s) return;
    s.companyProsperityKeys = [];
    outCalcCommitAndRender();
  });

  root.querySelectorAll("[data-outcalc-select-state]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = activeScenario();
      if (!s) return;
      s.selectedStateKey = btn.dataset.outcalcSelectState || "";
      outCalcCommitAndRender();
    });
  });

  // Smooth partial update during slider drag; sync URL on release
  root.querySelectorAll("[data-outcalc-price-slider]").forEach((slider) => {
    slider.addEventListener("input", () => {
      const gk = slider.dataset.outcalcPriceSlider;
      oc.priceOffsets = { ...(oc.priceOffsets || {}), [gk]: Math.round(Number(slider.value) || 0) };
      outCalcRefreshResultsOnly(gk);
    });
    slider.addEventListener("change", () => {
      syncOutputCalcRoute();
    });
  });

  root.querySelectorAll("[data-outcalc-price-quick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const gk = btn.dataset.outcalcPriceQuick;
      const val = Math.round(Number(btn.dataset.outcalcPriceValBtn) || 0);
      oc.priceOffsets = { ...(oc.priceOffsets || {}), [gk]: val };
      const slider = root.querySelector(`[data-outcalc-price-slider="${CSS.escape(gk)}"]`);
      if (slider) slider.value = String(val);
      outCalcRefreshResultsOnly(gk);
      syncOutputCalcRoute();
    });
  });

  root.querySelector("[data-outcalc-reset-prices]")?.addEventListener("click", () => {
    oc.priceOffsets = {};
    outCalcCommitAndRender();
  });

  const wageInput = root.querySelector("[data-outcalc-wage]");
  if (wageInput) {
    wageInput.addEventListener("input", (e) => {
      oc.avgWeeklyWage = Math.max(0, Math.min(500, Number(e.target.value) || 0));
      outCalcRefreshResultsOnly();
    });
    wageInput.addEventListener("change", (e) => {
      oc.avgWeeklyWage = Math.max(0, Math.min(500, Number(e.target.value) || 0));
      outCalcRefreshResultsOnly();
      syncOutputCalcRoute();
    });
  }
}
