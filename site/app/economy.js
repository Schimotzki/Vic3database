function economyBoardAvailable(kind) {
  return Boolean(dataIndex?.chunks?.[kind] || (kind === "building" ? buildings.length : goods.length));
}

function economyDisplayName(item) {
  return item?.display_name || entityText(item, "name", entityText(item, "nameFallback", item?.key || ""));
}

function economyAsset(category, key) {
  return `assets/${category}/${encodeURIComponent(key)}.webp`;
}

function economyMatches(item, query) {
  const needle = String(query || "").trim().toLocaleLowerCase();
  if (!needle) return true;
  return [economyDisplayName(item), entityText(item, "description", ""), item?.key, economyDisplayName(item?.building_group), item?.category]
    .filter(Boolean)
    .join("\n")
    .toLocaleLowerCase()
    .includes(needle);
}

function renderBuildingBoard() {
  if (state.detailKind === "industryPlanner" && typeof renderIndustryPlannerBoard === "function") {
    renderIndustryPlannerBoard();
    return;
  }
  if (state.detailKind === "outputCalculator" && typeof renderOutputCalculatorBoard === "function") {
    renderOutputCalculatorBoard();
    return;
  }
  const query = state.economySearch;
  const grouped = new Map();
  for (const building of buildings.filter((item) => matchesVictorianCenturyChange(item) && economyMatches(item, query))) {
    const group = building.board_group || { key: "other", display_name: t("board.economy.group.other"), order: 999, cluster_order: 999, item_order: 999 };
    if (!grouped.has(group.key)) grouped.set(group.key, { ...group, buildings: [] });
    grouped.get(group.key).buildings.push(building);
  }
  const groups = [...grouped.values()].sort((left, right) => (
    Number(left.order || 999) - Number(right.order || 999)
    || localizedCompare(economyDisplayName(left), economyDisplayName(right))
  ));
  for (const group of groups) {
    group.buildings.sort((left, right) => (
      Number(left.board_group?.cluster_order || 999) - Number(right.board_group?.cluster_order || 999)
      || Number(left.board_group?.item_order || 999) - Number(right.board_group?.item_order || 999)
      || localizedCompare(economyDisplayName(left), economyDisplayName(right))
    ));
  }
  const count = groups.reduce((total, group) => total + group.buildings.length, 0);
  renderEconomyShell({
    kind: "building",
    label: t("nav.building"),
    count,
    items: buildings,
    groups,
    card: (building) => buildingCardHtml(building),
  });
  renderBuildingDetail(buildingRecordByKey.get(state.selectedBuilding) || null);
}

function renderGoodsBoard() {
  if (state.goodsPanel === "needs") {
    renderNeedsBoard();
    return;
  }
  if (state.goodsPanel === "prestige") {
    renderPrestigeGoodsBoard();
    return;
  }
  const query = state.economySearch;
  const grouped = new Map();
  for (const good of goods.filter((item) => matchesVictorianCenturyChange(item) && economyMatches(item, query))) {
    const key = good.category || "other";
    if (!grouped.has(key)) grouped.set(key, { key, display_name: goodCategoryName(key), buildings: [] });
    grouped.get(key).buildings.push(good);
  }
  const groups = [...grouped.values()].sort((left, right) => localizedCompare(economyDisplayName(left), economyDisplayName(right)));
  const count = groups.reduce((total, group) => total + group.buildings.length, 0);
  renderEconomyShell({
    kind: "goods",
    label: t("nav.goods"),
    count,
    items: goods,
    groups,
    card: (good) => goodCardHtml(good),
    prefix: goodsPanelSwitchHtml("list"),
  });
  bindGoodsPanelSwitch();
  renderGoodsDetail(goodByKey.get(state.selectedGood) || null);
}

function renderEconomyShell({ kind, label, count, items, groups, card, prefix = "" }) {
  els.countryList.innerHTML = `<section class="economy-shell" aria-label="${escapeHtml(t("board.economy.overview", { label }))}">
    ${prefix}
    <header class="economy-toolbar">
      <form class="economy-search" data-economy-search-form>
        <label for="economySearchInput">${escapeHtml(t("board.economy.searchLabel", { label }))}</label>
        <div class="economy-search-controls">
          <input id="economySearchInput" type="search" autocomplete="off" value="${escapeHtml(state.economySearch)}" placeholder="${escapeHtml(t("board.economy.searchPlaceholder"))}" data-economy-search>
          <button type="submit">${escapeHtml(t("board.economy.searchSubmit"))}</button>
        </div>
      </form>
      ${economyChangeFiltersHtml(items)}
      <strong class="economy-count">${escapeHtml(tc(`board.economy.${kind}.count`, count, { count }))}</strong>
    </header>
    <div class="economy-groups">${groups.map((group) => `
      <section class="economy-group economy-group--${escapeHtml(group.key)}" data-board-group="${escapeHtml(group.key)}">
        <h2>${escapeHtml(economyDisplayName(group))}<small>${group.buildings.length}</small></h2>
        <div class="economy-wall-grid">${group.buildings.map(card).join("")}</div>
      </section>
    `).join("") || `<p class="economy-empty">${escapeHtml(t("board.economy.empty", { label }))}</p>`}</div>
  </section>`;
  els.resultCount.textContent = "";
  els.activeHint.textContent = "";
  bindEconomyBoardEvents(kind);
}

function economyChangeFiltersHtml(items) {
  if (!standaloneSiteConfig) return "";
  if (!(items || []).some(hasVictorianCenturyChange)) return "";
  return `<div class="economy-change-filters" role="group" aria-label="${escapeHtml(t("filter.dataTags"))}">
    <span>${escapeHtml(t("filter.dataTags"))}</span>
    ${["added", "adjusted"].map((kind) => `<button type="button" data-economy-vc-change="${kind}" aria-pressed="${String(state.victorianCenturyChangeKinds.has(kind))}">${escapeHtml(t(kind === "added" ? "filter.vcAdded" : "filter.vcAdjusted"))}</button>`).join("")}
  </div>`;
}

function economyChangeBadgeHtml(item) {
  const badge = victorianCenturyBadge(item);
  return badge ? `<span class="economy-card-change">${badge}</span>` : "";
}

function buildingCardHtml(building) {
  const selected = building.key === state.selectedBuilding;
  return `<button class="economy-card" type="button" data-building-key="${escapeHtml(building.key)}" aria-pressed="${selected}">
    <img src="${economyAsset("buildings", building.key)}" alt="" aria-hidden="true" decoding="async">
    <span class="economy-card-name">${escapeHtml(economyDisplayName(building))}</span>
    ${economyChangeBadgeHtml(building)}
  </button>`;
}

function goodCardHtml(good) {
  const selected = good.key === state.selectedGood;
  return `<button class="economy-card" type="button" data-good-key="${escapeHtml(good.key)}" aria-pressed="${selected}">
    <img src="${economyAsset("goods", good.key)}" alt="" aria-hidden="true" decoding="async">
    <span class="economy-card-name">${escapeHtml(economyDisplayName(good))}</span>
    ${economyChangeBadgeHtml(good)}
  </button>`;
}

function bindEconomyBoardEvents(kind) {
  const search = els.countryList.querySelector("[data-economy-search]");
  els.countryList.querySelector("[data-economy-search-form]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    state.economySearch = search?.value || "";
    kind === "building" ? renderBuildingBoard() : renderGoodsBoard();
  });
  bindSearchSubmitOnEnter(search, (value) => {
    state.economySearch = value;
    kind === "building" ? renderBuildingBoard() : renderGoodsBoard();
  });
  els.countryList.querySelectorAll("[data-economy-vc-change]").forEach((button) => {
    button.addEventListener("click", () => {
      toggleVictorianCenturyChangeKind(button.dataset.economyVcChange);
      kind === "building" ? renderBuildingBoard() : renderGoodsBoard();
    });
  });
  els.countryList.querySelectorAll("[data-building-key]").forEach((card) => {
    card.addEventListener("click", () => openEconomyDetail("building", card.dataset.buildingKey));
  });
  els.countryList.querySelectorAll("[data-good-key]").forEach((card) => {
    card.addEventListener("click", () => openEconomyDetail("goods", card.dataset.goodKey));
  });
}

async function openEconomyDetail(kind, key) {
  replaceHash(`/${kind}/${encodeURIComponent(key)}`);
  await applyHash();
  render();
}

function renderBuildingDetail(building) {
  if (!building) {
    els.detail.innerHTML = "";
    return;
  }
  const methodGroups = building.production_method_group_keys
    .map((key) => productionMethodGroupByKey.get(key))
    .filter(Boolean);
  const selectedMethods = selectedProductionMethodsForGroups(methodGroups);
  els.detail.innerHTML = `<article class="economy-detail">
    ${economyDetailHead(building, "buildings", "building")}
    ${economyVictorianCenturyChangeHtml(building)}
    <section><h3>${escapeHtml(economyDisplayName(building.building_group) || t("nav.building"))}</h3><p>${building.resource_map_available ? escapeHtml(t("board.economy.resourceDescription")) : ""}</p></section>
    ${building.unlocking_technologies?.length ? `<section><h3>${escapeHtml(t("board.economy.unlockingTechnologies"))}</h3>${technologyPills(building.unlocking_technologies)}</section>` : ""}
    ${building.resource_map_available ? `<button class="economy-resource-map" type="button" data-resource-map-building="${escapeHtml(building.key)}">${escapeHtml(t("board.economy.openResourceMap"))}</button>` : ""}
    <section class="production-method-section">
      <h3>${escapeHtml(t("board.economy.productionMethods"))}</h3>
      ${methodGroups.length ? `${productionMethodGroupStripHtml(methodGroups, selectedMethods)}${methodGroups.map((group) => productionMethodGroupPanelHtml(group, selectedMethods.get(group.key)?.key || "")).join("")}` : `<p>${escapeHtml(t("board.economy.noProductionMethods"))}</p>`}
    </section>
    ${productionCombinationSummaryHtml(selectedMethods, building)}
  </article>`;
  bindBuildingDetailEvents(building, methodGroups);
}

