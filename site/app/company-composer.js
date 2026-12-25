let companyComposerCore = window.COMPANY_COMPOSER_CORE || null;
let companyComposerShareFeedbackTimer = 0;

function companyComposerT(key, fallback, args = {}) {
  const template = translateMessage(key, fallback);
  return String(template).replace(/\{(\w+)\}/g, (_, name) => renderTextSpec(args[name]));
}

function companyComposerAvailable() {
  return companies.length > 0;
}

function companyComposerChoiceGroupsForCompany(company) {
  if (companyComposerCore?.normalizeCompanyChoiceGroups) {
    return companyComposerCore.normalizeCompanyChoiceGroups(company);
  }
  const options = (company?.extension_building_types || []).map((item) => item?.key).filter(Boolean);
  return options.length ? [{ min: 0, max: 1, options }] : [];
}

function companyComposerState() {
  const selectedCompanyKeys = [];
  const seen = new Set();
  for (const key of state.companyComposer.selectedCompanyKeys || []) {
    if (!key || seen.has(key) || !byCompany.has(key)) continue;
    seen.add(key);
    selectedCompanyKeys.push(key);
  }
  const selectedExtensions = {};
  for (const key of selectedCompanyKeys) {
    const company = byCompany.get(key);
    const raw = state.companyComposer.selectedExtensions?.[key];
    const candidates = Array.isArray(raw) ? raw : (raw ? [raw] : []);
    if (!candidates.length) continue;
    const groups = companyComposerChoiceGroupsForCompany(company);
    const allowances = groups.map((group) => ({
      max: Math.max(0, Math.min(group.max, group.options.length)),
      optionSet: new Set(group.options),
      picked: 0,
    }));
    const valid = [];
    const seenExt = new Set();
    for (const extKey of candidates) {
      if (!extKey || seenExt.has(extKey)) continue;
      const targetGroup = allowances.find((group) => group.optionSet.has(extKey) && group.picked < group.max);
      if (!targetGroup) continue;
      seenExt.add(extKey);
      targetGroup.picked += 1;
      valid.push(extKey);
    }
    if (valid.length === 1) selectedExtensions[key] = valid[0];
    else if (valid.length > 1) selectedExtensions[key] = valid;
  }
  state.companyComposer.selectedCompanyKeys = selectedCompanyKeys;
  state.companyComposer.selectedExtensions = selectedExtensions;
  return { selectedCompanyKeys, selectedExtensions };
}

function companyComposerBuildingGroups() {
  const sourceGroups = typeof buildCompanyToolBuildingGroups === "function"
    ? buildCompanyToolBuildingGroups(companies, typeof buildingRecordByKey !== "undefined" ? buildingRecordByKey : null)
    : companySolverBuildingGroups;
  return sourceGroups.map((group) => ({
    key: group.key,
    buildingKeys: group.items.map((item) => item.buildingKey),
  }));
}

function companyComposerSummary() {
  if (!companyComposerCore?.composeCompanyBuildings) return null;
  const selected = companyComposerState();
  return companyComposerCore.composeCompanyBuildings({
    companies,
    selectedCompanyKeys: selected.selectedCompanyKeys,
    selectedExtensions: selected.selectedExtensions,
    buildingGroups: companyComposerBuildingGroups(),
    extractRestrictions: typeof companyRestrictionRefs === "function" ? companyRestrictionRefs : null,
  });
}

function companyComposerUseCore() {
  if (companyComposerCore?.composeCompanyBuildings) return true;
  companyComposerCore = window.COMPANY_COMPOSER_CORE || null;
  return Boolean(companyComposerCore?.composeCompanyBuildings);
}

function companyComposerRoutePath() {
  const selected = companyComposerState();
  const params = new URLSearchParams();
  if (selected.selectedCompanyKeys.length) {
    params.set("c", selected.selectedCompanyKeys.join(","));
  }
  const extEntries = [];
  for (const companyKey of selected.selectedCompanyKeys) {
    const raw = selected.selectedExtensions[companyKey];
    const list = Array.isArray(raw) ? raw : (raw ? [raw] : []);
    if (list.length) extEntries.push(`${companyKey}:${list.join("+")}`);
  }
  if (extEntries.length) params.set("e", extEntries.join(","));
  if (state.companyComposer.selectedCountryTag) {
    params.set("ctry", state.companyComposer.selectedCountryTag);
  }
  const qs = params.toString();
  return qs ? `/company/composer?${qs}` : "/company/composer";
}

function syncCompanyComposerRoute() {
  if (state.view === "company" && state.detailKind === "companyComposer" && typeof replaceHash === "function") {
    replaceHash(companyComposerRoutePath());
  }
}

