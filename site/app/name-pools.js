const NAME_POOL_FIELDS = [
  { key: "male_common_first_names", labelKey: "board.namePool.maleCommonFirst", fallbackZh: "男性常用名", group: "first", gender: "male", tier: "common" },
  { key: "female_common_first_names", labelKey: "board.namePool.femaleCommonFirst", fallbackZh: "女性常用名", group: "first", gender: "female", tier: "common" },
  { key: "male_noble_first_names", labelKey: "board.namePool.maleNobleFirst", fallbackZh: "男性贵族名", group: "first", gender: "male", tier: "noble" },
  { key: "female_noble_first_names", labelKey: "board.namePool.femaleNobleFirst", fallbackZh: "女性贵族名", group: "first", gender: "female", tier: "noble" },
  { key: "male_regal_first_names", labelKey: "board.namePool.maleRegalFirst", fallbackZh: "男性王室名", group: "first", gender: "male", tier: "regal" },
  { key: "female_regal_first_names", labelKey: "board.namePool.femaleRegalFirst", fallbackZh: "女性王室名", group: "first", gender: "female", tier: "regal" },
  { key: "common_last_names", labelKey: "board.namePool.commonLast", fallbackZh: "常用姓氏", group: "last", gender: "any", tier: "common" },
  { key: "female_common_last_names", labelKey: "board.namePool.femaleCommonLast", fallbackZh: "女性常用姓氏", group: "last", gender: "female", tier: "common" },
  { key: "noble_last_names", labelKey: "board.namePool.nobleLast", fallbackZh: "贵族姓氏", group: "last", gender: "any", tier: "noble" },
  { key: "female_noble_last_names", labelKey: "board.namePool.femaleNobleLast", fallbackZh: "女性贵族姓氏", group: "last", gender: "female", tier: "noble" },
  { key: "regal_last_names", labelKey: "board.namePool.regalLast", fallbackZh: "王室姓氏", group: "last", gender: "any", tier: "regal" },
  { key: "female_regal_last_names", labelKey: "board.namePool.femaleRegalLast", fallbackZh: "女性王室姓氏", group: "last", gender: "female", tier: "regal" },
];

const NAME_POOL_FIELD_MAP = new Map(NAME_POOL_FIELDS.map((item) => [item.key, item]));

const NAME_POOL_NATIVE_SOURCE_OPTIONS = [
  { key: "official_non_latin", labelKey: "board.namePool.source.officialNonLatin", fallback: "官方原生非拉丁文字" },
  { key: "official_latin", labelKey: "board.namePool.source.officialLatin", fallback: "官方语言包原拼写" },
  { key: "latin_from_en", labelKey: "board.namePool.source.latinFromEn", fallback: "官方拉丁拼写" },
  { key: "romanized_only", labelKey: "board.namePool.source.romanizedOnly", fallback: "仅官方拉丁转写" },
];

const NAME_POOL_FIELD_TOGGLES = [
  { key: "zh", labelKey: "board.namePool.fieldToggle.zh", fallback: "简体中文" },
  { key: "en", labelKey: "board.namePool.fieldToggle.en", fallback: "英文" },
  { key: "native", labelKey: "board.namePool.fieldToggle.native", fallback: "原语言文字" },
  { key: "key", labelKey: "board.namePool.fieldToggle.key", fallback: "Key" },
];

const EAST_ASIAN_TIGHT_ZH = new Set(["han", "yue", "hakka", "min", "miao", "yi", "zhuang", "japanese", "korean", "vietnamese", "manchu", "ryukyuan"]);

const NAME_POOL_GEN_GENDER_OPTIONS = [
  { key: "random", labelKey: "board.namePool.gen.genderRandom", fallback: "随机" },
  { key: "male", labelKey: "enum.gender.male", fallback: "男性" },
  { key: "female", labelKey: "enum.gender.female", fallback: "女性" },
];

const NAME_POOL_GEN_RANK_OPTIONS = [
  { key: "random", labelKey: "board.namePool.gen.rankRandom", fallback: "随机" },
  { key: "common", labelKey: "board.namePool.gen.rankCommon", fallback: "平民" },
  { key: "noble", labelKey: "board.namePool.gen.rankNoble", fallback: "贵族" },
  { key: "regal", labelKey: "board.namePool.gen.rankRegal", fallback: "王室" },
];

const NAME_POOL_GEN_COUNT_OPTIONS = [1, 5, 10, 20];

let namePoolSearchIndexCache = null;
let namePoolCopyFeedbackTimer = 0;
let namePoolLastFilteredPools = [];

function resetNamePoolRuntimeIndexes() {
  namePoolSearchIndexCache = null;
}