function economyDetailHead(item, category, kind) {
  return `<header class="economy-detail-head">
    <img src="${economyAsset(category, item.key)}" alt="">
    <div><h2>${escapeHtml(economyDisplayName(item))}${victorianCenturyBadge(item)}</h2><p>${escapeHtml(item.key)}</p></div>
    <button type="button" data-economy-back="${kind}" aria-label="${escapeHtml(t("board.economy.closeDetail"))}">×</button>
  </header>`;
}

function economyVictorianCenturyChangeHtml(item) {
  if (!standaloneSiteConfig) return "";
  if (item?.vc_change_kind !== "adjusted" || !item.vc_change_fields?.length) return "";
  const fields = item.vc_change_fields.map((field) => economyVictorianCenturyChangeFieldName(field)).join(t("board.economy.listSeparator"));
  return `<p class="economy-vc-change"><strong>${escapeHtml(t("board.economy.vcChangeFieldsLabel"))}</strong>${escapeHtml(fields)}</p>`;
}

function economyVictorianCenturyChangeFieldName(field) {
  return translateMessage(`board.economy.vcChangeField.${field}`, field);
}

function productionMethodGroupStripHtml(groups, selected) {
  return `<div class="production-method-group-strip">${groups.map((group) => {
    const method = selected.get(group.key);
    return method ? `<button class="production-method-current" type="button" data-production-method-picker="${escapeHtml(group.key)}" data-production-method-key="${escapeHtml(method.key)}" aria-expanded="${String(state.openProductionMethodGroup === group.key)}" aria-label="${escapeHtml(economyDisplayName(group))}" title="${escapeHtml(economyDisplayName(group))}">${productionMethodIconHtml(method)}</button>` : "";
  }).join("")}</div>`;
}

function productionMethodGroupPanelHtml(group, selectedKey) {
  const methods = group.production_method_keys.map((key) => productionMethodByKey.get(key)).filter(Boolean);
  const open = state.openProductionMethodGroup === group.key;
  return `<section class="production-method-group-panel" data-production-method-panel="${escapeHtml(group.key)}"${open ? "" : " hidden"}>
    <h4>${escapeHtml(economyDisplayName(group))}${victorianCenturyBadge(group)}</h4>
    ${economyVictorianCenturyChangeHtml(group)}
    ${methods.map((method) => productionMethodRowHtml(group, method, method.key === selectedKey)).join("")}
  </section>`;
}

function productionMethodIconHtml(method) {
  return method.icon
    ? `<img src="${economyAsset("production-methods", method.key)}" alt="" aria-hidden="true">`
    : "<span class=\"production-method-no-icon\" aria-hidden=\"true\"></span>";
}

function selectedProductionMethodsForGroups(groups) {
  const selected = new Map();
  for (const group of groups) {
    const methods = group.production_method_keys.map((key) => productionMethodByKey.get(key)).filter(Boolean);
    const key = state.selectedProductionMethods.get(group.key);
    selected.set(group.key, methods.find((method) => method.key === key) || methods[0] || null);
  }
  return selected;
}

function productionMethodRowHtml(group, method, selected) {
  const effects = method.effects || [];
  const inputs = effects.filter((effect) => effect.scaling === "workforce_scaled" && /^goods_input_[a-z0-9_]+_add$/.test(effect.key));
  const outputs = effects.filter((effect) => effect.scaling === "workforce_scaled" && /^goods_output_[a-z0-9_]+_add$/.test(effect.key));
  const workforce = effects.filter((effect) => effect.scaling === "level_scaled" && /^building_employment_.+_add$/.test(effect.key));
  const classified = new Set([...inputs, ...outputs, ...workforce]);
  const extras = effects.filter((effect) => !classified.has(effect));
  return `<article class="production-method-row${selected ? " is-selected" : ""}">
    <button class="production-method-row-select" type="button" data-production-method-key="${escapeHtml(method.key)}" data-production-method-group="${escapeHtml(group.key)}" aria-pressed="${String(selected)}" title="${escapeHtml(economyDisplayName(method))}">
      ${productionMethodIconHtml(method)}<strong>${escapeHtml(economyDisplayName(method))}</strong>${victorianCenturyBadge(method)}
    </button>
    ${productionMethodGoodsHtml(inputs, outputs)}
    ${productionMethodWorkforceHtml(workforce)}
    ${productionMethodExtraHtml(method, extras)}
    ${economyVictorianCenturyChangeHtml(method)}
  </article>`;
}

function productionMethodGoodsHtml(inputs, outputs) {
  if (!inputs.length && !outputs.length) return '<div class="production-method-goods-row"></div>';
  const inputItems = productionMethodGoodsSideHtml(inputs, "input");
  const outputItems = productionMethodGoodsSideHtml(outputs, "output");
  return `<div class="production-method-goods-row">
    ${inputItems ? `<span class="production-method-goods-side production-method-goods-inputs">${inputItems}</span>` : ""}
    ${inputItems && outputItems ? '<span class="production-method-goods-arrow" aria-hidden="true">→</span>' : ""}
    ${outputItems ? `<span class="production-method-goods-side production-method-goods-outputs">${outputItems}</span>` : ""}
  </div>`;
}

function productionMethodGoodsSideHtml(effects, direction) {
  return effects
    .map((effect, index) => ({ effect, index }))
    .sort((left, right) => productionMethodGoodOrder(left.effect, direction) - productionMethodGoodOrder(right.effect, direction) || left.index - right.index)
    .map(({ effect }) => productionMethodGoodTokenHtml(effect, direction))
    .join("");
}

function productionMethodGoodOrder(effect, direction) {
  const negative = Number(effect.value || 0) < 0;
  return direction === "input" ? Number(negative) : Number(!negative);
}

function productionMethodGoodTokenHtml(effect, direction) {
  const goodKey = effect.key.match(/^goods_(?:input|output)_([a-z0-9_]+)_add$/)?.[1] || "";
  const good = goodByKey.get(goodKey);
  const name = economyDisplayName(good) || goodKey;
  const rawValue = Number(effect.value || 0);
  const netValue = (direction === "input" ? -1 : 1) * rawValue;
  const sign = rawValue < 0 ? "−" : direction === "output" ? "+" : "";
  const change = netValue < 0 ? "negative" : "positive";
  const value = `${sign}${formatProductionNumber(Math.abs(rawValue))}`;
  const label = t(`board.economy.productionGood${direction === "input" ? "Input" : "Output"}Aria`, { value, name });
  const inner = `<b>${sign}</b><img src="${economyAsset("goods", goodKey)}" alt="" aria-hidden="true"><span>${escapeHtml(formatProductionNumber(Math.abs(rawValue)))}</span>`;
  if (goodKey && economyBoardAvailable("goods")) {
    const href = typeof buildAppUrl === "function" ? buildAppUrl(`/goods/${encodeURIComponent(goodKey)}`) : `#/goods/${encodeURIComponent(goodKey)}`;
    return `<a class="production-method-good production-method-good--${direction} production-method-good--${change}" href="${escapeHtml(href)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${inner}</a>`;
  }
  return `<span class="production-method-good production-method-good--${direction} production-method-good--${change}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${inner}</span>`;
}

function productionMethodWorkforceHtml(effects) {
  const items = effects.map((effect) => {
    const key = effect.key.match(/^building_employment_(.+)_add$/)?.[1] || "";
    const name = productionPopulationName(effect);
    const value = Number(effect.value || 0);
    const text = `${value < 0 ? "−" : ""}${formatProductionNumber(Math.abs(value))}`;
    return `<span class="production-method-workforce" aria-label="${escapeHtml(`${text} ${name}`)}" title="${escapeHtml(`${text} ${name}`)}"><img src="${economyAsset("pops", key)}" alt="" aria-hidden="true"><span>${escapeHtml(text)}</span></span>`;
  }).join("");
  return `<div class="production-method-workforce-row">${items}</div>`;
}

function productionMethodExtraHtml(method, effects) {
  const technologies = productionMethodTechnologyHtml(method.unlocking_technologies || []);
  const conditions = method.availability_conditions || [];
  const requiredLaws = productionMethodConditionText(conditions, "required_law");
  const disallowedLaws = productionMethodConditionText(conditions, "disallowed_law");
  const otherConditions = conditions
    .filter((condition) => !["technology", "required_law", "disallowed_law"].includes(condition.kind))
    .map((condition) => entityText(condition, "summary", condition.raw || ""))
    .filter(Boolean)
    .join(t("ui.semicolon"));
  const unscaled = effects.filter((effect) => effect.scaling === "unscaled");
  const workforceScaled = effects.filter((effect) => effect.scaling === "workforce_scaled");
  const levelScaled = effects.filter((effect) => effect.scaling === "level_scaled");
  const items = [
    technologies ? productionMethodExtraItemHtml(t("board.economy.prerequisiteTechnologiesLabel"), technologies) : "",
    requiredLaws ? productionMethodExtraItemHtml(t("board.economy.requiredLawsLabel"), escapeHtml(requiredLaws)) : "",
    disallowedLaws ? productionMethodExtraItemHtml(t("board.economy.disallowedLawsLabel"), escapeHtml(disallowedLaws)) : "",
    otherConditions ? productionMethodExtraItemHtml(t("board.economy.availabilityLabel"), escapeHtml(otherConditions)) : "",
    unscaled.length ? productionMethodExtraItemHtml(t("board.economy.unscaledModifiersLabel"), productionEffectListHtml(unscaled, false)) : "",
    workforceScaled.length ? productionMethodExtraItemHtml(t("board.economy.workforceScaledModifiersLabel"), productionEffectListHtml(workforceScaled, false)) : "",
    levelScaled.length ? productionMethodExtraItemHtml(t("board.economy.levelScaledModifiersLabel"), productionEffectListHtml(levelScaled, false)) : "",
  ].join("");
  return items ? `<div class="production-method-extra-row">${items}</div>` : "";
}

function productionMethodConditionText(conditions, kind) {
  return conditions
    .filter((condition) => condition.kind === kind)
    .map((condition) => entityText(condition, "summary", condition.raw || ""))
    .filter(Boolean)
    .join(t("ui.semicolon"));
}

function productionMethodTechnologyHtml(references) {
  return technologyPills(references, "tag-technology production-method-technology");
}