function applyCompanyComposerQuery(query) {
  if (!query) return false;
  if (!query.has("c") && !query.has("e") && !query.has("ctry")) return false;
  const rawCompanies = (query.get("c") || "").split(",").map((item) => item.trim()).filter((key) => key && byCompany.has(key));
  const selectedExtensions = {};
  for (const part of (query.get("e") || "").split(",")) {
    const idx = part.indexOf(":");
    if (idx <= 0) continue;
    const companyKey = part.slice(0, idx).trim();
    const extList = part.slice(idx + 1).split("+").map((item) => item.trim()).filter(Boolean);
    if (companyKey && extList.length) {
      selectedExtensions[companyKey] = extList.length === 1 ? extList[0] : extList;
    }
  }
  const rawCtry = String(query.get("ctry") || "").trim().toUpperCase();
  state.companyComposer.selectedCountryTag = rawCtry && typeof byTag !== "undefined" && byTag.has(rawCtry) ? rawCtry : "";
  state.companyComposer.countrySearch = "";
  state.companyComposer.selectedCompanyKeys = rawCompanies;
  state.companyComposer.selectedExtensions = selectedExtensions;
  companyComposerState();
  return true;
}

async function openCompanyComposerWithSelection(companyKeys = [], extensions = {}, countryTag = "") {
  if (!companyToolsFeatureAvailable()) return;
  changeBoard("company", "companyComposer");
  state.selectedCompany = "";
  state.companyComposer.selectedCompanyKeys = [...new Set((companyKeys || []).filter(Boolean))];
  state.companyComposer.selectedExtensions = { ...(extensions || {}) };
  const normalizedTag = String(countryTag || "").trim().toUpperCase();
  state.companyComposer.selectedCountryTag = normalizedTag && typeof byTag !== "undefined" && byTag.has(normalizedTag) ? normalizedTag : "";
  state.companyComposer.countrySearch = "";
  await ensureDataChunksForRoute();
  companyComposerState();
  replaceHash(companyComposerRoutePath());
  render();
}

async function openCompanySolverFromComposerSummary() {
  const summary = companyComposerSummary();
  if (!summary) return;
  const buildingKeys = companyComposerFixedBuildingKeys(summary);
  if (!buildingKeys.length || typeof setCompanySolverView !== "function") return;
  state.companySolver.selectedBuildings = new Set(buildingKeys);
  const availablePrestigeKeys = new Set(typeof solverAvailablePrestigeGoods === "function" ? solverAvailablePrestigeGoods().map((item) => item.key) : []);
  for (const prestigeKey of state.companySolver.selectedPrestigeGoods) {
    if (!availablePrestigeKeys.has(prestigeKey)) state.companySolver.selectedPrestigeGoods.delete(prestigeKey);
  }
  const countryTag = state.companyComposer.selectedCountryTag || "";
  if (countryTag && typeof byTag !== "undefined" && byTag.has(countryTag)) {
    state.companySolver.selectedCountryTag = countryTag;
    state.companySolver.unrestrictedOnly = false;
  } else {
    state.companySolver.selectedCountryTag = "";
  }
  state.companySolver.companyCount = Math.max(1, summary.selectedCompanies.length || 1);
  state.companySolver.autoCompanyCount = true;
  if (typeof companySolverInvalidate === "function") companySolverInvalidate();
  await setCompanySolverView();
}

async function openIndustryPlannerFromComposerSummary() {
  const summary = companyComposerSummary();
  if (!summary) return;
  const buildingKeys = companyComposerFixedBuildingKeys(summary);
  if (!buildingKeys.length) return;
  const params = new URLSearchParams();
  params.set("importBuildings", buildingKeys.join(","));
  const companyKeys = summary.selectedCompanies.map((item) => item.key).filter(Boolean);
  if (companyKeys.length) params.set("fromCompany", companyKeys.join(","));
  const extTokens = [];
  for (const ck of companyKeys) {
    const raw = state.companyComposer.selectedExtensions?.[ck];
    const list = Array.isArray(raw) ? raw.filter(Boolean) : (raw ? [raw] : []);
    if (list.length) extTokens.push(`${ck}:${list.join("+")}`);
  }
  if (extTokens.length) params.set("fromExt", extTokens.join(","));
  const countryTag = state.companyComposer.selectedCountryTag || "";
  if (countryTag && typeof byTag !== "undefined" && byTag.has(countryTag)) {
    params.set("fromCountry", countryTag);
  }
  const targetRoute = `/building/planner?${params.toString()}`;
  if (typeof pushHash === "function") pushHash(targetRoute);
  else replaceHash(targetRoute);
  if (typeof ensureDataChunksForRoute === "function") await ensureDataChunksForRoute();
  await applyHash();
  render();
}

function companyComposerCompanyLabel(company) {
  return entityText(company, "name", company?.key || companyComposerT("entity.company", "公司"));
}

function companyComposerBuildingLabel(key) {
  return entityText(buildingRecordByKey.get(key) || { key, loc: { name: `building:${key}.name` } }, "name", key);
}

function companyComposerCompanyIcon(company) {
  return companyIconHtml(company);
}

function companyComposerBuildingIcon(key) {
  return buildingIconHtml(key) || `<span class="company-composer-missing-icon">${escapeHtml(companyComposerBuildingLabel(key))}</span>`;
}