function normalizeNamePoolFold(text) {
  if (!text) return "";
  return String(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .trim();
}

function isEnglishNamePoolUi() {
  return localeRuntime.current === "en";
}

function availableNamePoolFieldToggles() {
  return isEnglishNamePoolUi()
    ? NAME_POOL_FIELD_TOGGLES.filter((item) => item.key !== "zh")
    : NAME_POOL_FIELD_TOGGLES;
}

function namePoolCultureName(pool) {
  if (!pool) return "";
  return isEnglishNamePoolUi()
    ? (pool.name_en || pool.name_zh || pool.key)
    : (pool.name_zh || pool.name_en || pool.key);
}

function namePoolFieldLabel(field) {
  const meta = typeof field === "string" ? NAME_POOL_FIELD_MAP.get(field) : field;
  if (!meta) return String(field || "");
  return t(meta.labelKey, meta.fallbackZh);
}

function namePoolNativeSourceLabel(sourceKey) {
  const opt = NAME_POOL_NATIVE_SOURCE_OPTIONS.find((item) => item.key === sourceKey);
  return opt ? t(opt.labelKey, opt.fallback) : (sourceKey || "");
}

function namePoolFormatLabel(formatKey) {
  return formatKey === "last_first"
    ? t("board.namePool.format.lastFirst", "姓前名后")
    : t("board.namePool.format.firstLast", "名前姓后");
}

function namePoolCultureObj(pool) {
  return pool ? byCulture.get(pool.key) : null;
}

function namePoolColorHex(pool) {
  if (pool?.color_hex) return pool.color_hex;
  return namePoolCultureObj(pool)?.color?.hex || "";
}

function namePoolResolveEntry(pool, rawItem) {
  if (rawItem && typeof rawItem === "object") {
    return {
      key: rawItem.key || "",
      zh: rawItem.name_zh || rawItem.key || "",
      en: rawItem.name_en || rawItem.key || "",
      native: rawItem.name_native || "",
      nativeLocale: pool?.native_locale || "",
      nativeSource: pool?.native_source || "latin_from_en",
      missingZh: rawItem.name_zh_found === false,
      missingEn: rawItem.name_en_found === false,
    };
  }
  const key = String(rawItem || "");
  const dict = namePoolDictionary || {};
  const zh = dict.zh?.[key] || key.replaceAll("_", " ");
  const en = dict.en?.[key] || key.replaceAll("_", " ");
  const nativeLocale = pool?.native_locale || "";
  const nativeSource = pool?.native_source || "latin_from_en";
  let native = "";
  if (nativeSource === "romanized_only" || !nativeLocale) {
    native = "";
  } else if (nativeLocale === "simp_chinese") {
    native = zh;
  } else if (nativeLocale === "english") {
    native = en;
  } else {
    native = dict.nativeOverrides?.[nativeLocale]?.[key] ?? en;
  }
  return {
    key,
    zh,
    en,
    native,
    nativeLocale,
    nativeSource,
    missingZh: false,
    missingEn: false,
  };
}

function namePoolRawKeys(pool, fieldKey) {
  const group = pool?.name_pools?.[fieldKey];
  if (!group) return [];
  if (Array.isArray(group.keys)) return group.keys;
  if (Array.isArray(group.entries)) return group.entries;
  return [];
}

function namePoolPoolCount(pool, fieldKey) {
  const group = pool?.name_pools?.[fieldKey];
  if (!group) return 0;
  if (typeof group.count === "number") return group.count;
  return namePoolRawKeys(pool, fieldKey).length;
}

function namePoolNonEmptyCount(pool) {
  if (typeof pool?.non_empty_pool_count === "number") return pool.non_empty_pool_count;
  let count = 0;
  for (const field of NAME_POOL_FIELDS) {
    if (namePoolPoolCount(pool, field.key) > 0) count += 1;
  }
  return count;
}

function ensureNamePoolSearchIndex() {
  if (namePoolSearchIndexCache && namePoolSearchIndexCache.size === namePools.length) {
    return namePoolSearchIndexCache;
  }
  const map = new Map();
  for (const pool of namePools) {
    const culture = namePoolCultureObj(pool);
    const metaTokens = [
      pool.key,
      pool.name_zh,
      pool.name_en,
      pool.heritage_key,
      pool.language_key,
      pool.religion_key,
      pool.native_script_zh,
      pool.native_script_en,
      culture ? entityText(culture.heritage) : "",
      culture ? entityText(culture.heritage_group) : "",
      culture ? entityText(culture.language) : "",
      culture ? entityText(culture.language_group) : "",
    ].filter(Boolean).join(" ");
    const metaFold = normalizeNamePoolFold(metaTokens);

    const flatEntries = [];
    const entryBlobParts = [];
    for (const field of NAME_POOL_FIELDS) {
      const items = namePoolRawKeys(pool, field.key);
      for (let idx = 0; idx < items.length; idx += 1) {
        const entry = namePoolResolveEntry(pool, items[idx]);
        const fold = normalizeNamePoolFold(`${entry.zh} ${entry.en} ${entry.native} ${entry.key}`);
        flatEntries.push({
          fieldKey: field.key,
          entry,
          fold,
        });
        entryBlobParts.push(fold);
      }
    }
    map.set(pool.key, {
      metaFold,
      entriesFold: entryBlobParts.join("\n"),
      flatEntries,
    });
  }
  namePoolSearchIndexCache = map;
  return map;
}

function evaluateNamePoolMatch(pool, needleFold, indexMap) {
  if (!needleFold) {
    return { pool, metaHit: false, matchedEntries: [] };
  }
  const idx = indexMap.get(pool.key);
  if (!idx) return null;
  const metaHit = idx.metaFold.includes(needleFold);
  const entriesHit = idx.entriesFold.includes(needleFold);
  if (!metaHit && !entriesHit) return null;
  const matchedEntries = [];
  if (entriesHit) {
    const seen = new Set();
    for (const row of idx.flatEntries) {
      if (!row.fold.includes(needleFold)) continue;
      const dedupeKey = `${row.fieldKey}:${row.entry.key}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      matchedEntries.push(row);
      if (matchedEntries.length >= 6) break;
    }
  }
  return { pool, metaHit, matchedEntries };
}

function renderNamePoolSubboard() {
  const isDetailOpen = typeof isDetailPageRoute === "function" && isDetailPageRoute();
  if (state.selectedNamePool && !byNamePool.has(state.selectedNamePool)) {
    state.selectedNamePool = "";
  }
  if (isDetailOpen && state.selectedNamePool) {
    els.resultCount.textContent = "";
    els.activeHint.textContent = "";
    els.countryList.innerHTML = "";
    els.detail.innerHTML = renderNamePoolDetail(byNamePool.get(state.selectedNamePool));
    return;
  }

  const indexMap = ensureNamePoolSearchIndex();
  const needleFold = normalizeNamePoolFold(state.namePoolSearch);
  const matches = [];
  let totalMatchingEntries = 0;

  for (const pool of namePools) {
    const m = evaluateNamePoolMatch(pool, needleFold, indexMap);
    if (!m) continue;
    matches.push(m);
    totalMatchingEntries += Number(pool.name_entry_count || 0);
  }

  matches.sort((left, right) => {
    const a = left.pool;
    const b = right.pool;
    if (state.sort === "name") {
      return localizedCompare(namePoolCultureName(a), namePoolCultureName(b)) || a.key.localeCompare(b.key);
    }
    if (state.sort === "count") {
      return Number(b.name_entry_count || 0) - Number(a.name_entry_count || 0) || a.key.localeCompare(b.key);
    }
    if (state.sort === "pools") {
      return namePoolNonEmptyCount(b) - namePoolNonEmptyCount(a) || Number(b.name_entry_count || 0) - Number(a.name_entry_count || 0) || a.key.localeCompare(b.key);
    }
    return a.key.localeCompare(b.key);
  });

  els.resultCount.textContent = t("board.namePool.resultSummary", {
    cultures: localizedNumber(matches.length),
    entries: localizedNumber(totalMatchingEntries),
  });
  els.activeHint.textContent = state.namePoolSearch ? t("search.activeQuery", { query: state.namePoolSearch }) : "";
  els.countryList.className = "country-list character-board-list";
  els.detail.innerHTML = "";
  if (els.namePoolClearSearch) els.namePoolClearSearch.hidden = !state.namePoolSearch;

  namePoolLastFilteredPools = matches.map((item) => item.pool);
  const generatorPanelHtml = renderNamePoolGeneratorPanel(namePoolLastFilteredPools);
  const gridHtml = matches.length
    ? `<div class="name-pool-card-grid">${matches.map((item) => namePoolCardHtml(item, needleFold)).join("")}</div>`
    : `<p class="empty">${escapeHtml(t("search.noResults"))}</p>`;

  els.countryList.innerHTML = `${generatorPanelHtml}${gridHtml}`;
}

function namePoolCardHtml(match, needleFold) {
  const { pool, matchedEntries } = match;
  const isEn = isEnglishNamePoolUi();
  const culture = namePoolCultureObj(pool);
  const colorHex = namePoolColorHex(pool);
  const titleName = namePoolCultureName(pool);
  const secondaryName = isEn ? "" : (pool.name_en || "");
  const nonEmptyCount = namePoolNonEmptyCount(pool);

  const heritagePill = culture?.heritage
    ? tagPill(entityText(culture.heritage), "tag-heritage", pool.heritage_key, "")
    : (pool.heritage_key ? tagPill(pool.heritage_key, "tag-heritage", "", "") : "");
  const languagePill = culture?.language
    ? tagPill(entityText(culture.language), "tag-language", pool.language_key, "")
    : (pool.language_key ? tagPill(pool.language_key, "tag-language", "", "") : "");

  const sourceBadgeClass = pool.native_source === "official_non_latin"
    ? "good"
    : pool.native_source === "official_latin"
      ? "tag-type"
      : pool.native_source === "romanized_only"
        ? "warn"
        : "";
  const sourceLabel = pool.native_lang_label_zh || namePoolNativeSourceLabel(pool.native_source);
  const sourceText = isEn
    ? (pool.native_lang_label_en || namePoolNativeSourceLabel(pool.native_source))
    : sourceLabel;

  let previewHtml = "";
  if (needleFold && matchedEntries.length) {
    previewHtml = `<div class="name-pool-card-hits">
      <span class="name-pool-hits-caption">${escapeHtml(t("board.namePool.matchedNames", "命中人名"))}</span>
      <div class="name-pool-hit-chips">
        ${matchedEntries.map(({ fieldKey, entry }) => {
          const nativeNoHan = entry.native && !/[\u4e00-\u9fff]/.test(entry.native) ? entry.native : "";
          const parts = isEn
            ? [entry.en, (nativeNoHan && nativeNoHan !== entry.en) ? nativeNoHan : ""].filter(Boolean)
            : [entry.zh, entry.en !== entry.zh ? entry.en : "", (entry.native && entry.native !== entry.en && entry.native !== entry.zh) ? entry.native : ""].filter(Boolean);
          return `<span class="name-pool-hit-chip" title="${escapeHtml(`${namePoolFieldLabel(fieldKey)} · ${entry.key}`)}">
            <em>${escapeHtml(namePoolFieldLabel(fieldKey))}</em>
            <strong>${escapeHtml(parts.join(" / "))}</strong>
            <code>${escapeHtml(entry.key)}</code>
          </span>`;
        }).join("")}
      </div>
    </div>`;
  } else {
    const sampleItems = [];
    for (const fieldKey of ["male_common_first_names", "female_common_first_names", "common_last_names", "noble_last_names"]) {
      const raw = namePoolRawKeys(pool, fieldKey);
      if (raw.length) {
        const entry = namePoolResolveEntry(pool, raw[0]);
        sampleItems.push({ fieldKey, entry });
      }
      if (sampleItems.length >= 3) break;
    }
    if (sampleItems.length) {
      previewHtml = `<div class="name-pool-card-samples">
        ${sampleItems.map(({ entry }) => {
          if (isEn) return `<span class="name-pool-sample-chip">${escapeHtml(entry.en)}</span>`;
          const nativeExtra = entry.native && entry.native !== entry.zh ? ` · ${entry.native}` : "";
          return `<span class="name-pool-sample-chip">${escapeHtml(entry.zh + nativeExtra)}</span>`;
        }).join("")}
      </div>`;
    }
  }

  return `<article class="name-pool-card" data-name-pool-key="${escapeHtml(pool.key)}" tabindex="0" role="button" aria-label="${escapeHtml(`${titleName} (${pool.key})`)}" style="--pool-accent: ${escapeHtml(colorHex || "#c79aa9")};">
    <div class="name-pool-card-top">
      <div class="name-pool-card-title-wrap">
        <span class="name-pool-color-dot" aria-hidden="true"></span>
        <div class="name-pool-card-titles">
          <h3>${escapeHtml(titleName)}</h3>
          <span class="name-pool-card-sub">${secondaryName && secondaryName !== titleName ? `${escapeHtml(secondaryName)} · ` : ""}<code>${escapeHtml(pool.key)}</code></span>
        </div>
      </div>
      <div class="name-pool-card-counts">
        <strong>${localizedNumber(pool.name_entry_count || 0)}</strong>
        <span>${escapeHtml(t("board.namePool.poolRatio", { active: localizedNumber(nonEmptyCount), total: localizedNumber(NAME_POOL_FIELDS.length) }))}</span>
      </div>
    </div>
    <div class="name-pool-card-badges">
      <span class="pill ${sourceBadgeClass}">${escapeHtml(sourceText)}</span>
      ${pool.name_format === "last_first" ? `<span class="pill special">${escapeHtml(namePoolFormatLabel("last_first"))}</span>` : ""}
      ${pool.has_female_last_names ? `<span class="pill tag-type">${escapeHtml(t("board.namePool.hasFemaleLast", "含女性姓氏池"))}</span>` : ""}
      ${heritagePill}
      ${languagePill}
    </div>
    ${previewHtml}
  </article>`;
}

function renderNamePoolDetail(pool) {
  if (!pool) return `<p class="empty">${escapeHtml(t("search.noResults"))}</p>`;
  const isEn = isEnglishNamePoolUi();
  const culture = namePoolCultureObj(pool);
  const colorHex = namePoolColorHex(pool);
  const titleName = namePoolCultureName(pool);
  const secondaryName = isEn ? "" : (pool.name_en || "");
  const activePool = state.namePoolDetailPool || "all";
  const detailSearch = state.namePoolDetailSearch || "";
  const detailFold = normalizeNamePoolFold(detailSearch);
  const showEmpty = Boolean(state.namePoolShowEmpty);
  const fieldToggles = availableNamePoolFieldToggles();
  const visibleFields = state.namePoolVisibleFields instanceof Set && state.namePoolVisibleFields.size
    ? state.namePoolVisibleFields
    : new Set(["zh", "en", "native", "key"]);

  const nativeScriptText = isEn
    ? (pool.native_script_en || "Latin script")
    : (pool.native_script_zh || "拉丁字母");
  const nativeSourceDesc = isEn
    ? (pool.native_lang_label_en || namePoolNativeSourceLabel(pool.native_source))
    : (pool.native_lang_label_zh || namePoolNativeSourceLabel(pool.native_source));

  const breadcrumbHtml = `<div class="character-detail-nav">
    <button class="detail-back-button character-back-button" type="button" data-character-detail-back="name-pools">
      <img class="lucide-icon" src="assets/lucide/icons/arrow-left.svg" alt="" aria-hidden="true">
      <span>${escapeHtml(t("board.namePool.backToList", "返回姓名池列表"))}</span>
    </button>
    <span class="character-detail-crumb">${escapeHtml(t("nav.character", "人物"))} / ${escapeHtml(t("board.character.tab.namePools", "姓名池"))} / ${escapeHtml(titleName)}</span>
  </div>`;

  const religionObj = pool.religion_key ? religionByKey.get(pool.religion_key) : null;
  const cultureHref = culture ? (typeof buildAppUrl === "function" ? buildAppUrl(`/culture/${encodeURIComponent(culture.key)}`) : `#/culture/${encodeURIComponent(culture.key)}`) : "";
  const culturePillHtml = culture
    ? `<a class="pill" data-concept-kind="culture" data-concept-key="${escapeHtml(culture.key)}" data-concept-label="${escapeHtml(entityText(culture))}" href="${escapeHtml(cultureHref)}">${escapeHtml(entityText(culture))}</a>`
    : `<code>${escapeHtml(pool.key)}</code>`;

  const heritageHtml = culture?.heritage
    ? conceptPill({
        label: entityText(culture.heritage),
        className: "tag-heritage",
        title: culture.heritage.key,
        kind: "cultureTrait",
        key: culture.heritage.key,
      })
    : `<code>${escapeHtml(pool.heritage_key || t("ui.none"))}</code>`;

  const languageHtml = culture?.language
    ? conceptPill({
        label: entityText(culture.language),
        className: "tag-language",
        title: culture.language.key,
        kind: "cultureTrait",
        key: culture.language.key,
      })
    : `<code>${escapeHtml(pool.language_key || t("ui.none"))}</code>`;

  const religionHref = religionObj ? (typeof buildAppUrl === "function" ? buildAppUrl(`/religion/${encodeURIComponent(religionObj.key)}`) : `#/religion/${encodeURIComponent(religionObj.key)}`) : "";
  const religionHtml = religionObj
    ? `<a class="pill" data-concept-kind="religion" data-concept-key="${escapeHtml(religionObj.key)}" data-concept-label="${escapeHtml(entityText(religionObj))}" href="${escapeHtml(religionHref)}">${escapeHtml(entityText(religionObj))}</a>`
    : `<code>${escapeHtml(pool.religion_key || t("ui.none"))}</code>`;

  const totalUnique = typeof pool.unique_name_count === "number"
    ? pool.unique_name_count
    : new Set(NAME_POOL_FIELDS.flatMap((f) => namePoolRawKeys(pool, f.key).map((x) => (typeof x === "object" ? x.key : x)))).size;

  const romanizedNotice = pool.native_source === "romanized_only"
    ? `<div class="name-pool-native-notice" role="note">
        <strong>${escapeHtml(t("board.namePool.romanizedNoticeTitle", "原文字说明"))}</strong>
        <span>${escapeHtml(t("board.namePool.romanizedNoticeBody", {
          script: nativeScriptText,
        }))}</span>
      </div>`
    : "";

  const poolTabsHtml = `<div class="name-pool-detail-tabs" role="tablist" aria-label="${escapeHtml(t("board.namePool.poolCategories", "姓名池分类"))}">
    <button type="button" role="tab" class="filter-token" data-name-pool-detail-pool="all" aria-selected="${String(activePool === "all")}">
      <span>${escapeHtml(t("board.namePool.allPools", "全部类别"))}</span>
      <small>${localizedNumber(pool.name_entry_count || 0)}</small>
    </button>
    ${NAME_POOL_FIELDS.map((field) => {
      const count = namePoolPoolCount(pool, field.key);
      if (!showEmpty && count === 0 && activePool !== field.key) return "";
      return `<button type="button" role="tab" class="filter-token${count === 0 ? " is-empty-pool" : ""}" data-name-pool-detail-pool="${field.key}" aria-selected="${String(activePool === field.key)}">
        <span>${escapeHtml(namePoolFieldLabel(field))}</span>
        <small>${localizedNumber(count)}</small>
      </button>`;
    }).join("")}
  </div>`;

  const toolbarHtml = `<section class="name-pool-detail-toolbar">
    <div class="name-pool-detail-search-row">
      <label class="name-pool-detail-search-box">
        <span class="sr-only">${escapeHtml(t("ui.searchLabel", "搜索"))}</span>
        <input id="namePoolDetailSearchInput" type="search" autocomplete="off" value="${escapeHtml(detailSearch)}" placeholder="${escapeHtml(t("board.namePool.detailSearchPlaceholder", "在当前文化中过滤（简体中文 / 英文 / 原语言文字 / Key）"))}">
      </label>
      <div class="name-pool-field-toggles" role="group" aria-label="${escapeHtml(t("board.namePool.fieldDisplayGroup", "显示字段"))}">
        ${fieldToggles.map((item) => `
          <button type="button" class="filter-token" data-name-pool-visible-field="${item.key}" aria-pressed="${String(visibleFields.has(item.key))}">${escapeHtml(t(item.labelKey, item.fallback))}</button>
        `).join("")}
        <label class="name-pool-empty-toggle">
          <input type="checkbox" data-name-pool-show-empty${showEmpty ? " checked" : ""}>
          <span>${escapeHtml(t("board.namePool.showEmptyPools", "显示空池"))}</span>
        </label>
      </div>
    </div>
    ${poolTabsHtml}
  </section>`;

  const sections = NAME_POOL_FIELDS.map((field) => {
    if (activePool !== "all" && activePool !== field.key) return "";
    const rawItems = namePoolRawKeys(pool, field.key);
    if (!showEmpty && rawItems.length === 0 && activePool === "all") return "";

    // 保留脚本顺序，统计同一池内重复出现的次数
    const resolvedList = [];
    const seenIndexByKey = new Map();
    for (const raw of rawItems) {
      const entry = namePoolResolveEntry(pool, raw);
      const existingIdx = seenIndexByKey.get(entry.key);
      if (existingIdx !== undefined) {
        resolvedList[existingIdx].repeatCount += 1;
      } else {
        seenIndexByKey.set(entry.key, resolvedList.length);
        resolvedList.push({ entry, repeatCount: 1 });
      }
    }

    const filteredList = detailFold
      ? resolvedList.filter(({ entry }) => normalizeNamePoolFold(`${entry.zh} ${entry.en} ${entry.native} ${entry.key}`).includes(detailFold))
      : resolvedList;

    if (detailFold && filteredList.length === 0 && activePool === "all") return "";

    const cardsHtml = filteredList.length
      ? `<div class="name-pool-entry-grid">
          ${filteredList.map(({ entry, repeatCount }) => namePoolEntryCardHtml(entry, repeatCount, visibleFields, isEn)).join("")}
        </div>`
      : `<p class="empty">${escapeHtml(detailFold ? t("search.noResults") : t("ui.none"))}</p>`;

    return `<section class="name-pool-group" data-name-pool-section="${field.key}">
      <div class="name-pool-group-head">
        <div class="name-pool-group-title">
          <h3>${escapeHtml(namePoolFieldLabel(field))}</h3>
          <code class="name-pool-field-key">${escapeHtml(field.key)}</code>
        </div>
        <div class="name-pool-group-stats">
          <span class="tag">${localizedNumber(filteredList.length)}${detailFold ? ` / ${localizedNumber(resolvedList.length)}` : ""}</span>
          ${rawItems.length !== resolvedList.length ? `<span class="minor">${escapeHtml(t("board.namePool.rawCountNote", { raw: localizedNumber(rawItems.length) }))}</span>` : ""}
        </div>
      </div>
      ${cardsHtml}
    </section>`;
  }).filter(Boolean).join("");

  const relatedCharacters = characterRecords
    .filter((ch) => ch.culture_key === pool.key)
    .sort((left, right) => {
      const lp = typeof characterHasPortrait === "function" && characterHasPortrait(left) ? 1 : 0;
      const rp = typeof characterHasPortrait === "function" && characterHasPortrait(right) ? 1 : 0;
      if (lp !== rp) return rp - lp;
      const lname = typeof characterDisplayName === "function" ? characterDisplayName(left) : (left.key || "");
      const rname = typeof characterDisplayName === "function" ? characterDisplayName(right) : (right.key || "");
      return localizedCompare(lname, rname) || (left.key || "").localeCompare(right.key || "");
    });
  const relatedCharactersHtml = relatedCharacters.length
    ? `<details class="name-pool-related-characters" open>
        <summary>${escapeHtml(t("board.namePool.relatedHistoricalCharacters", "关联史实人物"))} (${localizedNumber(relatedCharacters.length)})</summary>
        <div class="name-pool-related-grid">
          ${relatedCharacters.map((ch) => {
            const displayName = typeof characterDisplayName === "function"
              ? characterDisplayName(ch)
              : (isEn ? (ch.name_en || ch.name_zh || ch.key) : (ch.name_zh || ch.name_en || ch.key));
            const badgeHtml = typeof characterBadgeHtml === "function"
              ? characterBadgeHtml(ch, "is-mini")
              : "";
            const charHref = typeof buildAppUrl === "function" ? buildAppUrl(`/character/${encodeURIComponent(ch.key)}`) : `#/character/${encodeURIComponent(ch.key)}`;
            return `<a class="name-pool-character-card" href="${escapeHtml(charHref)}" data-concept-kind="character" data-concept-key="${escapeHtml(ch.key)}" data-concept-label="${escapeHtml(displayName)}">
              ${badgeHtml}
              <span class="name-pool-character-name">${escapeHtml(displayName)}</span>
            </a>`;
          }).join("")}
        </div>
      </details>`
    : "";

  return `<article class="name-pool-detail" style="--pool-accent: ${escapeHtml(colorHex || "#c79aa9")};">
    ${breadcrumbHtml}
    <div class="detail-title name-pool-detail-head">
      <div class="name-pool-detail-title-main">
        <span class="name-pool-color-swatch" aria-hidden="true"></span>
        <div>
          <h2>${escapeHtml(titleName)}</h2>
          <p class="minor">${secondaryName && secondaryName !== titleName ? `${escapeHtml(secondaryName)} · ` : ""}<code>${escapeHtml(pool.key)}</code></p>
        </div>
      </div>
      <div class="name-pool-export-actions">
        <button type="button" class="filter-token" data-name-pool-export="json" data-name-pool-export-key="${escapeHtml(pool.key)}">${escapeHtml(t("board.namePool.exportJson", "导出 JSON"))}</button>
        <button type="button" class="filter-token" data-name-pool-export="csv" data-name-pool-export-key="${escapeHtml(pool.key)}">${escapeHtml(t("board.namePool.exportCsv", "导出 CSV"))}</button>
      </div>
    </div>

    <dl class="field-grid name-pool-meta-grid">
      ${field(t("board.namePool.field.culture", "文化"), culturePillHtml)}
      ${field(t("board.namePool.field.heritage", "传承"), heritageHtml)}
      ${field(t("board.namePool.field.language", "语言"), languageHtml)}
      ${field(t("board.namePool.field.religion", "宗教"), religionHtml)}
      ${field(t("board.namePool.field.nameFormat", "命名顺序"), `<span class="pill ${pool.name_format === "last_first" ? "special" : ""}">${escapeHtml(namePoolFormatLabel(pool.name_format))}</span>`)}
      ${field(t("board.namePool.field.nativeScript", "原语言文字"), `<span>${escapeHtml(nativeScriptText)}</span> <span class="minor">(${escapeHtml(nativeSourceDesc)})</span>`)}
      ${field(t("board.namePool.field.total", "姓名条目总数"), `${localizedNumber(pool.name_entry_count || 0)} <span class="minor">(${escapeHtml(t("board.namePool.uniqueNote", { count: localizedNumber(totalUnique) }))})</span>`)}
      ${field(t("board.namePool.field.poolCoverage", "启用姓名池"), `${localizedNumber(namePoolNonEmptyCount(pool))} / ${localizedNumber(NAME_POOL_FIELDS.length)}`)}
    </dl>

    ${romanizedNotice}
    ${renderNamePoolDetailGenerator(pool)}
    ${toolbarHtml}
    ${sections || `<p class="empty">${escapeHtml(t("search.noResults"))}</p>`}
    ${relatedCharactersHtml}
    <p class="minor name-pool-source">${escapeHtml(t("board.namePool.sourceLabel", "来源脚本："))}${escapeHtml(pool.source_file || "common/cultures/00_cultures.txt")}</p>
  </article>`;
}

function namePoolEntryCardHtml(entry, repeatCount, visibleFields, isEn = isEnglishNamePoolUi()) {
  const showZh = !isEn && visibleFields.has("zh");
  const showEn = visibleFields.has("en");
  const showNative = visibleFields.has("native");
  const showKey = visibleFields.has("key");

  const hasNativeValue = Boolean(entry.native);
  const nativeText = hasNativeValue
    ? entry.native
    : (entry.nativeSource === "romanized_only"
      ? t("board.namePool.nativeRomanizedDash", "仅拉丁转写")
      : entry.en);

  const repeatBadgeHtml = repeatCount > 1
    ? `<span class="name-pool-repeat-badge" title="${escapeHtml(t("board.namePool.repeatTooltip", "原版脚本内重复出现次数"))}">×${repeatCount}</span>`
    : "";

  const mainLinesHtml = isEn
    ? `${showEn ? `<div class="name-pool-entry-zh">${escapeHtml(entry.en)}${repeatBadgeHtml}</div>` : ""}
       ${showNative ? `<div class="name-pool-entry-native${hasNativeValue ? "" : " is-romanized"}"><span class="name-pool-field-tag">${escapeHtml(entry.nativeLocale ? entry.nativeLocale.toUpperCase() : "NAT")}</span><span>${escapeHtml(nativeText)}</span>${!showEn ? repeatBadgeHtml : ""}</div>` : ""}`
    : `${showZh ? `<div class="name-pool-entry-zh">${escapeHtml(entry.zh)}${repeatBadgeHtml}</div>` : ""}
       ${showEn ? `<div class="name-pool-entry-en"><span class="name-pool-field-tag">EN</span><span>${escapeHtml(entry.en)}</span>${!showZh ? repeatBadgeHtml : ""}</div>` : ""}
       ${showNative ? `<div class="name-pool-entry-native${hasNativeValue ? "" : " is-romanized"}"><span class="name-pool-field-tag">${escapeHtml(entry.nativeLocale ? entry.nativeLocale.toUpperCase() : "NAT")}</span><span>${escapeHtml(nativeText)}</span></div>` : ""}`;

  return `<div class="name-pool-entry-card" data-copy-name-key="${escapeHtml(entry.key)}" title="${escapeHtml(t("board.namePool.clickCopyKey", "点击复制脚本 Key"))}">
    <div class="name-pool-entry-main">
      ${mainLinesHtml}
    </div>
    ${showKey ? `<div class="name-pool-entry-key-row"><code>${escapeHtml(entry.key)}</code></div>` : ""}
  </div>`;
}

function handleNamePoolFilterInput(event) {
  const input = event.target.closest("#namePoolSearchInput");
  if (!input) return false;
  if (state.namePoolSearch === input.value) return true;
  state.namePoolSearch = input.value;
  if (els.namePoolClearSearch) els.namePoolClearSearch.hidden = !input.value;
  if (state.view === "character" && state.characterTab === "name-pools") {
    renderCharacterResultsAndDetailOnly();
  }
  return true;
}

function handleNamePoolListClick(event) {
  if (handleNamePoolGeneratorClick(event)) return true;
  const card = event.target.closest("[data-name-pool-key]");
  if (!card) return false;
  const key = card.dataset.namePoolKey;
  if (!key) return false;
  state.characterTab = "name-pools";
  state.selectedNamePool = key;
  state.namePoolDetailSearch = state.namePoolSearch || "";
  state.namePoolDetailPool = "all";
  if (state.namePoolGenerator) {
    state.namePoolGenerator.detailLockedFirst = null;
    state.namePoolGenerator.detailLockedLast = null;
    state.namePoolGenerator.detailResult = null;
  }
  replaceHash(`/character/name-pools/${encodeURIComponent(key)}`);
  render();
  return true;
}

function handleNamePoolListChange(event) {
  const cultureSelect = event.target.closest("[data-name-pool-gen-culture]");
  if (!cultureSelect) return false;
  const gen = ensureNamePoolGeneratorState();
  gen.cultureKey = cultureSelect.value || "__filtered__";
  renderCharacterResultsAndDetailOnly();
  return true;
}

function handleNamePoolDetailClick(event) {
  if (handleNamePoolGeneratorClick(event)) return true;
  const poolTabBtn = event.target.closest("[data-name-pool-detail-pool]");
  if (poolTabBtn) {
    state.namePoolDetailPool = poolTabBtn.dataset.namePoolDetailPool || "all";
    renderCharacterResultsAndDetailOnly();
    return true;
  }
  const fieldToggleBtn = event.target.closest("[data-name-pool-visible-field]");
  if (fieldToggleBtn) {
    const fieldKey = fieldToggleBtn.dataset.namePoolVisibleField;
    if (!(state.namePoolVisibleFields instanceof Set)) {
      state.namePoolVisibleFields = new Set(["zh", "en", "native", "key"]);
    }
    const allowedKeys = availableNamePoolFieldToggles().map((item) => item.key);
    const activeAllowedCount = allowedKeys.filter((k) => state.namePoolVisibleFields.has(k)).length;
    if (state.namePoolVisibleFields.has(fieldKey)) {
      if (activeAllowedCount > 1) state.namePoolVisibleFields.delete(fieldKey);
    } else {
      state.namePoolVisibleFields.add(fieldKey);
    }
    renderCharacterResultsAndDetailOnly();
    return true;
  }
  const exportBtn = event.target.closest("[data-name-pool-export]");
  if (exportBtn) {
    const format = exportBtn.dataset.namePoolExport;
    const pool = byNamePool.get(exportBtn.dataset.namePoolExportKey || state.selectedNamePool);
    if (pool) exportNamePoolFile(pool, format);
    return true;
  }
  const copyCard = event.target.closest("[data-copy-name-key]");
  if (copyCard) {
    copyTextWithFeedback(copyCard.dataset.copyNameKey || "", copyCard);
    return true;
  }
  return false;
}

function handleNamePoolDetailInput(event) {
  const input = event.target.closest("#namePoolDetailSearchInput");
  if (!input) return false;
  if (state.namePoolDetailSearch === input.value) return true;
  state.namePoolDetailSearch = input.value;
  if (state.view === "character" && state.characterTab === "name-pools" && state.selectedNamePool) {
    const caret = input.selectionStart;
    renderCharacterResultsAndDetailOnly();
    const refreshed = document.getElementById("namePoolDetailSearchInput");
    if (refreshed) {
      refreshed.focus();
      if (typeof caret === "number") refreshed.setSelectionRange(caret, caret);
    }
  }
  return true;
}

function handleNamePoolDetailChange(event) {
  const emptyCheck = event.target.closest("[data-name-pool-show-empty]");
  if (!emptyCheck) return false;
  state.namePoolShowEmpty = Boolean(emptyCheck.checked);
  renderCharacterResultsAndDetailOnly();
  return true;
}

function exportNamePoolFile(pool, format) {
  const rows = [];
  for (const field of NAME_POOL_FIELDS) {
    const rawItems = namePoolRawKeys(pool, field.key);
    for (const raw of rawItems) {
      const entry = namePoolResolveEntry(pool, raw);
      rows.push({
        culture_key: pool.key,
        culture_zh: pool.name_zh,
        culture_en: pool.name_en,
        pool_key: field.key,
        pool_zh: namePoolFieldLabel(field),
        key: entry.key,
        name_zh: entry.zh,
        name_en: entry.en,
        name_native: entry.native,
        native_locale: pool.native_locale || "",
        native_source: pool.native_source || "",
      });
    }
  }
  let content = "";
  let mime = "application/json;charset=utf-8";
  let ext = "json";
  if (format === "csv") {
    const header = ["culture_key", "culture_zh", "culture_en", "pool_key", "pool_zh", "key", "name_zh", "name_en", "name_native", "native_locale", "native_source"];
    const escapeCsv = (val) => `"${String(val ?? "").replaceAll('"', '""')}"`;
    content = "\uFEFF" + [header.join(","), ...rows.map((r) => header.map((h) => escapeCsv(r[h])).join(","))].join("\r\n");
    mime = "text/csv;charset=utf-8";
    ext = "csv";
  } else {
    content = JSON.stringify({
      culture: {
        key: pool.key,
        name_zh: pool.name_zh,
        name_en: pool.name_en,
        name_format: pool.name_format,
        native_source: pool.native_source,
        native_locale: pool.native_locale,
        native_script_zh: pool.native_script_zh,
        native_script_en: pool.native_script_en,
      },
      entries: rows,
    }, null, 2);
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `vic3-name-pool-${pool.key}.${ext}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


function ensureNamePoolGeneratorState() {
  if (!state.namePoolGenerator || typeof state.namePoolGenerator !== "object") {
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
  }
  return state.namePoolGenerator;
}

function copyTextWithFeedback(text, targetEl) {
  if (text && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).catch(() => {});
  }
  if (!targetEl) return;
  targetEl.classList.add("is-copied");
  if (namePoolCopyFeedbackTimer) clearTimeout(namePoolCopyFeedbackTimer);
  namePoolCopyFeedbackTimer = setTimeout(() => {
    document.querySelectorAll(".is-copied").forEach((el) => el.classList.remove("is-copied"));
  }, 900);
}

function pickFromNamePoolChain(pool, candidates, requestedRank) {
  for (const cand of candidates) {
    const rawItems = namePoolRawKeys(pool, cand.key);
    if (!rawItems.length) continue;
    const raw = rawItems[Math.floor(Math.random() * rawItems.length)];
    return {
      poolKey: cand.key,
      entry: namePoolResolveEntry(pool, raw),
      rankFallback: cand.tier !== requestedRank,
    };
  }
  return null;
}

function firstNamePoolCandidates(gender, rank) {
  if (rank === "regal") {
    return [
      { key: `${gender}_regal_first_names`, tier: "regal" },
      { key: `${gender}_noble_first_names`, tier: "noble" },
      { key: `${gender}_common_first_names`, tier: "common" },
    ];
  }
  if (rank === "noble") {
    return [
      { key: `${gender}_noble_first_names`, tier: "noble" },
      { key: `${gender}_common_first_names`, tier: "common" },
    ];
  }
  return [{ key: `${gender}_common_first_names`, tier: "common" }];
}

function effectiveFirstNamePoolCount(pool, gender, rank) {
  for (const cand of firstNamePoolCandidates(gender, rank)) {
    const count = namePoolRawKeys(pool, cand.key).length;
    if (count > 0) return count;
  }
  return 0;
}

function pickWeightedGenderForPool(pool, rank) {
  const maleCount = effectiveFirstNamePoolCount(pool, "male", rank);
  const femaleCount = effectiveFirstNamePoolCount(pool, "female", rank);
  const total = maleCount + femaleCount;
  if (total <= 0) return Math.random() < 0.5 ? "male" : "female";
  return Math.random() * total < maleCount ? "male" : "female";
}

function rankPoolWeightForCulture(pool, tier) {
  return (
    namePoolRawKeys(pool, `male_${tier}_first_names`).length
    + namePoolRawKeys(pool, `female_${tier}_first_names`).length
    + namePoolRawKeys(pool, `${tier}_last_names`).length
    + namePoolRawKeys(pool, `female_${tier}_last_names`).length
  );
}

function pickWeightedRankForPool(pool) {
  const weightedTiers = ["common", "noble", "regal"]
    .map((tier) => ({ tier, weight: rankPoolWeightForCulture(pool, tier) }))
    .filter((item) => item.weight > 0);
  if (!weightedTiers.length) return "common";
  const total = weightedTiers.reduce((sum, item) => sum + item.weight, 0);
  let cursor = Math.random() * total;
  for (const item of weightedTiers) {
    cursor -= item.weight;
    if (cursor < 0) return item.tier;
  }
  return weightedTiers[weightedTiers.length - 1].tier;
}

function isNamePoolGeneratedRankFallback(item) {
  if (!item || item.rank === "common") return false;
  const parts = [item.first, item.last].filter(Boolean);
  return parts.length > 0 && parts.every((part) => Boolean(part.rankFallback));
}

function pickNamePoolFirst(pool, gender, rank) {
  const otherGender = gender === "female" ? "male" : "female";
  const candidates = [
    ...firstNamePoolCandidates(gender, rank),
    { key: `${otherGender}_common_first_names`, tier: "common" },
  ];
  return pickFromNamePoolChain(pool, candidates, rank);
}

function pickNamePoolLast(pool, gender, rank) {
  const candidates = [];
  const tiers = rank === "regal"
    ? ["regal", "noble", "common"]
    : rank === "noble"
      ? ["noble", "common"]
      : ["common"];
  for (const tier of tiers) {
    if (gender === "female") {
      candidates.push({ key: `female_${tier}_last_names`, tier });
    }
    candidates.push({ key: `${tier}_last_names`, tier });
  }
  return pickFromNamePoolChain(pool, candidates, rank);
}

function formatGeneratedNameParts(pool, firstEntry, lastEntry) {
  const isLastFirst = pool?.name_format === "last_first";
  const fZh = firstEntry?.zh || "";
  const lZh = lastEntry?.zh || "";
  const fEn = firstEntry?.en || "";
  const lEn = lastEntry?.en || "";
  const fNat = firstEntry?.native || "";
  const lNat = lastEntry?.native || "";

  let fullZh = "";
  if (fZh && lZh) {
    if (isLastFirst) {
      fullZh = EAST_ASIAN_TIGHT_ZH.has(pool.key) ? `${lZh}${fZh}` : `${lZh}·${fZh}`;
    } else {
      fullZh = `${fZh}·${lZh}`;
    }
  } else {
    fullZh = fZh || lZh;
  }

  let fullEn = "";
  if (fEn && lEn) {
    fullEn = isLastFirst ? `${lEn} ${fEn}` : `${fEn} ${lEn}`;
  } else {
    fullEn = fEn || lEn;
  }

  let fullNative = "";
  if (pool?.native_source !== "romanized_only" && (fNat || lNat)) {
    const natFirst = fNat || fEn;
    const natLast = lNat || lEn;
    if (natFirst && natLast) {
      if (pool.native_locale === "simp_chinese" || pool.native_locale === "korean") {
        fullNative = `${natLast}${natFirst}`;
      } else {
        fullNative = isLastFirst ? `${natLast} ${natFirst}` : `${natFirst} ${natLast}`;
      }
    } else {
      fullNative = natFirst || natLast;
    }
  }

  return { fullZh, fullEn, fullNative };
}

function generateSingleNameFromPool(pool, opts = {}) {
  if (!pool) return null;
  const resolvedRank = ["common", "noble", "regal"].includes(opts.rank)
    ? opts.rank
    : pickWeightedRankForPool(pool);
  const resolvedGender = opts.gender === "male" || opts.gender === "female"
    ? opts.gender
    : pickWeightedGenderForPool(pool, resolvedRank);

  const firstPicked = opts.lockedFirst || pickNamePoolFirst(pool, resolvedGender, resolvedRank);
  const lastPicked = opts.lockedLast || pickNamePoolLast(pool, resolvedGender, resolvedRank);
  if (!firstPicked && !lastPicked) return null;

  const formatted = formatGeneratedNameParts(pool, firstPicked?.entry, lastPicked?.entry);
  return {
    cultureKey: pool.key,
    cultureZh: pool.name_zh || pool.key,
    cultureEn: pool.name_en || pool.key,
    colorHex: namePoolColorHex(pool),
    nameFormat: pool.name_format || "first_last",
    nativeSource: pool.native_source || "latin_from_en",
    nativeLocale: pool.native_locale || "",
    gender: resolvedGender,
    rank: resolvedRank,
    first: firstPicked,
    last: lastPicked,
    ...formatted,
  };
}

function generateBatchNames(candidatePools, opts = {}) {
  if (!candidatePools?.length) return [];
  const desiredCount = Math.max(1, Math.min(20, Number(opts.count) || 5));
  const results = [];
  const seenSignatures = new Set();
  const maxAttempts = desiredCount * 8;

  for (let attempt = 0; attempt < maxAttempts && results.length < desiredCount; attempt += 1) {
    const pool = candidatePools[Math.floor(Math.random() * candidatePools.length)];
    const item = generateSingleNameFromPool(pool, opts);
    if (!item) continue;
    const sig = `${item.cultureKey}:${item.first?.entry?.key || ""}:${item.last?.entry?.key || ""}`;
    if (seenSignatures.has(sig) && attempt < maxAttempts - desiredCount) continue;
    seenSignatures.add(sig);
    results.push(item);
  }
  return results;
}

function formatCharacterScriptSnippet(item) {
  if (!item) return "";
  const lines = [];
  if (item.first?.entry?.key) lines.push(`first_name = ${item.first.entry.key}`);
  if (item.last?.entry?.key) lines.push(`last_name = ${item.last.entry.key}`);
  if (item.gender === "female") lines.push("female = yes");
  if (item.cultureKey) lines.push(`culture = cu:${item.cultureKey}`);
  return lines.join("\n");
}

function namePoolGeneratorGenderLabel(gender) {
  if (gender === "male") return t("enum.gender.male", "男性");
  if (gender === "female") return t("enum.gender.female", "女性");
  return t("board.namePool.gen.genderRandom", "随机");
}

function namePoolGeneratorRankLabel(rank) {
  if (rank === "common") return t("board.namePool.gen.rankCommon", "平民");
  if (rank === "noble") return t("board.namePool.gen.rankNoble", "贵族");
  if (rank === "regal") return t("board.namePool.gen.rankRegal", "王室");
  return t("board.namePool.gen.rankRandom", "随机");
}

function namePoolGeneratedDisplayPrimary(item) {
  return isEnglishNamePoolUi() ? (item.fullEn || item.fullZh) : (item.fullZh || item.fullEn);
}

function namePoolGeneratedDisplayNative(item) {
  if (!item?.fullNative) return "";
  if (isEnglishNamePoolUi() && /[\u4e00-\u9fff]/.test(item.fullNative)) return "";
  const primary = namePoolGeneratedDisplayPrimary(item);
  return item.fullNative === primary ? "" : item.fullNative;
}

function renderNamePoolGeneratorResultCardHtml(item, idx) {
  const isEn = isEnglishNamePoolUi();
  const cultureTitle = isEn ? item.cultureEn : item.cultureZh;
  const primaryName = namePoolGeneratedDisplayPrimary(item);
  const nativeName = namePoolGeneratedDisplayNative(item);
  const secondaryEn = !isEn && item.fullEn && item.fullEn !== primaryName ? item.fullEn : "";

  const firstPoolLabel = item.first?.poolKey ? namePoolFieldLabel(item.first.poolKey) : "";
  const lastPoolLabel = item.last?.poolKey ? namePoolFieldLabel(item.last.poolKey) : "";
  const hasFallback = isNamePoolGeneratedRankFallback(item);

  const genCultureHref = typeof buildAppUrl === "function" ? buildAppUrl(`/character/name-pools/${encodeURIComponent(item.cultureKey)}`) : `#/character/name-pools/${encodeURIComponent(item.cultureKey)}`;
  return `<article class="name-pool-gen-card" style="--pool-accent: ${escapeHtml(item.colorHex || "#c79aa9")};">
    <div class="name-pool-gen-card-head">
      <a class="name-pool-gen-culture-link" href="${escapeHtml(genCultureHref)}">${escapeHtml(cultureTitle)}</a>
      <div class="name-pool-gen-tags">
        <span class="pill">${escapeHtml(namePoolGeneratorGenderLabel(item.gender))}</span>
        <span class="pill tag-type">${escapeHtml(namePoolGeneratorRankLabel(item.rank))}</span>
        ${hasFallback ? `<span class="pill warn" title="${escapeHtml(t("board.namePool.gen.fallbackTooltip", "该文化缺少对应高阶姓名池，已按引擎规则回退到通用池"))}">${escapeHtml(t("board.namePool.gen.fallbackTag", "池回退"))}</span>` : ""}
      </div>
    </div>
    <div class="name-pool-gen-name-main">${escapeHtml(primaryName)}</div>
    ${secondaryEn || nativeName ? `<div class="name-pool-gen-name-sub">
      ${secondaryEn ? `<span><em class="name-pool-field-tag">EN</em> ${escapeHtml(secondaryEn)}</span>` : ""}
      ${nativeName ? `<span><em class="name-pool-field-tag">${escapeHtml(item.nativeLocale ? item.nativeLocale.toUpperCase() : "NAT")}</em> ${escapeHtml(nativeName)}</span>` : ""}
    </div>` : ""}
    <div class="name-pool-gen-meta">
      <span class="minor">${escapeHtml([firstPoolLabel, lastPoolLabel].filter(Boolean).join(" + "))}</span>
      <code>${escapeHtml([item.first?.entry?.key, item.last?.entry?.key].filter(Boolean).join(" / "))}</code>
    </div>
    <div class="name-pool-gen-card-actions">
      <button type="button" class="filter-token" data-name-pool-gen-copy="full" data-gen-idx="${idx}">${escapeHtml(t("board.namePool.gen.copyFull", "复制全名"))}</button>
      <button type="button" class="filter-token" data-name-pool-gen-copy="script" data-gen-idx="${idx}">${escapeHtml(t("board.namePool.gen.copyScript", "复制脚本"))}</button>
    </div>
  </article>`;
}