function productionMethodExtraItemHtml(label, value) {
  return `<span class="production-method-extra-item"><strong>${escapeHtml(label)}</strong>${value}</span>`;
}

function productionCombinationSummaryHtml(selected, building = null) {
  const methods = [...selected.values()].filter(Boolean);
  const { totals, conditional } = combinedProductionEffects(methods);
  const effects = [...totals.values()];
  const employees = effects.filter((effect) => effect.scaling === "level_scaled" && /^building_employment_.+_add$/.test(effect.key));
  const inputs = effects.filter((effect) => effect.scaling === "workforce_scaled" && /^goods_input_[a-z0-9_]+_add$/.test(effect.key));
  const outputs = effects.filter((effect) => effect.scaling === "workforce_scaled" && /^goods_output_[a-z0-9_]+_add$/.test(effect.key));
  const classified = new Set([...employees, ...inputs, ...outputs]);
  const modifiers = effects.filter((effect) => !classified.has(effect));
  if (conditional.length) modifiers.push(...conditional);
  const canOpenCalc = Boolean(building && typeof setOutputCalculatorView === "function" && !window.ECONOMY_CALC?.isExcludedPlannerBuilding?.(building));
  const calcBtn = canOpenCalc
    ? `<button type="button" class="economy-output-calc-link" data-open-output-calc>${escapeHtml(t("board.economy.openOutputCalc", "在产值计算器中细算"))}</button>`
    : "";
  const rows = [
    [t("board.economy.workforceLabel"), levelOneEmploymentText(employees), ""],
    [t("board.economy.inputGoodsLabel"), levelOneGoodsText(inputs, "goods_input_"), ""],
    [t("board.economy.outputGoodsLabel"), levelOneGoodsText(outputs, "goods_output_"), ""],
    [t("board.economy.standardOutputLabel"), annualProfitPerWorker(employees, inputs, outputs), "data-production-standard-output"],
    [t("board.economy.modifiersLabel"), productionEffectListHtml(modifiers), ""],
  ];
  return `<section class="production-combination-summary" data-production-summary><h3>${escapeHtml(t("board.economy.currentCombination"))}${calcBtn}</h3><dl>${rows.map(([label, value, attribute]) => `
    <div><dt>${label}</dt><dd${attribute ? ` ${attribute}` : ""}>${attribute || !String(value).startsWith("<") ? escapeHtml(value) : value}</dd></div>
  `).join("")}</dl></section>`;
}

function levelOneEmploymentText(effects) {
  const rows = effects
    .map((effect) => ({
      key: effect.key.match(/^building_employment_(.+)_add$/)?.[1] || "",
      name: productionPopulationName(effect),
      value: Number(effect.value || 0),
    }))
    .filter((row) => row.value > 0);
  return levelOneIconTokensHtml(rows, "pops");
}

function productionPopulationName(effect) {
  const key = effect.key.match(/^building_employment_(.+)_add$/)?.[1] || "";
  const fallback = entityText(effect, "name", key).replace(/\/级$/, "").replace(/ Per Level$/i, "");
  return translateMessage(`enum.popType.${key}`, fallback);
}

function levelOneGoodsText(effects, prefix) {
  const rows = effects
    .map((effect) => {
      const goodKey = effect.key.match(new RegExp(`^${prefix}([a-z0-9_]+)_add$`))?.[1] || "";
      return { key: goodKey, name: economyDisplayName(goodByKey.get(goodKey)) || goodKey, value: Number(effect.value || 0) };
    })
    .filter((row) => row.value > 0);
  return levelOneIconTokensHtml(rows, "goods");
}

function levelOneIconTokensHtml(rows, category) {
  if (!rows.length) return t("ui.none");
  return rows.map((row) => {
    const value = formatProductionNumber(row.value);
    const label = t("board.economy.quantityName", { value, name: row.name });
    if (!row.key) return `<span class="production-summary-token production-summary-token--fallback" aria-label="${escapeHtml(label)}">${escapeHtml(label)}</span>`;
    const inner = `<span>${escapeHtml(value)}</span><img src="${economyAsset(category, row.key)}" alt="" aria-hidden="true" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span class="production-summary-token-fallback" hidden>${escapeHtml(row.name)}</span>`;
    if (category === "goods" && economyBoardAvailable("goods")) {
      const href = typeof buildAppUrl === "function" ? buildAppUrl(`/goods/${encodeURIComponent(row.key)}`) : `#/goods/${encodeURIComponent(row.key)}`;
      return `<a class="production-summary-token" href="${escapeHtml(href)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(row.name)}">${inner}</a>`;
    }
    return `<span class="production-summary-token" aria-label="${escapeHtml(label)}" title="${escapeHtml(row.name)}">${inner}</span>`;
  }).join(t("board.economy.listSeparator"));
}

function annualProfitPerWorker(employees, inputs, outputs) {
  const workforce = employees.reduce((total, effect) => total + Number(effect.value || 0), 0);
  if (workforce <= 0) return t("board.economy.unavailableNoWorkforce");
  const inputValue = goodsBaseValue(inputs, "goods_input_");
  const outputValue = goodsBaseValue(outputs, "goods_output_");
  if (inputValue === null || outputValue === null) return t("board.economy.unavailableMissingPrice");
  return t("board.economy.annualPerWorker", { value: formatProductionNumber(((outputValue - inputValue) / workforce) * 52, 2) });
}

function goodsBaseValue(effects, prefix) {
  let total = 0;
  for (const effect of effects) {
    const goodKey = effect.key.match(new RegExp(`^${prefix}([a-z0-9_]+)_add$`))?.[1] || "";
    const price = Number(goodByKey.get(goodKey)?.price);
    if (!Number.isFinite(price)) return null;
    total += Number(effect.value || 0) * price;
  }
  return total;
}

function formatProductionNumber(value, maximumFractionDigits = 2) {
  return new Intl.NumberFormat(localeRuntime.current === "zh-Hans" ? "zh-CN" : localeRuntime.current, { maximumFractionDigits, useGrouping: false }).format(Math.round(Number(value || 0) * 100) / 100);
}

function combinedProductionEffects(methods) {
  const totals = new Map();
  const conditional = [];
  for (const effect of methods.flatMap((method) => method.effects || [])) {
    if (effect.condition) {
      conditional.push(effect);
      continue;
    }
    const key = [effect.scope, effect.scaling, effect.key].join("|");
    const prior = totals.get(key) || { ...effect, value: 0, combined: true };
    prior.value += Number(effect.value || 0);
    totals.set(key, prior);
  }
  return { totals, conditional };
}

function productionEffectListHtml(effects, showScaling = true) {
  if (!effects.length) return t("ui.none");
  return `<ul>${effects.map((effect) => `<li>${escapeHtml(productionEffectText(effect, showScaling))}</li>`).join("")}</ul>`;
}

function productionScalingText(scaling) {
  return t(`board.economy.scaling.${scaling || "fixed"}`);
}

function productionEffectText(effect, showScaling = true) {
  const includeScaling = Boolean(showScaling && effect.scaling && effect.scaling !== "workforce_scaled");
  const scale = includeScaling ? productionScalingText(effect.scaling) : "";
  const conditionText = effect.condition ? entityText(effect.condition, "summary", effect.condition.raw || "") : "";
  const condition = conditionText ? t("board.economy.effectCondition", { condition: conditionText }) : "";
  const value = effect.combined ? combinedProductionValue(effect) : entityText(effect, "value", `${effect.value > 0 ? "+" : ""}${effect.value}`);
  return t(includeScaling ? "board.economy.effectText" : "board.economy.effectTextWithoutScaling", { scope: translateMessage(`board.economy.scope.${effect.scope}`, effect.scope), name: entityText(effect, "name", effect.key), value, scale, condition });
}

function combinedProductionValue(effect) {
  if (String(entityText(effect, "value", "")).includes("%")) {
    const percent = Math.round(Number(effect.value || 0) * 10000) / 100;
    return `${percent > 0 ? "+" : ""}${percent}%`;
  }
  return `${effect.value > 0 ? "+" : ""}${effect.value}`;
}

function bindBuildingDetailEvents(building, groups) {
  els.detail.querySelectorAll("[data-production-method-picker]").forEach((button) => {
    button.addEventListener("click", () => {
      const groupKey = button.dataset.productionMethodPicker;
      state.openProductionMethodGroup = state.openProductionMethodGroup === groupKey ? "" : groupKey;
      renderBuildingDetail(building);
    });
  });
  els.detail.querySelectorAll("[data-production-method-key]").forEach((button) => {
    if (button.dataset.productionMethodPicker) return;
    button.addEventListener("click", () => {
      state.selectedProductionMethods.set(button.dataset.productionMethodGroup, button.dataset.productionMethodKey);
      renderBuildingDetail(building);
    });
  });
  els.detail.querySelector("[data-resource-map-building]")?.addEventListener("click", async () => {
    await openResourceMap(building.key);
  });
  els.detail.querySelector("[data-open-output-calc]")?.addEventListener("click", async () => {
    if (typeof setOutputCalculatorView !== "function") return;
    const selected = selectedProductionMethodsForGroups(groups);
    const methodKeys = groups.map((g) => selected.get(g.key)?.key || "").filter(Boolean);
    await setOutputCalculatorView({ buildingKey: building.key, methodKeys });
  });
  bindEconomyDetailBack("building");
}

async function openResourceMap(buildingKey) {
  if (!resourceFilterByKey.has(buildingKey)) addEconomyResourceFilter(buildingKey);
  state.resourceFilters = new Set([buildingKey]);
  state.regionMapView = "default";
  replaceHash(`/region/resource/${encodeURIComponent(buildingKey)}`);
  await applyHash();
  render();
}

function addEconomyResourceFilter(buildingKey) {
  const building = buildingRecordByKey.get(buildingKey);
  if (!building?.resource_map_available || resourceFilterByKey.has(buildingKey)) return;
  const agriculture = building.resource_map_kind === "arable";
  const group = resourceFilterGroups.find((item) => item.key === (agriculture ? "agriculture" : "resources"));
  if (!group) return;
  group.filters.push({
    key: buildingKey,
    label: economyDisplayName(building),
    ...(agriculture ? { arableResources: [buildingKey] } : { resources: [buildingKey] }),
  });
  resourceFilterByKey.set(buildingKey, group.filters[group.filters.length - 1]);
}