function companyComposerLinkedBuilding(key, summary) {
  const label = companyComposerBuildingLabel(key);
  const sourceKeys = summary?.buildingSources?.[key] || [];
  const sources = sourceKeys.map((companyKey) => byCompany.get(companyKey)).filter(Boolean);
  const sourceLabels = sources.map(companyComposerCompanyLabel);
  const title = sourceKeys.length > 1 && sourceLabels.length > 0
    ? `${label}；${companyComposerT("board.company.composer.coveredBy", "覆盖公司：{companies}", { companies: sourceLabels.join("、") })}`
    : label;
  const overlap = sourceKeys.length > 1 ? `<span class="company-composer-building-overlap" aria-hidden="true">×${sourceKeys.length}</span>` : "";
  const buildingHref = typeof buildAppUrl === "function" ? buildAppUrl(`/building/${encodeURIComponent(key)}`) : `#/building/${encodeURIComponent(key)}`;
  return `<a class="company-composer-building-link" data-company-composer-building-coverage="${escapeHtml(key)}" href="${escapeHtml(buildingHref)}" title="${escapeHtml(title)}">${companyComposerBuildingIcon(key)}${overlap}</a>`;
}

function companyComposerLinkedCompany(company) {
  const label = companyComposerCompanyLabel(company);
  const companyHref = typeof buildAppUrl === "function" ? buildAppUrl(`/company/${encodeURIComponent(company.key)}`) : `#/company/${encodeURIComponent(company.key)}`;
  return `<a class="company-composer-company-link" href="${escapeHtml(companyHref)}">${companyComposerCompanyIcon(company)}<span>${escapeHtml(label)}</span></a>`;
}

function companyComposerPrestigeBonusChips(item) {
  const pgRecord = (typeof prestigeGoodByKey !== "undefined" ? prestigeGoodByKey.get(item?.key) : null) || item;
  const baseKey = pgRecord?.base_good_key || "";
  const profile = baseKey && typeof PRESTIGE_GOOD_PROFILES !== "undefined" ? PRESTIGE_GOOD_PROFILES[baseKey] : null;
  if (!profile) return "";
  const chips = [];
  if (profile.deprecated) {
    chips.push(`<span class="company-composer-prestige-chip is-deprecated">${escapeHtml(t("tooltip.prestigeEffect.deprecated", "旧版遗留：基础商品已弃用"))}</span>`);
  } else {
    if (profile.military) chips.push(`<span class="company-composer-prestige-chip is-military">${escapeHtml(t("tooltip.prestigeEffect.military", "军事"))}</span>`);
    if (profile.building) chips.push(`<span class="company-composer-prestige-chip is-building">${escapeHtml(t("tooltip.prestigeEffect.building", "建筑"))}</span>`);
    if (profile.tradeAdvantage) chips.push(`<span class="company-composer-prestige-chip is-trade">${escapeHtml(t("tooltip.prestigeEffect.tradeAdvantage", "贸易优势"))}</span>`);
  }
  for (const [needKey] of profile.needs || []) {
    chips.push(`<span class="company-composer-prestige-chip is-need">${escapeHtml(t(`tooltip.popNeed.${needKey}`, needKey))}</span>`);
  }
  return chips.length ? `<span class="company-composer-prestige-chips">${chips.join("")}</span>` : "";
}

function companyComposerLinkedGood(item, summary) {
  const label = entityText(item, "name", item.key);
  const sourceCompanies = (summary?.prestigeGoodSources?.[item.key] || [])
    .map((key) => byCompany.get(key))
    .filter(Boolean)
    .map(companyComposerCompanyLabel);
  const title = sourceCompanies.length
    ? `${label}；${companyComposerT("board.company.composer.sourceCompanies", "所属公司：{companies}", { companies: sourceCompanies.join("、") })}`
    : label;
  const hasPrestigeEntry = typeof prestigeGoodByKey !== "undefined" && prestigeGoodByKey.has(item.key);
  const baseKey = typeof prestigeGoodByKey !== "undefined" ? prestigeGoodByKey.get(item.key)?.base_good_key : "";
  const goodUrl = hasPrestigeEntry
    ? (typeof buildAppUrl === "function" ? buildAppUrl(`/goods/prestige/${encodeURIComponent(item.key)}`) : `#/goods/prestige/${encodeURIComponent(item.key)}`)
    : (baseKey ? (typeof buildAppUrl === "function" ? buildAppUrl(`/goods/${encodeURIComponent(baseKey)}`) : `#/goods/${encodeURIComponent(baseKey)}`) : "");
  const href = goodUrl ? ` href="${escapeHtml(goodUrl)}"` : "";
  const conceptAttrs = hasPrestigeEntry
    ? ` data-concept-kind="prestigeGood" data-concept-key="${escapeHtml(item.key)}"`
    : "";
  const bonusHtml = companyComposerPrestigeBonusChips(item);
  return `<div class="company-composer-good-entry"><a class="cs-pill cs-pill--c3 company-composer-good-link"${href}${conceptAttrs} title="${escapeHtml(title)}">${goodsIconHtml(item, "cs-pill-icon company-composer-good-icon")}<span class="cs-pill-label">${escapeHtml(label)}</span></a>${bonusHtml}</div>`;
}

