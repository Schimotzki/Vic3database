// 资质（Qualifications）一级板块视图、渲染与交互控制模块（依赖 app/pops-calc.js）

let popFallbackLoadPromise = null;
const popFallbackLoadedLocales = new Set();
let popPendingRevealSelected = false;
let popLastRenderedSubtabKey = "";

function popScrollSelectedIntoList(mode = "nearest") {
  const list = els?.countryList?.querySelector(".pop-qual-list");
  const selected = list?.querySelector(".pop-qual-list-item.is-selected");
  if (!list || !selected) return;
  const listRect = list.getBoundingClientRect();
  const itemRect = selected.getBoundingClientRect();
  if (!listRect.height || !itemRect.height) return;
  const relTop = itemRect.top - listRect.top + list.scrollTop;
  const relBottom = relTop + itemRect.height;
  if (mode === "center") {
    list.scrollTop = Math.max(0, Math.round(relTop - (list.clientHeight - itemRect.height) / 2));
    return;
  }
  if (relTop < list.scrollTop) {
    list.scrollTop = Math.max(0, Math.round(relTop - 6));
  } else if (relBottom > list.scrollTop + list.clientHeight) {
    list.scrollTop = Math.max(0, Math.round(relBottom - list.clientHeight + 6));
  }
}

function resolvePopFallbackVersion() {
  const configured = (typeof versionConfig !== "undefined" && versionConfig)
    ? (versionConfig.default_version || versionConfig.versions?.[0]?.version || "")
    : "";
  return String(configured || "1.15.3").trim();
}

function popFallbackAssetPath(relativePath) {
  return typeof appendDataCacheToken === "function" ? appendDataCacheToken(relativePath) : relativePath;
}

function popBoardAvailable() {
  if (!siteViewAvailable("pop")) return false;
  return Boolean(dataIndex?.chunks?.pops || popsData || resolvePopFallbackVersion());
}

function popPanelSwitchHtml(active) {
  const popCount = popsData?.popTypes?.length || dataIndex?.chunks?.pops?.counts?.popTypes || 15;
  const modCount = popsData?.modifiers?.length || dataIndex?.chunks?.pops?.counts?.modifiers || 0;
  const tabs = POP_SUBTABS_REGISTRY
    .filter((entry) => entry.enabled)
    .map((entry) => {
      let countVal = 0;
      if (entry.countType === "popTypes") countVal = popCount;
      else if (entry.countType === "modifiers") countVal = modCount;
      return {
        label: t(entry.labelKey, entry.fallbackLabel),
        active: active === entry.panel,
        showCount: countVal > 0,
        count: countVal > 0 ? localizedNumber(countVal) : "",
        attrs: [`data-pop-panel="${entry.panel}"`, `data-pop-route="${entry.route}"`],
      };
    });
  return `<nav class="pop-panel-switch v3-subnav-rail" aria-label="${escapeHtml(t("board.pop.tabsAria", "资质板块内容"))}">
    ${typeof renderSubnavRailInnerHtml === "function"
      ? renderSubnavRailInnerHtml({
          ariaLabel: t("board.pop.tabsAria", "资质板块内容"),
          tabs,
          tablistClass: "pop-panel-tabs",
        })
      : ""}
  </nav>`;
}

function bindPopPanelSwitch() {
  els.countryList.querySelectorAll("[data-pop-panel]").forEach((button) => {
    button.addEventListener("click", async () => {
      const panel = button.dataset.popPanel;
      const route = button.dataset.popRoute || "/qualifications/professions";
      const alreadyActive = state.popTab === panel;
      if (alreadyActive) return;
      if (typeof pushHash === "function") pushHash(route);
      else replaceHash(route);
      await ensureDataChunksForRoute();
      await applyHash();
      render();
    });
  });
  if (typeof syncSubnavRailOverflow === "function") syncSubnavRailOverflow(els.countryList);
}

// 切换数据集版本时由 data.js 调用：数据译文已整体清空，兜底译文需要重新合并。
function resetPopFallbackCache() {
  popFallbackLoadedLocales.clear();
}

async function ensurePopFallbackDataset() {
  if (dataIndex?.chunks?.pops) return;
  while (popFallbackLoadPromise) {
    try {
      await popFallbackLoadPromise;
    } catch {
      // 上一次兜底加载失败不应阻塞后续重试
    }
  }
  const baselineVersion = resolvePopFallbackVersion();
  const locale = localeRuntime.current === "en" ? "en" : "zh-Hans";
  const localeCacheKey = `${baselineVersion}:${locale}`;
  const needData = !popsData?.popTypes?.length;
  const needLocale = !popFallbackLoadedLocales.has(localeCacheKey);
  if (!needData && !needLocale) return;
  popFallbackLoadPromise = (async () => {
    try {
      const [chunk, locChunk] = await Promise.all([
        needData
          ? loadScriptValue(popFallbackAssetPath(`versions/${baselineVersion}/data-pops.js`), "VIC3_DATA_CHUNK")
          : Promise.resolve(null),
        needLocale
          ? loadScriptValue(popFallbackAssetPath(`versions/${baselineVersion}/locale-pops.${locale}.js`), "VIC3_LOCALE_CHUNKS", { preserveGlobal: true })
          : Promise.resolve(null),
      ]);
      if (chunk?.popsData) {
        popsData = chunk.popsData;
        if (typeof data === "object" && data) data.popsData = chunk.popsData;
        popTypeByKey = new Map((popsData.popTypes || []).map((item) => [item.key, item]));
        state.popFallbackBaselineVersion = baselineVersion;
      }
      const locEntry = locChunk ? Object.values(locChunk).find((item) => item?.chunk === "pops" && item?.locale === locale) : null;
      if (locEntry?.messages) {
        const target = localeRuntime.dataMessages[locale] || (localeRuntime.dataMessages[locale] = {});
        Object.assign(target, locEntry.messages);
        popFallbackLoadedLocales.add(localeCacheKey);
      }
      state.popLoadError = "";
    } catch (error) {
      state.popLoadError = error instanceof Error ? error.message : String(error);
    } finally {
      popFallbackLoadPromise = null;
    }
  })();
  await popFallbackLoadPromise;
}

let popAcceptanceEntitiesLoadPromise = null;
async function ensurePopAcceptanceEntitiesLoaded() {
  if (typeof cultures !== "undefined" && cultures?.length && typeof religions !== "undefined" && religions?.length) {
    popEnsureDefaultAcceptanceEntities(state.popQualCalc);
    return;
  }
  if (popAcceptanceEntitiesLoadPromise) {
    await popAcceptanceEntitiesLoadPromise;
    return;
  }
  popAcceptanceEntitiesLoadPromise = (async () => {
    try {
      state.popCultureLoadError = "";
      await ensureDataChunks(["culture", "religion"], { preserveState: true });
      popEnsureDefaultAcceptanceEntities(state.popQualCalc);
    } catch (err) {
      state.popCultureLoadError = err instanceof Error ? err.message : String(err);
    } finally {
      popAcceptanceEntitiesLoadPromise = null;
    }
    if (state.view === "pop" && popTabNormalized(state.popTab) === "calculator") {
      refreshPopAcceptancePanelAndResults();
    }
  })();
  await popAcceptanceEntitiesLoadPromise;
}

function popTabNormalized(rawTab) {
  if (rawTab === "calculator" || rawTab === "modifiers") return rawTab;
  return "professions";
}

function renderPopBoard() {
  renderPopQualificationsBoard();
}

function renderPopQualificationsBoard() {
  const activePanel = popTabNormalized(state.popTab);
  els.detail.innerHTML = "";
  els.resultCount.textContent = "";
  els.activeHint.textContent = "";

  if (!popsData?.popTypes?.length) {
    if (state.popLoadError) {
      els.countryList.innerHTML = `<section class="pop-qual-shell">
        ${popPanelSwitchHtml(activePanel)}
        <p class="needs-load-error">${escapeHtml(state.popLoadError)}</p>
      </section>`;
      bindPopPanelSwitch();
      return;
    }
    els.countryList.innerHTML = `<section class="pop-qual-shell">
      ${popPanelSwitchHtml(activePanel)}
      <p class="empty">${escapeHtml(t("ui.loadingPill", "正在加载资料"))}</p>
    </section>`;
    bindPopPanelSwitch();
    if (!dataIndex?.chunks?.pops) {
      void ensurePopFallbackDataset().then(() => {
        if (state.view === "pop") renderPopQualificationsBoard();
      });
    }
    return;
  }

  const defines = popsData.defines || {};
  const updateFactor = defines.QUALIFICATIONS_UPDATE_FACTOR ?? 0.0003;
  const startMonths = defines.QUALIFICATIONS_NUM_MONTHS_AT_START ?? 60;
  const popTypes = popsData.popTypes || [];
  const allModifiers = popsData.modifiers || [];
  const isVcSite = Boolean(getSiteManifest().isStandalone && getSiteManifest().id === "victorian-century");
  const currentLocale = localeRuntime.current === "en" ? "en" : "zh-Hans";
  if (!dataIndex?.chunks?.pops && state.popFallbackBaselineVersion && !popFallbackLoadedLocales.has(`${state.popFallbackBaselineVersion}:${currentLocale}`) && !state.popLoadError) {
    void ensurePopFallbackDataset().then(() => {
      if (state.view === "pop") renderPopQualificationsBoard();
    });
  }

  const fallbackNoteHtml = state.popFallbackBaselineVersion
    ? `<div class="pop-qual-fallback-banner">${escapeHtml(t("board.pop.qual.fallbackBanner", { version: state.popFallbackBaselineVersion }))}</div>`
    : "";

  let bodyHtml = "";
  if (activePanel === "calculator") {
    if (state.popQualCalc?.acceptanceMode === "entities" && (!cultures?.length || !religions?.length) && !state.popCultureLoadError) {
      void ensurePopAcceptanceEntitiesLoaded();
    }
    bodyHtml = renderPopCalculatorTabHtml(popTypes, defines, updateFactor, startMonths);
  } else if (activePanel === "modifiers") {
    bodyHtml = renderPopModifiersTabHtml(allModifiers, isVcSite);
  } else {
    bodyHtml = renderPopProfessionsTabHtml(popTypes, allModifiers, updateFactor, startMonths);
  }

  els.countryList.innerHTML = `<section class="pop-qual-shell pop-qual-tab-${escapeHtml(activePanel)}" aria-label="${escapeHtml(t("board.pop.qual.aria", "人群资质机制与计算器"))}">
    ${popPanelSwitchHtml(activePanel)}
    ${fallbackNoteHtml}
    ${bodyHtml}
  </section>`;

  bindPopPanelSwitch();
  bindPopQualificationsEvents(activePanel);

  if (activePanel === "professions" || activePanel === "modifiers") {
    const selectedId = activePanel === "modifiers"
      ? (state.selectedPopModifier || "")
      : (state.selectedPopType || "");
    const subtabKey = `${activePanel}:${selectedId}`;
    const isInitialOrSwitched = popLastRenderedSubtabKey !== subtabKey;
    popLastRenderedSubtabKey = subtabKey;
    const selectedIdx = els.countryList.querySelectorAll(".pop-qual-list-item").length
      ? [...els.countryList.querySelectorAll(".pop-qual-list-item")].findIndex((el) => el.classList.contains("is-selected"))
      : 0;
    if (popPendingRevealSelected || (isInitialOrSwitched && selectedIdx > 0)) {
      popPendingRevealSelected = false;
      popScrollSelectedIntoList("center");
      requestAnimationFrame(() => popScrollSelectedIntoList("center"));
    }
  } else {
    popLastRenderedSubtabKey = activePanel;
    popPendingRevealSelected = false;
  }
}

function renderPopProfessionsTabHtml(popTypes, allModifiers, updateFactor, startMonths) {
  const searchNeedle = String(state.popQualSearch || "").trim().toLowerCase();
  const filteredPops = popTypes.filter((pop) => {
    if (state.popQualStrata !== "all" && pop.strata !== state.popQualStrata) return false;
    if (state.popQualMode === "qualified" && !pop.has_qualifications) return false;
    if (state.popQualMode === "always" && !pop.can_always_hire) return false;
    if (searchNeedle) {
      const hay = [
        pop.key,
        popDisplayName(pop.key, pop),
        entityText(pop, "desc", ""),
        entityText(pop, "growth_desc", ""),
      ].join(" ").toLowerCase();
      if (!hay.includes(searchNeedle)) return false;
    }
    return true;
  });

  const activePop = (state.selectedPopType && filteredPops.find((p) => p.key === state.selectedPopType))
    || filteredPops[0]
    || (state.selectedPopType && popTypeByKey.get(state.selectedPopType))
    || popTypes[0]
    || null;
  if (activePop && state.selectedPopType !== activePop.key && filteredPops.some((p) => p.key === activePop.key)) {
    state.selectedPopType = activePop.key;
  }

  const defineBarText = t("board.pop.qual.defineBar", {
    factor: String(updateFactor),
    months: String(startMonths),
  });

  return `
    <div class="pop-qual-define-bar">
      <span class="pop-qual-define-copy">${escapeHtml(defineBarText)}</span>
      <span class="pop-qual-define-note">${escapeHtml(t("board.pop.qual.coreFormulaNote", "潜力分 ≤ 0 时按原值衰减（不吃正向增幅）；总资质以该人群劳动力为上限。"))}</span>
    </div>

    <div class="pop-qual-master-detail">
      <aside class="pop-qual-list-pane" aria-label="${escapeHtml(t("nav.qualProfessions", "职业资质"))}">
        <div class="pop-qual-list-controls">
          <input id="popQualSearchInput" class="pop-qual-search-input" type="search" value="${escapeHtml(state.popQualSearch)}" placeholder="${escapeHtml(t("board.pop.qual.searchPlaceholder", "搜索职业名、Key 或修正…"))}" data-pop-qual-search>
          <div class="pop-qual-filter-pills">
            ${[
              { id: "all", label: t("ui.all", "全部") },
              { id: "upper", label: popStrataLabel("upper") },
              { id: "middle", label: popStrataLabel("middle") },
              { id: "lower", label: popStrataLabel("lower") },
            ].map((s) => `<button type="button" class="pop-qual-toggle-pill${state.popQualStrata === s.id ? " is-active" : ""}" data-pop-strata-filter="${s.id}" aria-pressed="${state.popQualStrata === s.id}">${escapeHtml(s.label)}</button>`).join("")}
          </div>
          <div class="pop-qual-filter-pills">
            ${[
              { id: "all", label: t("board.pop.qual.mode.all", "全部类型") },
              { id: "qualified", label: t("board.pop.qual.mode.qualified", "需资质 (11)") },
              { id: "always", label: t("board.pop.qual.mode.always", "随时可雇佣 (4)") },
            ].map((m) => `<button type="button" class="pop-qual-toggle-pill${state.popQualMode === m.id ? " is-active" : ""}" data-pop-mode-filter="${m.id}" aria-pressed="${state.popQualMode === m.id}">${escapeHtml(m.label)}</button>`).join("")}
          </div>
        </div>

        <div class="pop-qual-list" role="listbox" aria-label="${escapeHtml(t("nav.qualProfessions", "职业资质"))}">
          ${filteredPops.map((pop) => {
            const isSelected = activePop?.key === pop.key;
            const summary = popRuleSummaryData(pop.key);
            return `<button type="button" class="pop-qual-list-item${isSelected ? " is-selected" : ""}${pop.can_always_hire ? " is-always-hire" : ""}" data-pop-select="${escapeHtml(pop.key)}" role="option" aria-selected="${isSelected}" aria-current="${isSelected ? "true" : "false"}">
              <img src="${escapeHtml(pop.icon)}" alt="" loading="lazy">
              <span class="pop-qual-list-copy">
                <strong>${escapeHtml(popDisplayName(pop.key, pop))}</strong>
                <small>${escapeHtml(summary.threshold)}</small>
              </span>
              <span class="pop-qual-list-badges">
                <span class="pop-qual-strata-tag is-${escapeHtml(pop.strata)}">${escapeHtml(popStrataLabel(pop.strata))}</span>
                <span class="pop-qual-gate-tag ${pop.has_qualifications ? "is-gated" : "is-always"}">${escapeHtml(pop.has_qualifications ? t("board.pop.qual.mode.qualifiedShort", "需资质") : t("board.pop.qual.alwaysHireTag", "随时可雇佣"))}</span>
              </span>
            </button>`;
          }).join("") || `<p class="pop-qual-empty-cell">${escapeHtml(t("board.pop.qual.empty", "没有匹配的职业。"))}</p>`}
        </div>
      </aside>

      <div class="pop-qual-detail-pane">
        ${activePop ? renderPopProfessionDetailHtml(activePop, allModifiers) : `<p class="pop-qual-empty-cell">${escapeHtml(t("board.pop.qual.empty", "没有匹配的职业。"))}</p>`}
      </div>
    </div>`;
}