function syncEconomyResourceFilters() {
  for (const building of buildings) {
    if (building?.resource_map_available) addEconomyResourceFilter(building.key);
  }
}

function renderGoodsDetail(good) {
  if (!good) {
    els.detail.innerHTML = "";
    return;
  }
  const variants = (good.prestige_good_keys || []).map((key) => prestigeGoodByKey.get(key)).filter((item) => item && !prestigeGoodIsHidden(item));
  els.detail.innerHTML = `<article class="economy-detail">
    ${economyDetailHead(good, "goods", "goods")}
    ${economyVictorianCenturyChangeHtml(good)}
    ${entityText(good, "description", "") ? `<p>${escapeHtml(entityText(good, "description", ""))}</p>` : ""}
    ${goodDefinitionHtml(good)}
    ${goodBuildingRelationsHtml(t("board.economy.producingBuildings"), good.producing_buildings, "producer")}
    ${goodBuildingRelationsHtml(t("board.economy.consumingBuildings"), good.consuming_buildings, "consumer")}
    ${goodPopNeedsHtml(good.pop_needs)}
    ${goodPopulationRelationsHtml(good)}
    ${goodPrestigeVariantsHtml(variants)}
    <details class="goods-source-details"><summary>${escapeHtml(t("board.economy.sourceData"))}</summary><dl class="goods-facts"><div><dt>${escapeHtml(t("board.economy.internalKey"))}</dt><dd>${escapeHtml(good.key)}</dd></div><div><dt>${escapeHtml(t("board.economy.sourceFile"))}</dt><dd>${escapeHtml(good.source_file || t("ui.none"))}</dd></div></dl></details>
  </article>`;
  els.detail.querySelectorAll("[data-good-building]").forEach((button) => {
    button.addEventListener("click", () => openEconomyDetail("building", button.dataset.goodBuilding));
  });
  els.detail.querySelectorAll("[data-good-culture]").forEach((button) => {
    button.addEventListener("click", async () => {
      replaceHash(`/culture/${encodeURIComponent(button.dataset.goodCulture)}`);
      await applyHash();
      render();
    });
  });
  els.detail.querySelectorAll("[data-prestige-company]").forEach((button) => {
    button.addEventListener("click", async () => {
      replaceHash(`/company/${encodeURIComponent(button.dataset.prestigeCompany)}`);
      await applyHash();
      render();
    });
  });
  els.detail.querySelectorAll("[data-open-prestige-good]").forEach((button) => {
    button.addEventListener("click", async () => {
      const target = `/goods/prestige/${encodeURIComponent(button.dataset.openPrestigeGood)}`;
      if (typeof pushHash === "function") pushHash(target);
      else replaceHash(target);
      await applyHash();
      render();
    });
  });
  if (state.selectedPrestigeGood) {
    const targetCard = els.detail.querySelector(`[data-prestige-good="${CSS.escape(state.selectedPrestigeGood)}"]`);
    if (targetCard) requestAnimationFrame(() => targetCard.scrollIntoView({ block: "center" }));
  }
  bindEconomyDetailBack("goods");
}

function goodDefinitionHtml(good) {
  const rows = [
    [t("board.economy.standardPrice"), `£${formatProductionNumber(good.price)}`, "data-good-standard-price"],
    [t("board.economy.goodsCategory"), goodCategoryName(good.category), ""],
    [t("board.economy.tradeable"), yesNo(good.tradeable), ""],
    [t("board.economy.localGood"), yesNo(good.is_local), ""],
    [t("board.economy.fixedPrice"), yesNo(good.fixed_price), ""],
    [t("board.economy.prestigeFactor"), formatProductionNumber(good.prestige_factor), ""],
    [t("board.economy.tradedQuantity"), formatProductionNumber(good.traded_quantity), ""],
    [t("board.economy.convoyCostMultiplier"), formatProductionNumber(good.convoy_cost_multiplier), ""],
    [t("board.economy.obsessionChance"), formatProductionNumber(good.obsession_chance), ""],
    [t("board.economy.consumptionTaxAuthorityCost"), Number.isFinite(good.consumption_tax_cost) ? t("board.economy.authorityAmount", { value: formatProductionNumber(good.consumption_tax_cost) }) : t("board.economy.noConsumptionTax"), ""],
    [t("board.economy.popConsumptionInfrastructure"), yesNo(good.pop_consumption_can_add_infrastructure), ""],
  ];
  return `<section class="goods-facts-section"><h3>${escapeHtml(t("board.economy.basicProperties"))}</h3><dl class="goods-facts">${rows.map(([label, value, attribute]) => `<div><dt>${escapeHtml(label)}</dt><dd${attribute ? ` ${attribute}` : ""}>${escapeHtml(value)}</dd></div>`).join("")}</dl></section>`;
}

function yesNo(value) {
  return t(value ? "ui.yes" : "ui.no");
}

function goodBuildingRelationsHtml(title, buildings, relation) {
  return `<section><h3>${title}</h3>${(buildings || []).length ? `<div class="economy-related-grid">${buildings.map((building) => `
    <button type="button" data-good-building="${escapeHtml(building.key)}" data-good-building-relation="${relation}"><img src="${economyAsset("buildings", building.key)}" alt=""><span>${escapeHtml(economyDisplayName(building))}</span></button>
  `).join("")}</div>` : `<p class="goods-empty">${escapeHtml(t("ui.none"))}</p>`}</section>`;
}

function goodPopNeedsHtml(needs) {
  return `<section><h3>${escapeHtml(t("board.economy.popNeeds"))}</h3>${(needs || []).length ? `<div class="goods-needs">${needs.map((need) => `
    <article data-good-need="${escapeHtml(need.key)}">
      <h4>${escapeHtml(economyDisplayName(need))}${need.is_default ? ` <small>${escapeHtml(t("board.economy.defaultGood"))}</small>` : ""}</h4>
      <dl>${[
        [t("board.economy.weight"), optionalGoodsNumber(need.weight)],
        [t("board.economy.minSupplyShare"), optionalGoodsShare(need.min_supply_share)],
        [t("board.economy.maxSupplyShare"), optionalGoodsShare(need.max_supply_share)],
        [t("board.economy.wealthLevels"), wealthLevelRanges(need.wealth_levels)],
        [t("board.economy.obsessionDemandMinimum"), optionalGoodsNumber(need.obsession_demand_min)],
        [t("board.economy.obsessionDemandMultiplier"), optionalGoodsNumber(need.obsession_demand_mult)],
        [t("board.economy.prestigeDemandIncrease"), optionalGoodsShare(need.prestige_goods_demand_increase)],
      ].map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
    </article>
  `).join("")}</div>` : `<p class="goods-empty">${escapeHtml(t("ui.none"))}</p>`}</section>`;
}

function optionalGoodsNumber(value) {
  return Number.isFinite(value) ? formatProductionNumber(value) : t("board.economy.notSetSeparately");
}

function optionalGoodsShare(value) {
  return Number.isFinite(value) ? `${formatProductionNumber(value * 100)}%` : t("board.economy.notSetSeparately");
}

function wealthLevelRanges(levels) {
  const values = [...new Set((levels || []).map(Number).filter(Number.isFinite))].sort((left, right) => left - right);
  if (!values.length) return t("ui.none");
  const ranges = [];
  let start = values[0];
  let end = start;
  for (const value of values.slice(1)) {
    if (value === end + 1) {
      end = value;
      continue;
    }
    ranges.push(start === end ? `${start}` : `${start}–${end}`);
    start = value;
    end = value;
  }
  ranges.push(start === end ? `${start}` : `${start}–${end}`);
  return ranges.join(t("board.economy.listSeparator"));
}

function goodPopulationRelationsHtml(good) {
  const cultures = (title, rows, relation, attributes = "") => `<section${attributes}><h3>${escapeHtml(title)}</h3>${rows.length ? `<div class="goods-relation-tags">${rows.map((item) => `<button type="button" class="pill concept-pill" data-concept-kind="culture" data-concept-key="${escapeHtml(item.key)}" data-concept-label="${escapeHtml(economyDisplayName(item))}" data-good-culture="${escapeHtml(item.key)}" data-good-culture-relation="${relation}">${conceptPillIconHtml("culture", item.key)}<span class="pill-label">${escapeHtml(economyDisplayName(item))}</span></button>`).join("")}</div>` : `<p class="goods-empty">${escapeHtml(t("ui.none"))}</p>`}</section>`;
  const religions = good.taboo_religions || [];
  return `<div class="goods-population-relations">
    ${cultures(t("board.economy.obsessedCultures"), good.obsessed_cultures || [], "obsession")}
    ${cultures(t("board.economy.startingObsessedCultures"), good.starting_obsessed_cultures || [], "starting-obsession", " data-good-starting-obsessions")}
    ${cultures(t("board.economy.tabooCultures"), good.taboo_cultures || [], "taboo")}
    <section><h3>${escapeHtml(t("board.economy.tabooReligions"))}</h3>${religions.length ? `<div class="goods-relation-tags">${religions.map((item) => `<span data-good-taboo-religion="${escapeHtml(item.key)}">${conceptPill({ label: economyDisplayName(item), className: "tag-religion", kind: "religion", key: item.key })}</span>`).join("")}</div>` : `<p class="goods-empty">${escapeHtml(t("ui.none"))}</p>`}</section>
  </div>`;
}