function companyComposerRestrictionText(items, route, fallbackField = "name") {
  return (items || []).map((item) => {
    const key = route === "country" ? (item.tag || item.key) : item.key;
    if (!key) return "";
    const label = route === "country"
      ? entityText(byTag.get(key) || item, fallbackField, key)
      : entityText(item, fallbackField, key);
    if (route === "country") {
      return `<span class="company-composer-restriction-tag cs-pill cs-pill--c1 cs-pill--compact" title="${escapeHtml(label)}"><span class="cs-tag-mono">${escapeHtml(key)}</span><span class="cs-pill-label">${escapeHtml(label)}</span></span>`;
    }
    const isRealCulture = !item.isTrait && typeof byCulture !== "undefined" && byCulture.has(item.key);
    const iconPath = isRealCulture ? "assets/concept-icons/state_homelands.png" : "assets/concept-icons/culture_icon.png";
    return `<span class="company-composer-restriction-tag cs-pill cs-pill--c10 cs-pill--compact" title="${escapeHtml(label)}"><img class="cs-pill-icon" src="${iconPath}" alt="" aria-hidden="true"><span class="cs-pill-label">${escapeHtml(label)}</span></span>`;
  }).filter(Boolean).join("");
}

function companyComposerFixedBuildingKeys(summary) {
  const ordered = [];
  const seen = new Set();
  for (const key of summary.buildingGroups.flatMap((group) => group.buildingKeys).concat(summary.unclassifiedBuildingKeys || [])) {
    if (!key || seen.has(key)) continue;
    seen.add(key);
    ordered.push(key);
  }
  return ordered;
}

function companyComposerProsperityHtml(groups) {
  if (!groups.length) return `<p class="empty">${escapeHtml(companyComposerT("ui.none", "无"))}</p>`;
  return groups.map((group) => {
    const categoryLabel = entityText(group.category, "name", group.key);
    const modifiers = group.modifiers.map((modifier) => {
      const sourceKeys = modifier.sourceCompanyKeys || (modifier.sourceCompanyKey ? [modifier.sourceCompanyKey] : []);
      const sourceNames = sourceKeys
        .map((key) => byCompany.get(key))
        .filter(Boolean)
        .map(companyComposerCompanyLabel);
      const title = sourceNames.length
        ? `${modifier.key} · ${companyComposerT("board.company.composer.sourceCompanies", "所属公司：{companies}", { companies: sourceNames.join("、") })}`
        : modifier.key;
      return `<span class="company-composer-prosperity-item" title="${escapeHtml(title)}">${escapeHtml(modifierSummaryLabel(modifier))}</span>`;
    }).join("");
    return `<section class="company-composer-prosperity-group"><h4>${escapeHtml(categoryLabel)}</h4><div>${modifiers}</div></section>`;
  }).join("");
}

function companyComposerIncorporationSectionHtml(selectedCompanies) {
  const tag = state.companyComposer.selectedCountryTag;
  const selectedCountry = tag && typeof byTag !== "undefined" ? byTag.get(tag) : null;
  if (!selectedCountry || !selectedCompanies?.length || typeof companyIncorporationYearsForCountry !== "function") return "";
  const countryName = entityText(selectedCountry, "name", selectedCountry.tag);
  const rows = selectedCompanies.map((company) => {
    const label = companyComposerCompanyLabel(company);
    const info = companyIncorporationYearsForCountry(company, selectedCountry);
    let badgeText;
    let toneClass;
    if (!info.requiresIncorporation) {
      badgeText = companyComposerT("board.company.solverCardNoIncorporation", "无需整合");
      toneClass = "is-inc-none";
    } else if (info.startingOwned) {
      badgeText = companyComposerT("board.company.solverCardCoreOwned", "开局已整合");
      toneClass = "is-inc-none";
    } else {
      badgeText = companyComposerT("board.company.solverCardIncorporationYears", "整合 ≤{years}年", { years: localizedNumber(info.years) });
      toneClass = info.years <= 5 ? "is-inc-fast" : (info.years <= 15 ? "is-inc-mid" : "is-inc-slow");
    }
    return { label, info, badgeText, toneClass };
  });
  const requiredRows = rows.filter((row) => row.info.requiresIncorporation);
  const maxYears = requiredRows.length ? Math.max(...requiredRows.map((row) => Number(row.info.years) || 0)) : 0;
  let summaryText;
  let summaryTone;
  if (!requiredRows.length) {
    summaryText = companyComposerT("board.company.solverCardNoIncorporation", "无需整合");
    summaryTone = "is-inc-none";
  } else if (maxYears === 0) {
    summaryText = companyComposerT("board.company.solverCardCoreOwned", "开局已整合");
    summaryTone = "is-inc-none";
  } else {
    summaryText = companyComposerT("board.company.solverCardIncorporationYears", "整合 ≤{years}年", { years: localizedNumber(maxYears) });
    summaryTone = maxYears <= 5 ? "is-inc-fast" : (maxYears <= 15 ? "is-inc-mid" : "is-inc-slow");
  }
  const rowsHtml = rows.map((row) => `<div class="cc-incorporation-row"><span class="cc-incorporation-company">${escapeHtml(row.label)}</span><span class="cs-card-meta-pill ${row.toneClass}">${escapeHtml(row.badgeText)}</span></div>`).join("");
  const note = companyComposerT("board.company.solverCardIncorporationNote", "按默认主流文化基础整合年数估算（已扣除开局固有本土州，未计入整合速度修正）");
  return `<section class="company-composer-summary-section" data-company-composer-incorporation-summary>
    <header class="cc-section-head">
      <h3>${escapeHtml(companyComposerT("board.company.composer.incorporationTitle", "预计整合耗时（{country}）", { country: countryName }))}</h3>
      <span class="cs-card-meta-pill ${summaryTone}">${escapeHtml(summaryText)}</span>
    </header>
    <div class="cc-incorporation-list">${rowsHtml}</div>
    <p class="cs-country-hint">${escapeHtml(note)}</p>
  </section>`;
}