function renderPopModifierEffectsListHtml(item) {
  const modifierDefs = popsData?.modifierDefs || {};
  return `<ul class="pop-qual-mod-detail-list">
    ${(item?.modifiers || []).map((m) => {
      const modDef = modifierDefs[m.key];
      const modName = entityText(modDef, "name", m.key);
      const valText = popFormatModifierValue(m, modDef);
      const tone = popModifierTone(m, modDef);
      return `<li class="pop-qual-mod-detail-row">
        <div class="pop-qual-mod-detail-copy">
          <strong class="pop-qual-mod-effect-name">${escapeHtml(modName)}</strong>
          <div class="pop-qual-mod-detail-meta">
            <span class="pop-qual-gate-tag">${escapeHtml(popModContextLabel(m.context))}</span>
            <code>${escapeHtml(m.key)}</code>
          </div>
        </div>
        ${valText ? `<strong class="pop-qual-mod-effect-val is-${tone}">${escapeHtml(valText)}</strong>` : ""}
      </li>`;
    }).join("")}
  </ul>`;
}

function renderPopModifierSourceLinksHtml(item) {
  const sources = item?.sources || [];
  if (!sources.length) return "";
  const isEn = localeRuntime.current === "en";
  const kindLabel = (k) => {
    if (k === "journal") return isEn ? "Journal Entry" : "日志条目";
    if (k === "decision") return isEn ? "Decision" : "决议";
    return isEn ? "Event" : "触发事件";
  };
  return `<div class="pop-qual-source-links">
    ${sources.map((src) => `<a class="pop-qual-mini-btn pop-qual-source-ref-link" href="${escapeHtml(src.route)}">
      <span class="pop-qual-gate-tag">${escapeHtml(kindLabel(src.kind))}</span>
      <span>${escapeHtml(entityText(src, "name", src.key))}</span>
      <span aria-hidden="true">→</span>
    </a>`).join("")}
  </div>`;
}

function popApplyModifierSpecToCalc(item) {
  const spec = item ? popModifierCalcSpec(item) : null;
  if (!spec || !state.popQualCalc) return;
  if (spec.kind === "socialHierarchy" && spec.socialHierarchyLaw) {
    state.popQualCalc.socialHierarchyLaw = spec.socialHierarchyLaw;
  } else if (spec.kind === "citizenship" && spec.citizenshipLaw) {
    state.popQualCalc.citizenshipLaw = spec.citizenshipLaw;
  } else if (spec.kind === "activeModifier" && spec.activeModifierId) {
    const list = Array.isArray(state.popQualCalc.activeModifierIds) ? [...state.popQualCalc.activeModifierIds] : [];
    if (!list.includes(spec.activeModifierId)) list.push(spec.activeModifierId);
    state.popQualCalc.activeModifierIds = list;
  }
  if (spec.flagPatch) {
    Object.assign(state.popQualCalc, spec.flagPatch);
    if (spec.flagPatch.totalSeparation === true) state.popQualCalc.churchLaw = "law_total_separation";
    if (spec.flagPatch.sourcePop === "peasants") state.popQualCalc.deployedWar = false;
  }
}

function popRelatedModifierRowHtml(item) {
  const visual = popSourceVisualMeta(item);
  const summaryVal = popSourceSummaryValue(item);
  const expanded = Boolean(state.popQualExpandedRelatedMods?.has(item.id));
  const calcSpec = popModifierCalcSpec(item);
  const vcBadge = item.vc_change === "added"
    ? `<span class="pill tag-vc tag-vc-added">${escapeHtml(t("filter.vcAdded", "VC新增"))}</span>`
    : item.vc_change === "adjusted"
      ? `<span class="pill tag-vc tag-vc-adjusted">${escapeHtml(t("filter.vcAdjusted", "VC调整"))}</span>`
      : "";
  const subLabel = [t(`board.pop.qual.modCat.${item.category}`, item.category), visual.parentLabel].filter(Boolean).join(" · ");
  return `<article class="pop-qual-related-card${expanded ? " is-expanded" : ""}" data-pop-related-card="${escapeHtml(item.id)}">
    <button type="button" class="pop-qual-related-row" data-pop-toggle-related-mod="${escapeHtml(item.id)}" aria-expanded="${expanded}">
      <span class="pop-qual-related-main">
        ${visual.iconPath ? `<img src="${escapeHtml(visual.iconPath)}" alt="" loading="lazy" onerror="this.remove()">` : `<span class="pop-qual-list-icon-fallback pop-qual-related-fallback" aria-hidden="true">◆</span>`}
        <strong>${escapeHtml(entityText(item, "name", item.key))}</strong>
        <span class="pop-qual-gate-tag">${escapeHtml(subLabel)}</span>
        ${vcBadge}
      </span>
      <span class="pop-qual-related-tail">
        <span class="pop-qual-mod-effect-val is-${summaryVal.tone}">${escapeHtml(summaryVal.text)}</span>
        <span class="pop-qual-related-chevron" aria-hidden="true">${expanded ? "▾" : "▸"}</span>
      </span>
    </button>
    ${expanded ? `<div class="pop-qual-related-body">
      ${renderPopModifierEffectsListHtml(item)}
      ${renderPopModifierSourceLinksHtml(item)}
      <div class="pop-qual-related-actions">
        ${calcSpec ? `<button type="button" class="pop-qual-mini-btn" data-pop-mod-apply-calc="${escapeHtml(item.id)}">${escapeHtml(t("board.pop.qual.mod.applyToCalc", "带入计算器试算"))}</button>` : ""}
        <button type="button" class="pop-qual-mini-btn" data-pop-jump-mod="${escapeHtml(item.id)}">${escapeHtml(t("board.pop.qual.viewInModifiersTab", "在修正来源中查看"))} →</button>
        ${item.route ? `<a class="pop-qual-mini-btn" href="${escapeHtml(item.route)}">${escapeHtml(t("board.pop.qual.mod.openSourcePage", "查看来源页面"))} →</a>` : ""}
      </div>
    </div>` : ""}
  </article>`;
}

function renderPopProfessionDetailHtml(pop, allModifiers) {
  const summary = popRuleSummaryData(pop.key);
  const growthDesc = entityText(pop, "growth_desc", "") || entityText(pop, "desc", "");
  const basicDesc = entityText(pop, "desc", "");
  const interpHtml = pop.has_qualifications && typeof renderPopQualificationsInterpreterHtml === "function"
    ? renderPopQualificationsInterpreterHtml(pop)
    : "";
  const favoredHtml = pop.favored_types?.length
    ? `<div class="pop-qual-favored-list">${pop.favored_types.map((fav) => `
        <a class="pdx-pill pdx-c10 pop-qual-fav-pill" href="#/qualifications/professions/${encodeURIComponent(fav.key)}" data-pop-jump-prof="${escapeHtml(fav.key)}">
          <img class="pdx-ico-img" src="assets/pops/${escapeHtml(fav.key)}.webp" alt="" loading="lazy">
          <span class="pdx-pill-text">${escapeHtml(popDisplayName(fav.key))}</span>
          <b class="pop-qual-mult-badge">×${escapeHtml(String(fav.multiplier))}</b>
        </a>
      `).join("")}</div>`
    : `<span class="pop-qual-muted">${escapeHtml(pop.can_always_hire ? t("board.pop.qual.alwaysHireTag", "随时可雇佣") : "—")}</span>`;

  const { direct, global } = popModifiersForProfession(pop.key, allModifiers);
  const showAllGlobal = Boolean(state.popQualShowAllGlobalMods);
  const globalVisible = showAllGlobal ? global : global.slice(0, 6);

  return `
    <header class="pop-qual-detail-head">
      <div class="pop-qual-detail-identity">
        <img src="${escapeHtml(pop.icon)}" alt="">
        <div>
          <div class="pop-qual-detail-title-row">
            <h2>${escapeHtml(popDisplayName(pop.key, pop))}</h2>
            <span class="pop-qual-strata-tag is-${escapeHtml(pop.strata)}">${escapeHtml(popStrataLabel(pop.strata))}</span>
            <span class="pop-qual-gate-tag ${pop.has_qualifications ? "is-gated" : "is-always"}">${escapeHtml(pop.has_qualifications ? t("board.pop.qual.mode.qualifiedShort", "需资质") : t("board.pop.qual.alwaysHireTag", "随时可雇佣"))}</span>
          </div>
          <code class="pop-qual-detail-key">${escapeHtml(pop.key)}</code>
        </div>
      </div>
      <button type="button" class="pop-qual-action-btn" data-pop-try-calc="${escapeHtml(pop.key)}">${escapeHtml(t("board.pop.qual.tryInCalc", "在计算器中试算"))}</button>
    </header>

    ${(growthDesc || basicDesc) ? `<p class="pop-qual-official-desc">${escapeHtml(growthDesc || basicDesc)}</p>` : ""}

    <dl class="pop-qual-rule-grid">
      <div>
        <dt>${escapeHtml(t("board.pop.qual.col.threshold", "准入门槛"))}</dt>
        <dd>${escapeHtml(summary.threshold)}</dd>
      </div>
      <div>
        <dt>${escapeHtml(t("board.pop.qual.col.formula", "基础公式"))}</dt>
        <dd><code class="pop-qual-formula-code">${escapeHtml(summary.formula)}</code></dd>
      </div>
      <div>
        <dt>${escapeHtml(t("board.pop.qual.col.favored", "偏向来源职业"))}</dt>
        <dd>${favoredHtml}</dd>
      </div>
      <div>
        <dt>${escapeHtml(t("board.pop.qual.col.penalties", "惩罚 / 衰减与法律限制"))}</dt>
        <dd class="pop-qual-penalty-cell">
          <span>${escapeHtml(summary.penalties)}</span>
          ${summary.decay !== "—" ? `<small>${escapeHtml(summary.decay)}</small>` : ""}
        </dd>
      </div>
    </dl>

    <section class="pop-qual-detail-block">
      <h3>${escapeHtml(t("board.pop.qual.col.script", "脚本解读"))}</h3>
      ${pop.has_qualifications
        ? interpHtml
        : `<p class="pop-qual-always-explain">${escapeHtml(t("board.pop.qual.alwaysHireExplain", "该职业属于随时可雇佣人群（can_always_hire），没有单独的资质脚本公式，符合条件的劳动力可直接入职。"))}</p>`}
    </section>

    <section class="pop-qual-detail-block">
      <div class="pop-qual-block-head">
        <h3>${escapeHtml(t("board.pop.qual.relatedModifiers", "相关修正来源"))}</h3>
        <button type="button" class="pop-qual-mini-btn" data-pop-open-modifiers>${escapeHtml(t("board.pop.qual.viewAllModifiers", "查看全部修正"))} (${allModifiers.length})</button>
      </div>
      ${direct.length
        ? `<div class="pop-qual-subblock">
            <h4>${escapeHtml(t("board.pop.qual.directModifiers", "专属修正"))} (${direct.length})</h4>
            <div class="pop-qual-related-list">${direct.map((item) => popRelatedModifierRowHtml(item)).join("")}</div>
          </div>`
        : `<p class="pop-qual-muted">${escapeHtml(t("board.pop.qual.noDirectModifiers", "该职业暂无专属修正，受下方全局人群资质修正影响。"))}</p>`}
      ${globalVisible.length
        ? `<div class="pop-qual-subblock">
            <div class="pop-qual-block-head">
              <h4>${escapeHtml(t("board.pop.qual.globalModifiers", "全局人群修正"))} (${global.length})</h4>
              ${global.length > 6 ? `<button type="button" class="pop-qual-mini-btn" data-pop-toggle-all-global-mods>${escapeHtml(showAllGlobal ? t("board.pop.qual.collapseGlobalMods", "收起全局修正") : t("board.pop.qual.expandAllGlobalMods", { count: global.length }))}</button>` : ""}
            </div>
            <div class="pop-qual-related-list">${globalVisible.map((item) => popRelatedModifierRowHtml(item)).join("")}</div>
          </div>`
        : ""}
    </section>`;
}

function popCalcResultMeta(res, targetGoal) {
  const statusInfo = res.monthlyChange > 0
    ? { cls: "is-pos", label: t("board.pop.qual.calc.statusGrowing", "正增长") }
    : res.monthlyChange < 0
      ? { cls: "is-neg", label: t("board.pop.qual.calc.statusDecay", "衰减中") }
      : { cls: "is-zero", label: t("board.pop.qual.calc.statusBlocked", "受限停滞") };
  const goal = Math.max(10, Number(targetGoal || 1000) || 1000);
  const etaText = res.monthlyChange > 0
    ? t("board.pop.qual.calc.monthsToGoal", {
        target: localizedNumber(goal),
        months: localizedNumber(Math.ceil(goal / res.monthlyChange)),
      })
    : t("board.pop.qual.calc.alreadyZero", "当前条件无法产生正向资质");
  return { statusInfo, etaText };
}

function popOrderedCalculatorResults(popTypes, calcState, defines) {
  const rawList = popTypes
    .map((pop, idx) => ({
      pop,
      idx,
      eval: evaluatePopQualifications(pop.key, calcState, defines),
    }))
    .filter((entry) => !entry.eval.canAlwaysHire);

  if (state.popQualCalcSort === "monthly") {
    rawList.sort((a, b) => (
      (b.eval.monthlyChange - a.eval.monthlyChange)
      || (a.idx - b.idx)
    ));
  }
  const maxAbs = Math.max(1, ...rawList.map((r) => Math.abs(r.eval.monthlyChange || 0)));
  return { list: rawList, maxAbs };
}

function popAcceptanceTierClass(threshold) {
  const tVal = Number(threshold);
  if (tVal >= 80) return "is-full";
  if (tVal >= 60) return "is-second";
  if (tVal >= 40) return "is-prejudice";
  if (tVal >= 20) return "is-erasure";
  return "is-hostile";
}

function popFormatSignedInt(val) {
  const num = Number(val) || 0;
  return num > 0 ? `+${num}` : String(num);
}

function popFilterCulturesByQuery(list, query) {
  const q = String(query || "").trim().toLowerCase();
  const mapped = list.map((c) => {
    const label = entityText(c, "name", c.key);
    return { record: c, key: c.key, label };
  });
  mapped.sort((a, b) => a.label.localeCompare(b.label, localeRuntime.current === "en" ? "en" : "zh-Hans-CN"));
  if (!q) return mapped;
  return mapped.filter((item) => {
    const rec = item.record;
    return (
      item.label.toLowerCase().includes(q)
      || item.key.toLowerCase().includes(q)
      || popCultureTraitName(rec.heritage).toLowerCase().includes(q)
      || String(rec.heritage?.key || "").toLowerCase().includes(q)
      || popCultureTraitName(rec.language).toLowerCase().includes(q)
      || String(rec.language?.key || "").toLowerCase().includes(q)
      || (rec.traditions || []).some((tr) => (
        popCultureTraitName(tr).toLowerCase().includes(q)
        || String(tr?.key || "").toLowerCase().includes(q)
      ))
    );
  });
}

function popCultureTraitSummary(cultureRecord) {
  if (!cultureRecord) return "";
  const her = popCultureTraitName(cultureRecord.heritage);
  const lang = popCultureTraitName(cultureRecord.language);
  const trads = (cultureRecord.traditions || []).map((tr) => popCultureTraitName(tr)).filter(Boolean);
  return [her, lang, ...trads].filter(Boolean).join(" · ");
}

function popFilterReligionsByQuery(list, query) {
  const q = String(query || "").trim().toLowerCase();
  const mapped = list.map((r) => {
    const label = entityText(r, "name", r.key);
    return { record: r, key: r.key, label };
  });
  mapped.sort((a, b) => a.label.localeCompare(b.label, localeRuntime.current === "en" ? "en" : "zh-Hans-CN"));
  if (!q) return mapped;
  return mapped.filter((item) => {
    const rec = item.record;
    return (
      item.label.toLowerCase().includes(q)
      || item.key.toLowerCase().includes(q)
      || String(entityText(rec, "heritageName", "") || "").toLowerCase().includes(q)
      || String(rec.heritage_key || "").toLowerCase().includes(q)
      || String(entityText(rec, "heritageGroupName", "") || "").toLowerCase().includes(q)
      || String(rec.heritage_group_key || "").toLowerCase().includes(q)
    );
  });
}