function goodPrestigeVariantsHtml(variants) {
  return `<section><h3>${escapeHtml(t("board.economy.prestigeGoods"))}</h3>${variants.length ? `<div class="goods-prestige-list">${variants.map((variant) => `
    <article class="goods-prestige-card" data-prestige-good="${escapeHtml(variant.key)}">
      <header>
        <img src="${economyAsset("prestige-goods", variant.key)}" alt="">
        <div><h4>${escapeHtml(economyDisplayName(variant))}${victorianCenturyBadge(variant)}</h4><p>${escapeHtml(variant.key)}</p></div>
        <button type="button" class="goods-prestige-open" data-open-prestige-good="${escapeHtml(variant.key)}">${escapeHtml(t("board.prestige.openDetail", "名贵详情 →"))}</button>
      </header>
      ${economyVictorianCenturyChangeHtml(variant)}
      <h5>${escapeHtml(t("board.economy.producingCompanies"))}</h5>
      ${(variant.companies || []).length ? `<div class="goods-company-list">${variant.companies.map((company) => `<button type="button" class="pill concept-pill company-link-pill" data-concept-kind="company" data-concept-key="${escapeHtml(company.key)}" data-concept-label="${escapeHtml(economyDisplayName(company))}" data-prestige-company="${escapeHtml(company.key)}">${companyIconHtml(company)}<span class="pill-label">${escapeHtml(economyDisplayName(company))}</span></button>`).join("")}</div>` : `<p class="goods-empty">${escapeHtml(t("ui.none"))}</p>`}
    </article>
  `).join("")}</div>` : `<p class="goods-empty">${escapeHtml(t("ui.none"))}</p>`}</section>`;
}

function bindEconomyDetailBack(kind) {
  els.detail.querySelector("[data-economy-back]")?.addEventListener("click", async () => {
    replaceHash(`/${kind}`);
    await applyHash();
    render();
  });
}

function referenceNames(references) {
  return (references || []).map((reference) => economyDisplayName(reference)).filter(Boolean).map(escapeHtml).join(t("board.economy.listSeparator")) || escapeHtml(t("ui.none"));
}

function goodCategoryName(key) {
  return translateMessage(`enum.goodCategory.${key}`, key || t("board.economy.group.other"));
}

function prestigeGoodIsGeneric(item) {
  return String(item?.key || "").startsWith("prestige_good_generic_");
}

function prestigeGoodBaseGood(item) {
  return item?.base_good_key ? (goodByKey.get(item.base_good_key) || null) : null;
}

function prestigeGoodCategoryKey(item) {
  return prestigeGoodBaseGood(item)?.category || "other";
}

function prestigeGoodProfile(item) {
  const baseKey = item?.base_good_key || "";
  return baseKey && typeof PRESTIGE_GOOD_PROFILES !== "undefined" ? (PRESTIGE_GOOD_PROFILES[baseKey] || null) : null;
}

/** 隐藏已移除或弃用基础商品（如铁甲舰与阿姆斯特朗船）的名贵变体。 */
function prestigeGoodIsHidden(item) {
  if (!item) return true;
  if (item.base_good_key === "ironclads" || item.key === "prestige_good_armstrong_ships") return true;
  const profile = prestigeGoodProfile(item);
  return Boolean(profile?.deprecated);
}

function visiblePrestigeGoods() {
  return (prestigeGoods || []).filter((item) => !prestigeGoodIsHidden(item));
}

function prestigeGoodIconSrc(item) {
  if (item?.icon?.site_path) return item.icon.site_path;
  if (typeof prestigeGoodIconPath === "function") {
    const mapped = prestigeGoodIconPath(item?.key || "");
    if (mapped) return mapped;
  }
  return economyAsset("prestige-goods", item?.key || "");
}

function prestigeGoodMatchesQuery(item, query) {
  const needle = String(query || "").trim().toLocaleLowerCase();
  if (!needle) return true;
  const base = prestigeGoodBaseGood(item);
  const companyTokens = (item?.companies || []).flatMap((company) => {
    const resolved = (typeof byCompany !== "undefined" ? byCompany.get(company?.key) : null) || company;
    return [economyDisplayName(resolved), company?.key];
  });
  return [
    economyDisplayName(item),
    entityText(item, "description", ""),
    item?.key,
    base ? economyDisplayName(base) : "",
    item?.base_good_key,
    goodCategoryName(prestigeGoodCategoryKey(item)),
    ...companyTokens,
  ].filter(Boolean).join("\n").toLocaleLowerCase().includes(needle);
}

function prestigeGoodMatchesFilters(item) {
  if (prestigeGoodIsHidden(item)) return false;
  if (!matchesVictorianCenturyChange(item)) return false;
  if (!prestigeGoodMatchesQuery(item, state.prestigeGoodsSearch)) return false;
  const isGeneric = prestigeGoodIsGeneric(item);
  if (state.prestigeGoodsKind === "special" && isGeneric) return false;
  if (state.prestigeGoodsKind === "generic" && !isGeneric) return false;
  if (state.prestigeGoodsCategory !== "all" && prestigeGoodCategoryKey(item) !== state.prestigeGoodsCategory) return false;
  if (state.prestigeGoodsEffect !== "all") {
    const profile = prestigeGoodProfile(item);
    if (state.prestigeGoodsEffect === "military" && !profile?.military) return false;
    if (state.prestigeGoodsEffect === "building" && !profile?.building) return false;
    if (state.prestigeGoodsEffect === "needs" && !(profile?.needs || []).length) return false;
    if (state.prestigeGoodsEffect === "trade" && !profile?.tradeAdvantage) return false;
  }
  return true;
}

function sortPrestigeGoodsList(items) {
  const mode = state.prestigeGoodsSort || "name";
  return [...items].sort((left, right) => {
    if (mode === "companies") {
      const diff = (right.companies?.length || 0) - (left.companies?.length || 0);
      if (diff !== 0) return diff;
    } else if (mode === "price") {
      const leftPrice = Number(prestigeGoodBaseGood(left)?.price || 0);
      const rightPrice = Number(prestigeGoodBaseGood(right)?.price || 0);
      if (rightPrice !== leftPrice) return rightPrice - leftPrice;
    }
    return localizedCompare(economyDisplayName(left), economyDisplayName(right))
      || String(left.key || "").localeCompare(String(right.key || ""));
  });
}

function prestigeGoodGroups(items) {
  const sorted = sortPrestigeGoodsList(items);
  const groupBy = state.prestigeGoodsGroupBy || "baseGood";
  if (groupBy === "none") {
    return sorted.length ? [{ key: "all", label: "", items: sorted }] : [];
  }
  if (groupBy === "baseGood") {
    const map = new Map();
    for (const item of sorted) {
      const baseKey = item.base_good_key || "other";
      if (!map.has(baseKey)) {
        const base = prestigeGoodBaseGood(item);
        map.set(baseKey, {
          key: baseKey,
          label: base ? economyDisplayName(base) : baseKey,
          baseGood: base,
          items: [],
        });
      }
      map.get(baseKey).items.push(item);
    }
    return [...map.values()].sort((left, right) => (
      right.items.length - left.items.length
      || localizedCompare(left.label, right.label)
    ));
  }
  const categoryOrder = ["luxury", "industrial", "staple", "military", "other"];
  const map = new Map();
  for (const item of sorted) {
    const cat = prestigeGoodCategoryKey(item);
    if (!map.has(cat)) {
      map.set(cat, { key: cat, label: goodCategoryName(cat), items: [] });
    }
    map.get(cat).items.push(item);
  }
  return [...map.values()].sort((left, right) => {
    const li = categoryOrder.indexOf(left.key);
    const ri = categoryOrder.indexOf(right.key);
    return (li === -1 ? 99 : li) - (ri === -1 ? 99 : ri) || localizedCompare(left.label, right.label);
  });
}

function prestigeNeedTagLabel(needKey, fallbackTier) {
  const name = t(`tooltip.popNeed.${needKey}`, needKey);
  const rangeText = typeof POP_NEED_WEALTH_RANGE !== "undefined" ? (POP_NEED_WEALTH_RANGE[needKey] || String(fallbackTier || "")) : String(fallbackTier || "");
  return rangeText ? `${name} ${rangeText}` : name;
}

function prestigeCardHtml(item) {
  const selected = item.key === state.selectedPrestigeGood;
  const baseKey = item.base_good_key || "";
  const fallbackIcon = baseKey ? economyAsset("goods", baseKey) : "";
  const onErrorAttr = fallbackIcon ? ` data-image-fallback="${escapeHtml(fallbackIcon)}"` : "";

  return `<button class="prestige-card" type="button" data-prestige-key="${escapeHtml(item.key)}" aria-pressed="${String(selected)}">
    <div class="prestige-card-media">
      <img class="prestige-card-icon" src="${escapeHtml(prestigeGoodIconSrc(item))}" alt="" aria-hidden="true" decoding="async"${onErrorAttr}>
    </div>
    <span class="prestige-card-name">${escapeHtml(economyDisplayName(item))}</span>
    ${economyChangeBadgeHtml(item)}
  </button>`;
}

function prestigeHasActiveFilters() {
  return Boolean(
    state.prestigeGoodsSearch
    || state.prestigeGoodsKind !== "all"
    || state.prestigeGoodsCategory !== "all"
    || state.prestigeGoodsEffect !== "all"
    || state.victorianCenturyChangeKinds.size > 0
  );
}

function prestigeGroupsHtml(groups) {
  return groups.map((group) => {
    const isBaseGoodCluster = Boolean(group.baseGood);
    const headerHtml = group.label
      ? `<h2 class="prestige-group-heading">
          ${group.baseGood ? `<img src="${escapeHtml(economyAsset("goods", group.baseGood.key))}" alt="" aria-hidden="true" decoding="async">` : ""}
          <span title="${escapeHtml(group.label)}">${escapeHtml(group.label)}</span>
          <small>${localizedNumber(group.items.length)}</small>
        </h2>`
      : "";
    const clusterAttr = isBaseGoodCluster ? ` style="--cluster-span:${group.items.length}"` : "";
    return `<section class="economy-group prestige-group${isBaseGoodCluster ? " is-base-good-cluster" : ""}" data-prestige-group="${escapeHtml(group.key)}"${clusterAttr}>
      ${headerHtml}
      <div class="prestige-grid${isBaseGoodCluster ? " is-base-good-grid" : ""}">${group.items.map(prestigeCardHtml).join("")}</div>
    </section>`;
  }).join("") || `<p class="economy-empty">${escapeHtml(t("board.prestige.empty", "当前筛选条件下没有匹配的名贵商品。"))}</p>`;
}