function renderNamePoolGeneratorPanel(filteredPools) {
  const gen = ensureNamePoolGeneratorState();
  const isEn = isEnglishNamePoolUi();
  const open = Boolean(gen.open);
  const sortedCultures = [...namePools].sort((a, b) => (
    localizedCompare(namePoolCultureName(a), namePoolCultureName(b)) || a.key.localeCompare(b.key)
  ));

  const targetPoolLabel = gen.cultureKey === "__all__"
    ? t("board.namePool.gen.scopeAllShort", "全部文化")
    : gen.cultureKey === "__filtered__"
      ? t("board.namePool.gen.scopeFilteredShort", { count: localizedNumber(filteredPools.length) })
      : (namePoolCultureName(byNamePool.get(gen.cultureKey)) || gen.cultureKey);

  const bodyHtml = open ? `<div class="name-pool-generator-body">
    <div class="name-pool-gen-controls">
      <label class="name-pool-gen-culture-field">
        <span>${escapeHtml(t("board.namePool.gen.cultureLabel", "文化范围"))}</span>
        <select data-name-pool-gen-culture aria-label="${escapeHtml(t("board.namePool.gen.cultureLabel", "文化范围"))}">
          <option value="__filtered__"${gen.cultureKey === "__filtered__" ? " selected" : ""}>${escapeHtml(t("board.namePool.gen.cultureFiltered", { count: localizedNumber(filteredPools.length) }))}</option>
          <option value="__all__"${gen.cultureKey === "__all__" ? " selected" : ""}>${escapeHtml(t("board.namePool.gen.cultureAll", { count: localizedNumber(namePools.length) }))}</option>
          ${sortedCultures.map((c) => {
            const label = isEn ? `${c.name_en || c.key} (${c.key})` : `${c.name_zh || c.name_en || c.key} (${c.key})`;
            return `<option value="${escapeHtml(c.key)}"${gen.cultureKey === c.key ? " selected" : ""}>${escapeHtml(label)}</option>`;
          }).join("")}
        </select>
      </label>

      <div class="name-pool-gen-control-group">
        <span>${escapeHtml(t("board.namePool.gen.genderLabel", "性别"))}</span>
        <div class="name-pool-gen-token-row">
          ${NAME_POOL_GEN_GENDER_OPTIONS.map((opt) => `
            <button type="button" class="filter-token" data-name-pool-gen-gender="${opt.key}" aria-pressed="${String(gen.gender === opt.key)}">${escapeHtml(t(opt.labelKey, opt.fallback))}</button>
          `).join("")}
        </div>
      </div>

      <div class="name-pool-gen-control-group">
        <span>${escapeHtml(t("board.namePool.gen.rankLabel", "身份"))}</span>
        <div class="name-pool-gen-token-row">
          ${NAME_POOL_GEN_RANK_OPTIONS.map((opt) => `
            <button type="button" class="filter-token" data-name-pool-gen-rank="${opt.key}" aria-pressed="${String(gen.rank === opt.key)}">${escapeHtml(t(opt.labelKey, opt.fallback))}</button>
          `).join("")}
        </div>
      </div>

      <div class="name-pool-gen-control-group">
        <span>${escapeHtml(t("board.namePool.gen.countLabel", "数量"))}</span>
        <div class="name-pool-gen-token-row">
          ${NAME_POOL_GEN_COUNT_OPTIONS.map((cnt) => `
            <button type="button" class="filter-token" data-name-pool-gen-count="${cnt}" aria-pressed="${String(Number(gen.count) === cnt)}">${localizedNumber(cnt)}</button>
          `).join("")}
        </div>
      </div>

      <div class="name-pool-gen-actions">
        <button type="button" class="filter-token name-pool-gen-run-btn" data-name-pool-gen-run${gen.cultureKey === "__filtered__" && filteredPools.length === 0 ? " disabled" : ""}>${escapeHtml(t("board.namePool.gen.generateBtn", "随机生成"))}</button>
        ${gen.results.length ? `
          <button type="button" class="filter-token" data-name-pool-gen-copy-all>${escapeHtml(t("board.namePool.gen.copyAll", "复制全部"))}</button>
          <button type="button" class="filter-token" data-name-pool-gen-clear>${escapeHtml(t("board.namePool.gen.clear", "清空"))}</button>
        ` : ""}
      </div>
    </div>

    ${gen.results.length
      ? `<div class="name-pool-gen-results">${gen.results.map((item, idx) => renderNamePoolGeneratorResultCardHtml(item, idx)).join("")}</div>`
      : `<p class="minor name-pool-gen-empty-hint">${escapeHtml(t("board.namePool.gen.emptyHint", "选择文化、性别与身份后点击「随机生成」，系统将按原版姓名池回退规则与命名顺序组合人名。"))}</p>`}
  </div>` : "";

  return `<section class="name-pool-generator-panel${open ? " is-open" : ""}" data-name-pool-generator>
    <div class="name-pool-generator-head">
      <div class="name-pool-generator-title-wrap">
        <strong>${escapeHtml(t("board.namePool.gen.title", "随机姓名生成器"))}</strong>
        <span class="minor">${escapeHtml(targetPoolLabel)} · ${escapeHtml(namePoolGeneratorGenderLabel(gen.gender))} · ${escapeHtml(namePoolGeneratorRankLabel(gen.rank))}</span>
      </div>
      <button type="button" class="filter-token" data-name-pool-gen-toggle aria-expanded="${String(open)}">${escapeHtml(open ? t("board.namePool.gen.collapse", "收起") : t("board.namePool.gen.expand", "展开随机抽名"))}</button>
    </div>
    ${bodyHtml}
  </section>`;
}