function renderCompanyComposerDetail(summary) {
  if (!summary || !summary.selectedCompanies.length) {
    els.detail.innerHTML = `<section class="company-composer-detail-empty"><div class="cs-empty-icon-ring" aria-hidden="true"><img class="lucide-icon" src="assets/lucide/icons/combine.svg" alt=""></div><h2>${escapeHtml(companyComposerT("board.company.composer.summary", "组合建筑"))}</h2><p>${escapeHtml(companyComposerT("board.company.composer.empty", "选择公司后查看合并建筑和效果。"))}</p></section>`;
    return;
  }
  const fixedBuildingKeys = companyComposerFixedBuildingKeys(summary);
  const fixedBuildings = fixedBuildingKeys.map((key) => companyComposerLinkedBuilding(key, summary)).join("");
  const choiceRows = summary.choiceGroupRows || [];
  const extensionRows = choiceRows.map((row) => {
    const company = byCompany.get(row.companyKey);
    const selectedSet = new Set(row.selectedExtensionKeys || []);
    const groupMarkup = row.groups.map((group, groupIdx) => {
      const options = group.options.map((key) => {
        const label = companyComposerBuildingLabel(key);
        const pressed = selectedSet.has(key);
        return `<button type="button" class="company-composer-extension-option${pressed ? " is-selected" : ""}" data-company-composer-extension-company="${escapeHtml(row.companyKey)}" data-company-composer-extension="${escapeHtml(key)}" data-company-composer-extension-group="${groupIdx}" aria-pressed="${String(pressed)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${companyComposerBuildingIcon(key)}</button>`;
      }).join("");
      return `<div class="company-composer-extension-group">${options}</div>`;
    }).join("");
    return `<div class="company-composer-extension-row"><span>${escapeHtml(companyComposerCompanyLabel(company))}</span><div class="company-composer-extension-groups">${groupMarkup}</div></div>`;
  }).join("");
  const prestigeGoods = summary.prestigeGoods.length
    ? `<section class="company-composer-summary-section"><header class="cc-section-head"><h3>${escapeHtml(companyComposerT("board.company.prestigeGoods", "名贵商品"))}</h3><span class="cs-badge">${escapeHtml(localizedNumber(summary.prestigeGoods.length))}</span></header><div class="company-composer-good-list">${summary.prestigeGoods.map((item) => companyComposerLinkedGood(item, summary)).join("")}</div></section>`
    : "";
  const cultureText = companyComposerRestrictionText(summary.cultures, "culture");
  const countryText = companyComposerRestrictionText(summary.countries, "country");
  const restrictions = cultureText || countryText
    ? `<section class="company-composer-summary-section"><header class="cc-section-head"><h3>${escapeHtml(companyComposerT("board.company.composer.restrictions", "Culture or country restrictions"))}</h3></header><dl class="field-grid cc-restriction-grid">${countryText ? `<dt>${escapeHtml(companyComposerT("board.country.title", "Country"))}</dt><dd><div class="cs-pill-flow company-composer-restriction-list">${countryText}</div></dd>` : ""}${cultureText ? `<dt>${escapeHtml(companyComposerT("board.culture.title", "Culture"))}</dt><dd><div class="cs-pill-flow company-composer-restriction-list">${cultureText}</div></dd>` : ""}</dl></section>`
    : "";
  const extensionSection = extensionRows
    ? `<section class="company-composer-summary-section"><header class="cc-section-head"><h3>${escapeHtml(companyComposerT("board.company.composer.optionalExtensions", "可选扩展"))}</h3><span class="cs-badge">${escapeHtml(localizedNumber(choiceRows.length))}</span></header><div class="cc-extension-list">${extensionRows}</div></section>`
    : "";
  const prosperityCount = (summary.prosperityGroups || []).reduce((total, group) => total + (group.modifiers || []).length, 0);
  const summaryActions = `
    <div class="company-composer-summary-actions">
      <button type="button" class="cs-btn cs-btn--primary cs-btn--subtle company-composer-action-btn" data-company-composer-to-solver><img class="lucide-icon" src="assets/lucide/icons/workflow.svg" alt="" aria-hidden="true"><span>${escapeHtml(companyComposerT("board.company.composer.openInSolver", "用当前建筑求解"))}</span></button>
      <button type="button" class="cs-btn cs-btn--subtle company-composer-action-btn" data-company-composer-to-planner><img class="lucide-icon" src="assets/lucide/icons/factory.svg" alt="" aria-hidden="true"><span>${escapeHtml(companyComposerT("board.company.composer.openInPlanner", "在产业链规划器中打开"))}</span></button>
      <button type="button" class="cs-btn cs-btn--subtle company-composer-action-btn" data-company-composer-share>${escapeHtml(companyComposerT("board.company.shareLink", "复制分享链接"))}</button>
      <button type="button" class="cs-btn cs-btn--subtle company-composer-action-btn is-danger" data-company-composer-clear>${escapeHtml(companyComposerT("board.company.composer.clear", "清空已选"))}</button>
    </div>
  `;
  const incorporationSection = companyComposerIncorporationSectionHtml(summary.selectedCompanies);
  const isEn = typeof localeRuntime !== "undefined" && localeRuntime.current === "en";
  const summarySubtitle = isEn
    ? `${localizedNumber(summary.selectedCompanies.length)} ${summary.selectedCompanies.length === 1 ? "company" : "companies"} selected; ${localizedNumber(fixedBuildingKeys.length)} fixed ${fixedBuildingKeys.length === 1 ? "building" : "buildings"}`
    : companyComposerT("board.company.composer.detailSummary", "已选 {companies} 家公司；固定建筑 {buildings} 项", {
        companies: localizedNumber(summary.selectedCompanies.length),
        buildings: localizedNumber(fixedBuildingKeys.length),
      });
  els.detail.innerHTML = `<section class="company-composer-summary">
    <header class="cc-summary-sticky-head">
      <div class="cc-summary-head-copy">
        <h2>${escapeHtml(companyComposerT("board.company.composer.summary", "组合建筑"))}</h2>
        <p>${escapeHtml(summarySubtitle)}</p>
      </div>
      ${summaryActions}
    </header>
    <div class="cc-summary-sections">
      <section class="company-composer-summary-section">
        <header class="cc-section-head">
          <h3>${escapeHtml(companyComposerT("board.company.composer.fixedBuildings", "固定建筑"))}</h3>
          <span class="cs-badge is-accent">${escapeHtml(localizedNumber(fixedBuildingKeys.length))}</span>
        </header>
        <div class="company-composer-fixed-buildings">${fixedBuildings || `<p class="empty">${escapeHtml(companyComposerT("ui.none", "无"))}</p>`}</div>
      </section>
      ${extensionSection}
      ${incorporationSection}
      ${prestigeGoods}
      ${restrictions}
      <section class="company-composer-summary-section">
        <header class="cc-section-head">
          <h3>${escapeHtml(companyComposerT("board.company.composer.prosperity", "繁荣效果"))}</h3>
          ${prosperityCount ? `<span class="cs-badge">${escapeHtml(localizedNumber(prosperityCount))}</span>` : ""}
        </header>
        ${companyComposerProsperityHtml(summary.prosperityGroups)}
      </section>
    </div>
  </section>`;
}