function refreshPrestigeGoodsGroups() {
  const visibleItems = visiblePrestigeGoods();
  const vcTotal = visibleItems.filter(matchesVictorianCenturyChange).length;
  const filtered = visibleItems.filter(prestigeGoodMatchesFilters);
  const groups = prestigeGoodGroups(filtered);
  const activeFilters = prestigeHasActiveFilters();
  const countEl = els.countryList.querySelector("[data-prestige-count]");
  if (countEl) {
    countEl.hidden = !activeFilters;
    countEl.textContent = activeFilters
      ? t("board.prestige.filteredCount", { shown: localizedNumber(filtered.length), total: localizedNumber(vcTotal) })
      : "";
  }
  const resetBtn = els.countryList.querySelector("[data-prestige-reset]");
  if (resetBtn) resetBtn.hidden = !activeFilters;
  const clearBtn = els.countryList.querySelector("[data-prestige-search-clear]");
  if (clearBtn) clearBtn.hidden = !state.prestigeGoodsSearch;
  const groupsHost = els.countryList.querySelector("[data-prestige-groups]");
  if (groupsHost) {
    groupsHost.classList.toggle("is-base-good-groups", state.prestigeGoodsGroupBy === "baseGood");
    groupsHost.innerHTML = prestigeGroupsHtml(groups);
    bindPrestigeCardClicks(groupsHost);
  }
}

function bindPrestigeCardClicks(container) {
  (container || els.countryList).querySelectorAll("[data-prestige-key]").forEach((card) => {
    card.addEventListener("click", () => {
      openEconomyDetail("goods/prestige", card.dataset.prestigeKey);
    });
  });
}

function renderPrestigeGoodsBoard() {
  const visibleItems = visiblePrestigeGoods();
  const vcScoped = visibleItems.filter(matchesVictorianCenturyChange);
  const totalCount = vcScoped.length;
  const genericCount = vcScoped.filter(prestigeGoodIsGeneric).length;
  const specialCount = totalCount - genericCount;
  const filtered = visibleItems.filter(prestigeGoodMatchesFilters);
  const groups = prestigeGoodGroups(filtered);
  const activeFilters = prestigeHasActiveFilters();

  const kindItems = [
    {
      label: t("board.prestige.kindAll", "全部"),
      count: totalCount,
      active: state.prestigeGoodsKind === "all",
      attrs: ['data-prestige-kind="all"'],
    },
    {
      label: t("board.prestige.kindSpecial", "专属"),
      count: specialCount,
      active: state.prestigeGoodsKind === "special",
      attrs: ['data-prestige-kind="special"'],
    },
    {
      label: t("board.prestige.kindGeneric", "通用"),
      count: genericCount,
      active: state.prestigeGoodsKind === "generic",
      attrs: ['data-prestige-kind="generic"'],
    },
  ];

  const categories = [
    ["all", t("board.prestige.categoryAll", "全部类别")],
    ["luxury", goodCategoryName("luxury")],
    ["industrial", goodCategoryName("industrial")],
    ["staple", goodCategoryName("staple")],
    ["military", goodCategoryName("military")],
  ];

  const effects = [
    ["all", t("board.prestige.effectAll", "全部加成")],
    ["military", t("tooltip.prestigeEffect.military", "军事")],
    ["building", t("tooltip.prestigeEffect.building", "建筑")],
    ["needs", t("board.prestige.effectNeeds", "人群消费")],
    ["trade", t("tooltip.prestigeEffect.tradeAdvantage", "贸易优势")],
  ];

  const groupOptions = [
    ["baseGood", t("board.prestige.groupByBaseGood", "按基础商品分组")],
    ["category", t("board.prestige.groupByCategory", "按商品大类分组")],
    ["none", t("board.prestige.groupByNone", "全部平铺")],
  ];

  const sortOptions = [
    ["name", t("board.prestige.sortName", "按名称排序")],
    ["companies", t("board.prestige.sortCompanies", "按关联公司数")],
    ["price", t("board.prestige.sortPrice", "按基础价格")],
  ];

  els.countryList.innerHTML = `<section class="economy-shell prestige-shell" aria-label="${escapeHtml(t("nav.prestigeGoods", "名贵商品"))}">
    ${goodsPanelSwitchHtml("prestige")}
    <header class="prestige-toolbar">
      <div class="prestige-toolbar-left">
        ${typeof renderSegmentedTrackHtml === "function"
          ? renderSegmentedTrackHtml({
              ariaLabel: t("board.prestige.kindAria", "名贵商品来源"),
              items: kindItems,
              trackClass: "prestige-kind-switch",
            })
          : ""}
      </div>
      <form class="prestige-search-form" data-prestige-search-form>
        <input class="prestige-search-input" id="prestigeSearchInput" type="search" autocomplete="off" value="${escapeHtml(state.prestigeGoodsSearch)}" placeholder="${escapeHtml(t("board.prestige.searchPlaceholder", "搜索名贵商品、基础商品或公司…"))}" aria-label="${escapeHtml(t("board.prestige.searchLabel", "搜索名贵商品"))}" data-prestige-search>
        <button type="button" class="prestige-search-clear" data-prestige-search-clear aria-label="${escapeHtml(t("board.prestige.clearSearch", "清空"))}"${state.prestigeGoodsSearch ? "" : " hidden"}>×</button>
      </form>
      <div class="prestige-toolbar-right">
        <select class="prestige-select" data-prestige-groupby aria-label="${escapeHtml(t("board.prestige.groupByAria", "分组方式"))}">
          ${groupOptions.map(([val, label]) => `<option value="${val}"${state.prestigeGoodsGroupBy === val ? " selected" : ""}>${escapeHtml(label)}</option>`).join("")}
        </select>
        <select class="prestige-select" data-prestige-sort aria-label="${escapeHtml(t("board.prestige.sortAria", "排序方式"))}">
          ${sortOptions.map(([val, label]) => `<option value="${val}"${state.prestigeGoodsSort === val ? " selected" : ""}>${escapeHtml(label)}</option>`).join("")}
        </select>
        ${economyChangeFiltersHtml(visibleItems)}
        <strong class="economy-count prestige-count" data-prestige-count${activeFilters ? "" : " hidden"}>${activeFilters ? escapeHtml(t("board.prestige.filteredCount", { shown: localizedNumber(filtered.length), total: localizedNumber(totalCount) })) : ""}</strong>
      </div>
    </header>
    <div class="prestige-filter-bar">
      <div class="prestige-filter-group" role="group" aria-label="${escapeHtml(t("board.economy.goodsCategory", "商品类别"))}">
        ${categories.map(([val, label]) => `<button type="button" class="prestige-filter-pill" data-prestige-category="${val}" aria-pressed="${String(state.prestigeGoodsCategory === val)}">${escapeHtml(label)}</button>`).join("")}
      </div>
      <div class="prestige-filter-group" role="group" aria-label="${escapeHtml(t("tooltip.section.prestigeEffects", "名贵加成"))}">
        ${effects.map(([val, label]) => `<button type="button" class="prestige-filter-pill" data-prestige-effect="${val}" aria-pressed="${String(state.prestigeGoodsEffect === val)}">${escapeHtml(label)}</button>`).join("")}
      </div>
      <button type="button" class="prestige-reset-btn" data-prestige-reset${activeFilters ? "" : " hidden"}>${escapeHtml(t("board.prestige.resetFilters", "重置筛选"))}</button>
    </div>
    <div class="economy-groups prestige-groups${state.prestigeGoodsGroupBy === "baseGood" ? " is-base-good-groups" : ""}" data-prestige-groups>
      ${prestigeGroupsHtml(groups)}
    </div>
  </section>`;

  els.resultCount.textContent = "";
  els.activeHint.textContent = "";
  bindGoodsPanelSwitch();
  bindPrestigeGoodsBoardEvents();
  renderPrestigeGoodDetail(prestigeGoodByKey.get(state.selectedPrestigeGood) || null);
}

function bindPrestigeGoodsBoardEvents() {
  const root = els.countryList;
  const searchInput = root.querySelector("[data-prestige-search]");
  const clearBtn = root.querySelector("[data-prestige-search-clear]");

  const applySearch = () => {
    const query = searchInput?.value || "";
    if (state.prestigeGoodsSearch === query) return;
    state.prestigeGoodsSearch = query;
    refreshPrestigeGoodsGroups();
  };
  root.querySelector("[data-prestige-search-form]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    applySearch();
  });
  bindSearchInput(searchInput, applySearch);

  clearBtn?.addEventListener("click", () => {
    state.prestigeGoodsSearch = "";
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
    refreshPrestigeGoodsGroups();
  });

  root.querySelectorAll("[data-prestige-kind]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.prestigeKind || "all";
      if (state.prestigeGoodsKind === next) return;
      state.prestigeGoodsKind = next;
      root.querySelectorAll("[data-prestige-kind]").forEach((btn) => {
        const active = btn.dataset.prestigeKind === next;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      refreshPrestigeGoodsGroups();
    });
  });

  root.querySelectorAll("[data-prestige-category]").forEach((button) => {
    button.addEventListener("click", () => {
      const val = button.dataset.prestigeCategory || "all";
      state.prestigeGoodsCategory = state.prestigeGoodsCategory === val && val !== "all" ? "all" : val;
      root.querySelectorAll("[data-prestige-category]").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(btn.dataset.prestigeCategory === state.prestigeGoodsCategory));
      });
      refreshPrestigeGoodsGroups();
    });
  });

  root.querySelectorAll("[data-prestige-effect]").forEach((button) => {
    button.addEventListener("click", () => {
      const val = button.dataset.prestigeEffect || "all";
      state.prestigeGoodsEffect = state.prestigeGoodsEffect === val && val !== "all" ? "all" : val;
      root.querySelectorAll("[data-prestige-effect]").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(btn.dataset.prestigeEffect === state.prestigeGoodsEffect));
      });
      refreshPrestigeGoodsGroups();
    });
  });

  root.querySelector("[data-prestige-groupby]")?.addEventListener("change", (event) => {
    state.prestigeGoodsGroupBy = event.target.value || "baseGood";
    refreshPrestigeGoodsGroups();
  });

  root.querySelector("[data-prestige-sort]")?.addEventListener("change", (event) => {
    state.prestigeGoodsSort = event.target.value || "name";
    refreshPrestigeGoodsGroups();
  });

  root.querySelectorAll("[data-economy-vc-change]").forEach((button) => {
    button.addEventListener("click", () => {
      toggleVictorianCenturyChangeKind(button.dataset.economyVcChange);
      renderPrestigeGoodsBoard();
    });
  });

  root.querySelector("[data-prestige-reset]")?.addEventListener("click", () => {
    state.prestigeGoodsSearch = "";
    state.prestigeGoodsKind = "all";
    state.prestigeGoodsCategory = "all";
    state.prestigeGoodsEffect = "all";
    state.victorianCenturyChangeKinds.clear();
    renderPrestigeGoodsBoard();
  });

  bindPrestigeCardClicks(root);
}