function renderNamePoolDetailGenerator(pool) {
  const gen = ensureNamePoolGeneratorState();
  const isEn = isEnglishNamePoolUi();
  const item = gen.detailResult && gen.detailResult.cultureKey === pool.key ? gen.detailResult : null;
  const firstLocked = Boolean(gen.detailLockedFirst && item?.first?.entry?.key === gen.detailLockedFirst.entry?.key);
  const lastLocked = Boolean(gen.detailLockedLast && item?.last?.entry?.key === gen.detailLockedLast.entry?.key);

  let resultHtml = "";
  if (item) {
    const primaryName = namePoolGeneratedDisplayPrimary(item);
    const nativeName = namePoolGeneratedDisplayNative(item);
    const secondaryEn = !isEn && item.fullEn && item.fullEn !== primaryName ? item.fullEn : "";
    const firstPoolLabel = item.first?.poolKey ? namePoolFieldLabel(item.first.poolKey) : "";
    const lastPoolLabel = item.last?.poolKey ? namePoolFieldLabel(item.last.poolKey) : "";
    const hasFallback = isNamePoolGeneratedRankFallback(item);

    resultHtml = `<div class="name-pool-detail-gen-result">
      <div class="name-pool-detail-gen-main">
        <strong class="name-pool-detail-gen-name">${escapeHtml(primaryName)}</strong>
        ${secondaryEn ? `<span class="minor"><em class="name-pool-field-tag">EN</em> ${escapeHtml(secondaryEn)}</span>` : ""}
        ${nativeName ? `<span class="minor"><em class="name-pool-field-tag">${escapeHtml(item.nativeLocale ? item.nativeLocale.toUpperCase() : "NAT")}</em> ${escapeHtml(nativeName)}</span>` : ""}
        ${hasFallback ? `<span class="pill warn" title="${escapeHtml(t("board.namePool.gen.fallbackTooltip", "该文化缺少对应高阶姓名池，已按引擎规则回退到通用池"))}">${escapeHtml(t("board.namePool.gen.fallbackTag", "池回退"))}</span>` : ""}
      </div>
      <div class="name-pool-detail-gen-meta">
        <span class="minor">${escapeHtml([firstPoolLabel, lastPoolLabel].filter(Boolean).join(" + "))}</span>
        <code>${escapeHtml([item.first?.entry?.key, item.last?.entry?.key].filter(Boolean).join(" / "))}</code>
      </div>
      <div class="name-pool-detail-gen-actions">
        <button type="button" class="filter-token" data-name-pool-detail-lock="first" aria-pressed="${String(firstLocked)}">${escapeHtml(firstLocked ? t("board.namePool.gen.lockedFirst", "已锁名") : t("board.namePool.gen.lockFirst", "锁定名"))}</button>
        <button type="button" class="filter-token" data-name-pool-detail-lock="last" aria-pressed="${String(lastLocked)}">${escapeHtml(lastLocked ? t("board.namePool.gen.lockedLast", "已锁姓") : t("board.namePool.gen.lockLast", "锁定姓"))}</button>
        <button type="button" class="filter-token" data-name-pool-gen-copy="detail-full">${escapeHtml(t("board.namePool.gen.copyFull", "复制全名"))}</button>
        <button type="button" class="filter-token" data-name-pool-gen-copy="detail-script">${escapeHtml(t("board.namePool.gen.copyScript", "复制脚本"))}</button>
      </div>
    </div>`;
  }

  return `<section class="name-pool-detail-generator" data-name-pool-detail-generator>
    <div class="name-pool-detail-gen-controls">
      <strong class="name-pool-detail-gen-title">${escapeHtml(t("board.namePool.gen.quickTitle", "随机生成人名"))}</strong>
      <div class="name-pool-gen-token-row">
        ${NAME_POOL_GEN_GENDER_OPTIONS.map((opt) => `
          <button type="button" class="filter-token" data-name-pool-detail-gen-gender="${opt.key}" aria-pressed="${String(gen.detailGender === opt.key)}">${escapeHtml(t(opt.labelKey, opt.fallback))}</button>
        `).join("")}
      </div>
      <div class="name-pool-gen-token-row">
        ${NAME_POOL_GEN_RANK_OPTIONS.map((opt) => `
          <button type="button" class="filter-token" data-name-pool-detail-gen-rank="${opt.key}" aria-pressed="${String(gen.detailRank === opt.key)}">${escapeHtml(t(opt.labelKey, opt.fallback))}</button>
        `).join("")}
      </div>
      <button type="button" class="filter-token name-pool-gen-run-btn" data-name-pool-detail-gen-run>${escapeHtml(t("board.namePool.gen.generateBtn", "随机生成"))}</button>
    </div>
    ${resultHtml}
  </section>`;
}