function companyComposerCountrySearchText(country) {
  if (typeof solverCountrySearchText === "function") return solverCountrySearchText(country);
  const label = entityText(country, "name", country?.tag || "");
  return [label, country?.tag].join(" ").toLocaleLowerCase();
}

function renderCompanyComposerCountryCandidatesHtml() {
  const query = String(state.companyComposer.countrySearch || "").trim().toLocaleLowerCase();
  if (!query || typeof countries === "undefined" || !countries.length) return "";
  const matches = countries
    .filter((country) => country?.tag && companyComposerCountrySearchText(country).includes(query))
    .sort((left, right) => {
      const ls = left.existsAtStart === "是" || left.existsAtStart === true ? 0 : 1;
      const rs = right.existsAtStart === "是" || right.existsAtStart === true ? 0 : 1;
      if (ls !== rs) return ls - rs;
      return entityText(left, "name", left.tag).localeCompare(entityText(right, "name", right.tag));
    })
    .slice(0, 8);
  if (!matches.length) {
    return `<p class="empty cs-empty-inline">${escapeHtml(companyComposerT("board.company.empty", "没有匹配结果。"))}</p>`;
  }
  return matches.map((country) => {
    const name = entityText(country, "name", country.tag);
    return `<button type="button" class="cs-country-candidate-btn" data-company-composer-select-country="${escapeHtml(country.tag)}"><span class="cs-tag-mono">${escapeHtml(country.tag)}</span><span>${escapeHtml(name)}</span></button>`;
  }).join("");
}