/** 判断修正或物料条目的消耗是否指向目标基础商品（排除百分比乘数 _mult）。 */
function prestigeModifierConsumesGood(mod, goodKey) {
  if (!mod || !goodKey) return false;
  const scale = mod.good_scale || (String(mod.key || "").endsWith("_mult") ? "mult" : "add");
  if (scale === "mult") return false;
  return mod.good_key === goodKey || mod.key === `goods_input_${goodKey}_add`;
}

/** 提取消耗指定军事基础商品的陆军单位、海军舰种（持续军需）及动员选项。 */
function prestigeMilitaryRelations(baseGoodKey) {
  if (!baseGoodKey) return { combatUnits: [], shipTypes: [], mobilizationOptions: [] };
  const rawUnits = typeof combatUnitTypes !== "undefined" ? combatUnitTypes : [];
  const rawShips = typeof shipTypes !== "undefined" ? shipTypes : [];
  const rawMobOptions = typeof mobilizationOptions !== "undefined" ? mobilizationOptions : [];

  const units = (rawUnits || [])
    .filter((u) => (u?.upkeep_modifiers || []).some((m) => prestigeModifierConsumesGood(m, baseGoodKey)))
    .sort((a, b) => (Number(a.tier_order ?? a.order ?? 999) - Number(b.tier_order ?? b.order ?? 999))
      || localizedCompare(economyDisplayName(a), economyDisplayName(b)));

  const ships = (rawShips || [])
    .filter((s) => (s?.materiel_goods || []).some((m) => prestigeModifierConsumesGood(m, baseGoodKey)))
    .sort((a, b) => (Number(a.order ?? 999) - Number(b.order ?? 999))
      || localizedCompare(economyDisplayName(a), economyDisplayName(b)));

  const mobOptions = (rawMobOptions || [])
    .filter((mo) => (mo?.upkeep_modifiers || []).some((m) => prestigeModifierConsumesGood(m, baseGoodKey)))
    .sort((a, b) => (Number(a.order ?? 999) - Number(b.order ?? 999))
      || localizedCompare(economyDisplayName(a), economyDisplayName(b)));

  return { combatUnits: units, shipTypes: ships, mobilizationOptions: mobOptions };
}

/** 渲染名贵加成卡片内的关联实体胶囊（遵循全站统一词条胶囊规范）。 */
function prestigeRelatedEntityChipHtml({ kind, key, label, iconSrc, route, overflow = false }) {
  return `<button type="button" class="pill concept-pill prestige-entity-chip" data-concept-kind="${escapeHtml(kind)}" data-concept-key="${escapeHtml(key)}" data-concept-label="${escapeHtml(label)}" data-prestige-nav="${escapeHtml(route)}"${overflow ? ' data-prestige-overflow="1" hidden' : ""}>
    <img class="pill-icon" src="${escapeHtml(iconSrc)}" alt="" aria-hidden="true" onerror="this.hidden=true">
    <span class="pill-label">${escapeHtml(label)}</span>
  </button>`;
}

function prestigeBonusDetailsHtml(variant, baseGood) {
  const profile = prestigeGoodProfile(variant);
  if (!profile) {
    return `<section class="prestige-detail-section"><h3>${escapeHtml(t("tooltip.section.prestigeEffects", "名贵加成"))}</h3><p class="goods-empty">${escapeHtml(t("ui.none"))}</p></section>`;
  }
  const baseKey = variant.base_good_key || "";
  const items = [];
  if (profile.deprecated) {
    items.push(`<article class="prestige-bonus-item is-deprecated">
      <div class="prestige-bonus-head">
        <strong>${escapeHtml(t("tooltip.prestigeEffect.deprecated", "旧版遗留：基础商品已弃用"))}</strong>
      </div>
      <p>${escapeHtml(t("board.prestige.deprecatedNote", "该名贵商品对应的基础商品在当前版本已不再通过常规工业建筑产出或消费，仅保留历史定义数据。"))}</p>
    </article>`);
  } else {
    if (profile.military) {
      const mil = prestigeMilitaryRelations(baseKey);
      const hasArmy = mil.combatUnits.length > 0 || mil.mobilizationOptions.length > 0;
      const hasNavy = mil.shipTypes.length > 0;
      const totalMilCount = mil.combatUnits.length + mil.shipTypes.length + mil.mobilizationOptions.length;
      const milSummary = hasArmy && hasNavy
        ? t("board.prestige.militaryBonusBoth", "按部队/舰队名贵投入占比缩放加成：陆军攻防最高 +15%、士气恢复 +25%；海军船体与船员伤害、护甲最高 +10%。")
        : hasArmy
          ? t("board.prestige.militaryBonusArmy", "按部队名贵投入占比缩放加成：陆军进攻与防御最高 +15%，士气恢复最高 +25%。")
          : hasNavy
            ? t("board.prestige.militaryBonusNavy", "按舰队名贵军需占比缩放加成：舰船船体伤害、船员伤害与护甲最高 +10%。")
            : t("board.prestige.militaryBonusNote", "作为军事装备/补给投入时，可为部队提供额外攻防属性加成。");

      const milSubgroups = [];
      if (mil.combatUnits.length) {
        milSubgroups.push(`<div class="prestige-entity-group" data-prestige-military-group="combatUnits">
          <div class="prestige-entity-group-label"><span>${escapeHtml(t("board.prestige.relatedCombatUnits", "相关陆军单位"))}</span><small>${escapeHtml(localizedNumber(mil.combatUnits.length))}</small></div>
          <div class="pill-line prestige-entity-chips">${mil.combatUnits.map((u) => prestigeRelatedEntityChipHtml({
            kind: "combatUnit",
            key: u.key,
            label: economyDisplayName(u),
            iconSrc: typeof militaryUnitImagePath === "function"
              ? militaryUnitImagePath(u)
              : (u.icon?.site_path || `assets/combat-units/${encodeURIComponent(u.key)}.webp`),
            route: `/military/army/units/${encodeURIComponent(u.key)}`,
          })).join("")}</div>
        </div>`);
      }
      if (mil.shipTypes.length) {
        milSubgroups.push(`<div class="prestige-entity-group" data-prestige-military-group="shipTypes">
          <div class="prestige-entity-group-label"><span>${escapeHtml(t("board.prestige.relatedShipTypes", "相关海军舰种"))}</span><small>${escapeHtml(localizedNumber(mil.shipTypes.length))}</small></div>
          <div class="pill-line prestige-entity-chips">${mil.shipTypes.map((s) => prestigeRelatedEntityChipHtml({
            kind: "shipType",
            key: s.key,
            label: economyDisplayName(s),
            iconSrc: s.icon?.site_path || `assets/ship-types/${encodeURIComponent(s.key)}.webp`,
            route: `/military/navy/ships/${encodeURIComponent(s.key)}`,
          })).join("")}</div>
        </div>`);
      }
      if (mil.mobilizationOptions.length) {
        milSubgroups.push(`<div class="prestige-entity-group" data-prestige-military-group="mobilizationOptions">
          <div class="prestige-entity-group-label"><span>${escapeHtml(t("board.prestige.relatedMobilizationOptions", "相关动员选项"))}</span><small>${escapeHtml(localizedNumber(mil.mobilizationOptions.length))}</small></div>
          <div class="pill-line prestige-entity-chips">${mil.mobilizationOptions.map((mo) => prestigeRelatedEntityChipHtml({
            kind: "mobilizationOption",
            key: mo.key,
            label: economyDisplayName(mo),
            iconSrc: mo.icon?.site_path || `assets/mobilization-options/${encodeURIComponent(mo.key)}.webp`,
            route: `/military/army/mobilization/${encodeURIComponent(mo.key)}`,
          })).join("")}</div>
        </div>`);
      }

      items.push(`<article class="prestige-bonus-item is-military">
        <div class="prestige-bonus-head">
          <strong>${escapeHtml(t("tooltip.prestigeEffect.military", "军事"))}</strong>
          ${totalMilCount ? `<small>${escapeHtml(localizedNumber(totalMilCount))}</small>` : ""}
        </div>
        <p>${escapeHtml(milSummary)}</p>
        ${milSubgroups.join("")}
      </article>`);
    }
    if (profile.building) {
      const buildingMap = new Map();
      for (const b of baseGood?.consuming_buildings || []) {
        if (!b?.key || buildingMap.has(b.key)) continue;
        const resolved = (typeof buildingRecordByKey !== "undefined" ? buildingRecordByKey.get(b.key) : null) || b;
        buildingMap.set(b.key, resolved);
      }
      const consumers = [...buildingMap.values()].sort((a, b) => localizedCompare(economyDisplayName(a), economyDisplayName(b)));
      const COLLAPSE_THRESHOLD = 12;
      const VISIBLE_LIMIT = 10;
      const hasOverflow = consumers.length > COLLAPSE_THRESHOLD;
      const buildingsGroupHtml = consumers.length
        ? `<div class="prestige-entity-group" data-prestige-related-buildings>
            <div class="prestige-entity-group-label"><span>${escapeHtml(t("board.prestige.relatedBuildingsLabel", "相关建筑"))}</span><small>${escapeHtml(localizedNumber(consumers.length))}</small></div>
            <div class="pill-line prestige-entity-chips">${consumers.map((b, idx) => prestigeRelatedEntityChipHtml({
              kind: "building",
              key: b.key,
              label: economyDisplayName(b),
              iconSrc: economyAsset("buildings", b.key),
              route: `/building/${encodeURIComponent(b.key)}`,
              overflow: hasOverflow && idx >= VISIBLE_LIMIT,
            })).join("")}</div>
            ${hasOverflow ? `<button type="button" class="prestige-entity-toggle" data-prestige-expand-buildings data-total-count="${consumers.length}" aria-expanded="false">${escapeHtml(t("board.prestige.showAllBuildings", { count: localizedNumber(consumers.length) }))}</button>` : ""}
          </div>`
        : "";

      items.push(`<article class="prestige-bonus-item is-building">
        <div class="prestige-bonus-head">
          <strong>${escapeHtml(t("tooltip.prestigeEffect.building", "建筑"))}</strong>
          ${consumers.length ? `<small>${escapeHtml(localizedNumber(consumers.length))}</small>` : ""}
        </div>
        <p>${escapeHtml(consumers.length
          ? t("board.prestige.buildingBonusWithCount", { count: localizedNumber(consumers.length) })
          : t("board.prestige.buildingBonusNote", "当建筑以该名贵商品替代普通投入品时，可提升建筑吞吐量表现。"))}</p>
        ${buildingsGroupHtml}
      </article>`);
    }
    if (profile.tradeAdvantage) {
      items.push(`<article class="prestige-bonus-item is-trade">
        <div class="prestige-bonus-head">
          <strong>${escapeHtml(t("tooltip.prestigeEffect.tradeAdvantage", "贸易优势"))}</strong>
        </div>
        <p>${escapeHtml(t("tooltip.prestigeEffect.tradeAdvantageNote", "贸易中心商船投入全为名贵商船时，贸易优势乘数最高 +25%"))}</p>
      </article>`);
    }
    if ((profile.needs || []).length) {
      const popNeedsMap = new Map((baseGood?.pop_needs || []).map((n) => [n.key, n]));
      const rows = profile.needs.map(([needKey, tier]) => {
        const needMeta = popNeedsMap.get(needKey);
        const inc = Number.isFinite(needMeta?.prestige_goods_demand_increase)
          ? t("board.prestige.demandIncreaseBadge", { value: `${formatProductionNumber(needMeta.prestige_goods_demand_increase * 100)}%` })
          : "";
        return `<div class="prestige-need-row">
          <span class="prestige-effect-chip is-need">${escapeHtml(prestigeNeedTagLabel(needKey, tier))}</span>
          ${inc ? `<small class="prestige-need-inc">${escapeHtml(inc)}</small>` : ""}
        </div>`;
      }).join("");
      items.push(`<article class="prestige-bonus-item is-need">
        <div class="prestige-bonus-head">
          <strong>${escapeHtml(t("tooltip.section.prestigeNeeds", "消费需求"))}</strong>
        </div>
        <div class="prestige-need-list">${rows}</div>
      </article>`);
    }
  }
  return `<section class="prestige-detail-section">
    <h3>${escapeHtml(t("tooltip.section.prestigeEffects", "名贵加成"))}</h3>
    <div class="prestige-bonus-list">${items.join("")}</div>
  </section>`;
}