function popAcceptanceImpactHintLines(accEval) {
  const isEn = localeRuntime.current === "en";
  const hints = [];
  if (accEval.culturalScore < 60) {
    hints.push({
      tone: "neg",
      text: isEn
        ? `Cultural ${accEval.culturalScore} < 60: Aristocrats / Capitalists / Academics / Bureaucrats ×0.1; Non-servicemen Officers blocked`
        : `文化接纳 ${accEval.culturalScore} < 60：贵族/资本家/学者/官僚 ×0.1；非军人无法转军官`,
    });
  } else if (accEval.culturalScore === 60) {
    hints.push({
      tone: "neutral",
      text: isEn
        ? "Cultural = 60: No penalty for Aristocrats / Capitalists / Academics / Bureaucrats; Officers require strictly > 60 for non-servicemen"
        : "文化接纳 = 60：免除贵族/资本家/学者/官僚歧视惩罚；但军官要求严格 > 60，非军人仍无法转军官",
    });
  } else {
    hints.push({
      tone: "pos",
      text: isEn
        ? `Cultural ${accEval.culturalScore} > 60: No cultural discrimination penalty; non-servicemen can qualify as Officers`
        : `文化接纳 ${accEval.culturalScore} > 60：免除全部文化歧视惩罚，且非军人可转军官`,
    });
  }
  if (accEval.religiousRaw < 15) {
    hints.push({
      tone: "neg",
      text: isEn
        ? `Religious ${popFormatSignedInt(accEval.religiousRaw)} < 15: Clergymen ×0.2`
        : `宗教接纳 ${popFormatSignedInt(accEval.religiousRaw)} < 15：教士资质 ×0.2`,
    });
  }
  if (accEval.combinedAcceptance >= 80) {
    hints.push({
      tone: "pos",
      text: isEn
        ? `Combined ${accEval.combinedAcceptance} ≥ 80: Bureaucrats ×2`
        : `综合接纳 ${accEval.combinedAcceptance} ≥ 80：官僚资质 ×2`,
    });
  } else if (accEval.combinedAcceptance >= 60) {
    hints.push({
      tone: "pos",
      text: isEn
        ? `Combined ${accEval.combinedAcceptance} ≥ 60: Bureaucrats ×1.5`
        : `综合接纳 ${accEval.combinedAcceptance} ≥ 60：官僚资质 ×1.5`,
    });
  }
  if (accEval.lawStatusQualPct !== 0) {
    hints.push({
      tone: accEval.lawStatusQualPct > 0 ? "pos" : "neg",
      text: isEn
        ? `Citizenship law (${accEval.status.label}): Qualification growth ${popFormatSignedInt(accEval.lawStatusQualPct)}%`
        : `公民权法律（${accEval.status.label}）：资质增长 ${popFormatSignedInt(accEval.lawStatusQualPct)}%`,
    });
  }
  if (accEval.entityMatch?.ready && accEval.entityMatch.primaryCultureCount > 1 && !accEval.relations.isPrimaryCulture) {
    hints.push({
      tone: "pos",
      text: isEn
        ? `Matched highest-acceptance primary culture: ${accEval.entityMatch.bestPrimaryCultureName}`
        : `多主流文化取最高接纳匹配：${accEval.entityMatch.bestPrimaryCultureName}`,
    });
  }
  return hints;
}

function renderPopAcceptanceCardHtml(calcState) {
  const isEn = localeRuntime.current === "en";
  const mode = calcState.acceptanceMode === "entities" ? "entities" : "relations";
  const citLaws = popAcceptanceCitizenshipLaws();
  const chLaws = popAcceptanceChurchLaws();
  const bonusSources = popAcceptanceBonusSources();
  const activeBonusSet = new Set(Array.isArray(calcState.acceptanceBonusIds) ? calcState.acceptanceBonusIds : []);

  if (mode === "entities") {
    popEnsureDefaultAcceptanceEntities(calcState);
  }
  const accEval = evaluatePopAcceptance(calcState);
  const totals = accEval.totals || {};

  const primaryCultureVal = Number(totals.country_acceptance_primary_culture_add ?? 100);
  const homelandVal = Number(totals.country_acceptance_homeland_add ?? 0);
  const notHomelandVal = Number(totals.country_acceptance_not_homeland_add ?? 0);

  const herOptions = [
    { id: "same", label: t("board.pop.qual.acc.herSame", "同传承"), score: Number(totals.country_acceptance_shared_heritage_trait_add ?? 0) },
    { id: "group", label: t("board.pop.qual.acc.herGroup", "同传承组"), score: Number(totals.country_acceptance_shared_heritage_trait_group_add ?? 0) },
    { id: "none", label: t("board.pop.qual.acc.none", "无共享"), score: Number(totals.country_acceptance_no_shared_heritage_trait_add ?? 0) },
  ];
  const langOptions = [
    { id: "same", label: t("board.pop.qual.acc.langSame", "同语言"), score: Number(totals.country_acceptance_shared_language_trait_add ?? 0) },
    { id: "group", label: t("board.pop.qual.acc.langGroup", "同语言组"), score: Number(totals.country_acceptance_shared_language_trait_group_add ?? 0) },
    { id: "none", label: t("board.pop.qual.acc.none", "无共享"), score: Number(totals.country_acceptance_no_shared_language_trait_add ?? 0) },
  ];
  const tradOptions = [
    { id: "shared", label: t("board.pop.qual.acc.tradShared", "共享传统"), score: Number(totals.country_acceptance_shared_tradition_trait_add ?? 0) },
    { id: "none", label: t("board.pop.qual.acc.none", "无共享"), score: Number(totals.country_acceptance_no_shared_tradition_trait_add ?? 0) },
  ];
  const relOptions = [
    { id: "state", label: t("board.pop.qual.acc.relState", "国教"), score: Number(totals.country_acceptance_state_religion_add ?? 0) },
    { id: "trait", label: t("board.pop.qual.acc.relTrait", "同宗教特征"), score: Number(totals.country_acceptance_shared_religious_trait_add ?? 0) },
    { id: "group", label: t("board.pop.qual.acc.relGroup", "同宗教特征组"), score: Number(totals.country_acceptance_shared_religious_trait_group_add ?? 0) },
    { id: "none", label: t("board.pop.qual.acc.relNone", "不同宗教"), score: Number(totals.country_acceptance_no_shared_religious_trait_add ?? 0) },
  ];

  const allCultures = typeof cultures !== "undefined" ? cultures : [];
  const allReligions = typeof religions !== "undefined" ? religions : [];
  const needCultureChunk = mode === "entities" && !allCultures.length;

  let entitySectionHtml = "";
  if (mode === "entities") {
    if (needCultureChunk) {
      entitySectionHtml = `<div class="pop-qual-acc-loading" data-pop-acc-loading>
        ${state.popCultureLoadError
          ? `<span>${escapeHtml(state.popCultureLoadError)}</span>`
          : `<span>${escapeHtml(t("board.pop.qual.acc.loadingEntities", "正在按需加载全量文化与宗教特征库…"))}</span>`}
      </div>`;
    } else {
      const primaryQuery = String(state.popPrimaryCultureSearch || "").trim();
      const popQuery = String(state.popTargetCultureSearch || "").trim();
      const stateRelQuery = String(state.popStateReligionSearch || "").trim();
      const popRelQuery = String(state.popTargetReligionSearch || "").trim();
      const primaryFiltered = popFilterCulturesByQuery(allCultures, primaryQuery);
      const popFiltered = popFilterCulturesByQuery(allCultures, popQuery);
      const ensureOptionVisible = (filtered, sourceList, selectedKey) => {
        if (!selectedKey || filtered.some((x) => x.key === selectedKey)) return filtered;
        const found = sourceList.find((c) => c.key === selectedKey);
        return found ? [{ record: found, key: found.key, label: entityText(found, "name", found.key) }, ...filtered] : filtered;
      };
      const primaryOpts = ensureOptionVisible(primaryFiltered, allCultures, calcState.primaryCultureKey);
      const popOpts = ensureOptionVisible(popFiltered, allCultures, calcState.popCultureKey);
      const isStateAtheism = accEval.selectedChurch?.key === "law_state_atheism";
      const effectiveStateRelKey = isStateAtheism ? "atheist" : calcState.stateReligionKey;
      const stateRelFiltered = popFilterReligionsByQuery(allReligions, stateRelQuery);
      const popRelFiltered = popFilterReligionsByQuery(allReligions, popRelQuery);
      const stateRelOpts = ensureOptionVisible(stateRelFiltered, allReligions, effectiveStateRelKey);
      const popRelOpts = ensureOptionVisible(popRelFiltered, allReligions, calcState.popReligionKey);
      const filterCountText = (query, count) => {
        if (!query) return "";
        return count > 0
          ? t("board.pop.qual.acc.filterMatchCount", { count: localizedNumber(count) })
          : t("board.pop.qual.acc.filterNoMatch", "无匹配");
      };

      const m = accEval.entityMatch;
      const primaryKeys = popPrimaryCultureListFromState(calcState);
      const cultureByKeyMap = new Map(allCultures.map((c) => [c.key, c]));
      const bestPrimaryTraits = popCultureTraitSummary(m?.bestPrimaryCulture);
      const cTraits = popCultureTraitSummary(m?.popCulture);
      const relInfoPrimary = m?.stateReligion ? `${entityText(m.stateReligion, "name", m.stateReligion.key)} (${entityText(m.stateReligion, "heritageName", m.stateReligion.heritage_key || "")})` : "";
      const relInfoPop = m?.popReligion ? `${entityText(m.popReligion, "name", m.popReligion.key)} (${entityText(m.popReligion, "heritageName", m.popReligion.heritage_key || "")})` : "";

      entitySectionHtml = `
        <div class="pop-qual-acc-entity-toolbar">
          <button type="button" class="pop-qual-mini-btn" data-pop-acc-copy-primary>${escapeHtml(t("board.pop.qual.acc.copyPrimary", "设为同主流文化/国教"))}</button>
          <button type="button" class="pop-qual-mini-btn" data-pop-acc-swap-entities>${escapeHtml(t("board.pop.qual.acc.swapEntities", "互换双方"))}</button>
          <button type="button" class="pop-qual-toggle-pill${calcState.isHomeland ? " is-active" : ""}" data-pop-acc-homeland aria-pressed="${Boolean(calcState.isHomeland)}">
            <span>${escapeHtml(t("board.pop.qual.acc.homeland", "处于文化本土"))}</span>
            ${homelandVal ? `<small>${escapeHtml(popFormatSignedInt(homelandVal))}</small>` : ""}
          </button>
        </div>

        <div class="pop-qual-acc-entity-grid">
          <div class="pop-qual-acc-picker">
            <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.acc.primaryCulture", "国家主流文化"))} (${primaryKeys.length})</span>
            <div class="pop-qual-primary-tags" data-pop-primary-culture-tags>
              ${primaryKeys.map((pk) => {
                const cObj = cultureByKeyMap.get(pk);
                const cLabel = cObj ? entityText(cObj, "name", pk) : pk;
                const isBest = m?.bestPrimaryCultureKey === pk && primaryKeys.length > 1;
                return `<span class="pop-qual-primary-tag${isBest ? " is-best" : ""}" data-pop-primary-tag="${escapeHtml(pk)}">
                  <span>${escapeHtml(cLabel)}</span>
                  ${primaryKeys.length > 1 ? `<button type="button" class="pop-qual-primary-remove" data-pop-remove-primary="${escapeHtml(pk)}" aria-label="${escapeHtml(t("ui.remove", "移除"))} ${escapeHtml(cLabel)}">×</button>` : ""}
                </span>`;
              }).join("")}
            </div>
            <div class="pop-qual-filter-row">
              <input type="search" class="pop-qual-acc-filter" value="${escapeHtml(state.popPrimaryCultureSearch || "")}" placeholder="${escapeHtml(t("board.pop.qual.acc.filterCulture", "筛选文化或特征…"))}" data-pop-acc-filter="primary" data-pop-first-match-key="${escapeHtml(primaryFiltered[0]?.key || "")}">
              <span class="pop-qual-filter-count${primaryQuery && !primaryFiltered.length ? " is-empty" : ""}" data-pop-acc-filter-count="primary">${escapeHtml(filterCountText(primaryQuery, primaryFiltered.length))}</span>
            </div>
            <div class="pop-qual-primary-select-row">
              <select class="pop-qual-acc-select" data-pop-acc-entity="primaryCultureKey" aria-label="${escapeHtml(t("board.pop.qual.acc.primaryCulture", "国家主流文化"))}">
                ${primaryOpts.map((opt) => `<option value="${escapeHtml(opt.key)}"${opt.key === calcState.primaryCultureKey ? " selected" : ""}>${escapeHtml(opt.label)} (${escapeHtml(opt.key)})</option>`).join("")}
              </select>
              <button type="button" class="pop-qual-mini-btn" data-pop-add-primary title="${escapeHtml(t("board.pop.qual.acc.addPrimary", "再添加一个主流文化"))}">+ ${escapeHtml(t("board.pop.qual.acc.addPrimaryShort", "添加"))}</button>
            </div>
            ${bestPrimaryTraits ? `<small class="pop-qual-acc-traits">${escapeHtml(bestPrimaryTraits)}</small>` : ""}
          </div>

          <div class="pop-qual-acc-picker">
            <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.acc.popCulture", "当前人群文化"))}</span>
            <div class="pop-qual-filter-row">
              <input type="search" class="pop-qual-acc-filter" value="${escapeHtml(state.popTargetCultureSearch || "")}" placeholder="${escapeHtml(t("board.pop.qual.acc.filterCulture", "筛选文化或特征…"))}" data-pop-acc-filter="pop" data-pop-first-match-key="${escapeHtml(popFiltered[0]?.key || "")}">
              <span class="pop-qual-filter-count${popQuery && !popFiltered.length ? " is-empty" : ""}" data-pop-acc-filter-count="pop">${escapeHtml(filterCountText(popQuery, popFiltered.length))}</span>
            </div>
            <select class="pop-qual-acc-select" data-pop-acc-entity="popCultureKey" aria-label="${escapeHtml(t("board.pop.qual.acc.popCulture", "当前人群文化"))}">
              ${popOpts.map((opt) => `<option value="${escapeHtml(opt.key)}"${opt.key === calcState.popCultureKey ? " selected" : ""}>${escapeHtml(opt.label)} (${escapeHtml(opt.key)})</option>`).join("")}
            </select>
            ${cTraits ? `<small class="pop-qual-acc-traits">${escapeHtml(cTraits)}</small>` : ""}
          </div>

          <div class="pop-qual-acc-picker">
            <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.acc.stateReligion", "国家国教"))}</span>
            ${!isStateAtheism ? `<div class="pop-qual-filter-row">
              <input type="search" class="pop-qual-acc-filter" value="${escapeHtml(state.popStateReligionSearch || "")}" placeholder="${escapeHtml(t("board.pop.qual.acc.filterReligion", "筛选宗教或传袭…"))}" data-pop-acc-rel-filter="state" data-pop-first-match-key="${escapeHtml(stateRelFiltered[0]?.key || "")}">
              <span class="pop-qual-filter-count${stateRelQuery && !stateRelFiltered.length ? " is-empty" : ""}" data-pop-acc-rel-filter-count="state">${escapeHtml(filterCountText(stateRelQuery, stateRelFiltered.length))}</span>
            </div>` : ""}
            <select class="pop-qual-acc-select" data-pop-acc-entity="stateReligionKey"${isStateAtheism ? " disabled" : ""} aria-label="${escapeHtml(t("board.pop.qual.acc.stateReligion", "国家国教"))}">
              ${stateRelOpts.map((opt) => `<option value="${escapeHtml(opt.key)}"${opt.key === effectiveStateRelKey ? " selected" : ""}>${escapeHtml(opt.label)}</option>`).join("")}
            </select>
            ${isStateAtheism ? `<small class="pop-qual-acc-traits is-locked">${escapeHtml(t("board.pop.qual.acc.atheismLockedHint", "国家无神论下国教自动锁定为无神论"))}</small>` : (relInfoPrimary ? `<small class="pop-qual-acc-traits">${escapeHtml(relInfoPrimary)}</small>` : "")}
          </div>

          <div class="pop-qual-acc-picker">
            <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.acc.popReligion", "当前人群宗教"))}</span>
            <div class="pop-qual-filter-row">
              <input type="search" class="pop-qual-acc-filter" value="${escapeHtml(state.popTargetReligionSearch || "")}" placeholder="${escapeHtml(t("board.pop.qual.acc.filterReligion", "筛选宗教或传袭…"))}" data-pop-acc-rel-filter="pop" data-pop-first-match-key="${escapeHtml(popRelFiltered[0]?.key || "")}">
              <span class="pop-qual-filter-count${popRelQuery && !popRelFiltered.length ? " is-empty" : ""}" data-pop-acc-rel-filter-count="pop">${escapeHtml(filterCountText(popRelQuery, popRelFiltered.length))}</span>
            </div>
            <select class="pop-qual-acc-select" data-pop-acc-entity="popReligionKey" aria-label="${escapeHtml(t("board.pop.qual.acc.popReligion", "当前人群宗教"))}">
              ${popRelOpts.map((opt) => `<option value="${escapeHtml(opt.key)}"${opt.key === calcState.popReligionKey ? " selected" : ""}>${escapeHtml(opt.label)}</option>`).join("")}
            </select>
            ${relInfoPop ? `<small class="pop-qual-acc-traits">${escapeHtml(relInfoPop)}</small>` : ""}
          </div>
        </div>`;
    }
  } else {
    entitySectionHtml = `
      <div class="pop-qual-control-block">
        <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.acc.cultureRelation", "文化与本土关系"))}</span>
        <div class="pop-qual-pill-group">
          <button type="button" class="pop-qual-toggle-pill${calcState.isPrimaryCulture !== false ? " is-active" : ""}" data-pop-acc-primary="true" aria-pressed="${calcState.isPrimaryCulture !== false}">
            <span>${escapeHtml(t("board.pop.qual.acc.primaryYes", "主流文化"))}</span>
            <small>${escapeHtml(popFormatSignedInt(primaryCultureVal))}</small>
          </button>
          <button type="button" class="pop-qual-toggle-pill${calcState.isPrimaryCulture === false ? " is-active" : ""}" data-pop-acc-primary="false" aria-pressed="${calcState.isPrimaryCulture === false}">
            <span>${escapeHtml(t("board.pop.qual.acc.primaryNo", "非主流文化（按特征比对）"))}</span>
          </button>
          <button type="button" class="pop-qual-toggle-pill${calcState.isHomeland ? " is-active" : ""}" data-pop-acc-homeland aria-pressed="${Boolean(calcState.isHomeland)}">
            <span>${escapeHtml(t("board.pop.qual.acc.homeland", "处于文化本土"))}</span>
            <small>${escapeHtml(calcState.isHomeland ? popFormatSignedInt(homelandVal) : popFormatSignedInt(notHomelandVal))}</small>
          </button>
        </div>
      </div>

      ${calcState.isPrimaryCulture === false ? `
        <div class="pop-qual-acc-traits-box">
          <div class="pop-qual-acc-rel-row">
            <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.acc.heritageRow", "传承特征"))}</span>
            <div class="pop-qual-pill-group">
              ${herOptions.map((opt) => {
                const active = (calcState.heritageMatch || "same") === opt.id;
                return `<button type="button" class="pop-qual-toggle-pill${active ? " is-active" : ""}" data-pop-acc-rel="heritageMatch:${opt.id}" aria-pressed="${active}">
                  <span>${escapeHtml(opt.label)}</span>
                  <small>${escapeHtml(popFormatSignedInt(opt.score))}</small>
                </button>`;
              }).join("")}
            </div>
          </div>
          <div class="pop-qual-acc-rel-row">
            <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.acc.languageRow", "语言特征"))}</span>
            <div class="pop-qual-pill-group">
              ${langOptions.map((opt) => {
                const active = (calcState.languageMatch || "same") === opt.id;
                return `<button type="button" class="pop-qual-toggle-pill${active ? " is-active" : ""}" data-pop-acc-rel="languageMatch:${opt.id}" aria-pressed="${active}">
                  <span>${escapeHtml(opt.label)}</span>
                  <small>${escapeHtml(popFormatSignedInt(opt.score))}</small>
                </button>`;
              }).join("")}
            </div>
          </div>
          <div class="pop-qual-acc-rel-row">
            <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.acc.traditionRow", "传统特征"))}</span>
            <div class="pop-qual-pill-group">
              ${tradOptions.map((opt) => {
                const active = (calcState.traditionMatch || "none") === opt.id;
                return `<button type="button" class="pop-qual-toggle-pill${active ? " is-active" : ""}" data-pop-acc-rel="traditionMatch:${opt.id}" aria-pressed="${active}">
                  <span>${escapeHtml(opt.label)}</span>
                  <small>${escapeHtml(popFormatSignedInt(opt.score))}</small>
                </button>`;
              }).join("")}
            </div>
          </div>
        </div>
      ` : ""}

      <div class="pop-qual-control-block">
        <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.calc.religiousAcc", "宗教与国教关系"))}</span>
        <div class="pop-qual-pill-group">
          ${relOptions.map((opt) => {
            const active = (calcState.religionMatch || "state") === opt.id;
            return `<button type="button" class="pop-qual-toggle-pill${active ? " is-active" : ""}" data-pop-acc-rel="religionMatch:${opt.id}" aria-pressed="${active}">
              <span>${escapeHtml(opt.label)}</span>
              <small>${escapeHtml(popFormatSignedInt(opt.score))}</small>
            </button>`;
          }).join("")}
        </div>
      </div>`;
  }

  const hintLines = popAcceptanceImpactHintLines(accEval);
  const allParts = [...accEval.culturalParts, ...accEval.religiousParts];

  return `
    <div class="pop-qual-control-group pop-qual-acceptance-group" data-pop-acceptance-panel>
      <div class="pop-qual-group-head">
        <span class="pop-qual-group-title">${escapeHtml(t("board.pop.qual.calc.groupAcceptance", "③ 文化与宗教接纳"))}</span>
        <span class="pop-qual-combined-badge ${popAcceptanceTierClass(accEval.status.threshold)}" data-pop-calc-combined-acc>
          ${escapeHtml(t("board.pop.qual.calc.combinedAccStatus", {
            score: accEval.combinedAcceptance,
            status: accEval.status.label,
          }))}
        </span>
      </div>

      <div class="pop-qual-acc-mode-switch" role="tablist" aria-label="${escapeHtml(t("board.pop.qual.acc.modeAria", "接纳度计算方式"))}">
        <button type="button" role="tab" class="pop-qual-toggle-pill${mode === "relations" ? " is-active" : ""}" data-pop-acc-mode="relations" aria-selected="${mode === "relations"}">
          ${escapeHtml(t("board.pop.qual.acc.modeRelations", "按关系快速计算"))}
        </button>
        <button type="button" role="tab" class="pop-qual-toggle-pill${mode === "entities" ? " is-active" : ""}" data-pop-acc-mode="entities" aria-selected="${mode === "entities"}">
          ${escapeHtml(t("board.pop.qual.acc.modeEntities", "内置接纳度计算器（指定文化/宗教）"))}
        </button>
      </div>

      <div class="pop-qual-control-block">
        <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.acc.citizenshipLaw", "公民权法律"))}</span>
        <div class="pop-qual-law-grid">
          ${citLaws.map((law) => {
            const active = accEval.selectedCit?.key === law.key;
            return `<button type="button" class="pop-qual-law-chip${active ? " is-active" : ""}" data-pop-acc-cit="${escapeHtml(law.key)}" aria-pressed="${active}">
              <img src="${escapeHtml(law.icon)}" alt="" loading="lazy" onerror="this.remove()">
              <span>${escapeHtml(law.name)}</span>
            </button>`;
          }).join("")}
        </div>
      </div>

      <div class="pop-qual-control-block">
        <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.acc.churchLaw", "政教关系法律"))}</span>
        <div class="pop-qual-law-grid">
          ${chLaws.map((law) => {
            const active = accEval.selectedChurch?.key === law.key;
            return `<button type="button" class="pop-qual-law-chip${active ? " is-active" : ""}" data-pop-acc-church="${escapeHtml(law.key)}" aria-pressed="${active}">
              <img src="${escapeHtml(law.icon)}" alt="" loading="lazy" onerror="this.remove()">
              <span>${escapeHtml(law.name)}</span>
            </button>`;
          }).join("")}
        </div>
      </div>

      ${bonusSources.length ? `
        <div class="pop-qual-control-block">
          <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.acc.bonusSources", "影响接纳度的法律与法律修正案（可多选叠加）"))}</span>
          <div class="pop-qual-bonus-grid">
            ${bonusSources.map((src) => {
              const active = activeBonusSet.has(src.id);
              const modSummary = popFormatAcceptanceModSummary(src.modifiers);
              const parentHint = src.allowedLaws?.length
                ? src.allowedLaws.map((lk) => popLawDisplayName(lk)).slice(0, 2).join(" / ")
                : "";
              return `<button type="button" class="pop-qual-bonus-btn${active ? " is-active" : ""}" data-pop-acc-bonus="${escapeHtml(src.id)}" aria-pressed="${active}">
                <img src="${escapeHtml(src.icon)}" alt="" loading="lazy" onerror="this.remove()">
                <span class="pop-qual-bonus-copy">
                  <strong>${escapeHtml(src.name)}${parentHint ? ` <small class="pop-qual-bonus-parent">(${escapeHtml(parentHint)})</small>` : ""}</strong>
                  <small>${escapeHtml(modSummary)}</small>
                </span>
              </button>`;
            }).join("")}
          </div>
        </div>
      ` : ""}

      ${entitySectionHtml}

      <div class="pop-qual-acc-breakdown" data-pop-acc-breakdown>
        <div class="pop-qual-acc-score-row">
          <span>${escapeHtml(t("board.pop.qual.acc.culturalScore", "文化接纳"))} <b>${escapeHtml(String(accEval.culturalScore))}</b> <small>(${escapeHtml(accEval.culturalStatus.label)})</small></span>
          <span class="pop-qual-acc-op">+</span>
          <span>${escapeHtml(t("board.pop.qual.acc.religiousScore", "宗教接纳"))} <b>${escapeHtml(popFormatSignedInt(accEval.religiousRaw))}</b></span>
          <span class="pop-qual-acc-op">=</span>
          <span>${escapeHtml(t("board.pop.qual.acc.finalScore", "综合接纳"))} <strong class="${popAcceptanceTierClass(accEval.status.threshold)}">${escapeHtml(String(accEval.combinedAcceptance))}</strong> / 100</span>
        </div>
        <div class="pop-qual-factor-chips">
          ${allParts.map((p) => {
            const tone = p.value > 0 ? "pos" : p.value < 0 ? "neg" : "neutral";
            return `<span class="pop-qual-factor-chip is-${tone}"><em>${escapeHtml(popFormatSignedInt(p.value))}</em> ${escapeHtml(p.label)}</span>`;
          }).join("")}
        </div>
        <div class="pop-qual-acc-hints">
          ${hintLines.map((h) => `<small class="pop-qual-acc-hint is-${h.tone}">${escapeHtml(h.text)}</small>`).join("")}
        </div>
      </div>
    </div>`;
}