function handleNamePoolGeneratorClick(event) {
  const gen = ensureNamePoolGeneratorState();

  const toggleBtn = event.target.closest("[data-name-pool-gen-toggle]");
  if (toggleBtn) {
    gen.open = !gen.open;
    renderCharacterResultsAndDetailOnly();
    return true;
  }

  const genderBtn = event.target.closest("[data-name-pool-gen-gender]");
  if (genderBtn) {
    gen.gender = genderBtn.dataset.namePoolGenGender || "random";
    renderCharacterResultsAndDetailOnly();
    return true;
  }

  const rankBtn = event.target.closest("[data-name-pool-gen-rank]");
  if (rankBtn) {
    gen.rank = rankBtn.dataset.namePoolGenRank || "random";
    renderCharacterResultsAndDetailOnly();
    return true;
  }

  const countBtn = event.target.closest("[data-name-pool-gen-count]");
  if (countBtn) {
    gen.count = Number(countBtn.dataset.namePoolGenCount) || 5;
    renderCharacterResultsAndDetailOnly();
    return true;
  }

  const runBtn = event.target.closest("[data-name-pool-gen-run]");
  if (runBtn) {
    let candidatePools = namePools;
    if (gen.cultureKey === "__filtered__") {
      candidatePools = namePoolLastFilteredPools;
    } else if (gen.cultureKey !== "__all__") {
      const target = byNamePool.get(gen.cultureKey);
      candidatePools = target ? [target] : [];
    }
    gen.results = generateBatchNames(candidatePools, {
      gender: gen.gender,
      rank: gen.rank,
      count: gen.count,
    });
    renderCharacterResultsAndDetailOnly();
    return true;
  }

  const clearBtn = event.target.closest("[data-name-pool-gen-clear]");
  if (clearBtn) {
    gen.results = [];
    renderCharacterResultsAndDetailOnly();
    return true;
  }

  const copyAllBtn = event.target.closest("[data-name-pool-gen-copy-all]");
  if (copyAllBtn) {
    const lines = gen.results.map((item) => namePoolGeneratedDisplayPrimary(item)).filter(Boolean);
    copyTextWithFeedback(lines.join("\n"), copyAllBtn);
    return true;
  }

  const detailGenderBtn = event.target.closest("[data-name-pool-detail-gen-gender]");
  if (detailGenderBtn) {
    gen.detailGender = detailGenderBtn.dataset.namePoolDetailGenGender || "random";
    renderCharacterResultsAndDetailOnly();
    return true;
  }

  const detailRankBtn = event.target.closest("[data-name-pool-detail-gen-rank]");
  if (detailRankBtn) {
    gen.detailRank = detailRankBtn.dataset.namePoolDetailGenRank || "random";
    renderCharacterResultsAndDetailOnly();
    return true;
  }

  const detailRunBtn = event.target.closest("[data-name-pool-detail-gen-run]");
  if (detailRunBtn) {
    const pool = byNamePool.get(state.selectedNamePool);
    if (pool) {
      gen.detailResult = generateSingleNameFromPool(pool, {
        gender: gen.detailGender,
        rank: gen.detailRank,
        lockedFirst: gen.detailLockedFirst,
        lockedLast: gen.detailLockedLast,
      });
      renderCharacterResultsAndDetailOnly();
    }
    return true;
  }

  const lockBtn = event.target.closest("[data-name-pool-detail-lock]");
  if (lockBtn) {
    const part = lockBtn.dataset.namePoolDetailLock;
    const item = gen.detailResult;
    if (part === "first") {
      gen.detailLockedFirst = gen.detailLockedFirst ? null : (item?.first || null);
    } else if (part === "last") {
      gen.detailLockedLast = gen.detailLockedLast ? null : (item?.last || null);
    }
    renderCharacterResultsAndDetailOnly();
    return true;
  }

  const copyBtn = event.target.closest("[data-name-pool-gen-copy]");
  if (copyBtn) {
    const mode = copyBtn.dataset.namePoolGenCopy;
    if (mode === "detail-full" || mode === "detail-script") {
      const item = gen.detailResult;
      const text = mode === "detail-script"
        ? formatCharacterScriptSnippet(item)
        : namePoolGeneratedDisplayPrimary(item);
      copyTextWithFeedback(text, copyBtn);
      return true;
    }
    const idx = Number(copyBtn.dataset.genIdx);
    const item = gen.results?.[idx];
    if (item) {
      const text = mode === "script"
        ? formatCharacterScriptSnippet(item)
        : namePoolGeneratedDisplayPrimary(item);
      copyTextWithFeedback(text, copyBtn);
    }
    return true;
  }

  return false;
}