function renderCompanyComposerCountrySection() {
  const section = document.getElementById("companyComposerCountrySection");
  if (!section) return;
  section.hidden = false;
  const selectedTag = state.companyComposer.selectedCountryTag;
  const selectedCountry = selectedTag && typeof byTag !== "undefined" ? byTag.get(selectedTag) : null;
  const selectedHtml = selectedCountry
    ? `<div class="cs-country-selected">
        <button type="button" class="cs-pill cs-pill--c1 is-interactive" data-company-composer-clear-country="${escapeHtml(selectedCountry.tag)}">
          <span class="cs-tag-mono">${escapeHtml(selectedCountry.tag)}</span>
          <span class="cs-pill-label">${escapeHtml(entityText(selectedCountry, "name", selectedCountry.tag))}</span>
          <span class="cs-pill-remove" aria-hidden="true">×</span>
        </button>
        <p class="cs-country-hint">${escapeHtml(companyComposerT("board.company.solverCountryHint", "仅保留无限制及该国可成立的公司"))}</p>
      </div>`
    : `<div class="cs-country-search-box">
        <input class="company-solver-constraint-search cs-country-search" type="search" data-company-composer-country-search value="${escapeHtml(state.companyComposer.countrySearch || "")}" placeholder="${escapeHtml(companyComposerT("board.company.solverCountryPlaceholder", "搜索国家名或 TAG（如 PRU、CHI）…"))}" aria-label="${escapeHtml(companyComposerT("board.company.solverCountryPerspective", "游玩国家视角"))}">
        <div class="cs-country-candidates" data-company-composer-country-candidates>${renderCompanyComposerCountryCandidatesHtml()}</div>
      </div>`;
  section.innerHTML = `<div class="cs-side-head"><h3>${escapeHtml(companyComposerT("board.company.solverCountryPerspective", "游玩国家视角"))}</h3></div>${selectedHtml}`;
}

function renderCompanyComposerBoard() {
  if (els.companySolverEntry) els.companySolverEntry.hidden = true;
  if (els.companyComposerEntry) els.companyComposerEntry.hidden = true;
  if (els.companySolverDetailPane) els.companySolverDetailPane.hidden = true;
  renderCompanyComposerCountrySection();
  if (!companyComposerAvailable() || !companyComposerUseCore()) {
    els.resultCount.textContent = "";
    els.activeHint.textContent = companyComposerT("board.company.composer.unavailable", "当前数据集暂无可用的公司数据。");
    els.countryList.className = "country-list company-composer-results";
    els.countryList.innerHTML = `<p class="empty">${escapeHtml(companyComposerT("board.company.composer.unavailable", "当前数据集暂无可用的公司数据。"))}</p>`;
    els.detail.innerHTML = "";
    return;
  }
  const selected = companyComposerState();
  const selectedSet = new Set(selected.selectedCompanyKeys);
  const filtered = companies.filter(matchesCompanyComposerFilters).sort(sortCompanies);
  const selectedCompanies = selected.selectedCompanyKeys.map((key) => byCompany.get(key)).filter(Boolean);
  els.resultCount.textContent = companyComposerT("board.company.composer.resultCount", "{count} 家公司；已选 {selected} 家", { count: localizedNumber(filtered.length), selected: localizedNumber(selectedCompanies.length) });
  els.activeHint.textContent = "";
  els.countryList.className = "country-list company-composer-results";
  const card = (company, isSelected) => `<button type="button" class="company-composer-card${isSelected ? " is-selected" : ""}" data-company-composer-company="${escapeHtml(company.key)}" aria-pressed="${String(isSelected)}" aria-label="${escapeHtml(companyComposerCompanyLabel(company))}" title="${escapeHtml(companyComposerCompanyLabel(company))}">${companyComposerCompanyIcon(company)}<span>${escapeHtml(companyComposerCompanyLabel(company))}</span></button>`;
  const selectedHtml = selectedCompanies.length ? `<section class="company-composer-selected"><div class="company-composer-selected-head"><h2>${escapeHtml(companyComposerT("board.company.composer.selectedCompanies", "已选公司"))} <span>${escapeHtml(localizedNumber(selectedCompanies.length))}</span></h2><button type="button" class="company-composer-summary-link" data-company-composer-summary>${escapeHtml(companyComposerT("board.company.composer.viewSummary", "查看组合摘要"))}</button></div><div class="company-composer-wall">${selectedCompanies.map((company) => card(company, true)).join("")}</div></section>` : "";
  const availableHtml = filtered.filter((company) => !selectedSet.has(company.key)).map((company) => card(company, false)).join("");
  els.countryList.innerHTML = `<section class="company-composer-shell">${selectedHtml}<section class="company-composer-wall-section"><h2>${escapeHtml(companyComposerT("board.company.companies", "公司"))}</h2><div class="company-composer-wall">${availableHtml || `<p class="empty">${escapeHtml(companyComposerT("board.company.empty", "没有匹配结果。"))}</p>`}</div></section></section>`;
  renderCompanyComposerDetail(companyComposerSummary());
}

function companyComposerToggleCompany(key) {
  if (state.detailKind !== "companyComposer" || !byCompany.has(key)) return;
  const index = state.companyComposer.selectedCompanyKeys.indexOf(key);
  if (index >= 0) {
    state.companyComposer.selectedCompanyKeys.splice(index, 1);
    delete state.companyComposer.selectedExtensions[key];
  } else {
    state.companyComposer.selectedCompanyKeys.push(key);
  }
  syncCompanyComposerRoute();
  render();
}