function refreshPopAcceptancePanelAndResults() {
  const host = els.countryList?.querySelector("[data-pop-acceptance-panel]");
  if (!host) {
    renderPopQualificationsBoard();
    return;
  }
  const calcState = state.popQualCalc || {};
  const wrapper = document.createElement("div");
  wrapper.innerHTML = renderPopAcceptanceCardHtml(calcState);
  const nextEl = wrapper.firstElementChild;
  if (nextEl) {
    host.replaceWith(nextEl);
    bindPopAcceptanceEvents(els.countryList);
  }
  // 同步 ④ 中“完全分离”与“无神论人群”的激活视觉状态
  for (const flag of ["totalSeparation", "isAtheist"]) {
    const flagBtn = els.countryList.querySelector(`[data-pop-calc-flag="${flag}"]`);
    if (flagBtn) {
      flagBtn.classList.toggle("is-active", Boolean(calcState[flag]));
      flagBtn.setAttribute("aria-pressed", String(Boolean(calcState[flag])));
    }
  }
  updatePopCalculatorResultsDom();
}

function renderPopCalcModifiersGroupHtml(calcState) {
  const allModifiers = popsData?.modifiers || [];
  const activeSet = new Set(Array.isArray(calcState.activeModifierIds) ? calcState.activeModifierIds : []);
  const hierLawKey = String(calcState.socialHierarchyLaw || "");
  const citLawKeys = new Set(popAcceptanceCitizenshipLaws().map((l) => l.key));

  const stackableMods = allModifiers.filter((item) => (
    (item.modifiers || []).some((m) => (
      m.key === "state_pop_qualifications_mult"
      || /_qualification_growth_add$/i.test(m.key || "")
      || (!(item.category === "law" && citLawKeys.has(item.key)) && popIsAcceptanceStatusQualMultKey(m.key))
    ))
  ));
  const staticCount = stackableMods.filter((m) => m.category === "static_modifier").length;
  const showAll = Boolean(state.popQualCalcShowAllMods);
  const visibleStackable = showAll
    ? stackableMods
    : stackableMods.filter((m) => m.category !== "static_modifier" || activeSet.has(m.id));

  let hierarchyHintHtml = "";
  if (hierLawKey) {
    const spec = POP_SOCIAL_HIERARCHY_LAWS.find((x) => x.key === hierLawKey);
    const hierKey = spec?.hierarchy || (hierLawKey.includes("edo") ? "edo_system" : "british_indian_caste_system");
    const scopeHint = hierKey === "edo_system"
      ? t("board.pop.qual.calc.hierarchyHintEdo", "提示：江户等级秩序在游戏内仅对适用该社会等级制的国家人群生效。")
      : t("board.pop.qual.calc.hierarchyHintHindu", "提示：印度种姓制度在游戏内仅对印度教人群生效，此处按适用该社会等级估算。");
    const srcClassKey = popResolveSocialClassForProfession(calcState.sourcePop || "peasants", hierKey);
    const hierObj = popsData?.socialHierarchies?.[hierKey];
    const clsObj = hierObj?.classes?.find((c) => c.key === srcClassKey);
    const clsLabel = clsObj ? entityText(clsObj, "name", srcClassKey) : srcClassKey;
    const classNote = clsLabel
      ? ` ${t("board.pop.qual.calc.hierarchyCurrentClass", { name: clsLabel })}`
      : "";
    hierarchyHintHtml = `<small class="pop-qual-acc-traits pop-qual-hierarchy-note">${escapeHtml(scopeHint + classNote)}</small>`;
  }

  return `
    <div class="pop-qual-control-group" data-pop-calc-mods-group>
      <div class="pop-qual-group-head">
        <span class="pop-qual-group-title">${escapeHtml(t("board.pop.qual.calc.groupModifiers", "⑤ 社会等级与修正来源叠加"))}</span>
        <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.calc.modsHint", "自动按职业阶层及通用修正累加倍率"))}</span>
      </div>

      <div class="pop-qual-control-block">
        <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.calc.socialHierarchyLaw", "社会等级 / 种姓制度法律（按转职跨阶层精准生效）"))}</span>
        <div class="pop-qual-law-grid">
          <button type="button" class="pop-qual-law-chip${!hierLawKey ? " is-active" : ""}" data-pop-calc-hierarchy="" aria-pressed="${!hierLawKey}">
            <span>${escapeHtml(t("board.pop.qual.calc.hierarchyNone", "默认社会阶层"))}</span>
          </button>
          ${POP_SOCIAL_HIERARCHY_LAWS.map((spec) => {
            const active = hierLawKey === spec.key;
            const icon = (typeof ctEntityIconPath === "function" ? ctEntityIconPath("law", spec.key) : "") || `assets/laws/${spec.key.replace(/^law_/, "")}.png`;
            return `<button type="button" class="pop-qual-law-chip${active ? " is-active" : ""}" data-pop-calc-hierarchy="${escapeHtml(spec.key)}" aria-pressed="${active}">
              <img src="${escapeHtml(icon)}" alt="" loading="lazy" onerror="this.remove()">
              <span>${escapeHtml(popLawDisplayName(spec.key))}</span>
            </button>`;
          }).join("")}
        </div>
        ${hierarchyHintHtml}
      </div>

      ${stackableMods.length ? `
        <div class="pop-qual-control-block">
          <div class="pop-qual-block-head">
            <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.calc.stackableMods", "法令 / 生产方式 / 修正案 / 特质 / 静态修正（可多选叠加）"))}</span>
            ${staticCount > 0 ? `<button type="button" class="pop-qual-mini-btn" data-pop-calc-toggle-static-mods>${escapeHtml(showAll ? t("board.pop.qual.calc.hideStaticMods", "收起事件静态修正") : t("board.pop.qual.calc.showStaticMods", { count: staticCount }))}</button>` : ""}
          </div>
          <div class="pop-qual-bonus-grid">
            ${visibleStackable.map((item) => {
              const active = activeSet.has(item.id);
              const visual = popSourceVisualMeta(item);
              const val = popSourceSummaryValue(item);
              return `<button type="button" class="pop-qual-bonus-btn${active ? " is-active" : ""}" data-pop-calc-mod-toggle="${escapeHtml(item.id)}" aria-pressed="${active}">
                ${visual.iconPath ? `<img src="${escapeHtml(visual.iconPath)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
                <span class="pop-qual-bonus-copy">
                  <strong>${escapeHtml(entityText(item, "name", item.key))}</strong>
                  <small>${escapeHtml(t(`board.pop.qual.modCat.${item.category}`, item.category))} · ${escapeHtml(val.text)}</small>
                </span>
              </button>`;
            }).join("")}
          </div>
        </div>
      ` : ""}
    </div>`;
}

function renderPopCalculatorTabHtml(popTypes, defines, updateFactor, startMonths) {
  const calcState = state.popQualCalc || {};
  const targetGoal = Math.max(10, Number(state.popQualCalcTargetCount || 1000) || 1000);
  const accEval = evaluatePopAcceptance(calcState);
  const combinedAcc = accEval.combinedAcceptance;
  const { list: orderedResults, maxAbs } = popOrderedCalculatorResults(popTypes, calcState, defines);
  const posCount = orderedResults.filter((r) => r.eval.monthlyChange > 0).length;
  const negCount = orderedResults.filter((r) => r.eval.monthlyChange < 0).length;
  const zeroCount = orderedResults.filter((r) => r.eval.monthlyChange === 0).length;
  const sourcePopObj = popTypeByKey.get(calcState.sourcePop || "peasants");
  const sourcePopStrata = sourcePopObj?.strata || POP_STRATA_DEFAULT_BY_KEY[calcState.sourcePop || "peasants"] || "lower";

  return `
    <section class="pop-qual-section pop-qual-calculator" aria-labelledby="popQualCalcTitle">
      <div class="pop-qual-section-head">
        <div>
          <h1 id="popQualCalcTitle" class="pop-qual-page-title">${escapeHtml(t("board.pop.qual.calcTitle", "互动资质增长计算器"))}</h1>
          <p>${escapeHtml(t("board.pop.qual.calcSubtitle", "设置来源人群属性与国家法律环境，即时对比该人群向全部 11 个受限职业转职的潜力分与每月增减人数。"))}</p>
        </div>
        <div class="pop-qual-head-actions">
          <button type="button" class="pop-qual-reset-btn pop-qual-share-btn" data-pop-calc-share>${escapeHtml(t("board.pop.qual.calc.copyShareLink", "复制试算链接"))}</button>
          <button type="button" class="pop-qual-reset-btn" data-pop-calc-reset>${escapeHtml(t("ui.reset", "重置默认"))}</button>
        </div>
      </div>

      <div class="pop-qual-preset-bar">
        <span class="pop-qual-preset-label">${escapeHtml(t("board.pop.qual.presetsLabel", "典型场景预设"))}</span>
        <div class="pop-qual-filter-pills">
          ${POP_CALC_SCENARIO_PRESETS.map((preset) => `<button type="button" class="pop-qual-toggle-pill" data-pop-calc-preset="${escapeHtml(preset.id)}">${escapeHtml(t(preset.labelKey, preset.fallback))}</button>`).join("")}
        </div>
      </div>

      <div class="pop-qual-define-bar">
        <span class="pop-qual-define-copy">${escapeHtml(t("board.pop.qual.defineBar", { factor: String(updateFactor), months: String(startMonths) }))}</span>
        <span class="pop-qual-define-note">${escapeHtml(t("board.pop.qual.coreFormulaNote", "潜力分 ≤ 0 时按原值衰减（不吃正向增幅）；总资质以该人群劳动力为上限。"))}</span>
      </div>

      <div class="pop-qual-calc-layout">
        <div class="pop-qual-calc-controls">
          <div class="pop-qual-control-group">
            <span class="pop-qual-group-title">${escapeHtml(t("board.pop.qual.calc.groupSource", "① 来源人群与规模"))}</span>
            <div class="pop-qual-source-grid" role="radiogroup" aria-label="${escapeHtml(t("board.pop.qual.calc.sourcePop", "来源职业"))}">
              ${popTypes.map((pop) => `
                <button type="button" class="pop-qual-source-chip${calcState.sourcePop === pop.key ? " is-active" : ""}" data-pop-calc-source="${escapeHtml(pop.key)}" aria-pressed="${calcState.sourcePop === pop.key}">
                  <img src="${escapeHtml(pop.icon)}" alt="" loading="lazy">
                  <span>${escapeHtml(popDisplayName(pop.key, pop))}</span>
                </button>
              `).join("")}
            </div>
            <div class="pop-qual-sliders-grid">
              <label class="pop-qual-field">
                <span class="pop-qual-field-head">
                  <span>${escapeHtml(t("board.pop.qual.calc.workforce", "劳动力人数"))}</span>
                  <span class="pop-qual-quick-btns">
                    ${[1000, 10000, 100000].map((v) => `<button type="button" class="pop-qual-mini-btn${Number(calcState.workforce) === v ? " is-active" : ""}" data-pop-calc-workforce-preset="${v}">${escapeHtml(localizedNumber(v))}</button>`).join("")}
                  </span>
                </span>
                <input type="number" min="0" max="10000000" step="100" value="${escapeHtml(String(calcState.workforce ?? 10000))}" data-pop-calc-input="workforce">
              </label>

              <label class="pop-qual-field">
                <span class="pop-qual-field-head">
                  <span>${escapeHtml(t("board.pop.qual.calc.targetGoal", "目标资质人数"))}</span>
                  <span class="pop-qual-quick-btns">
                    ${[500, 1000, 5000].map((v) => `<button type="button" class="pop-qual-mini-btn${targetGoal === v ? " is-active" : ""}" data-pop-calc-goal-preset="${v}">${escapeHtml(localizedNumber(v))}</button>`).join("")}
                  </span>
                </span>
                <input type="number" min="10" max="1000000" step="50" value="${escapeHtml(String(targetGoal))}" data-pop-calc-goal-input>
              </label>
            </div>
          </div>

          <div class="pop-qual-control-group">
            <span class="pop-qual-group-title">${escapeHtml(t("board.pop.qual.calc.groupStats", "② 识字率、财富与州/国修正"))}</span>
            <div class="pop-qual-sliders-grid">
              <label class="pop-qual-field">
                <span class="pop-qual-field-head">
                  <span>${escapeHtml(t("board.pop.qual.calc.literacy", "识字率"))}</span>
                  <strong data-pop-calc-display="literacy">${escapeHtml(String(calcState.literacy ?? 30))}%</strong>
                </span>
                <div class="pop-qual-range-row">
                  <input type="range" min="0" max="100" step="1" value="${escapeHtml(String(calcState.literacy ?? 30))}" data-pop-calc-range="literacy">
                  <input type="number" min="0" max="100" step="1" value="${escapeHtml(String(calcState.literacy ?? 30))}" data-pop-calc-input="literacy">
                </div>
              </label>

              <label class="pop-qual-field">
                <span class="pop-qual-field-head">
                  <span>${escapeHtml(t("board.pop.qual.calc.wealth", "财富等级"))}</span>
                  <strong data-pop-calc-display="wealth">${escapeHtml(String(calcState.wealth ?? 15))}</strong>
                </span>
                <div class="pop-qual-range-row">
                  <input type="range" min="1" max="99" step="1" value="${escapeHtml(String(calcState.wealth ?? 15))}" data-pop-calc-range="wealth">
                  <input type="number" min="1" max="99" step="1" value="${escapeHtml(String(calcState.wealth ?? 15))}" data-pop-calc-input="wealth">
                </div>
              </label>
            </div>

            <label class="pop-qual-field">
              <span class="pop-qual-field-head">
                <span>${escapeHtml(t("board.pop.qual.calc.stateMult", "额外州/国家修正"))}</span>
                <span class="pop-qual-quick-btns">
                  <button type="button" class="pop-qual-mini-btn${Number(calcState.stateMultPct ?? 0) === 0 ? " is-active" : ""}" data-pop-calc-mult-preset="0">0%</button>
                  <button type="button" class="pop-qual-mini-btn${Number(calcState.stateMultPct ?? 0) === 25 ? " is-active" : ""}" data-pop-calc-mult-preset="25">${escapeHtml(t("board.pop.qual.calc.socialMobilityPreset", "促进社会流动 +25%"))}</button>
                  <button type="button" class="pop-qual-mini-btn${Number(calcState.stateMultPct ?? 0) === 50 ? " is-active" : ""}" data-pop-calc-mult-preset="50">+50%</button>
                </span>
              </span>
              <div class="pop-qual-range-row">
                <input type="range" min="-90" max="150" step="5" value="${escapeHtml(String(calcState.stateMultPct ?? 0))}" data-pop-calc-range="stateMultPct">
                <input type="number" min="-90" max="300" step="5" value="${escapeHtml(String(calcState.stateMultPct ?? 0))}" data-pop-calc-input="stateMultPct">
              </div>
            </label>
          </div>

          ${renderPopAcceptanceCardHtml(calcState)}

          <div class="pop-qual-control-group">
            <div class="pop-qual-group-head">
              <span class="pop-qual-group-title">${escapeHtml(t("board.pop.qual.calc.groupLaws", "④ 影响资质脚本的法律与特殊状态"))}</span>
              <span class="pop-qual-control-label">${escapeHtml(t("board.pop.qual.calc.lawsHint", "仅列出直接写入职业资质脚本公式的条件开关"))}</span>
            </div>
            <div class="pop-qual-cond-grid">
              ${[
                {
                  key: "isSerfdomPeasant",
                  icon: "assets/laws/serfdom.png",
                  labelKey: "board.pop.qual.cond.serfPeasant",
                  fb: "农奴制（自给农）",
                  descKey: "board.pop.qual.condDesc.serfPeasant",
                  descFb: "多数职业停滞或 ×0.05–×0.2",
                },
                {
                  key: "totalSeparation",
                  icon: "assets/laws/total_separation.png",
                  labelKey: "board.pop.qual.cond.totalSep",
                  fb: "完全分离",
                  descKey: "board.pop.qual.condDesc.totalSep",
                  descFb: "教士资质 ×0.5",
                },
                {
                  key: "peasantLevies",
                  icon: "assets/laws/peasant_levies.png",
                  labelKey: "board.pop.qual.cond.peasantLevies",
                  fb: "征召农兵",
                  descKey: "board.pop.qual.condDesc.peasantLevies",
                  descFb: "非贵族转军官 ×0.1",
                },
                {
                  key: "warriorCaste",
                  icon: "assets/laws/warrior_caste.png",
                  labelKey: "board.pop.qual.cond.warriorCaste",
                  fb: "武士阶级",
                  descKey: "board.pop.qual.condDesc.warriorCaste",
                  descFb: "非上等阶层无法转军官",
                },
                {
                  key: "isAtheist",
                  icon: "assets/event-icons/religion_icons/atheist.webp",
                  labelKey: "board.pop.qual.cond.atheist",
                  fb: "无神论人群",
                  descKey: "board.pop.qual.condDesc.atheist",
                  descFb: "教士资质 ×0.1",
                },
                {
                  key: "deployedWar",
                  icon: "assets/pops/soldiers.webp",
                  labelKey: "board.pop.qual.cond.deployedWar",
                  fb: "战时已部署军人",
                  descKey: "board.pop.qual.condDesc.deployedWar",
                  descFb: "军人转军官 ×5",
                },
              ].map((item) => {
                const srcKey = calcState.sourcePop || "peasants";
                const condMismatch = (item.key === "isSerfdomPeasant" && srcKey !== "peasants")
                  || (item.key === "deployedWar" && srcKey !== "soldiers");
                const active = Boolean(calcState[item.key]) && !condMismatch;
                const descTxt = item.key === "isSerfdomPeasant" && condMismatch
                  ? t("board.pop.qual.condDesc.serfOnlyPeasants", "仅对自给农生效；点击将自动切换来源为自给农")
                  : item.key === "deployedWar" && condMismatch
                    ? t("board.pop.qual.condDesc.warOnlySoldiers", "仅对军人有效；点击将自动切换来源为军人")
                    : t(item.descKey, item.descFb);
                return `<button type="button" class="pop-qual-cond-btn${active ? " is-active" : ""}${condMismatch ? " is-conditional-inactive" : ""}" data-pop-calc-flag="${item.key}" aria-pressed="${active}">
                  <img src="${escapeHtml(item.icon)}" alt="" loading="lazy">
                  <span class="pop-qual-cond-copy">
                    <strong>${escapeHtml(t(item.labelKey, item.fb))}</strong>
                    <small>${escapeHtml(descTxt)}</small>
                  </span>
                </button>`;
              }).join("")}
            </div>
          </div>

          ${renderPopCalcModifiersGroupHtml(calcState)}
        </div>

        <div class="pop-qual-calc-results-pane">
          <div class="pop-qual-results-bar">
            <div class="pop-qual-results-summary">
              <strong data-pop-calc-summary-line>${escapeHtml(t("board.pop.qual.calc.summaryLine", {
                pop: popDisplayName(calcState.sourcePop || "peasants", sourcePopObj),
                strata: popStrataLabel(sourcePopStrata),
                workforce: localizedNumber(Math.max(0, Number(calcState.workforce ?? 10000) || 0)),
                acc: combinedAcc,
              }))}</strong>
              <span data-pop-calc-counts-line>${escapeHtml(t("board.pop.qual.calc.positiveCount", {
                pos: posCount,
                neg: negCount,
                zero: zeroCount,
              }))}</span>
            </div>
            <div class="pop-qual-filter-pills">
              <button type="button" class="pop-qual-toggle-pill${state.popQualCalcSort === "monthly" ? " is-active" : ""}" data-pop-calc-sort="monthly" aria-pressed="${state.popQualCalcSort === "monthly"}">${escapeHtml(t("board.pop.qual.calc.sortMonthly", "按月增量排序"))}</button>
              <button type="button" class="pop-qual-toggle-pill${state.popQualCalcSort === "strata" ? " is-active" : ""}" data-pop-calc-sort="strata" aria-pressed="${state.popQualCalcSort === "strata"}">${escapeHtml(t("board.pop.qual.calc.sortStrata", "按默认阶层排序"))}</button>
            </div>
          </div>

          <div class="pop-qual-calc-results" aria-live="polite">
            ${orderedResults.map(({ pop, eval: res }) => {
              const { statusInfo, etaText } = popCalcResultMeta(res, targetGoal);
              const potentialText = res.potential === null ? "—" : res.potential.toFixed(2).replace(/\.?0+$/, "");
              const yearlyChange = res.monthlyChange * 12;
              const ratePct = Math.min(100, Math.round((Math.abs(res.monthlyChange || 0) / maxAbs) * 100));
              const focused = state.popQualCalcFocusPop === pop.key;
              return `<article class="pop-qual-result-card ${statusInfo.cls}${focused ? " is-focused-target" : ""}" data-pop-calc-result="${escapeHtml(pop.key)}">
                <header>
                  <img src="${escapeHtml(pop.icon)}" alt="" loading="lazy">
                  <div>
                    <div class="pop-qual-result-title-line">
                      <strong>${escapeHtml(popDisplayName(pop.key, pop))}</strong>
                      ${focused ? `<span class="pop-qual-focus-badge">${escapeHtml(t("board.pop.qual.calc.focusBadge", "试算关注"))}</span>` : ""}
                    </div>
                    <div class="pop-qual-result-subline">
                      <span class="pop-qual-strata-tag is-${escapeHtml(pop.strata)}">${escapeHtml(popStrataLabel(pop.strata))}</span>
                      <span class="pop-qual-status-tag ${statusInfo.cls}">${escapeHtml(statusInfo.label)}</span>
                    </div>
                  </div>
                  <div class="pop-qual-result-num">
                    <b class="${statusInfo.cls}">${escapeHtml(popFormatSignedMonthly(res.monthlyChange))}${escapeHtml(t("board.pop.qual.perMonthUnit", "/月"))}</b>
                    <small data-pop-calc-yearly>${escapeHtml(popFormatSignedMonthly(yearlyChange))}${escapeHtml(t("board.pop.qual.calc.perYearUnit", "/年"))} · ${escapeHtml(t("board.pop.qual.potentialLabel", { value: potentialText }))}</small>
                  </div>
                </header>
                <div class="pop-qual-rate-bar" aria-hidden="true">
                  <span class="pop-qual-rate-fill ${statusInfo.cls}" style="width: ${ratePct}%"></span>
                </div>
                <div class="pop-qual-factor-chips">
                  ${res.factors.map((f) => `<span class="pop-qual-factor-chip is-${f.tone}"><em>${escapeHtml(popFormatCalcValue(f))}</em> ${escapeHtml(popCalcFactorLabel(f))}</span>`).join("")}
                </div>
                <footer class="pop-qual-result-foot-row">
                  <div class="pop-qual-result-foot-meta">
                    <span class="pop-qual-result-eta">${escapeHtml(etaText)}</span>
                    <span class="pop-qual-result-foot">${res.seededAmount > 0 ? escapeHtml(t("board.pop.qual.seededAtStart", { count: localizedNumber(Math.round(res.seededAmount)), months: startMonths })) : ""}</span>
                  </div>
                  <button type="button" class="pop-qual-mini-btn" data-pop-calc-view-rule="${escapeHtml(pop.key)}">${escapeHtml(t("board.pop.qual.viewRule", "查看规则"))}</button>
                </footer>
              </article>`;
            }).join("")}
          </div>
        </div>
      </div>
    </section>`;
}

function renderPopModifiersTabHtml(allModifiers, isVcSite) {
  const searchNeedle = String(state.popQualModSearch || "").trim().toLowerCase();
  const modCountsByCategory = new Map();
  for (const mod of allModifiers) {
    modCountsByCategory.set(mod.category, (modCountsByCategory.get(mod.category) || 0) + 1);
  }
  const filteredModifiers = allModifiers.filter((item) => {
    if (state.popQualModCategory !== "all" && item.category !== state.popQualModCategory) return false;
    if (isVcSite && state.popQualModVcOnly && !item.vc_change) return false;
    if (searchNeedle) {
      const modNames = item.modifiers.map((m) => entityText(popsData.modifierDefs?.[m.key], "name", m.key)).join(" ");
      const hay = [item.key, entityText(item, "name", ""), modNames].join(" ").toLowerCase();
      if (!hay.includes(searchNeedle)) return false;
    }
    return true;
  });

  const activeMod = (state.selectedPopModifier && filteredModifiers.find((m) => m.id === state.selectedPopModifier))
    || filteredModifiers[0]
    || (state.selectedPopModifier && allModifiers.find((m) => m.id === state.selectedPopModifier))
    || null;
  if (activeMod && state.selectedPopModifier !== activeMod.id && filteredModifiers.some((m) => m.id === activeMod.id)) {
    state.selectedPopModifier = activeMod.id;
  }

  return `
    <div class="pop-qual-define-bar">
      <span class="pop-qual-define-copy">${escapeHtml(t("board.pop.qual.modTitle", "影响资质的全游戏修正汇总"))}</span>
      <span class="pop-qual-define-note">${escapeHtml(t("board.pop.qual.modSubtitle", "自动扫描法律、法律修正案、法令、建筑生产方式、利益集团特质与静态修正中的全部资质词条。"))}</span>
    </div>

    <div class="pop-qual-master-detail">
      <aside class="pop-qual-list-pane" aria-label="${escapeHtml(t("nav.qualModifiers", "修正来源"))}">
        <div class="pop-qual-list-controls">
          <input id="popQualModSearchInput" class="pop-qual-search-input" type="search" value="${escapeHtml(state.popQualModSearch)}" placeholder="${escapeHtml(t("board.pop.qual.modSearchPlaceholder", "搜索修正来源、词条或效果…"))}" data-pop-mod-search>
          <div class="pop-qual-filter-pills">
            <button type="button" class="pop-qual-toggle-pill${state.popQualModCategory === "all" ? " is-active" : ""}" data-pop-mod-cat="all" aria-pressed="${state.popQualModCategory === "all"}">${escapeHtml(t("ui.all", "全部"))} (${allModifiers.length})</button>
            ${POP_MODIFIER_CATEGORY_ORDER.filter((cat) => (modCountsByCategory.get(cat) || 0) > 0).map((cat) => {
              const active = state.popQualModCategory === cat;
              return `<button type="button" class="pop-qual-toggle-pill${active ? " is-active" : ""}" data-pop-mod-cat="${cat}" aria-pressed="${active}">${escapeHtml(t(`board.pop.qual.modCat.${cat}`, cat))} (${modCountsByCategory.get(cat)})</button>`;
            }).join("")}
            ${isVcSite ? `<button type="button" class="pop-qual-toggle-pill${state.popQualModVcOnly ? " is-active" : ""}" data-pop-mod-vc-only aria-pressed="${state.popQualModVcOnly}">${escapeHtml(t("board.pop.qual.vcOnly", "仅看 VC 变更"))}</button>` : ""}
          </div>
        </div>

        <div class="pop-qual-list" role="listbox" aria-label="${escapeHtml(t("nav.qualModifiers", "修正来源"))}">
          ${filteredModifiers.map((item) => {
            const isSelected = activeMod?.id === item.id;
            const visual = popSourceVisualMeta(item);
            const summaryVal = popSourceSummaryValue(item);
            const vcBadge = item.vc_change === "added"
              ? `<span class="pill tag-vc tag-vc-added">${escapeHtml(t("filter.vcAdded", "VC新增"))}</span>`
              : item.vc_change === "adjusted"
                ? `<span class="pill tag-vc tag-vc-adjusted">${escapeHtml(t("filter.vcAdjusted", "VC调整"))}</span>`
                : "";
            const subLine = [t(`board.pop.qual.modCat.${item.category}`, item.category), visual.parentLabel].filter(Boolean).join(" · ");
            return `<button type="button" class="pop-qual-list-item${isSelected ? " is-selected" : ""}" data-pop-mod-select="${escapeHtml(item.id)}" role="option" aria-selected="${isSelected}" aria-current="${isSelected ? "true" : "false"}">
              ${visual.iconPath ? `<img src="${escapeHtml(visual.iconPath)}" alt="" loading="lazy" onerror="this.outerHTML='<span class=&quot;pop-qual-list-icon-fallback&quot; aria-hidden=&quot;true&quot;>◆</span>'">` : `<span class="pop-qual-list-icon-fallback" aria-hidden="true">◆</span>`}
              <span class="pop-qual-list-copy">
                <strong>${escapeHtml(entityText(item, "name", item.key))}</strong>
                <small>${escapeHtml(subLine)}</small>
              </span>
              <span class="pop-qual-list-badges">
                <span class="pop-qual-mod-effect-val is-${summaryVal.tone}">${escapeHtml(summaryVal.text)}</span>
                ${vcBadge}
              </span>
            </button>`;
          }).join("") || `<p class="pop-qual-empty-cell">${escapeHtml(t("board.pop.qual.modEmpty", "没有匹配的资质修正条目。"))}</p>`}
        </div>
      </aside>

      <div class="pop-qual-detail-pane">
        ${activeMod ? renderPopModifierDetailHtml(activeMod) : `<p class="pop-qual-empty-cell">${escapeHtml(t("board.pop.qual.modEmpty", "没有匹配的资质修正条目。"))}</p>`}
      </div>
    </div>`;
}

function renderPopModifierDetailHtml(item) {
  const visual = popSourceVisualMeta(item);
  const name = entityText(item, "name", item.key);
  const catLabel = t(`board.pop.qual.modCat.${item.category}`, item.category);
  const vcBadge = item.vc_change === "added"
    ? `<span class="pill tag-vc tag-vc-added">${escapeHtml(t("filter.vcAdded", "VC新增"))}</span>`
    : item.vc_change === "adjusted"
      ? `<span class="pill tag-vc tag-vc-adjusted">${escapeHtml(t("filter.vcAdjusted", "VC调整"))}</span>`
      : "";
  const calcSpec = popModifierCalcSpec(item);
  const affectedPops = popAffectedProfessionsForItem(item);

  return `
    <header class="pop-qual-detail-head">
      <div class="pop-qual-detail-identity">
        ${visual.iconPath ? `<img src="${escapeHtml(visual.iconPath)}" alt="" onerror="this.remove()">` : ""}
        <div>
          <div class="pop-qual-detail-title-row">
            <h2>${escapeHtml(name)}</h2>
            <span class="pop-qual-gate-tag">${escapeHtml(catLabel)}</span>
            ${vcBadge}
          </div>
          <code class="pop-qual-detail-key">${escapeHtml(item.key)}</code>
        </div>
      </div>
      <div class="pop-qual-detail-actions">
        ${calcSpec ? `<button type="button" class="pop-qual-action-btn" data-pop-mod-apply-calc="${escapeHtml(item.id)}">${escapeHtml(t("board.pop.qual.mod.applyToCalc", "带入计算器试算"))}</button>` : ""}
        ${item.route ? `<a class="pop-qual-link-btn" href="${escapeHtml(item.route)}">${escapeHtml(t("board.pop.qual.mod.openSourcePage", "查看来源页面"))} →</a>` : ""}
      </div>
    </header>

    <dl class="pop-qual-rule-grid">
      <div>
        <dt>${escapeHtml(t("board.pop.qual.mod.metaCategory", "来源类别"))}</dt>
        <dd>${escapeHtml(catLabel)}</dd>
      </div>
      <div>
        <dt>${escapeHtml(t("board.pop.qual.mod.metaParent", "所属实体"))}</dt>
        <dd>${escapeHtml(visual.parentLabel || "—")}</dd>
      </div>
      <div>
        <dt>${escapeHtml(t("board.pop.qual.mod.metaCount", "词条数量"))}</dt>
        <dd>${escapeHtml(localizedNumber((item.modifiers || []).length))}</dd>
      </div>
      <div>
        <dt>${escapeHtml(t("board.pop.qual.mod.metaChange", "版本变更"))}</dt>
        <dd>${vcBadge || escapeHtml(t("board.pop.qual.mod.metaVanilla", "原版基线"))}</dd>
      </div>
    </dl>

    <section class="pop-qual-detail-block">
      <h3>${escapeHtml(t("board.pop.qual.mod.effectsHeading", "资质修正词条明细"))}</h3>
      ${renderPopModifierEffectsListHtml(item)}
    </section>

    ${item.sources?.length ? `
      <section class="pop-qual-detail-block">
        <h3>${escapeHtml(t("board.pop.qual.mod.triggerSourcesHeading", "游戏内触发来源"))}</h3>
        ${renderPopModifierSourceLinksHtml(item)}
      </section>
    ` : ""}

    <section class="pop-qual-detail-block">
      <h3>${escapeHtml(t("board.pop.qual.mod.affectedPops", "关联职业范围"))}</h3>
      ${affectedPops.length
        ? `<div class="pop-qual-favored-list">${affectedPops.map((pk) => `
            <a class="pdx-pill pdx-c10" href="#/qualifications/professions/${encodeURIComponent(pk)}" data-pop-jump-prof="${escapeHtml(pk)}">
              <img class="pdx-ico-img" src="assets/pops/${escapeHtml(pk)}.webp" alt="" loading="lazy">
              <span class="pdx-pill-text">${escapeHtml(popDisplayName(pk))}</span>
            </a>
          `).join("")}</div>`
        : `<p class="pop-qual-muted">${escapeHtml(t("board.pop.qual.mod.allPopsScope", "作用于全部人群资质（不限目标职业）"))}</p>`}
    </section>`;
}

function updatePopCalculatorResultsDom() {
  if (!popsData?.popTypes) return;
  const defines = popsData.defines || {};
  const startMonths = defines.QUALIFICATIONS_NUM_MONTHS_AT_START ?? 60;
  const calcState = state.popQualCalc || {};
  const targetGoal = Math.max(10, Number(state.popQualCalcTargetCount || 1000) || 1000);
  const combinedAcc = popCombinedAcceptance(calcState);

  const litDisp = els.countryList.querySelector('[data-pop-calc-display="literacy"]');
  if (litDisp) litDisp.textContent = `${calcState.literacy ?? 30}%`;
  const wealthDisp = els.countryList.querySelector('[data-pop-calc-display="wealth"]');
  if (wealthDisp) wealthDisp.textContent = String(calcState.wealth ?? 15);
  const multDisp = els.countryList.querySelector('[data-pop-calc-display="stateMultPct"]');
  if (multDisp) {
    const m = Number(calcState.stateMultPct ?? 0);
    multDisp.textContent = `${m >= 0 ? "+" : ""}${m}%`;
  }
  const accEval = evaluatePopAcceptance(calcState);
  const accDisp = els.countryList.querySelector("[data-pop-calc-combined-acc]");
  if (accDisp) {
    accDisp.className = `pop-qual-combined-badge ${popAcceptanceTierClass(accEval.status.threshold)}`;
    accDisp.textContent = t("board.pop.qual.calc.combinedAccStatus", {
      score: accEval.combinedAcceptance,
      status: accEval.status.label,
    });
  }

  const evals = new Map();
  let maxAbs = 1;
  let posCount = 0;
  let negCount = 0;
  let zeroCount = 0;
  for (const pop of popsData.popTypes) {
    const res = evaluatePopQualifications(pop.key, calcState, defines);
    if (res.canAlwaysHire) continue;
    evals.set(pop.key, res);
    maxAbs = Math.max(maxAbs, Math.abs(res.monthlyChange || 0));
    if (res.monthlyChange > 0) posCount += 1;
    else if (res.monthlyChange < 0) negCount += 1;
    else zeroCount += 1;
  }

  const sourcePopObj = popTypeByKey.get(calcState.sourcePop || "peasants");
  const sourcePopStrata = sourcePopObj?.strata || POP_STRATA_DEFAULT_BY_KEY[calcState.sourcePop || "peasants"] || "lower";
  const summaryEl = els.countryList.querySelector("[data-pop-calc-summary-line]");
  if (summaryEl) {
    summaryEl.textContent = t("board.pop.qual.calc.summaryLine", {
      pop: popDisplayName(calcState.sourcePop || "peasants", sourcePopObj),
      strata: popStrataLabel(sourcePopStrata),
      workforce: localizedNumber(Math.max(0, Number(calcState.workforce ?? 10000) || 0)),
      acc: combinedAcc,
    });
  }
  const countsEl = els.countryList.querySelector("[data-pop-calc-counts-line]");
  if (countsEl) {
    countsEl.textContent = t("board.pop.qual.calc.positiveCount", { pos: posCount, neg: negCount, zero: zeroCount });
  }

  for (const [popKey, res] of evals.entries()) {
    const card = els.countryList.querySelector(`[data-pop-calc-result="${CSS.escape(popKey)}"]`);
    if (!card) continue;
    const { statusInfo, etaText } = popCalcResultMeta(res, targetGoal);
    card.classList.remove("is-pos", "is-neg", "is-zero");
    card.classList.add(statusInfo.cls);
    const potentialText = res.potential === null ? "—" : res.potential.toFixed(2).replace(/\.?0+$/, "");
    const yearlyChange = res.monthlyChange * 12;
    const ratePct = Math.min(100, Math.round((Math.abs(res.monthlyChange || 0) / maxAbs) * 100));

    const numEl = card.querySelector(".pop-qual-result-num b");
    if (numEl) {
      numEl.className = statusInfo.cls;
      numEl.textContent = `${popFormatSignedMonthly(res.monthlyChange)}${t("board.pop.qual.perMonthUnit", "/月")}`;
    }
    const yearlyEl = card.querySelector("[data-pop-calc-yearly]");
    if (yearlyEl) {
      yearlyEl.textContent = `${popFormatSignedMonthly(yearlyChange)}${t("board.pop.qual.calc.perYearUnit", "/年")} · ${t("board.pop.qual.potentialLabel", { value: potentialText })}`;
    }
    const statusEl = card.querySelector(".pop-qual-status-tag");
    if (statusEl) {
      statusEl.className = `pop-qual-status-tag ${statusInfo.cls}`;
      statusEl.textContent = statusInfo.label;
    }
    const barEl = card.querySelector(".pop-qual-rate-fill");
    if (barEl) {
      barEl.className = `pop-qual-rate-fill ${statusInfo.cls}`;
      barEl.style.width = `${ratePct}%`;
    }
    const chipsEl = card.querySelector(".pop-qual-factor-chips");
    if (chipsEl) {
      chipsEl.innerHTML = res.factors.map((f) => `<span class="pop-qual-factor-chip is-${f.tone}"><em>${escapeHtml(popFormatCalcValue(f))}</em> ${escapeHtml(popCalcFactorLabel(f))}</span>`).join("");
    }
    const etaEl = card.querySelector(".pop-qual-result-eta");
    if (etaEl) etaEl.textContent = etaText;
    const footEl = card.querySelector(".pop-qual-result-foot");
    if (footEl) {
      footEl.textContent = res.seededAmount > 0
        ? t("board.pop.qual.seededAtStart", { count: localizedNumber(Math.round(res.seededAmount)), months: startMonths })
        : "";
    }
  }
}

async function popCopyTextWithFallback(text) {
  const str = String(text || "");
  if (!str) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(str);
      return true;
    }
  } catch {
    // 非 HTTPS 或权限受限时尝试隐藏 textarea + execCommand("copy") 兜底
  }
  try {
    if (typeof document === "undefined" || !document.body) return false;
    const ta = document.createElement("textarea");
    ta.value = str;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = Boolean(document.execCommand && document.execCommand("copy"));
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function navigatePopSubtab(tab, itemKey = "") {
  const targetRoute = tab === "calculator"
    ? "/qualifications/calculator"
    : tab === "modifiers"
      ? (itemKey ? `/qualifications/modifiers/${encodeURIComponent(itemKey)}` : "/qualifications/modifiers")
      : (itemKey ? `/qualifications/professions/${encodeURIComponent(itemKey)}` : "/qualifications/professions");
  state.popTab = tab;
  if (tab === "professions" && itemKey) state.selectedPopType = itemKey;
  if (tab === "modifiers" && itemKey) state.selectedPopModifier = itemKey;
  if (itemKey && (tab === "professions" || tab === "modifiers")) {
    popPendingRevealSelected = true;
  }
  if (typeof pushHash === "function") pushHash(targetRoute);
  else replaceHash(targetRoute);
  if (typeof updatePageChrome === "function") updatePageChrome();
  if (typeof syncTopbarNavigationGroups === "function") syncTopbarNavigationGroups();
  renderPopQualificationsBoard();
}

function popUpdateEntitySelectOptions(panel, kind, role) {
  if (!panel) return;
  const isCulture = kind === "culture";
  const allItems = isCulture
    ? (typeof cultures !== "undefined" ? cultures : [])
    : (typeof religions !== "undefined" ? religions : []);
  if (!allItems.length) return;
  const calcState = state.popQualCalc || {};
  const entityField = isCulture
    ? (role === "primary" ? "primaryCultureKey" : "popCultureKey")
    : (role === "state" ? "stateReligionKey" : "popReligionKey");
  const selectEl = panel.querySelector(`[data-pop-acc-entity="${entityField}"]`);
  const inputAttr = isCulture ? "data-pop-acc-filter" : "data-pop-acc-rel-filter";
  const countAttr = isCulture ? "data-pop-acc-filter-count" : "data-pop-acc-rel-filter-count";
  const inputEl = panel.querySelector(`[${inputAttr}="${role}"]`);
  const countEl = panel.querySelector(`[${countAttr}="${role}"]`);

  const query = isCulture
    ? (role === "primary" ? state.popPrimaryCultureSearch : state.popTargetCultureSearch)
    : (role === "state" ? state.popStateReligionSearch : state.popTargetReligionSearch);
  const trimmedQuery = String(query || "").trim();
  const isStateAtheism = !isCulture && role === "state" && calcState.churchLaw === "law_state_atheism";
  const selectedKey = isStateAtheism ? "atheist" : calcState[entityField];

  const filtered = isCulture
    ? popFilterCulturesByQuery(allItems, trimmedQuery)
    : popFilterReligionsByQuery(allItems, trimmedQuery);

  if (inputEl) inputEl.dataset.popFirstMatchKey = filtered[0]?.key || "";
  if (countEl) {
    countEl.textContent = trimmedQuery
      ? (filtered.length > 0
          ? t("board.pop.qual.acc.filterMatchCount", { count: localizedNumber(filtered.length) })
          : t("board.pop.qual.acc.filterNoMatch", "无匹配"))
      : "";
    countEl.classList.toggle("is-empty", Boolean(trimmedQuery && !filtered.length));
  }
  if (!selectEl) return;

  const visible = selectedKey && !filtered.some((x) => x.key === selectedKey)
    ? (() => {
        const found = allItems.find((c) => c.key === selectedKey);
        return found ? [{ record: found, key: found.key, label: entityText(found, "name", found.key) }, ...filtered] : filtered;
      })()
    : filtered;
  selectEl.innerHTML = visible
    .map((opt) => `<option value="${escapeHtml(opt.key)}"${opt.key === selectedKey ? " selected" : ""}>${escapeHtml(opt.label)}${isCulture ? ` (${escapeHtml(opt.key)})` : ""}</option>`)
    .join("");
  if (selectedKey && [...selectEl.options].some((o) => o.value === selectedKey)) {
    selectEl.value = selectedKey;
  }
}

function popBindEntityFilterInputs(panel, kind) {
  const isCulture = kind === "culture";
  const attr = isCulture ? "data-pop-acc-filter" : "data-pop-acc-rel-filter";
  panel.querySelectorAll(`[${attr}]`).forEach((input) => {
    const role = input.getAttribute(attr);
    const applyFilter = () => {
      const field = isCulture
        ? (role === "primary" ? "popPrimaryCultureSearch" : "popTargetCultureSearch")
        : (role === "state" ? "popStateReligionSearch" : "popTargetReligionSearch");
      if (state[field] === input.value) return;
      state[field] = input.value;
      popUpdateEntitySelectOptions(panel, kind, role);
    };
    bindSearchInput(input, applyFilter);
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing || event.keyCode === 229 || composingSearchInputs.has(input)) return;
      const firstKey = input.dataset.popFirstMatchKey;
      if (!firstKey) return;
      const entityField = isCulture
        ? (role === "primary" ? "primaryCultureKey" : "popCultureKey")
        : (role === "state" ? "stateReligionKey" : "popReligionKey");
      const sel = panel.querySelector(`[data-pop-acc-entity="${entityField}"]`);
      if (sel && !sel.disabled && [...sel.options].some((o) => o.value === firstKey)) {
        event.preventDefault();
        sel.value = firstKey;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
  });
}

function bindPopAcceptanceEvents(rootEl) {
  const panel = rootEl?.querySelector("[data-pop-acceptance-panel]");
  if (!panel) return;

  panel.querySelectorAll("[data-pop-acc-mode]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const nextMode = btn.dataset.popAccMode === "entities" ? "entities" : "relations";
      if (state.popQualCalc.acceptanceMode === nextMode) return;
      state.popQualCalc.acceptanceMode = nextMode;
      refreshPopAcceptancePanelAndResults();
      if (nextMode === "entities" && (!cultures?.length || !religions?.length)) {
        await ensurePopAcceptanceEntitiesLoaded();
      }
    });
  });

  panel.querySelectorAll("[data-pop-acc-cit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.popAccCit;
      if (!key || state.popQualCalc.citizenshipLaw === key) return;
      state.popQualCalc.citizenshipLaw = key;
      refreshPopAcceptancePanelAndResults();
    });
  });

  panel.querySelectorAll("[data-pop-acc-church]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.popAccChurch;
      if (!key || state.popQualCalc.churchLaw === key) return;
      const wasAtheism = state.popQualCalc.churchLaw === "law_state_atheism";
      state.popQualCalc.churchLaw = key;
      state.popQualCalc.totalSeparation = key === "law_total_separation";
      if (key === "law_state_atheism") {
        if (state.popQualCalc.stateReligionKey && state.popQualCalc.stateReligionKey !== "atheist") {
          state.popQualCalc.prevStateReligionKey = state.popQualCalc.stateReligionKey;
        }
        state.popQualCalc.stateReligionKey = "atheist";
        if (state.popQualCalc.acceptanceMode !== "entities" && (state.popQualCalc.religionMatch || "state") === "state") {
          state.popQualCalc.isAtheist = true;
        }
      } else if (wasAtheism) {
        if (state.popQualCalc.prevStateReligionKey) {
          state.popQualCalc.stateReligionKey = state.popQualCalc.prevStateReligionKey;
          state.popQualCalc.prevStateReligionKey = "";
        } else if (state.popQualCalc.stateReligionKey === "atheist") {
          state.popQualCalc.stateReligionKey = "";
          popEnsureDefaultAcceptanceEntities(state.popQualCalc);
        }
        if (state.popQualCalc.acceptanceMode !== "entities" || state.popQualCalc.popReligionKey !== "atheist") {
          state.popQualCalc.isAtheist = false;
        }
      }
      refreshPopAcceptancePanelAndResults();
    });
  });

  panel.querySelectorAll("[data-pop-acc-bonus]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.popAccBonus;
      if (!id) return;
      const list = Array.isArray(state.popQualCalc.acceptanceBonusIds)
        ? [...state.popQualCalc.acceptanceBonusIds]
        : [];
      const idx = list.indexOf(id);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(id);
      state.popQualCalc.acceptanceBonusIds = list;
      refreshPopAcceptancePanelAndResults();
    });
  });

  panel.querySelectorAll("[data-pop-acc-primary]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.dataset.popAccPrimary === "true";
      state.popQualCalc.isPrimaryCulture = val;
      refreshPopAcceptancePanelAndResults();
    });
  });

  panel.querySelector("[data-pop-acc-homeland]")?.addEventListener("click", () => {
    state.popQualCalc.isHomeland = !state.popQualCalc.isHomeland;
    refreshPopAcceptancePanelAndResults();
  });

  panel.querySelectorAll("[data-pop-acc-rel]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [field, val] = String(btn.dataset.popAccRel || "").split(":");
      if (!field || !val) return;
      state.popQualCalc[field] = val;
      if (field === "religionMatch") {
        state.popQualCalc.isAtheist = state.popQualCalc.churchLaw === "law_state_atheism" && val === "state";
      }
      refreshPopAcceptancePanelAndResults();
    });
  });

  popBindEntityFilterInputs(panel, "culture");
  popBindEntityFilterInputs(panel, "religion");

  panel.querySelectorAll("[data-pop-acc-entity]").forEach((sel) => {
    sel.addEventListener("change", () => {
      const field = sel.dataset.popAccEntity;
      const val = sel.value;
      if (!field || !val) return;
      state.popQualCalc[field] = val;
      if (field === "primaryCultureKey") {
        const list = popPrimaryCultureListFromState(state.popQualCalc);
        if (!list.length) {
          state.popQualCalc.primaryCultureKeys = [val];
        } else {
          const next = [val, ...list.slice(1).filter((k) => k !== val)];
          state.popQualCalc.primaryCultureKeys = next;
        }
      }
      if (field === "stateReligionKey") {
        state.popQualCalc.prevStateReligionKey = "";
      }
      if (field === "popReligionKey") {
        state.popQualCalc.isAtheist = val === "atheist";
      }
      refreshPopAcceptancePanelAndResults();
    });
  });

  panel.querySelector("[data-pop-add-primary]")?.addEventListener("click", () => {
    const sel = panel.querySelector('[data-pop-acc-entity="primaryCultureKey"]');
    const allCultures = typeof cultures !== "undefined" ? cultures : [];
    const curList = popPrimaryCultureListFromState(state.popQualCalc);
    let candidate = sel?.value || "";
    if (!candidate || curList.includes(candidate)) {
      candidate = allCultures.find((c) => !curList.includes(c.key))?.key || "";
    }
    if (!candidate) return;
    state.popQualCalc.primaryCultureKeys = [...curList, candidate];
    state.popQualCalc.primaryCultureKey = state.popQualCalc.primaryCultureKeys[0];
    refreshPopAcceptancePanelAndResults();
  });

  panel.querySelectorAll("[data-pop-remove-primary]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetKey = btn.dataset.popRemovePrimary;
      const curList = popPrimaryCultureListFromState(state.popQualCalc);
      if (curList.length <= 1) return;
      const next = curList.filter((k) => k !== targetKey);
      state.popQualCalc.primaryCultureKeys = next;
      state.popQualCalc.primaryCultureKey = next[0] || "";
      refreshPopAcceptancePanelAndResults();
    });
  });

  panel.querySelector("[data-pop-acc-copy-primary]")?.addEventListener("click", () => {
    if (state.popQualCalc.primaryCultureKey) {
      state.popQualCalc.popCultureKey = state.popQualCalc.primaryCultureKey;
    }
    const effectiveStateRel = state.popQualCalc.churchLaw === "law_state_atheism"
      ? "atheist"
      : state.popQualCalc.stateReligionKey;
    if (effectiveStateRel) {
      state.popQualCalc.popReligionKey = effectiveStateRel;
      state.popQualCalc.isAtheist = effectiveStateRel === "atheist";
    }
    refreshPopAcceptancePanelAndResults();
  });

  panel.querySelector("[data-pop-acc-swap-entities]")?.addEventListener("click", () => {
    const curList = popPrimaryCultureListFromState(state.popQualCalc);
    const prevFirstPrimary = curList[0] || state.popQualCalc.primaryCultureKey;
    const prevPop = state.popQualCalc.popCultureKey;
    if (prevPop) {
      state.popQualCalc.primaryCultureKeys = [prevPop, ...curList.slice(1).filter((k) => k !== prevPop)];
      state.popQualCalc.primaryCultureKey = prevPop;
    }
    if (prevFirstPrimary) {
      state.popQualCalc.popCultureKey = prevFirstPrimary;
    }
    if (state.popQualCalc.churchLaw !== "law_state_atheism") {
      const prevStateR = state.popQualCalc.stateReligionKey;
      state.popQualCalc.stateReligionKey = state.popQualCalc.popReligionKey;
      state.popQualCalc.popReligionKey = prevStateR;
    }
    state.popQualCalc.isAtheist = state.popQualCalc.popReligionKey === "atheist";
    refreshPopAcceptancePanelAndResults();
  });
}

function bindPopQualificationsEvents(activePanel) {
  const rootEl = els.countryList;
  if (!rootEl) return;

  if (activePanel === "professions") {
    const renderProfessionsPreservingScroll = () => {
      const prevDetailScroll = rootEl.querySelector(".pop-qual-detail-pane")?.scrollTop || 0;
      const prevListScroll = rootEl.querySelector(".pop-qual-list")?.scrollTop || 0;
      renderPopQualificationsBoard();
      const nextDetail = els.countryList.querySelector(".pop-qual-detail-pane");
      if (nextDetail) nextDetail.scrollTop = prevDetailScroll;
      const nextList = els.countryList.querySelector(".pop-qual-list");
      if (nextList) nextList.scrollTop = prevListScroll;
    };

    const searchInput = rootEl.querySelector("[data-pop-qual-search]");
    if (searchInput) {
      const applyProfSearch = () => {
        if (state.popQualSearch === searchInput.value) return;
        const caret = searchInput.selectionStart ?? searchInput.value.length;
        state.popQualSearch = searchInput.value;
        renderPopQualificationsBoard();
        const restored = els.countryList.querySelector("[data-pop-qual-search]");
        if (restored) {
          restored.focus();
          try { restored.setSelectionRange(caret, caret); } catch {}
        }
      };
      bindSearchInput(searchInput, applyProfSearch);
    }

    rootEl.querySelectorAll("[data-pop-strata-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.popQualStrata = btn.dataset.popStrataFilter;
        renderPopQualificationsBoard();
      });
    });

    rootEl.querySelectorAll("[data-pop-mode-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.popQualMode = btn.dataset.popModeFilter;
        renderPopQualificationsBoard();
      });
    });

    rootEl.querySelectorAll("[data-pop-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.popSelect;
        if (!key || state.selectedPopType === key) return;
        const prevListScroll = rootEl.querySelector(".pop-qual-list")?.scrollTop || 0;
        state.selectedPopType = key;
        popPendingRevealSelected = false;
        popLastRenderedSubtabKey = `professions:${key}`;
        replaceHash(`/qualifications/professions/${encodeURIComponent(key)}`);
        renderPopQualificationsBoard();
        const nextList = els.countryList.querySelector(".pop-qual-list");
        if (nextList) nextList.scrollTop = prevListScroll;
        popScrollSelectedIntoList("nearest");
        const nextDetail = els.countryList.querySelector(".pop-qual-detail-pane");
        if (nextDetail) nextDetail.scrollTop = 0;
      });
    });

    rootEl.querySelectorAll("[data-pop-jump-prof]").forEach((link) => {
      link.addEventListener("click", (event) => {
        const key = link.dataset.popJumpProf;
        if (!key) return;
        event.preventDefault();
        navigatePopSubtab("professions", key);
      });
    });

    rootEl.querySelectorAll("[data-pop-toggle-related-mod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const modId = btn.dataset.popToggleRelatedMod;
        if (!modId) return;
        if (!state.popQualExpandedRelatedMods) state.popQualExpandedRelatedMods = new Set();
        if (state.popQualExpandedRelatedMods.has(modId)) state.popQualExpandedRelatedMods.delete(modId);
        else state.popQualExpandedRelatedMods.add(modId);
        renderProfessionsPreservingScroll();
      });
    });

    rootEl.querySelector("[data-pop-toggle-all-global-mods]")?.addEventListener("click", () => {
      state.popQualShowAllGlobalMods = !state.popQualShowAllGlobalMods;
      renderProfessionsPreservingScroll();
    });

    rootEl.querySelectorAll("[data-pop-mod-apply-calc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const modId = btn.dataset.popModApplyCalc;
        const item = (popsData?.modifiers || []).find((m) => m.id === modId);
        popApplyModifierSpecToCalc(item);
        navigatePopSubtab("calculator");
      });
    });

    rootEl.querySelectorAll("[data-pop-jump-mod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const modId = btn.dataset.popJumpMod;
        if (modId) navigatePopSubtab("modifiers", modId);
      });
    });

    rootEl.querySelector("[data-pop-try-calc]")?.addEventListener("click", (event) => {
      const targetKey = event.currentTarget.dataset.popTryCalc;
      const targetPop = targetKey ? popTypeByKey.get(targetKey) : null;
      state.popQualCalcFocusPop = targetPop?.has_qualifications ? targetKey : "";
      if (targetPop?.has_qualifications && targetPop.favored_types?.length) {
        state.popQualCalc.sourcePop = targetPop.favored_types[0].key;
      } else if (targetKey && POP_STRATA_DEFAULT_BY_KEY[targetKey]) {
        state.popQualCalc.sourcePop = targetKey;
      }
      navigatePopSubtab("calculator");
    });

    rootEl.querySelector("[data-pop-open-modifiers]")?.addEventListener("click", () => {
      navigatePopSubtab("modifiers");
    });
    return;
  }

  if (activePanel === "calculator") {
    const refreshCalcModifiersPanelAndResults = () => {
      const host = rootEl.querySelector("[data-pop-calc-mods-group]");
      if (!host) {
        updatePopCalculatorResultsDom();
        return;
      }
      const wrapper = document.createElement("div");
      wrapper.innerHTML = renderPopCalcModifiersGroupHtml(state.popQualCalc || {});
      const nextEl = wrapper.firstElementChild;
      if (nextEl) {
        host.replaceWith(nextEl);
        bindCalcModifiersEvents();
      }
      updatePopCalculatorResultsDom();
    };
    const bindCalcModifiersEvents = () => {
      const group = rootEl.querySelector("[data-pop-calc-mods-group]");
      if (!group) return;
      group.querySelectorAll("[data-pop-calc-hierarchy]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.popQualCalc.socialHierarchyLaw = btn.dataset.popCalcHierarchy || "";
          refreshCalcModifiersPanelAndResults();
        });
      });
      group.querySelector("[data-pop-calc-toggle-static-mods]")?.addEventListener("click", () => {
        state.popQualCalcShowAllMods = !state.popQualCalcShowAllMods;
        refreshCalcModifiersPanelAndResults();
      });
      group.querySelectorAll("[data-pop-calc-mod-toggle]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.popCalcModToggle;
          if (!id) return;
          const list = Array.isArray(state.popQualCalc.activeModifierIds) ? [...state.popQualCalc.activeModifierIds] : [];
          const idx = list.indexOf(id);
          if (idx >= 0) list.splice(idx, 1);
          else list.push(id);
          state.popQualCalc.activeModifierIds = list;
          refreshCalcModifiersPanelAndResults();
        });
      });
    };
    const renderCalcPreservingScroll = () => {
      const prevCtrlScroll = rootEl.querySelector(".pop-qual-calc-controls")?.scrollTop || 0;
      const prevResScroll = rootEl.querySelector(".pop-qual-calc-results-pane")?.scrollTop || 0;
      renderPopQualificationsBoard();
      const nextCtrl = els.countryList.querySelector(".pop-qual-calc-controls");
      if (nextCtrl) nextCtrl.scrollTop = prevCtrlScroll;
      const nextRes = els.countryList.querySelector(".pop-qual-calc-results-pane");
      if (nextRes) nextRes.scrollTop = prevResScroll;
    };

    bindPopAcceptanceEvents(rootEl);
    bindCalcModifiersEvents();

    rootEl.querySelectorAll("[data-pop-calc-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = POP_CALC_SCENARIO_PRESETS.find((p) => p.id === btn.dataset.popCalcPreset);
        if (!preset) return;
        Object.assign(state.popQualCalc, preset.patch);
        renderPopQualificationsBoard();
      });
    });

    rootEl.querySelectorAll("[data-pop-calc-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sort = btn.dataset.popCalcSort === "strata" ? "strata" : "monthly";
        if (state.popQualCalcSort === sort) return;
        state.popQualCalcSort = sort;
        renderCalcPreservingScroll();
      });
    });

    rootEl.querySelectorAll("[data-pop-calc-source]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextSource = btn.dataset.popCalcSource;
        state.popQualCalc.sourcePop = nextSource;
        if (nextSource !== "peasants") state.popQualCalc.isSerfdomPeasant = false;
        if (nextSource !== "soldiers") state.popQualCalc.deployedWar = false;
        renderCalcPreservingScroll();
      });
    });

    rootEl.querySelectorAll("[data-pop-calc-workforce-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = Number(btn.dataset.popCalcWorkforcePreset) || 10000;
        state.popQualCalc.workforce = val;
        const numInput = rootEl.querySelector('[data-pop-calc-input="workforce"]');
        if (numInput) numInput.value = String(val);
        rootEl.querySelectorAll("[data-pop-calc-workforce-preset]").forEach((el) => {
          el.classList.toggle("is-active", Number(el.dataset.popCalcWorkforcePreset) === val);
        });
        updatePopCalculatorResultsDom();
      });
    });

    rootEl.querySelectorAll("[data-pop-calc-goal-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = Math.max(10, Number(btn.dataset.popCalcGoalPreset) || 1000);
        state.popQualCalcTargetCount = val;
        const goalInput = rootEl.querySelector("[data-pop-calc-goal-input]");
        if (goalInput) goalInput.value = String(val);
        rootEl.querySelectorAll("[data-pop-calc-goal-preset]").forEach((el) => {
          el.classList.toggle("is-active", Number(el.dataset.popCalcGoalPreset) === val);
        });
        updatePopCalculatorResultsDom();
      });
    });

    rootEl.querySelector("[data-pop-calc-goal-input]")?.addEventListener("input", (event) => {
      const raw = Number(event.currentTarget.value);
      const val = Number.isFinite(raw) ? Math.max(10, raw) : 1000;
      state.popQualCalcTargetCount = val;
      rootEl.querySelectorAll("[data-pop-calc-goal-preset]").forEach((el) => {
        el.classList.toggle("is-active", Number(el.dataset.popCalcGoalPreset) === val);
      });
      updatePopCalculatorResultsDom();
    });

    rootEl.querySelectorAll("[data-pop-calc-range]").forEach((range) => {
      range.addEventListener("input", () => {
        const field = range.dataset.popCalcRange;
        const val = Number(range.value);
        state.popQualCalc[field] = val;
        const pairedNum = rootEl.querySelector(`[data-pop-calc-input="${field}"]`);
        if (pairedNum) pairedNum.value = String(val);
        if (field === "stateMultPct") {
          rootEl.querySelectorAll("[data-pop-calc-mult-preset]").forEach((el) => {
            el.classList.toggle("is-active", Number(el.dataset.popCalcMultPreset) === val);
          });
        }
        updatePopCalculatorResultsDom();
      });
    });

    rootEl.querySelectorAll("[data-pop-calc-input]").forEach((input) => {
      input.addEventListener("input", () => {
        const field = input.dataset.popCalcInput;
        const raw = Number(input.value);
        const val = Number.isFinite(raw) ? raw : 0;
        state.popQualCalc[field] = val;
        const pairedRange = rootEl.querySelector(`[data-pop-calc-range="${field}"]`);
        if (pairedRange) pairedRange.value = String(val);
        if (field === "workforce") {
          rootEl.querySelectorAll("[data-pop-calc-workforce-preset]").forEach((el) => {
            el.classList.toggle("is-active", Number(el.dataset.popCalcWorkforcePreset) === val);
          });
        }
        if (field === "stateMultPct") {
          rootEl.querySelectorAll("[data-pop-calc-mult-preset]").forEach((el) => {
            el.classList.toggle("is-active", Number(el.dataset.popCalcMultPreset) === val);
          });
        }
        updatePopCalculatorResultsDom();
      });
    });

    rootEl.querySelectorAll("[data-pop-calc-mult-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = Number(btn.dataset.popCalcMultPreset);
        const next = (preset !== 0 && Number(state.popQualCalc.stateMultPct) === preset) ? 0 : preset;
        state.popQualCalc.stateMultPct = next;
        const range = rootEl.querySelector('[data-pop-calc-range="stateMultPct"]');
        if (range) range.value = String(next);
        const numInput = rootEl.querySelector('[data-pop-calc-input="stateMultPct"]');
        if (numInput) numInput.value = String(next);
        rootEl.querySelectorAll("[data-pop-calc-mult-preset]").forEach((el) => {
          el.classList.toggle("is-active", Number(el.dataset.popCalcMultPreset) === next);
        });
        updatePopCalculatorResultsDom();
      });
    });

    rootEl.querySelectorAll("[data-pop-calc-flag]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const flag = btn.dataset.popCalcFlag;
        const srcPop = state.popQualCalc.sourcePop || "peasants";
        if (flag === "isSerfdomPeasant") {
          const nextVal = !(Boolean(state.popQualCalc.isSerfdomPeasant) && srcPop === "peasants");
          state.popQualCalc.isSerfdomPeasant = nextVal;
          if (nextVal && srcPop !== "peasants") {
            state.popQualCalc.sourcePop = "peasants";
            state.popQualCalc.deployedWar = false;
          }
          renderCalcPreservingScroll();
          return;
        }
        if (flag === "deployedWar") {
          const nextVal = !(Boolean(state.popQualCalc.deployedWar) && srcPop === "soldiers");
          state.popQualCalc.deployedWar = nextVal;
          if (nextVal && srcPop !== "soldiers") {
            state.popQualCalc.sourcePop = "soldiers";
            state.popQualCalc.isSerfdomPeasant = false;
          }
          renderCalcPreservingScroll();
          return;
        }
        const nextVal = !state.popQualCalc[flag];
        state.popQualCalc[flag] = nextVal;
        btn.classList.toggle("is-active", nextVal);
        btn.setAttribute("aria-pressed", String(nextVal));
        if (flag === "totalSeparation") {
          state.popQualCalc.churchLaw = nextVal ? "law_total_separation" : "law_freedom_of_conscience";
          refreshPopAcceptancePanelAndResults();
          return;
        }
        updatePopCalculatorResultsDom();
      });
    });

    rootEl.querySelector("[data-pop-calc-share]")?.addEventListener("click", async (event) => {
      const shareBtn = event.currentTarget;
      const route = serializePopCalcToRoute();
      replaceHash(route);
      const copied = await popCopyTextWithFallback(window.location.href);
      shareBtn.classList.add("is-copied");
      shareBtn.textContent = copied
        ? t("board.pop.qual.calc.copiedShareLink", "已复制链接")
        : t("board.pop.qual.calc.updatedShareLink", "已更新地址栏链接");
      setTimeout(() => {
        if (shareBtn.isConnected) {
          shareBtn.classList.remove("is-copied");
          shareBtn.textContent = t("board.pop.qual.calc.copyShareLink", "复制试算链接");
        }
      }, 1800);
    });

    rootEl.querySelector("[data-pop-calc-reset]")?.addEventListener("click", () => {
      state.popQualCalcFocusPop = "";
      state.popQualCalcTargetCount = 1000;
      state.popPrimaryCultureSearch = "";
      state.popTargetCultureSearch = "";
      state.popStateReligionSearch = "";
      state.popTargetReligionSearch = "";
      state.popQualCalcShowAllMods = false;
      state.popQualCalc = popDefaultCalcState();
      replaceHash("/qualifications/calculator");
      renderPopQualificationsBoard();
    });

    rootEl.querySelectorAll("[data-pop-calc-view-rule]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.popCalcViewRule;
        if (key) navigatePopSubtab("professions", key);
      });
    });
    return;
  }

  if (activePanel === "modifiers") {
    const modSearchInput = rootEl.querySelector("[data-pop-mod-search]");
    if (modSearchInput) {
      const applyModSearch = () => {
        if (state.popQualModSearch === modSearchInput.value) return;
        const caret = modSearchInput.selectionStart ?? modSearchInput.value.length;
        state.popQualModSearch = modSearchInput.value;
        renderPopQualificationsBoard();
        const restored = els.countryList.querySelector("[data-pop-mod-search]");
        if (restored) {
          restored.focus();
          try { restored.setSelectionRange(caret, caret); } catch {}
        }
      };
      bindSearchInput(modSearchInput, applyModSearch);
    }

    rootEl.querySelectorAll("[data-pop-mod-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.popQualModCategory = btn.dataset.popModCat;
        renderPopQualificationsBoard();
      });
    });

    rootEl.querySelector("[data-pop-mod-vc-only]")?.addEventListener("click", () => {
      state.popQualModVcOnly = !state.popQualModVcOnly;
      renderPopQualificationsBoard();
    });

    rootEl.querySelectorAll("[data-pop-mod-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.popModSelect;
        if (!id || state.selectedPopModifier === id) return;
        const prevListScroll = rootEl.querySelector(".pop-qual-list")?.scrollTop || 0;
        state.selectedPopModifier = id;
        popPendingRevealSelected = false;
        popLastRenderedSubtabKey = `modifiers:${id}`;
        replaceHash(`/qualifications/modifiers/${encodeURIComponent(id)}`);
        renderPopQualificationsBoard();
        const nextList = els.countryList.querySelector(".pop-qual-list");
        if (nextList) nextList.scrollTop = prevListScroll;
        popScrollSelectedIntoList("nearest");
        const nextDetail = els.countryList.querySelector(".pop-qual-detail-pane");
        if (nextDetail) nextDetail.scrollTop = 0;
      });
    });

    rootEl.querySelectorAll("[data-pop-jump-prof]").forEach((link) => {
      link.addEventListener("click", (event) => {
        const key = link.dataset.popJumpProf;
        if (!key) return;
        event.preventDefault();
        navigatePopSubtab("professions", key);
      });
    });

    rootEl.querySelector("[data-pop-mod-apply-calc]")?.addEventListener("click", (event) => {
      const modId = event.currentTarget.dataset.popModApplyCalc;
      const item = (popsData?.modifiers || []).find((m) => m.id === modId);
      popApplyModifierSpecToCalc(item);
      navigatePopSubtab("calculator");
    });
  }
}

function popGlobalSearchEntries(needle) {
  const entries = [];
  const isEn = localeRuntime.current === "en";
  const boardSpecs = [
    {
      route: "/qualifications/professions",
      titleZh: "资质：职业资质规则总览",
      titleEn: "Qualifications: Profession Rules",
      tokens: ["资质", "职业资质", "人群资质", "qualifications", "pop qualifications", "professions"],
    },
    {
      route: "/qualifications/calculator",
      titleZh: "资质计算器（含接纳度计算）",
      titleEn: "Qualifications Calculator & Acceptance",
      tokens: ["资质计算器", "接纳度计算器", "计算器", "qualifications calculator", "acceptance calculator", "calculator"],
    },
    {
      route: "/qualifications/modifiers",
      titleZh: "资质修正来源总览",
      titleEn: "Qualification Modifiers & Sources",
      tokens: ["修正来源", "资质修正", "qualification modifiers", "modifiers"],
    },
  ];
  for (const spec of boardSpecs) {
    const title = isEn ? spec.titleEn : spec.titleZh;
    const alt = isEn ? spec.titleZh : spec.titleEn;
    if (!spec.tokens.some((tok) => tok.includes(needle) || needle.includes(tok))) continue;
    const exactMatch = spec.tokens.some((tok) => tok === needle);
    entries.push({
      id: `popBoard:${spec.route}`,
      kind: "popBoard",
      key: spec.route,
      navigationKey: spec.route,
      typeLabel: t("nav.popQualifications", "资质"),
      title,
      displayTitle: title,
      aliases: [alt],
      subtitle: spec.route,
      score: exactMatch ? 0 : 1,
    });
  }
  const sourcePops = popsData?.popTypes?.length
    ? popsData.popTypes.map((p) => ({
        key: p.key,
        zh: localeRuntime.dataMessages?.["zh-Hans"]?.[p.loc?.name] || POP_FALLBACK_NAMES[p.key]?.zh || p.key,
        en: localeRuntime.dataMessages?.en?.[p.loc?.name] || POP_FALLBACK_NAMES[p.key]?.en || p.key,
      }))
    : Object.entries(POP_FALLBACK_NAMES).map(([key, names]) => ({ key, zh: names.zh, en: names.en }));

  for (const item of sourcePops) {
    const title = isEn ? item.en : item.zh;
    const alt = isEn ? item.zh : item.en;
    const hay = `${item.key} ${item.zh} ${item.en}`.toLowerCase();
    if (!hay.includes(needle)) continue;
    const nTitle = title.toLowerCase();
    const score = nTitle === needle ? 0 : item.key === needle ? 2 : nTitle.startsWith(needle) ? 3 : 12;
    entries.push({
      id: `popType:${item.key}`,
      kind: "popType",
      key: item.key,
      navigationKey: item.key,
      typeLabel: t("entity.popType", isEn ? "Profession" : "职业"),
      title,
      displayTitle: title,
      aliases: [alt],
      subtitle: `${t("nav.popQualifications", isEn ? "Qualifications" : "资质")} · ${item.key}`,
      score,
    });
  }
  return entries;
}