function renderPrestigeGoodDetail(variant) {
  if (!variant || prestigeGoodIsHidden(variant)) {
    els.detail.innerHTML = "";
    return;
  }
  const isGeneric = prestigeGoodIsGeneric(variant);
  const base = prestigeGoodBaseGood(variant);
  const baseKey = variant.base_good_key || "";
  const fallbackIcon = baseKey ? economyAsset("goods", baseKey) : "";
  const onErrorAttr = fallbackIcon ? ` data-image-fallback="${escapeHtml(fallbackIcon)}"` : "";
  const desc = entityText(variant, "description", "");
  const companies = variant.companies || [];
  const siblings = visiblePrestigeGoods().filter((item) => item.base_good_key === baseKey && item.key !== variant.key);

  const companiesHtml = companies.length
    ? `<div class="pill-line">${companies.map((c) => {
        const companyObj = (typeof byCompany !== "undefined" ? byCompany.get(c.key) : null) || c;
        const label = economyDisplayName(companyObj);
        return `<button type="button" class="pill concept-pill company-link-pill" data-concept-kind="company" data-concept-key="${escapeHtml(c.key)}" data-concept-label="${escapeHtml(label)}" data-prestige-company="${escapeHtml(c.key)}">${companyIconHtml(companyObj)}<span class="pill-label">${escapeHtml(label)}</span></button>`;
      }).join("")}</div>`
    : `<p class="goods-empty">${escapeHtml(t("board.prestige.noCompanies", "暂无关联公司"))}</p>`;

  const baseCardHtml = base
    ? `<div class="pill-line">
        <button type="button" class="pill concept-pill" data-concept-kind="goods" data-concept-key="${escapeHtml(base.key)}" data-concept-label="${escapeHtml(economyDisplayName(base))}" data-prestige-base-good="${escapeHtml(base.key)}"><img class="pill-icon" src="${escapeHtml(economyAsset("goods", base.key))}" alt="" aria-hidden="true" onerror="this.hidden=true"><span class="pill-label">${escapeHtml(economyDisplayName(base))}</span></button>
      </div>`
    : `<p class="goods-empty">${escapeHtml(baseKey || t("ui.none"))}</p>`;

  const siblingsHtml = siblings.length
    ? `<section class="prestige-detail-section">
        <h3>${escapeHtml(t("board.prestige.otherVariantsSameBase", "同基础商品的其他名贵变体"))}</h3>
        <div class="pill-line">${siblings.map((sib) => {
          const sibLabel = economyDisplayName(sib);
          return `<button type="button" class="pill concept-pill prestige-good-pill" data-concept-kind="prestigeGood" data-concept-key="${escapeHtml(sib.key)}" data-concept-label="${escapeHtml(sibLabel)}" data-open-prestige-sibling="${escapeHtml(sib.key)}"><img class="pill-icon" src="${escapeHtml(prestigeGoodIconSrc(sib))}" alt="" aria-hidden="true"${onErrorAttr}><span class="pill-label">${escapeHtml(sibLabel)}</span></button>`;
        }).join("")}</div>
      </section>`
    : "";

  els.detail.innerHTML = `<article class="economy-detail prestige-detail">
    <header class="economy-detail-head">
      <img src="${escapeHtml(prestigeGoodIconSrc(variant))}" alt=""${onErrorAttr}>
      <div>
        <h2>${escapeHtml(economyDisplayName(variant))}<span class="prestige-kind-badge ${isGeneric ? "is-generic" : "is-special"}">${escapeHtml(isGeneric ? t("board.prestige.kindGeneric", "通用") : t("board.prestige.kindSpecial", "专属"))}</span>${victorianCenturyBadge(variant)}</h2>
        <p>${escapeHtml(variant.key)}</p>
      </div>
      <button type="button" data-economy-back="goods/prestige" aria-label="${escapeHtml(t("board.economy.closeDetail"))}">×</button>
    </header>
    ${economyVictorianCenturyChangeHtml(variant)}
    ${desc ? `<p class="prestige-detail-desc">${escapeHtml(desc)}</p>` : ""}
    ${prestigeBonusDetailsHtml(variant, base)}
    <section class="prestige-detail-section">
      <h3>${escapeHtml(t("tooltip.section.baseGood", "基础商品"))}</h3>
      ${baseCardHtml}
    </section>
    <section class="prestige-detail-section">
      <h3>${escapeHtml(t("board.economy.producingCompanies"))}</h3>
      ${companiesHtml}
    </section>
    ${siblingsHtml}
    <details class="goods-source-details">
      <summary>${escapeHtml(t("board.economy.sourceData"))}</summary>
      <dl class="goods-facts">
        <div><dt>${escapeHtml(t("board.economy.internalKey"))}</dt><dd>${escapeHtml(variant.key)}</dd></div>
        <div><dt>${escapeHtml(t("tooltip.section.baseGood", "基础商品"))}</dt><dd>${escapeHtml(baseKey || t("ui.none"))}</dd></div>
        <div><dt>${escapeHtml(t("board.economy.sourceFile"))}</dt><dd>${escapeHtml(variant.source_file || t("ui.none"))}</dd></div>
      </dl>
    </details>
  </article>`;

  els.detail.querySelectorAll("[data-prestige-base-good]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (typeof hideTransientOverlays === "function") hideTransientOverlays();
      const target = `/goods/${encodeURIComponent(button.dataset.prestigeBaseGood)}`;
      if (typeof pushHash === "function") pushHash(target);
      else replaceHash(target);
      await applyHash();
      render();
    });
  });

  els.detail.querySelectorAll("[data-prestige-company]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (typeof hideTransientOverlays === "function") hideTransientOverlays();
      const target = `/company/${encodeURIComponent(button.dataset.prestigeCompany)}`;
      if (typeof pushHash === "function") pushHash(target);
      else replaceHash(target);
      await applyHash();
      render();
    });
  });

  els.detail.querySelectorAll("[data-open-prestige-sibling]").forEach((button) => {
    button.addEventListener("click", () => {
      if (typeof hideTransientOverlays === "function") hideTransientOverlays();
      openEconomyDetail("goods/prestige", button.dataset.openPrestigeSibling);
    });
  });

  els.detail.querySelectorAll("[data-prestige-nav]").forEach((button) => {
    button.addEventListener("click", async () => {
      const target = button.dataset.prestigeNav;
      if (!target) return;
      if (typeof hideTransientOverlays === "function") hideTransientOverlays();
      if (typeof pushHash === "function") pushHash(target);
      else replaceHash(target);
      await applyHash();
      render();
    });
  });

  els.detail.querySelectorAll("[data-prestige-expand-buildings]").forEach((button) => {
    button.addEventListener("click", () => {
      const group = button.closest("[data-prestige-related-buildings]");
      if (!group) return;
      const expanded = button.getAttribute("aria-expanded") !== "true";
      group.querySelectorAll("[data-prestige-overflow]").forEach((chip) => {
        chip.hidden = !expanded;
      });
      button.setAttribute("aria-expanded", String(expanded));
      const totalCount = Number(button.dataset.totalCount || 0);
      button.textContent = expanded
        ? t("board.prestige.collapseBuildings", "收起部分建筑")
        : t("board.prestige.showAllBuildings", { count: localizedNumber(totalCount) });
    });
  });

  bindEconomyDetailBack("goods/prestige");
}