function companyComposerToggleExtension(companyKey, buildingKey) {
  if (state.detailKind !== "companyComposer") return;
  const company = byCompany.get(companyKey);
  if (!company) return;
  const groups = companyComposerChoiceGroupsForCompany(company);
  const targetGroup = groups.find((group) => group.options.includes(buildingKey));
  if (!targetGroup) return;

  const raw = state.companyComposer.selectedExtensions[companyKey];
  const current = Array.isArray(raw) ? raw.slice() : (raw ? [raw] : []);
  const existingIndex = current.indexOf(buildingKey);
  if (existingIndex >= 0) {
    current.splice(existingIndex, 1);
  } else {
    const groupMax = Math.max(1, targetGroup.max || 1);
    const inGroup = current.filter((key) => targetGroup.options.includes(key));
    if (inGroup.length >= groupMax) {
      // Single-choice (or capped) group: replace the oldest picked option in that group.
      const toRemove = inGroup[0];
      const idx = current.indexOf(toRemove);
      if (idx >= 0) current.splice(idx, 1);
    }
    current.push(buildingKey);
  }
  if (!current.length) delete state.companyComposer.selectedExtensions[companyKey];
  else if (current.length === 1) state.companyComposer.selectedExtensions[companyKey] = current[0];
  else state.companyComposer.selectedExtensions[companyKey] = current;

  syncCompanyComposerRoute();
  render();
}

function companyComposerClearSelection() {
  if (state.detailKind !== "companyComposer") return;
  state.companyComposer.selectedCompanyKeys = [];
  state.companyComposer.selectedExtensions = {};
  syncCompanyComposerRoute();
  render();
}

async function copyComposerShareUrl(button) {
  if (typeof copyShareUrlToClipboard === "function") {
    await copyShareUrlToClipboard(button, companyComposerRoutePath());
    return;
  }
  const url = typeof buildAppUrl === "function"
    ? new URL(buildAppUrl(companyComposerRoutePath()), window.location.href).href
    : window.location.href;
  try {
    await navigator.clipboard?.writeText(url);
    if (button) {
      const original = button.dataset.originalLabel || button.textContent;
      button.dataset.originalLabel = original;
      button.textContent = companyComposerT("board.company.shareCopied", "已复制链接");
      clearTimeout(companyComposerShareFeedbackTimer);
      companyComposerShareFeedbackTimer = setTimeout(() => {
        if (button.isConnected) button.textContent = original;
      }, 1800);
    }
  } catch {
    // Ignore clipboard rejection in restricted contexts.
  }
}

async function setCompanyComposerView() {
  if (!companyToolsFeatureAvailable()) return;
  changeBoard("company", "companyComposer");
  state.selectedCompany = "";
  replaceHash(companyComposerRoutePath());
  await ensureDataChunksForRoute();
  render();
}

function bindCompanyComposerInteractions() {
  if (window.__companyComposerInteractionsBound) return;
  window.__companyComposerInteractionsBound = true;
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-company-composer-entry]")) {
      setCompanyComposerView();
      return;
    }
    if (event.target.closest("[data-company-composer-summary]")) {
      els.detail.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (event.target.closest("[data-company-composer-clear]")) {
      companyComposerClearSelection();
      return;
    }
    if (event.target.closest("[data-company-composer-to-solver]")) {
      void openCompanySolverFromComposerSummary();
      return;
    }
    if (event.target.closest("[data-company-composer-to-planner]")) {
      void openIndustryPlannerFromComposerSummary();
      return;
    }
    const shareBtn = event.target.closest("[data-company-composer-share]");
    if (shareBtn) {
      void copyComposerShareUrl(shareBtn);
      return;
    }
    const selectCountryBtn = event.target.closest("[data-company-composer-select-country]");
    if (selectCountryBtn) {
      if (state.detailKind !== "companyComposer") return;
      const tag = selectCountryBtn.dataset.companyComposerSelectCountry || "";
      if (tag && typeof byTag !== "undefined" && byTag.has(tag)) {
        state.companyComposer.selectedCountryTag = tag;
        state.companyComposer.countrySearch = "";
        syncCompanyComposerRoute();
        render();
      }
      return;
    }
    if (event.target.closest("[data-company-composer-clear-country]")) {
      if (state.detailKind !== "companyComposer") return;
      state.companyComposer.selectedCountryTag = "";
      state.companyComposer.countrySearch = "";
      syncCompanyComposerRoute();
      render();
      return;
    }
    const company = event.target.closest("[data-company-composer-company]");
    if (company) {
      companyComposerToggleCompany(company.dataset.companyComposerCompany);
      return;
    }
    const extension = event.target.closest("[data-company-composer-extension]");
    if (extension) companyComposerToggleExtension(extension.dataset.companyComposerExtensionCompany, extension.dataset.companyComposerExtension);
  });
  document.addEventListener("input", (event) => {
    const countryInput = event.target.closest("[data-company-composer-country-search]");
    if (!countryInput || state.detailKind !== "companyComposer") return;
    state.companyComposer.countrySearch = countryInput.value || "";
    const list = document.querySelector("[data-company-composer-country-candidates]");
    if (list) list.innerHTML = renderCompanyComposerCountryCandidatesHtml();
  });
}

window.__companyComposerDebug = () => {
  const summary = companyComposerSummary();
  return summary ? {
    selectedCompanyKeys: summary.selectedCompanies.map((company) => company.key),
    selectedExtensions: { ...state.companyComposer.selectedExtensions },
    buildingGroups: summary.buildingGroups,
    unclassifiedBuildingKeys: summary.unclassifiedBuildingKeys,
    prosperityGroups: summary.prosperityGroups,
  } : null;
};

bindCompanyComposerInteractions();
