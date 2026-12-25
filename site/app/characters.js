const CHARACTER_FALLBACK_PAGE_SIZE = 24;

const CHARACTER_APPEARANCE_OPTIONS = [
  ["starting", "board.character.appearance.starting", "开局在场"],
  ["template", "board.character.appearance.template", "历史模板"],
  ["event_inline", "board.character.appearance.eventInline", "事件或日志生成"],
];

const CHARACTER_ROLE_OPTIONS = [
  ["ruler", "enum.characterRole.ruler", "统治者"],
  ["heir", "enum.characterRole.heir", "继任者"],
  ["politician", "enum.characterRole.politician", "政治家"],
  ["agitator", "enum.characterRole.agitator", "鼓动者"],
  ["general", "enum.characterRole.general", "陆军将领"],
  ["admiral", "enum.characterRole.admiral", "海军将领"],
  ["executive", "enum.characterRole.executive", "执行官"],
  ["magnate", "enum.characterRole.magnate", "权贵"],
  ["notable", "enum.characterRole.notable", "重要角色"],
];

const CHARACTER_ERA_OPTIONS = [
  ["", "board.character.era.all", "全部时期"],
  ["1836", "board.character.era.starting", "1836 开局"],
  ["1836-1860", "board.character.era.early", "1836–1860"],
  ["1861-1890", "board.character.era.mid", "1861–1890"],
  ["1891-1936", "board.character.era.late", "1891–1936"],
];

const CHARACTER_TRAIT_TYPE_OPTIONS = [
  ["personality", "enum.characterTraitType.personality", "性格"],
  ["skill", "enum.characterTraitType.skill", "技能"],
  ["condition", "enum.characterTraitType.condition", "状况"],
];

const CHARACTER_TRAIT_MODIFIER_SCOPES = [
  ["character", "board.characterTrait.scope.character", "作为角色", ["assets/concept-icons/character.png"]],
  ["command", "board.characterTrait.scope.command", "作为指挥官", ["assets/character-roles/general.webp", "assets/character-roles/admiral.webp"]],
  ["country", "board.characterTrait.scope.country", "作为统治者", ["assets/character-roles/ruler.webp"]],
  ["interest_group", "board.characterTrait.scope.interestGroup", "作为利益集团领袖", ["assets/character-roles/politician.webp"]],
  ["agitator", "board.characterTrait.scope.agitator", "作为鼓动者", ["assets/character-roles/agitator.webp"]],
  ["executive", "board.characterTrait.scope.executive", "作为执行官", ["assets/character-roles/executive.webp"]],
];

let characterBoardEventsBound = false;
let characterCachedFiltersSignature = "";
let characterLastFilterTab = "";
let characterCurrentPageSize = CHARACTER_FALLBACK_PAGE_SIZE;
let characterResizeObserverBound = false;
let characterResizeTimer = 0;
let characterAutoLoadRequested = false;
let namePoolAutoLoadRequested = false;
let characterPendingMeasureRaf = 0;

function isCharacterDataLoading() {
  if (characterRecords.length > 0 || characterTraits.length > 0) return false;
  if (!dataIndex?.chunks?.character) return false;
  return !loadedDataChunks.has("character") || Boolean(dataChunkLoadPromise);
}

function isNamePoolDataLoading() {
  if (namePools.length > 0) return false;
  if (!dataIndex?.chunks?.["name-pool"]) return false;
  return !loadedDataChunks.has("name-pool") || Boolean(dataChunkLoadPromise);
}

function characterBoardAvailable() {
  return Boolean(dataIndex?.chunks?.character || characterRecords.length || historicalCharacters.length);
}

function characterDisplayName(character) {
  if (!character) return "";
  const localized = typeof entityText === "function" ? entityText(character) : "";
  if (localized && localized !== character.key && localized !== character.loc?.name) return localized;
  if (character.legacy_display_name) {
    return localeRuntime.current === "en"
      ? (character.legacy_display_name.en || character.legacy_display_name.zh || character.key)
      : (character.legacy_display_name.zh || character.legacy_display_name.en || character.key);
  }
  return character.key;
}

function characterTraitName(traitOrKey) {
  const key = typeof traitOrKey === "string" ? traitOrKey : traitOrKey?.key || "";
  if (!key) return "";
  const trait = typeof traitOrKey === "string" ? characterTraitByKey.get(key) : traitOrKey;
  if (trait) {
    const label = entityText(trait);
    if (label && label !== trait.loc?.name) return label;
  }
  const msgId = `character_trait:${key}.name`;
  const msg = translateMessage(msgId, "");
  return msg && msg !== msgId ? msg : key.replaceAll("_", " ");
}

function characterTraitDesc(trait) {
  if (!trait) return "";
  const desc = entityText(trait, "desc", "");
  if (desc && desc !== trait.loc?.desc) return desc;
  const msgId = `character_trait:${trait.key}.desc`;
  const msg = translateMessage(msgId, "");
  return msg && msg !== msgId ? msg : "";
}

function characterRoleLabel(roleKey) {
  const hit = CHARACTER_ROLE_OPTIONS.find(([key]) => key === roleKey);
  if (hit) return t(hit[1], hit[2]);
  if (roleKey === "favorite") return t("enum.characterRole.favorite", "宠臣");
  return String(roleKey || "").replaceAll("_", " ");
}

function characterAppearanceLabel(appearanceKey) {
  const hit = CHARACTER_APPEARANCE_OPTIONS.find(([key]) => key === appearanceKey);
  if (hit) return t(hit[1], hit[2]);
  if (appearanceKey === "event") return t("board.character.appearance.event", "事件触发");
  return String(appearanceKey || "");
}

function characterRoleIconPath(roleKey) {
  const valid = new Set(["ruler", "heir", "politician", "agitator", "general", "admiral", "executive", "magnate", "notable", "favorite"]);
  const normalized = valid.has(roleKey) ? roleKey : "politician";
  return `assets/character-roles/${normalized}.webp`;
}

function characterPortraitRecord(character) {
  if (!character?.dna_key || !character?.has_valid_dna) return null;
  return characterPortraits?.[character.dna_key] || null;
}

function normalizeCharacterDnaSourcePath(rawPath) {
  const normalized = String(rawPath || "").replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!normalized) return "";
  const stripped = normalized.replace(/^(?:common\/dna_data\/)+/i, "");
  return `common/dna_data/${stripped}`;
}

function characterHasPortrait(character) {
  return Boolean(characterPortraitRecord(character));
}

function handleCharacterAvatarError(img) {
  if (!img) return;
  img.onerror = null;
  const fallbackSrc = "assets/character-roles/default-portrait.webp";
  if (!img.getAttribute("src")?.endsWith("default-portrait.webp")) {
    img.src = fallbackSrc;
  }
  img.className = "character-avatar-default-icon";
  const badge = img.closest(".character-avatar-badge");
  if (badge) {
    badge.classList.remove("is-portrait");
    badge.classList.add("is-fallback");
  }
}

function handleCharacterPortraitError(img) {
  if (!img) return;
  img.onerror = null;
  const fallbackSrc = "assets/character-roles/default-portrait.webp";
  if (!img.getAttribute("src")?.endsWith("default-portrait.webp")) {
    img.src = fallbackSrc;
  }
  img.classList.add("is-loaded");
  const frame = img.closest(".character-gallery-frame, .character-detail-portrait-frame");
  if (frame) {
    frame.classList.remove("is-portrait-loading");
    frame.classList.add("is-portrait-fallback");
  }
}

function handleCharacterChipIconError(img) {
  if (!img) return;
  img.onerror = null;
  const chip = img.closest(".character-dense-icon-chip, .character-corner-icon");
  if (chip) {
    chip.hidden = true;
    const group = chip.closest(".character-dense-icon-group, .character-dense-corner-icons");
    if (group && ![...group.children].some((el) => !el.hidden)) {
      group.hidden = true;
    }
    return;
  }
  img.remove();
}

if (typeof window !== "undefined") {
  window.handleCharacterAvatarError = handleCharacterAvatarError;
  window.handleCharacterPortraitError = handleCharacterPortraitError;
  window.handleCharacterChipIconError = handleCharacterChipIconError;
}

function hydrateCharacterPortraitImages(container) {
  if (!container) return;
  for (const img of container.querySelectorAll("img.character-portrait-img")) {
    const frame = img.closest(".character-gallery-frame, .character-detail-portrait-frame");
    const reveal = () => {
      img.classList.add("is-loaded");
      frame?.classList.remove("is-portrait-loading");
    };
    const revealAfterDecode = () => {
      if (typeof img.decode === "function") {
        img.decode().then(reveal, reveal);
      } else {
        reveal();
      }
    };
    if (img.complete && img.naturalWidth > 0) {
      reveal();
    } else if (img.complete && img.naturalWidth === 0) {
      handleCharacterPortraitError(img);
    } else {
      img.addEventListener("load", revealAfterDecode, { once: true });
      img.addEventListener("error", () => {
        handleCharacterPortraitError(img);
      }, { once: true });
    }
  }
}

function characterCultureObj(character) {
  const key = String(character?.culture_key || "").replace(/^cu:/, "");
  if (!key || key === "primary_culture") return null;
  return byCulture.get(key) || null;
}

function characterReligionObj(character) {
  const key = String(character?.religion_key || "").replace(/^rel(?:igion)?:/, "");
  if (!key) return null;
  return religionByKey.get(key) || null;
}

function characterReligionIconPath(religion) {
  if (!religion) return "";
  const iconFile = String(religion.icon_source || "").split(/[\\/]/).pop().replace(/\.dds$/i, ".webp")
    || (typeof RELIGION_ICON_FILE_OVERRIDES !== "undefined" && RELIGION_ICON_FILE_OVERRIDES[religion.key])
    || `${religion.key}.webp`;
  return iconFile ? `assets/event-icons/religion_icons/${encodeURIComponent(iconFile)}` : "";
}

function characterPrimaryCountry(character) {
  const tags = character?.starting_country_tags?.length ? character.starting_country_tags : (character?.country_tags || []);
  for (const tag of tags) {
    const c = byTag.get(tag);
    if (c) return c;
  }
  return null;
}

function characterDlcOption(dlcKey) {
  const list = typeof characterDlcOptions !== "undefined" ? characterDlcOptions : companyDlcOptions;
  return list.find((item) => item.key === dlcKey) || null;
}

function characterDateYear(dateText) {
  const m = String(dateText || "").match(/^(\d{4})\b/);
  return m ? Number(m[1]) : NaN;
}

function parseCharacterFilterYear(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return NaN;
  const num = Number(text);
  return Number.isFinite(num) ? Math.trunc(num) : NaN;
}

function characterMatchesYearRange(character, startRaw, endRaw) {
  const startVal = parseCharacterFilterYear(startRaw);
  const endVal = parseCharacterFilterYear(endRaw);
  const hasStart = Number.isFinite(startVal);
  const hasEnd = Number.isFinite(endVal);
  if (!hasStart && !hasEnd) return true;
  let low = hasStart ? startVal : -Infinity;
  let high = hasEnd ? endVal : Infinity;
  if (hasStart && hasEnd && low > high) {
    [low, high] = [high, low];
  }
  const eY = characterDateYear(character.earliest_usage_date);
  const lY = characterDateYear(character.latest_usage_date);
  if (Number.isFinite(eY) || Number.isFinite(lY)) {
    const start = Number.isFinite(eY) ? eY : lY;
    const end = Number.isFinite(lY) ? lY : eY;
    return end >= low && start <= high;
  }
  if (character.primary_appearance === "starting" || (character.appearances || []).includes("starting")) {
    return 1836 >= low && 1836 <= high;
  }
  const bY = characterDateYear(character.birth_date);
  if (Number.isFinite(bY)) {
    return (bY + 75) >= low && (bY + 18) <= high;
  }
  return false;
}

function characterMatchesEra(character, eraKey) {
  if (!eraKey) return true;
  if (eraKey === "1836") {
    return character.primary_appearance === "starting" || (character.appearances || []).includes("starting");
  }
  const [minStr, maxStr] = eraKey.split("-");
  const minY = Number(minStr);
  const maxY = Number(maxStr);
  const eY = characterDateYear(character.earliest_usage_date);
  const lY = characterDateYear(character.latest_usage_date);
  if (Number.isFinite(eY) || Number.isFinite(lY)) {
    const start = Number.isFinite(eY) ? eY : lY;
    const end = Number.isFinite(lY) ? lY : eY;
    return end >= minY && start <= maxY;
  }
  const bY = characterDateYear(character.birth_date);
  if (Number.isFinite(bY)) {
    return (bY + 75) >= minY && (bY + 18) <= maxY;
  }
  return false;
}

function characterSearchBlob(character) {
  const culture = characterCultureObj(character);
  const religion = characterReligionObj(character);
  const countryNames = (character.country_tags || []).flatMap((tag) => {
    const c = byTag.get(tag);
    return c ? [tag, entityText(c)] : [tag];
  });
  const traitLabels = (character.traits || []).flatMap((k) => [k, characterTraitName(k)]);
  const companyNames = (character.company_keys || []).flatMap((k) => {
    const comp = byCompany.get(k);
    return comp ? [k, entityText(comp)] : [k];
  });
  return [
    character.key,
    characterDisplayName(character),
    ...(character.roles || []).map((r) => `${r} ${characterRoleLabel(r)}`),
    ...countryNames,
    culture ? `${culture.key} ${entityText(culture)}` : "",
    religion ? `${religion.key} ${entityText(religion)}` : "",
    character.interest_group_key,
    character.ideology_key,
    character.dna_key,
    character.birth_date,
    character.earliest_usage_date,
    character.latest_usage_date,
    ...traitLabels,
    ...companyNames,
    ...(character.references?.events || []),
    ...(character.references?.journals || []),
    ...(character.references?.decisions || []),
  ].filter(Boolean).join(" ").toLocaleLowerCase();
}

function matchesCharacterFilters(character) {
  if (state.characterViewMode === "gallery" && !characterHasPortrait(character)) return false;
  if (state.characterOnlyPortrait && !characterHasPortrait(character)) return false;
  if (state.characterOnlyValidDna && !character.has_valid_dna) return false;
  if (state.characterAppearances.size > 0) {
    const apps = new Set([character.primary_appearance, ...(character.appearances || [])]);
    const hit = [...state.characterAppearances].some((a) => {
      if (a === "event_inline") return apps.has("event_inline") || apps.has("event");
      return apps.has(a);
    });
    if (!hit) return false;
  }
  if (state.characterRoles.size > 0) {
    const roles = new Set(character.roles || []);
    if (![...state.characterRoles].some((r) => roles.has(r))) return false;
  }
  if (state.characterCountries.size > 0) {
    const tags = new Set(character.country_tags || []);
    if (![...state.characterCountries].some((tag) => tags.has(tag))) return false;
  }
  if (state.characterRegions.size > 0) {
    const regs = new Set(character.strategic_region_keys || []);
    if (![...state.characterRegions].some((r) => regs.has(r))) return false;
  }
  if (state.characterCultures.size > 0) {
    if (!state.characterCultures.has(character.culture_key || "")) return false;
  }
  if (state.characterReligions.size > 0) {
    if (!state.characterReligions.has(character.religion_key || "")) return false;
  }
  if (state.characterInterestGroups.size > 0) {
    if (!state.characterInterestGroups.has(character.interest_group_key || "")) return false;
  }
  if (state.characterIdeologies.size > 0) {
    if (!state.characterIdeologies.has(character.ideology_key || "")) return false;
  }
  if (state.characterDlcs.size > 0) {
    const dlcs = character.dlc_keys?.length ? character.dlc_keys : ["base"];
    if (!dlcs.some((d) => state.characterDlcs.has(d))) return false;
  }
  if ((state.characterYearStart || state.characterYearEnd) && !characterMatchesYearRange(character, state.characterYearStart, state.characterYearEnd)) return false;
  if (state.characterChangeKinds.size > 0) {
    if (!state.characterChangeKinds.has(character.vc_change_kind || "")) return false;
  }
  const needle = (state.characterSearch || "").trim().toLocaleLowerCase();
  if (needle && !characterSearchBlob(character).includes(needle)) return false;
  return true;
}

function matchesCharacterTraitFilters(trait) {
  if (state.characterTraitTypes.size > 0 && !state.characterTraitTypes.has(trait.type || "personality")) {
    return false;
  }
  if (state.characterTraitModifierScopes.size > 0) {
    const mods = trait.modifiers || {};
    const hasScope = [...state.characterTraitModifierScopes].some((scope) => (mods[scope] || []).length > 0);
    if (!hasScope) return false;
  }
  if (state.characterTraitChangeKinds.size > 0) {
    if (!state.characterTraitChangeKinds.has(trait.vc_change_kind || "")) return false;
  }
  const needle = (state.characterTraitSearch || "").trim().toLocaleLowerCase();
  if (needle) {
    const modTexts = Object.values(trait.modifiers || {}).flat().flatMap((m) => [m.key, modifierNameLabel(m)]);
    const haystack = [trait.key, characterTraitName(trait), characterTraitDesc(trait), trait.type, ...modTexts].join(" ").toLocaleLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

function resetCharacterFilters() {
  state.characterPage = 1;
  if (state.characterTab === "traits") {
    state.characterTraitSearch = "";
    state.characterTraitTypes.clear();
    state.characterTraitModifierScopes.clear();
    state.characterTraitChangeKinds.clear();
    if (!state.selectedCharacterTrait) {
      replaceHash("/character/traits");
    }
  } else {
    state.characterSearch = "";
    state.characterAppearances.clear();
    state.characterRoles.clear();
    state.characterCountries.clear();
    state.characterRegions.clear();
    state.characterCultures.clear();
    state.characterReligions.clear();
    state.characterInterestGroups.clear();
    state.characterIdeologies.clear();
    state.characterDlcs.clear();
    state.characterEra = "";
    state.characterYearStart = "";
    state.characterYearEnd = "";
    state.characterOnlyValidDna = false;
    state.characterOnlyPortrait = false;
    state.characterChangeKinds.clear();
    state.selectedCharacter = "";
    replaceHash(characterListHash());
  }
  characterCachedFiltersSignature = "";
  render();
}

function characterListHash(mode = state.characterViewMode) {
  return mode === "gallery" ? "/character?view=gallery" : "/character";
}

function bindCharacterResizeObserver() {
  if (characterResizeObserverBound) return;
  const resultsEl = els.countryList?.closest(".results");
  if (!resultsEl) return;
  characterResizeObserverBound = true;

  const scheduleReflow = () => {
    if (characterResizeTimer) clearTimeout(characterResizeTimer);
    characterResizeTimer = setTimeout(() => {
      characterResizeTimer = 0;
      const isDetailOpen = typeof isDetailPageRoute === "function" && isDetailPageRoute();
      if (state.view !== "character" || state.characterTab !== "characters" || isDetailOpen || isCharacterDataLoading()) return;
      const layout = computeCharacterPageSize(state.characterViewMode);
      const nextSize = layout.pageSize;
      const missingRenderedCards = Boolean(
        characterRecords.length > 0
        && els.countryList
        && !els.countryList.querySelector(".character-dense-card, .character-gallery-card")
        && characterRecords.some(matchesCharacterFilters),
      );
      if ((nextSize && nextSize !== characterCurrentPageSize) || missingRenderedCards) {
        const firstIndex = Math.max(0, (Number(state.characterPage || 1) - 1) * characterCurrentPageSize);
        state.characterPage = nextSize ? (Math.floor(firstIndex / nextSize) + 1) : 1;
        renderCharacterResultsAndDetailOnly();
      }
    }, 100);
  };

  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(scheduleReflow);
    observer.observe(resultsEl);
  }
  window.addEventListener("resize", scheduleReflow);
}

function bindCharacterBoardEvents() {
  bindCharacterResizeObserver();
  if (characterBoardEventsBound) return;
  characterBoardEventsBound = true;

  els.characterFilters?.addEventListener("click", (event) => {
    const toggleFiltersBtn = event.target.closest("[data-char-toggle-filters]");
    if (toggleFiltersBtn) {
      state.characterFiltersCollapsed = !state.characterFiltersCollapsed;
      render();
      return;
    }
    const resetBtn = event.target.closest("[data-char-reset]");
    if (resetBtn) {
      resetCharacterFilters();
      return;
    }
    const appBtn = event.target.closest("[data-char-appearance]");
    if (appBtn) {
      toggleFilterSet(state.characterAppearances, appBtn.dataset.charAppearance);
      state.characterPage = 1;
      render();
      return;
    }
    const roleBtn = event.target.closest("[data-char-role]");
    if (roleBtn) {
      toggleFilterSet(state.characterRoles, roleBtn.dataset.charRole);
      state.characterPage = 1;
      render();
      return;
    }
    const countryBtn = event.target.closest("[data-char-country]");
    if (countryBtn) {
      toggleFilterSet(state.characterCountries, countryBtn.dataset.charCountry);
      state.characterPage = 1;
      render();
      return;
    }
    const regionBtn = event.target.closest("[data-char-region]");
    if (regionBtn) {
      toggleFilterSet(state.characterRegions, regionBtn.dataset.charRegion);
      state.characterPage = 1;
      render();
      return;
    }
    const igBtn = event.target.closest("[data-char-ig]");
    if (igBtn) {
      toggleFilterSet(state.characterInterestGroups, igBtn.dataset.charIg);
      state.characterPage = 1;
      render();
      return;
    }
    const ideoBtn = event.target.closest("[data-char-ideology]");
    if (ideoBtn) {
      toggleFilterSet(state.characterIdeologies, ideoBtn.dataset.charIdeology);
      state.characterPage = 1;
      render();
      return;
    }
    const cultureBtn = event.target.closest("[data-char-culture]");
    if (cultureBtn) {
      toggleFilterSet(state.characterCultures, cultureBtn.dataset.charCulture);
      state.characterPage = 1;
      render();
      return;
    }
    const religionBtn = event.target.closest("[data-char-religion]");
    if (religionBtn) {
      toggleFilterSet(state.characterReligions, religionBtn.dataset.charReligion);
      state.characterPage = 1;
      render();
      return;
    }
    const dlcBtn = event.target.closest("[data-char-dlc]");
    if (dlcBtn) {
      toggleFilterSet(state.characterDlcs, dlcBtn.dataset.charDlc);
      state.characterPage = 1;
      render();
      return;
    }
    const eraBtn = event.target.closest("[data-char-era]");
    if (eraBtn) {
      const nextEra = eraBtn.dataset.charEra || "";
      state.characterEra = state.characterEra === nextEra ? "" : nextEra;
      state.characterPage = 1;
      render();
      return;
    }
    const vcBtn = event.target.closest("[data-char-vc-change]");
    if (vcBtn) {
      const targetSet = state.characterTab === "traits" ? state.characterTraitChangeKinds : state.characterChangeKinds;
      toggleFilterSet(targetSet, vcBtn.dataset.charVcChange);
      state.characterPage = 1;
      render();
      return;
    }
    const traitTypeBtn = event.target.closest("[data-char-trait-type]");
    if (traitTypeBtn) {
      toggleFilterSet(state.characterTraitTypes, traitTypeBtn.dataset.charTraitType);
      render();
      return;
    }
    const traitScopeBtn = event.target.closest("[data-char-trait-scope]");
    if (traitScopeBtn) {
      toggleFilterSet(state.characterTraitModifierScopes, traitScopeBtn.dataset.charTraitScope);
      render();
      return;
    }
  });

  els.characterFilters?.addEventListener("change", (event) => {
    const dnaCheck = event.target.closest("[data-char-only-dna]");
    if (dnaCheck) {
      state.characterOnlyValidDna = Boolean(dnaCheck.checked);
      state.characterPage = 1;
      render();
      return;
    }
    const portraitCheck = event.target.closest("[data-char-only-portrait]");
    if (portraitCheck) {
      state.characterOnlyPortrait = Boolean(portraitCheck.checked);
      state.characterPage = 1;
      render();
    }
  });

  bindSearchInput(els.characterFilters, (event) => {
    if (state.characterTab === "name-pools" && typeof handleNamePoolFilterInput === "function") {
      if (handleNamePoolFilterInput(event)) return;
    }
    const searchInput = event.target.closest("#characterBoardSearchInput");
    if (searchInput) {
      if (state.characterTab === "traits") {
        if (state.characterTraitSearch === searchInput.value) return;
        state.characterTraitSearch = searchInput.value;
      }
      else {
        if (state.characterSearch === searchInput.value) return;
        state.characterSearch = searchInput.value;
        state.characterPage = 1;
      }
      renderCharacterResultsAndDetailOnly();
      return;
    }
  }, "#characterBoardSearchInput, #namePoolSearchInput");

  els.characterFilters?.addEventListener("input", (event) => {
    const yearStartInput = event.target.closest("[data-char-year-start]");
    if (yearStartInput) {
      state.characterYearStart = yearStartInput.value.trim();
      state.characterPage = 1;
      renderCharacterResultsAndDetailOnly();
      return;
    }
    const yearEndInput = event.target.closest("[data-char-year-end]");
    if (yearEndInput) {
      state.characterYearEnd = yearEndInput.value.trim();
      state.characterPage = 1;
      renderCharacterResultsAndDetailOnly();
    }
  });

  const activateCharacterTab = (rawTab) => {
    const nextTab = rawTab === "traits"
      ? "traits"
      : rawTab === "name-pools"
        ? "name-pools"
        : "characters";
    const hasOpenDetail = Boolean(state.selectedCharacter || state.selectedCharacterTrait || state.selectedNamePool);
    if (state.characterTab !== nextTab || hasOpenDetail) {
      state.characterTab = nextTab;
      state.selectedCharacter = "";
      state.selectedCharacterTrait = "";
      state.selectedNamePool = "";
      if (nextTab === "traits") replaceHash("/character/traits");
      else if (nextTab === "name-pools") replaceHash("/character/name-pools");
      else replaceHash(characterListHash());
      renderSortOptions();
      render();
    }
  };

  els.characterSubbar?.addEventListener("click", (event) => {
    const tabBtn = event.target.closest("[data-character-tab]");
    if (tabBtn) activateCharacterTab(tabBtn.dataset.characterTab);
  });

  els.characterViewModeSwitch?.addEventListener("click", (event) => {
    const modeBtn = event.target.closest("[data-character-view-mode]");
    if (!modeBtn) return;
    const nextMode = modeBtn.dataset.characterViewMode === "gallery" ? "gallery" : "list";
    state.characterViewMode = nextMode;
    state.characterPage = 1;
    replaceHash(characterListHash(nextMode));
    render();
  });

  bindSearchInput(els.namePoolResultSearch, (event) => {
    if (state.characterTab === "name-pools" && typeof handleNamePoolFilterInput === "function") {
      handleNamePoolFilterInput(event);
    }
  }, "#namePoolSearchInput");

  els.namePoolResultSearch?.addEventListener("click", (event) => {
    const clearBtn = event.target.closest("[data-name-pool-clear-search]");
    if (!clearBtn || state.characterTab !== "name-pools") return;
    state.namePoolSearch = "";
    if (els.namePoolSearchInput) els.namePoolSearchInput.value = "";
    if (els.namePoolClearSearch) els.namePoolClearSearch.hidden = true;
    if (typeof renderNamePoolSubboard === "function") renderNamePoolSubboard();
    els.namePoolSearchInput?.focus();
  });

  els.countryList?.addEventListener("click", (event) => {
    const tabBtn = event.target.closest("[data-character-tab]");
    if (tabBtn) {
      activateCharacterTab(tabBtn.dataset.characterTab);
      return;
    }

    if (state.characterTab === "name-pools" && typeof handleNamePoolListClick === "function") {
      if (handleNamePoolListClick(event)) return;
    }

    const pageBtn = event.target.closest("[data-character-page]");
    if (pageBtn && !pageBtn.disabled) {
      const filteredCount = characterRecords.filter(matchesCharacterFilters).length;
      const pageSize = Math.max(1, characterCurrentPageSize || CHARACTER_FALLBACK_PAGE_SIZE);
      const totalPages = Math.max(1, Math.ceil(filteredCount / pageSize));
      const requested = pageBtn.dataset.characterPage === "previous"
        ? state.characterPage - 1
        : pageBtn.dataset.characterPage === "next"
          ? state.characterPage + 1
          : Number(pageBtn.dataset.characterPage);
      state.characterPage = Math.max(1, Math.min(totalPages, requested));
      renderCharacterResultsAndDetailOnly();
      return;
    }

    const charCard = event.target.closest("[data-character-key]");
    if (charCard) {
      if (charCard.classList.contains("character-card") && event.target.closest("a, button")) return;
      const key = charCard.dataset.characterKey;
      state.characterTab = "characters";
      state.selectedCharacter = key;
      pushHash(`/character/${encodeURIComponent(key)}`);
      render();
      return;
    }

    const traitCard = event.target.closest("[data-character-trait-key]");
    if (traitCard) {
      const key = traitCard.dataset.characterTraitKey;
      state.characterTab = "traits";
      state.selectedCharacterTrait = key;
      pushHash(`/character/traits/${encodeURIComponent(key)}`);
      render();
    }
  });

  els.countryList?.addEventListener("change", (event) => {
    if (state.characterTab === "name-pools" && typeof handleNamePoolListChange === "function") {
      handleNamePoolListChange(event);
    }
  });

  els.countryList?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const namePoolCard = event.target.closest("[data-name-pool-key]");
    if (namePoolCard && !event.target.closest("a, button")) {
      event.preventDefault();
      handleNamePoolListClick?.({ target: namePoolCard });
      return;
    }
    const charCard = event.target.closest(".character-card[data-character-key]");
    if (!charCard || event.target.closest("a, button")) return;
    event.preventDefault();
    const key = charCard.dataset.characterKey;
    state.characterTab = "characters";
    state.selectedCharacter = key;
    pushHash(`/character/${encodeURIComponent(key)}`);
    render();
  });

  els.detail?.addEventListener("click", (event) => {
    const backBtn = event.target.closest("[data-character-detail-back]");
    if (backBtn) {
      if (backBtn.dataset.characterDetailBack === "traits") {
        state.characterTab = "traits";
        state.selectedCharacterTrait = "";
        replaceHash("/character/traits");
      } else if (backBtn.dataset.characterDetailBack === "name-pools") {
        state.characterTab = "name-pools";
        state.selectedNamePool = "";
        replaceHash("/character/name-pools");
      } else {
        state.characterTab = "characters";
        state.selectedCharacter = "";
        replaceHash(characterListHash());
      }
      render();
      return;
    }
    if (state.characterTab === "name-pools" && typeof handleNamePoolDetailClick === "function") {
      if (handleNamePoolDetailClick(event)) return;
    }
    const filterTraitBtn = event.target.closest("[data-filter-by-trait]");
    if (filterTraitBtn) {
      event.preventDefault();
      event.stopPropagation();
      const traitKey = filterTraitBtn.dataset.filterByTrait;
      state.characterTab = "characters";
      state.selectedCharacter = "";
      state.selectedCharacterTrait = "";
      state.characterSearch = traitKey;
      state.characterPage = 1;
      replaceHash("/character");
      renderSortOptions();
      render();
    }
  });

  bindSearchInput(els.detail, (event) => {
    if (state.characterTab === "name-pools" && typeof handleNamePoolDetailInput === "function") {
      handleNamePoolDetailInput(event);
    }
  }, "#namePoolDetailSearchInput");

  els.detail?.addEventListener("change", (event) => {
    if (state.characterTab === "name-pools" && typeof handleNamePoolDetailChange === "function") {
      handleNamePoolDetailChange(event);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target;
    if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']")) return;
    if (document.querySelector("dialog[open]") || state.globalSearchDialogOpen) return;
    if (state.view !== "character" || state.characterTab !== "traits" || !state.selectedCharacterTrait || window.innerWidth <= 1100) return;
    const items = [...document.querySelectorAll(".character-trait-compact-list [data-character-trait-key]")];
    if (!items.length) return;
    event.preventDefault();
    const curIdx = items.findIndex((el) => el.dataset.characterTraitKey === state.selectedCharacterTrait);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const nextIdx = curIdx < 0
      ? (step > 0 ? 0 : items.length - 1)
      : Math.max(0, Math.min(items.length - 1, curIdx + step));
    const nextKey = items[nextIdx]?.dataset.characterTraitKey;
    if (!nextKey || nextKey === state.selectedCharacterTrait) return;
    state.selectedCharacterTrait = nextKey;
    replaceHash(`/character/traits/${encodeURIComponent(nextKey)}`);
    render();
  });
}

function toggleFilterSet(set, value) {
  if (!set || value === undefined) return;
  if (set.has(value)) set.delete(value);
  else set.add(value);
}

function characterFiltersMarkup() {
  const isTraits = state.characterTab === "traits";
  const hasVcChanges = characterRecords.some((c) => Boolean(c.vc_change_kind)) || characterTraits.some((tr) => Boolean(tr.vc_change_kind));
  const searchVal = isTraits ? state.characterTraitSearch : state.characterSearch;
  const collapsed = Boolean(state.characterFiltersCollapsed);

  const headHtml = `
    <div class="panel-head character-filter-head">
      <div class="panel-head-title-group">
        <strong>${escapeHtml(isTraits ? t("board.characterTrait.filterTitle", "特质筛选") : t("board.character.filterTitle", "人物筛选"))}</strong>
        <button class="company-filter-collapse-button" type="button" data-char-toggle-filters aria-expanded="${String(!collapsed)}">${escapeHtml(collapsed ? t("board.character.expandFilters", "展开筛选") : t("board.character.collapseFilters", "收起筛选"))}</button>
      </div>
      <button type="button" data-char-reset>${escapeHtml(t("ui.clearFilters", "清除筛选"))}</button>
    </div>
    <label class="search event-search">
      <span>${escapeHtml(t("ui.searchLabel", "搜索"))}</span>
      <input id="characterBoardSearchInput" type="search" autocomplete="off" value="${escapeHtml(searchVal)}" placeholder="${escapeHtml(t(isTraits ? "board.characterTrait.searchPlaceholder" : "board.character.searchPlaceholder", isTraits ? "特质名、修正或内部键" : "姓名、国家、特质或编号"))}">
    </label>`;

  if (isTraits) {
    return `${headHtml}
      <section class="character-filter-group character-filter-static" data-char-filter-group="trait-type">
        <h3 class="character-filter-group-title">${escapeHtml(t("board.characterTrait.typeFilter", "特质类别"))}</h3>
        <div class="option-list">
          ${CHARACTER_TRAIT_TYPE_OPTIONS.map(([key, msgKey, fallback]) => `
            <button class="filter-token" type="button" data-char-trait-type="${key}" aria-pressed="${state.characterTraitTypes.has(key)}">${escapeHtml(t(msgKey, fallback))}</button>
          `).join("")}
        </div>
      </section>
      <section class="character-filter-group character-filter-static" data-char-filter-group="trait-scope">
        <h3 class="character-filter-group-title">${escapeHtml(t("board.characterTrait.scopeFilter", "修正适用身份"))}</h3>
        <div class="option-list character-trait-scope-list">
          ${CHARACTER_TRAIT_MODIFIER_SCOPES.map(([key, msgKey, fallback, iconPaths]) => {
            const label = t(msgKey, fallback);
            const iconsHtml = (iconPaths || []).map((src) => `<img class="character-trait-scope-icon" src="${src}" alt="" aria-hidden="true">`).join("");
            return `<button class="filter-token filter-token-with-icon character-trait-scope-token" type="button" data-char-trait-scope="${key}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" aria-pressed="${state.characterTraitModifierScopes.has(key)}">${iconsHtml}</button>`;
          }).join("")}
        </div>
      </section>
      ${hasVcChanges ? `
      <section class="character-filter-group character-filter-static" data-char-filter-group="trait-vc">
        <h3 class="character-filter-group-title">${escapeHtml(t("board.vcChange.title", "VC变更"))}</h3>
        <div class="option-list">
          <button class="filter-token" type="button" data-char-vc-change="added" aria-pressed="${state.characterTraitChangeKinds.has("added")}">${escapeHtml(t("board.vcChange.added", "VC新增"))}</button>
          <button class="filter-token" type="button" data-char-vc-change="adjusted" aria-pressed="${state.characterTraitChangeKinds.has("adjusted")}">${escapeHtml(t("board.vcChange.adjusted", "VC调整"))}</button>
        </div>
      </section>` : ""}`;
  }

  const countryCounts = new Map();
  const cultureCounts = new Map();
  const religionCounts = new Map();
  const dlcSet = new Set();
  for (const ch of characterRecords) {
    for (const tag of ch.country_tags || []) countryCounts.set(tag, (countryCounts.get(tag) || 0) + 1);
    if (ch.culture_key) cultureCounts.set(ch.culture_key, (cultureCounts.get(ch.culture_key) || 0) + 1);
    if (ch.religion_key) religionCounts.set(ch.religion_key, (religionCounts.get(ch.religion_key) || 0) + 1);
    for (const d of ch.dlc_keys?.length ? ch.dlc_keys : ["base"]) dlcSet.add(d);
  }

  const countryList = [...countryCounts.entries()]
    .filter(([tag]) => byTag.has(tag))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const cultureList = [...cultureCounts.entries()]
    .filter(([key]) => byCulture.has(key))
    .sort((a, b) => b[1] - a[1]);

  const religionList = [...religionCounts.entries()]
    .filter(([key]) => religionByKey.has(key))
    .sort((a, b) => b[1] - a[1]);

  const dnaValidCount = characterRecords.filter((c) => c.has_valid_dna).length;
  const portraitCount = characterRecords.filter(characterHasPortrait).length;

  const appearanceFilterOptions = [
    ["starting", "board.character.appearance.filterStarting", "开局在场", "board.character.appearance.starting"],
    ["template", "board.character.appearance.filterTemplate", "历史模板", "board.character.appearance.template"],
    ["event_inline", "board.character.appearance.filterEventInline", "事件或日志生成", "board.character.appearance.eventInline"],
  ];

  return `${headHtml}
    <section class="character-filter-group character-filter-static" data-char-filter-group="appearance">
      <h3 class="character-filter-group-title">${escapeHtml(t("board.character.filter.appearance", "登场方式"))}</h3>
      <div class="option-list character-appearance-list">
        ${appearanceFilterOptions.map(([key, shortKey, fallback, fullKey]) => {
          const fullLabel = t(fullKey, fallback);
          return `<button class="filter-token" type="button" data-char-appearance="${key}" title="${escapeHtml(fullLabel)}" aria-pressed="${state.characterAppearances.has(key)}">${escapeHtml(t(shortKey, fallback))}</button>`;
        }).join("")}
      </div>
    </section>

    <section class="character-filter-group character-filter-static" data-char-filter-group="dna">
      <h3 class="character-filter-group-title">${escapeHtml(t("board.character.filter.dnaSection", "DNA 与肖像"))}</h3>
      <div class="character-filter-checks">
        ${portraitCount > 0 && portraitCount === dnaValidCount ? `
        <label class="filter-check">
          <input type="checkbox" data-char-only-dna${state.characterOnlyValidDna ? " checked" : ""}>
          <span>${escapeHtml(t("board.character.filter.onlyPortraitDna", "仅看有固定 DNA / 肖像"))} (${localizedNumber(dnaValidCount)})</span>
        </label>` : `
        <label class="filter-check">
          <input type="checkbox" data-char-only-dna${state.characterOnlyValidDna ? " checked" : ""}>
          <span>${escapeHtml(t("board.character.filter.onlyValidDna", "仅看有固定 DNA"))} (${localizedNumber(dnaValidCount)})</span>
        </label>
        ${portraitCount > 0 ? `
        <label class="filter-check">
          <input type="checkbox" data-char-only-portrait${state.characterOnlyPortrait ? " checked" : ""}>
          <span>${escapeHtml(t("board.character.filter.onlyPortrait", "仅看有静态肖像"))} (${localizedNumber(portraitCount)})</span>
        </label>` : ""}`}
      </div>
    </section>

    ${hasVcChanges ? `
    <section class="character-filter-group character-filter-static" data-char-filter-group="vc">
      <h3 class="character-filter-group-title">${escapeHtml(t("board.vcChange.title", "VC变更"))}</h3>
      <div class="option-list">
        <button class="filter-token" type="button" data-char-vc-change="added" aria-pressed="${state.characterChangeKinds.has("added")}">${escapeHtml(t("board.vcChange.added", "VC新增"))}</button>
        <button class="filter-token" type="button" data-char-vc-change="adjusted" aria-pressed="${state.characterChangeKinds.has("adjusted")}">${escapeHtml(t("board.vcChange.adjusted", "VC调整"))}</button>
      </div>
    </section>` : ""}

    <section class="character-filter-group character-filter-static" data-char-filter-group="roles">
      <h3 class="character-filter-group-title">${escapeHtml(t("board.character.filter.roles", "角色身份"))}</h3>
      <div class="option-list character-role-icon-row">
        ${CHARACTER_ROLE_OPTIONS.map(([key, msgKey, fallback]) => {
          const label = t(msgKey, fallback);
          return `<button class="filter-token filter-token-with-icon character-icon-only-token character-role-icon-token" type="button" data-char-role="${key}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" aria-pressed="${state.characterRoles.has(key)}">
            <img class="character-filter-icon-img" src="${characterRoleIconPath(key)}" alt="" aria-hidden="true">
          </button>`;
        }).join("")}
      </div>
    </section>

    <section class="character-filter-group character-filter-static" data-char-filter-group="era">
      <h3 class="character-filter-group-title">${escapeHtml(t("board.character.filter.era", "登场时间窗"))}</h3>
      <div class="character-year-range">
        <input class="character-year-input" type="number" inputmode="numeric" min="1700" max="2000" step="1" data-char-year-start value="${escapeHtml(state.characterYearStart || "")}" placeholder="1836" aria-label="${escapeHtml(t("board.character.filter.yearStart", "起始年份"))}">
        <span class="character-year-sep" aria-hidden="true">—</span>
        <input class="character-year-input" type="number" inputmode="numeric" min="1700" max="2000" step="1" data-char-year-end value="${escapeHtml(state.characterYearEnd || "")}" placeholder="1936" aria-label="${escapeHtml(t("board.character.filter.yearEnd", "结束年份"))}">
      </div>
    </section>

    <section class="character-filter-group character-filter-static" data-char-filter-group="ig">
      <h3 class="character-filter-group-title">${escapeHtml(t("board.character.field.interestGroup", "利益集团"))}</h3>
      <div class="option-list character-ig-icon-row">
        ${interestGroups.map((ig) => {
          const label = entityText(ig);
          return `<button class="filter-token filter-token-with-icon character-icon-only-token character-ig-icon-token" type="button" data-char-ig="${escapeHtml(ig.key)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" aria-pressed="${state.characterInterestGroups.has(ig.key)}">
            ${interestGroupIconHtml(ig, "character-filter-icon-img")}
          </button>`;
        }).join("")}
      </div>
    </section>

    <details class="character-filter-group" data-char-filter-group="ideology"${state.characterIdeologies.size ? " open" : ""}>
      <summary>${escapeHtml(t("board.character.field.ideology", "个人意识形态"))}</summary>
      <div class="option-list character-scroll-filter character-icon-dense-grid">
        ${ideologies.filter((id) => characterRecords.some((c) => c.ideology_key === id.key)).map((id) => {
          const label = entityText(id);
          return `<button class="filter-token filter-token-with-icon character-icon-only-token" type="button" data-char-ideology="${escapeHtml(id.key)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" aria-pressed="${state.characterIdeologies.has(id.key)}">
            ${ideologyIconHtml(id, "character-filter-icon-img")}
          </button>`;
        }).join("")}
      </div>
    </details>

    <details class="character-filter-group" data-char-filter-group="cultures"${state.characterCultures.size ? " open" : ""}>
      <summary>${escapeHtml(t("board.character.field.culture", "文化"))}</summary>
      <div class="option-list character-scroll-filter">
        ${cultureList.map(([key, count]) => {
          const culture = byCulture.get(key);
          return `<button class="filter-token" type="button" data-char-culture="${escapeHtml(key)}" aria-pressed="${state.characterCultures.has(key)}">${escapeHtml(entityText(culture))} (${localizedNumber(count)})</button>`;
        }).join("")}
      </div>
    </details>

    <details class="character-filter-group" data-char-filter-group="religions"${state.characterReligions.size ? " open" : ""}>
      <summary>${escapeHtml(t("board.character.field.religion", "宗教"))}</summary>
      <div class="option-list character-scroll-filter character-icon-dense-grid">
        ${religionList.map(([key, count]) => {
          const rel = religionByKey.get(key);
          const label = `${entityText(rel)} (${localizedNumber(count)})`;
          return `<button class="filter-token filter-token-with-icon character-icon-only-token" type="button" data-char-religion="${escapeHtml(key)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" aria-pressed="${state.characterReligions.has(key)}">
            <img class="character-filter-icon-img" src="${characterReligionIconPath(rel)}" alt="" aria-hidden="true">
          </button>`;
        }).join("")}
      </div>
    </details>

    <details class="character-filter-group" data-char-filter-group="countries"${state.characterCountries.size ? " open" : ""}>
      <summary>${escapeHtml(t("board.character.filter.countries", "归属国家"))} (${localizedNumber(countryList.length)})</summary>
      <div class="option-list character-scroll-filter">
        ${countryList.map(([tag, count]) => {
          const country = byTag.get(tag);
          return `<button class="filter-token character-country-token" type="button" data-char-country="${escapeHtml(tag)}" aria-pressed="${state.characterCountries.has(tag)}" title="${escapeHtml(countryRefLabel(country))}">
            <span>${escapeHtml(entityText(country))}</span>
            <small>${localizedNumber(count)}</small>
          </button>`;
        }).join("")}
      </div>
    </details>

    <details class="character-filter-group" data-char-filter-group="dlc"${state.characterDlcs.size ? " open" : ""}>
      <summary>${escapeHtml(t("board.company.dlc", "资料片"))}</summary>
      <div class="option-list dlc-filter-list character-dlc-two-row">
        ${(typeof characterDlcOptions !== "undefined" ? characterDlcOptions : companyDlcOptions)
          .filter((opt) => dlcSet.has(opt.key))
          .map((opt) => {
            const label = t(`enum.companyDlc.${opt.key}`, opt.label);
            return `
              <button class="filter-token filter-token-with-icon dlc-filter-token" type="button" data-char-dlc="${escapeHtml(opt.key)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" aria-pressed="${state.characterDlcs.has(opt.key)}">
                ${dlcIconHtml(opt)}
              </button>
            `;
          }).join("")}
      </div>
    </details>`;
}

function renderCharacterFilterPanel(force = false) {
  if (!els.characterFilters) return;
  if (state.characterTab === "name-pools") {
    characterLastFilterTab = state.characterTab;
    characterCachedFiltersSignature = "";
    els.characterFilters.innerHTML = "";
    return;
  }
  const sig = JSON.stringify({
    tab: state.characterTab,
    collapsed: Boolean(state.characterFiltersCollapsed),
    loading: isCharacterDataLoading(),
    lang: localeRuntime.current,
    total: characterRecords.length,
    traits: characterTraits.length,
    apps: [...state.characterAppearances],
    roles: [...state.characterRoles],
    countries: [...state.characterCountries],
    regions: [...state.characterRegions],
    cultures: [...state.characterCultures],
    religions: [...state.characterReligions],
    igs: [...state.characterInterestGroups],
    ideos: [...state.characterIdeologies],
    dlcs: [...state.characterDlcs],
    era: state.characterEra,
    yearStart: state.characterYearStart,
    yearEnd: state.characterYearEnd,
    dna: state.characterOnlyValidDna,
    portrait: state.characterOnlyPortrait,
    vcChar: [...state.characterChangeKinds],
    trTypes: [...state.characterTraitTypes],
    trScopes: [...state.characterTraitModifierScopes],
    vcTr: [...state.characterTraitChangeKinds],
  });
  if (!force && sig === characterCachedFiltersSignature && els.characterFilters.children.length > 0) return;
  characterCachedFiltersSignature = sig;

  const groupStates = new Map();
  if (characterLastFilterTab === state.characterTab && els.characterFilters.children.length > 0) {
    for (const details of els.characterFilters.querySelectorAll("[data-char-filter-group]")) {
      const groupId = details.dataset.charFilterGroup;
      if (!groupId) continue;
      const scroller = details.querySelector(".character-scroll-filter");
      groupStates.set(groupId, {
        open: Boolean(details.open),
        scrollTop: scroller ? scroller.scrollTop : 0,
      });
    }
  }
  characterLastFilterTab = state.characterTab;

  const scrollTop = els.characterFilters.scrollTop;
  els.characterFilters.innerHTML = characterFiltersMarkup();
  if (groupStates.size > 0) {
    for (const details of els.characterFilters.querySelectorAll("[data-char-filter-group]")) {
      const prev = groupStates.get(details.dataset.charFilterGroup || "");
      if (!prev) continue;
      if (!details.open && prev.open) details.open = true;
      else if (details.open && !prev.open) details.open = false;
      const scroller = details.querySelector(".character-scroll-filter");
      if (scroller && prev.scrollTop > 0) scroller.scrollTop = prev.scrollTop;
    }
  }
  els.characterFilters.scrollTop = scrollTop;
}

function computeCharacterPageSize(viewMode = state.characterViewMode) {
  if (typeof window === "undefined" || window.innerWidth <= 960) {
    return { cols: 1, rows: CHARACTER_FALLBACK_PAGE_SIZE, pageSize: CHARACTER_FALLBACK_PAGE_SIZE, needsMeasure: false };
  }
  const resultsEl = els.countryList?.closest(".results");
  if (!resultsEl || resultsEl.clientHeight < 120 || resultsEl.clientWidth < 120) {
    return { cols: 3, rows: 5, pageSize: 15, needsMeasure: true };
  }
  const resStyle = getComputedStyle(resultsEl);
  const padTop = parseFloat(resStyle.paddingTop) || 12;
  const padBottom = parseFloat(resStyle.paddingBottom) || 12;
  const padLeft = parseFloat(resStyle.paddingLeft) || 14;
  const padRight = parseFloat(resStyle.paddingRight) || 14;
  const resultHead = resultsEl.querySelector(".result-head");
  const resultHeadH = resultHead ? resultHead.getBoundingClientRect().height : 34;
  const paginationEl = els.countryList?.querySelector(".character-pagination");
  const paginationH = paginationEl ? paginationEl.getBoundingClientRect().height : 38;

  const availW = Math.max(300, els.countryList?.clientWidth || (resultsEl.clientWidth - padLeft - padRight));
  const availH = Math.max(120, resultsEl.clientHeight - padTop - padBottom - resultHeadH - paginationH - 28);

  if (viewMode === "gallery") {
    const minW = 168;
    const gap = 13;
    const cols = Math.max(2, Math.floor((availW + gap) / (minW + gap)));
    const cardW = (availW - (cols - 1) * gap) / cols;
    const cardH = Math.ceil((cardW - 16) * 1.25) + 64;
    const rows = Math.max(1, Math.floor((availH + gap) / (cardH + gap)));
    return { cols, rows, pageSize: cols * rows, needsMeasure: false };
  }

  const minW = 340;
  const gap = 12;
  const rowH = 118;
  const cols = Math.max(1, Math.floor((availW + gap) / (minW + gap)));
  const rows = Math.max(1, Math.floor((availH + gap) / (rowH + gap)));
  return { cols, rows, pageSize: cols * rows, needsMeasure: false };
}

function renderCharacterBoard() {
  bindCharacterBoardEvents();
  renderCharacterFilterPanel();
  renderCharacterResultsAndDetailOnly();
}

function renderCharacterResultsAndDetailOnly() {
  const activeTab = state.characterTab || "characters";
  const isTraits = activeTab === "traits";
  const loadingData = activeTab !== "name-pools" && isCharacterDataLoading();
  renderCharacterSubbar(loadingData);
  const isDetailOpen = typeof isDetailPageRoute === "function" && isDetailPageRoute();
  const resultsEl = els.countryList?.closest(".results");

  if (activeTab === "name-pools") {
    resultsEl?.classList.remove("is-character-paged");
    if (!dataIndex?.chunks?.["name-pool"] && namePools.length === 0) {
      els.resultCount.textContent = t("board.character.tab.namePools", "姓名池");
      els.activeHint.textContent = "";
      els.countryList.className = "country-list character-board-list";
      els.countryList.innerHTML = renderCharacterNamePoolsPlaceholderHtml();
      els.detail.innerHTML = "";
      return;
    }
    if (isNamePoolDataLoading()) {
      els.resultCount.textContent = "";
      els.activeHint.textContent = "";
      const loadingHtml = typeof renderBoardLoadingPlaceholderHtml === "function"
        ? renderBoardLoadingPlaceholderHtml()
        : `<p class="empty character-loading-state">${escapeHtml(t("ui.loadingPill", "正在加载数据，请稍候…"))}</p>`;
      if (isDetailOpen && state.selectedNamePool) {
        els.countryList.innerHTML = "";
        els.detail.innerHTML = loadingHtml;
      } else {
        els.countryList.className = "country-list character-board-list";
        els.countryList.innerHTML = loadingHtml;
        els.detail.innerHTML = "";
      }
      if (!namePoolAutoLoadRequested && typeof ensureDataChunks === "function") {
        namePoolAutoLoadRequested = true;
        void ensureDataChunks(["name-pool", "culture"]).finally(() => {
          namePoolAutoLoadRequested = false;
          if (state.view === "character" && state.characterTab === "name-pools") render();
        });
      }
      return;
    }
    if (typeof renderNamePoolSubboard === "function") {
      renderNamePoolSubboard();
      return;
    }
    els.resultCount.textContent = t("board.character.tab.namePools", "姓名池");
    els.activeHint.textContent = "";
    els.countryList.className = "country-list character-board-list";
    els.countryList.innerHTML = renderCharacterNamePoolsPlaceholderHtml();
    els.detail.innerHTML = "";
    return;
  }

  if (loadingData) {
    resultsEl?.classList.remove("is-character-paged");
    els.resultCount.textContent = "";
    els.activeHint.textContent = "";
    const loadingHtml = typeof renderBoardLoadingPlaceholderHtml === "function"
      ? renderBoardLoadingPlaceholderHtml()
      : `<p class="empty character-loading-state">${escapeHtml(t("ui.loadingPill", "正在加载数据，请稍候…"))}</p>`;
    if (isDetailOpen && (state.selectedCharacter || state.selectedCharacterTrait)) {
      els.countryList.innerHTML = "";
      els.detail.innerHTML = loadingHtml;
    } else {
      els.countryList.className = "country-list character-board-list";
      els.countryList.innerHTML = loadingHtml;
      els.detail.innerHTML = "";
    }
    if (!characterAutoLoadRequested && typeof ensureDataChunks === "function" && typeof dataChunksForView === "function") {
      characterAutoLoadRequested = true;
      void ensureDataChunks(dataChunksForView("character")).finally(() => {
        characterAutoLoadRequested = false;
        if (state.view === "character") render();
      });
    }
    return;
  }

  if (isTraits) {
    resultsEl?.classList.remove("is-character-paged");
    if (state.selectedCharacterTrait && !characterTraitByKey.has(state.selectedCharacterTrait)) {
      state.selectedCharacterTrait = "";
    }
    const filteredTraits = characterTraits
      .filter(matchesCharacterTraitFilters)
      .sort((a, b) => {
        if (state.sort === "name") return localizedCompare(characterTraitName(a), characterTraitName(b)) || a.key.localeCompare(b.key);
        if (state.sort === "count") return (b.character_count || 0) - (a.character_count || 0) || a.key.localeCompare(b.key);
        return (a.type || "").localeCompare(b.type || "") || (a.value ?? 99) - (b.value ?? 99) || a.key.localeCompare(b.key);
      });
    els.resultCount.textContent = t("board.characterTrait.resultCount", { count: localizedNumber(filteredTraits.length) });
    els.activeHint.textContent = state.characterTraitSearch ? t("search.activeQuery", { query: state.characterTraitSearch }) : "";

    if (isDetailOpen && state.selectedCharacterTrait) {
      const wasCompact = els.countryList.classList.contains("is-trait-compact-list");
      const prevScrollTop = wasCompact && resultsEl ? resultsEl.scrollTop : 0;
      els.countryList.className = "country-list character-board-list is-trait-compact-list";
      els.countryList.innerHTML = characterTraitCompactListHtml(filteredTraits);
      els.detail.innerHTML = renderCharacterTraitDetail(characterTraitByKey.get(state.selectedCharacterTrait));
      hydrateCharacterPortraitImages(els.detail);
      if (resultsEl) {
        if (wasCompact) {
          resultsEl.scrollTop = prevScrollTop;
        }
        const activeEl = els.countryList.querySelector('[data-character-trait-key][aria-current="true"]');
        activeEl?.scrollIntoView({ block: "nearest" });
      }
      return;
    }

    els.countryList.className = "country-list character-board-list";
    els.countryList.innerHTML = characterTraitGridHtml(filteredTraits);
    els.detail.innerHTML = "";
    return;
  }

  if (state.selectedCharacter && !byCharacter.has(state.selectedCharacter)) {
    state.selectedCharacter = "";
  }
  if (isDetailOpen && state.selectedCharacter) {
    resultsEl?.classList.remove("is-character-paged");
    els.resultCount.textContent = "";
    els.activeHint.textContent = "";
    els.countryList.innerHTML = "";
    els.detail.innerHTML = renderHistoricalCharacterDetail(byCharacter.get(state.selectedCharacter));
    hydrateCharacterPortraitImages(els.detail);
    return;
  }

  resultsEl?.classList.add("is-character-paged");

  const filtered = characterRecords
    .filter(matchesCharacterFilters)
    .sort((left, right) => {
      if (state.sort === "name") {
        return localizedCompare(characterDisplayName(left), characterDisplayName(right)) || left.key.localeCompare(right.key);
      }
      if (state.sort === "birth") {
        const ld = left.birth_date || left.earliest_usage_date || "9999";
        const rd = right.birth_date || right.earliest_usage_date || "9999";
        return ld.localeCompare(rd) || left.key.localeCompare(right.key);
      }
      if (state.sort === "dna") {
        const lp = characterHasPortrait(left) ? 2 : (left.has_valid_dna ? 1 : 0);
        const rp = characterHasPortrait(right) ? 2 : (right.has_valid_dna ? 1 : 0);
        return rp - lp || localizedCompare(characterDisplayName(left), characterDisplayName(right));
      }
      const la = left.primary_appearance === "starting" ? 0 : (left.primary_appearance === "template" ? 1 : 2);
      const ra = right.primary_appearance === "starting" ? 0 : (right.primary_appearance === "template" ? 1 : 2);
      return la - ra || left.key.localeCompare(right.key);
    });

  els.resultCount.textContent = t("board.character.resultCount", { count: localizedNumber(filtered.length) });
  els.activeHint.textContent = state.characterSearch ? t("search.activeQuery", { query: state.characterSearch }) : "";
  els.countryList.className = "country-list character-board-list";
  els.detail.innerHTML = "";

  let { cols, rows, pageSize, needsMeasure } = computeCharacterPageSize(state.characterViewMode);
  const renderPagePass = (currentRows, currentPageSize) => {
    const pageCount = Math.max(1, Math.ceil(filtered.length / currentPageSize));
    state.characterPage = Math.max(1, Math.min(pageCount, Number(state.characterPage) || 1));
    const page = state.characterPage;
    const visible = filtered.slice((page - 1) * currentPageSize, page * currentPageSize);
    const pagination = characterPaginationHtml(filtered.length, page, currentPageSize);

    let bodyHtml = "";
    if (state.characterViewMode === "gallery") {
      const portraitCount = characterRecords.filter(characterHasPortrait).length;
      const validDnaCount = characterRecords.filter((c) => c.has_valid_dna).length;
      if (visible.length) {
        bodyHtml = `${pagination}<div class="character-gallery-grid">${visible.map(characterGalleryCardHtml).join("")}</div>`;
      } else if (portraitCount === 0) {
        bodyHtml = `<section class="character-gallery-empty">
          <h3>${escapeHtml(t("board.character.galleryEmptyTitle", "静态 WebP 肖像图集待接入"))}</h3>
          <p>${escapeHtml(t("board.character.galleryEmptyDesc", {
            dnaCount: localizedNumber(validDnaCount),
            totalCount: localizedNumber(characterRecords.length),
          }))}</p>
          <p class="character-gallery-empty-hint">${escapeHtml(t("board.character.galleryEmptySwitchHint", "请切换至「人物列表」视图浏览全部历史人物与无固定 DNA 角色。"))}</p>
        </section>`;
      } else {
        bodyHtml = `<p class="empty">${escapeHtml(t("search.noResults"))}</p>`;
      }
    } else {
      bodyHtml = visible.length
        ? `${pagination}<div class="character-card-list is-compact">${visible.map(characterDenseCardHtml).join("")}</div>`
        : `<p class="empty">${escapeHtml(t("search.noResults"))}</p>`;
    }

    els.countryList.innerHTML = bodyHtml;
    hydrateCharacterPortraitImages(els.countryList);
  };

  renderPagePass(rows, pageSize);

  if (typeof window !== "undefined" && window.innerWidth > 960 && resultsEl && !needsMeasure) {
    let attempts = 0;
    while (attempts < 2 && rows > 1 && resultsEl.scrollHeight > resultsEl.clientHeight + 2) {
      rows -= 1;
      pageSize = cols * rows;
      renderPagePass(rows, pageSize);
      attempts += 1;
    }
  }
  characterCurrentPageSize = pageSize;

  if (needsMeasure && !characterPendingMeasureRaf && typeof requestAnimationFrame === "function") {
    characterPendingMeasureRaf = requestAnimationFrame(() => {
      characterPendingMeasureRaf = 0;
      const detailOpenNow = typeof isDetailPageRoute === "function" && isDetailPageRoute();
      if (state.view !== "character" || state.characterTab !== "characters" || detailOpenNow || isCharacterDataLoading()) return;
      const measured = computeCharacterPageSize(state.characterViewMode);
      if (!measured.needsMeasure && measured.pageSize !== characterCurrentPageSize) {
        renderCharacterResultsAndDetailOnly();
      }
    });
  }
}

function renderCharacterSubbar(hideCounts = isCharacterDataLoading()) {
  if (!els.characterSubbar) return;
  const activeTab = state.characterTab || "characters";
  const hideNamePools = typeof siteCharacterTabAvailable === "function"
    ? !siteCharacterTabAvailable("name-pools")
    : (typeof charactersOnlySite !== "undefined" && charactersOnlySite);
  const hasNamePoolChunk = Boolean(dataIndex?.chunks?.["name-pool"] || namePools.length);
  const namePoolBadgeCount = namePools.length || dataIndex?.chunks?.["name-pool"]?.counts?.namePools || 0;
  const tabs = [
    {
      label: t("board.character.tab.characters", "历史人物"),
      active: activeTab === "characters",
      showCount: !hideCounts,
      count: hideCounts ? "" : localizedNumber(characterRecords.length),
      attrs: [`data-character-tab="characters"`],
    },
    {
      label: t("board.character.tab.traits", "人物特质"),
      active: activeTab === "traits",
      showCount: !hideCounts,
      count: hideCounts ? "" : localizedNumber(characterTraits.length),
      attrs: [`data-character-tab="traits"`],
    },
  ];
  if (!hideNamePools) {
    tabs.push({
      label: t("board.character.tab.namePools", "姓名池"),
      active: activeTab === "name-pools",
      showCount: false,
      badgeHtml: hasNamePoolChunk
        ? (namePoolBadgeCount ? `<small class="v3-subnav-count">${localizedNumber(namePoolBadgeCount)}</small>` : "")
        : `<small class="v3-subnav-count subboard-badge-soon">${escapeHtml(t("board.subboard.comingSoon", "待建"))}</small>`,
      attrs: [`data-character-tab="name-pools"`],
    });
  }
  els.characterSubbar.classList.add("v3-subnav-rail");
  els.characterSubbar.innerHTML = typeof renderSubnavRailInnerHtml === "function"
    ? renderSubnavRailInnerHtml({
        ariaLabel: t("board.character.tabsLabel", "人物模块分区"),
        tabs,
        tablistClass: "character-subbar-tabs",
      })
    : "";
  if (typeof syncSubnavRailOverflow === "function") syncSubnavRailOverflow(els.characterSubbar);
  if (typeof syncChromeHeight === "function") syncChromeHeight();
}

function renderCharacterNamePoolsPlaceholderHtml() {
  return `<section class="subboard-placeholder" data-subboard-placeholder="name-pools">
    <div class="subboard-placeholder-card">
      <span class="subboard-badge-soon">${escapeHtml(t("board.subboard.comingSoon", "待建"))}</span>
      <h2>${escapeHtml(t("board.character.namePools.placeholderTitle", "姓名池（建设中）"))}</h2>
      <p>${escapeHtml(t("board.character.namePools.placeholderDesc", "该子板块暂未开放具体内容，后续将整理提供各文化与国家的人物姓名池资料。"))}</p>
      <div class="subboard-placeholder-actions">
        <button class="filter-token" type="button" data-character-tab="characters">${escapeHtml(t("board.character.namePools.backToCharacters", "查看历史人物"))}</button>
        <button class="filter-token" type="button" data-character-tab="traits">${escapeHtml(t("board.character.namePools.goToTraits", "查看人物特质"))}</button>
      </div>
    </div>
  </section>`;
}

function characterAppearanceTagClass(appearanceKey) {
  if (appearanceKey === "starting") return "good";
  if (appearanceKey === "template") return "tag-type";
  if (appearanceKey === "event_inline" || appearanceKey === "event") return "warn";
  return "";
}

function characterOrderedCountryTags(character) {
  const seen = new Set();
  const ordered = [];
  for (const tag of [...(character?.starting_country_tags || []), ...(character?.country_tags || [])]) {
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    ordered.push(tag);
  }
  return ordered;
}

function characterBadgeHtml(character, sizeClass = "") {
  const portrait = characterPortraitRecord(character);

  if (portrait) {
    return `<span class="character-avatar-badge is-portrait ${sizeClass}">
      <img class="character-avatar-thumb" src="${escapeHtml(portrait.thumb)}" alt="" loading="lazy" decoding="async" onerror="window.handleCharacterAvatarError?.(this)">
    </span>`;
  }

  return `<span class="character-avatar-badge is-fallback ${sizeClass}">
    <img class="character-avatar-default-icon" src="assets/character-roles/default-portrait.webp" alt="" aria-hidden="true">
  </span>`;
}

function characterVcDlcIconHtml(item) {
  const kind = item?.vc_change_kind;
  if (!kind) return "";
  const label = kind === "added"
    ? t("board.vcChange.iconAdded", "维多利亚世纪：新增")
    : t("board.vcChange.iconAdjusted", "维多利亚世纪：调整");
  const cornerIconSrc = (typeof getSiteManifest === "function" && getSiteManifest().theme?.cornerIcon) || "assets/dlc/dlc_vc.png";
  return `<span class="character-corner-icon is-vc is-${escapeHtml(kind)}" data-vc-change="${escapeHtml(kind)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"><img src="${escapeHtml(cornerIconSrc)}" alt="" onerror="window.handleCharacterChipIconError?.(this)"></span>`;
}

function characterCardCornerIconsHtml(character) {
  const dlcHtml = (character?.dlc_keys || []).map((dk) => {
    const opt = characterDlcOption(dk);
    if (!opt?.icon) return "";
    const label = t(`enum.companyDlc.${dk}`, opt.label || dk);
    return `<span class="character-corner-icon is-dlc" data-concept-kind="dlc" data-concept-key="${escapeHtml(dk)}" data-concept-label="${escapeHtml(label)}" title="${escapeHtml(label)}"><img src="assets/dlc/${encodeURIComponent(opt.icon)}" alt="" onerror="window.handleCharacterChipIconError?.(this)"></span>`;
  }).filter(Boolean).join("");
  const vcHtml = characterVcDlcIconHtml(character);
  const inner = `${dlcHtml}${vcHtml}`;
  return inner ? `<span class="character-dense-corner-icons">${inner}</span>` : "";
}

function characterDenseCardHtml(character) {
  const name = characterDisplayName(character);
  const ig = byInterestGroup.get(character.interest_group_key);
  const ideology = ideologyByKey.get(character.ideology_key);
  const cornerIconsHtml = characterCardCornerIconsHtml(character);
  const orderedTags = characterOrderedCountryTags(character);

  let countryHtml = "";
  if (orderedTags.length > 0) {
    const tag = orderedTags[0];
    const c = byTag.get(tag);
    const primaryPill = c ? conceptPill({
      label: countryRefLabel(c),
      className: "character-dense-tag",
      kind: "country",
      key: tag,
      title: tag,
      href: conceptHref("country", tag),
    }) : tagPill(tag, "tag-muted character-dense-tag");
    const extraPill = orderedTags.length > 1
      ? tagPill(`+${orderedTags.length - 1}`, "tag-more character-dense-tag")
      : "";
    countryHtml = `<span class="character-dense-country-group">${primaryPill}${extraPill}</span>`;
  }

  const metaIconGroups = [];
  if ((character.roles || []).length) {
    const rolesHtml = (character.roles || []).map((r) => {
      const roleLabel = characterRoleLabel(r);
      return `<span class="character-dense-icon-chip" data-concept-kind="characterRole" data-concept-key="${escapeHtml(r)}" data-concept-label="${escapeHtml(roleLabel)}" title="${escapeHtml(roleLabel)}"><img class="character-dense-icon" src="${characterRoleIconPath(r)}" alt="" loading="lazy" onerror="window.handleCharacterChipIconError?.(this)"></span>`;
    }).join("");
    metaIconGroups.push(`<span class="character-dense-icon-group">${rolesHtml}</span>`);
  }

  if (ig) {
    const igHref = conceptHref("interestGroup", ig.key);
    const igLabel = entityText(ig);
    const igInner = interestGroupIconHtml(ig, "character-dense-icon");
    const igHtml = igHref
      ? `<a class="character-dense-icon-chip" href="${escapeHtml(igHref)}" data-concept-kind="interestGroup" data-concept-key="${escapeHtml(ig.key)}" data-concept-label="${escapeHtml(igLabel)}" title="${escapeHtml(igLabel)}">${igInner}</a>`
      : `<span class="character-dense-icon-chip" data-concept-kind="interestGroup" data-concept-key="${escapeHtml(ig.key)}" data-concept-label="${escapeHtml(igLabel)}" title="${escapeHtml(igLabel)}">${igInner}</span>`;
    metaIconGroups.push(`<span class="character-dense-icon-group">${igHtml}</span>`);
  }

  if (ideology) {
    const ideoHref = conceptHref("ideology", ideology.key);
    const ideoLabel = entityText(ideology);
    const ideoInner = ideologyIconHtml(ideology, "character-dense-icon");
    const ideoHtml = ideoHref
      ? `<a class="character-dense-icon-chip" href="${escapeHtml(ideoHref)}" data-concept-kind="ideology" data-concept-key="${escapeHtml(ideology.key)}" data-concept-label="${escapeHtml(ideoLabel)}" title="${escapeHtml(ideoLabel)}">${ideoInner}</a>`
      : `<span class="character-dense-icon-chip" data-concept-kind="ideology" data-concept-key="${escapeHtml(ideology.key)}" data-concept-label="${escapeHtml(ideoLabel)}" title="${escapeHtml(ideoLabel)}">${ideoInner}</span>`;
    metaIconGroups.push(`<span class="character-dense-icon-group">${ideoHtml}</span>`);
  }

  const traitIconsHtml = (character.traits || []).map((tKey) => {
    const trait = characterTraitByKey.get(tKey);
    if (!trait?.icon) return "";
    const label = characterTraitName(tKey);
    const trHref = conceptHref("characterTrait", tKey);
    const imgHtml = `<img class="character-dense-icon" src="${escapeHtml(trait.icon)}" alt="" loading="lazy" onerror="window.handleCharacterChipIconError?.(this)">`;
    return trHref
      ? `<a class="character-dense-icon-chip is-trait" href="${escapeHtml(trHref)}" data-concept-kind="characterTrait" data-concept-key="${escapeHtml(tKey)}" data-concept-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${imgHtml}</a>`
      : `<span class="character-dense-icon-chip is-trait" data-concept-kind="characterTrait" data-concept-key="${escapeHtml(tKey)}" data-concept-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${imgHtml}</span>`;
  }).filter(Boolean).join("");

  const metaRowHtml = (countryHtml || metaIconGroups.length)
    ? `<div class="character-dense-meta-row">${countryHtml}${metaIconGroups.length ? `<div class="character-dense-meta-icons">${metaIconGroups.join("")}</div>` : ""}</div>`
    : "";

  return `<article class="country-row selectable-row character-card character-dense-card" data-character-key="${escapeHtml(character.key)}" aria-current="${String(state.selectedCharacter === character.key)}" tabindex="0">
    ${characterBadgeHtml(character, "is-dense-lg")}
    <div class="character-dense-body">
      <div class="character-dense-head">
        <strong class="name" title="${escapeHtml(name)}">${escapeHtml(name)}</strong>
        ${cornerIconsHtml}
      </div>
      ${metaRowHtml}
      ${traitIconsHtml ? `<div class="character-dense-traits-row">${traitIconsHtml}</div>` : ""}
    </div>
  </article>`;
}

function characterGalleryCardHtml(character) {
  const portrait = characterPortraitRecord(character);
  if (!portrait) return "";
  const name = characterDisplayName(character);
  const country = characterPrimaryCountry(character);
  const roleLabel = character.primary_role ? characterRoleLabel(character.primary_role) : "";
  const dateLabel = characterTimeWindowSummary(character);
  return `<button class="character-gallery-card" type="button" data-character-key="${escapeHtml(character.key)}" aria-current="${String(state.selectedCharacter === character.key)}">
    <span class="character-gallery-frame is-portrait-loading">
      <img class="character-portrait-img" src="${escapeHtml(portrait.portrait)}" alt="${escapeHtml(name)}" width="640" height="800" loading="lazy" decoding="async" onerror="window.handleCharacterPortraitError?.(this)">
    </span>
    <span class="character-gallery-caption">
      <strong>${escapeHtml(name)}</strong>
      <small>${escapeHtml([country ? entityText(country) : "", roleLabel, dateLabel].filter(Boolean).join(" · "))}</small>
    </span>
  </button>`;
}

function characterTimeWindowSummary(character) {
  if (character.earliest_usage_date || character.latest_usage_date) {
    return `${character.earliest_usage_date || "?"} – ${character.latest_usage_date || "?"}`;
  }
  if (character.birth_date) return `${t("board.character.bornPrefix", "生于")} ${character.birth_date}`;
  if (character.age) return `${t("board.character.agePrefix", "年龄")} ${character.age}`;
  return "";
}

function characterPaginationHtml(total, page, pageSize = characterCurrentPageSize || CHARACTER_FALLBACK_PAGE_SIZE) {
  const size = Math.max(1, Number(pageSize) || CHARACTER_FALLBACK_PAGE_SIZE);
  const pageCount = Math.ceil(total / size);
  if (pageCount <= 1) return "";
  const start = (page - 1) * size + 1;
  const end = Math.min(page * size, total);
  const pages = [];
  for (let p = 1; p <= pageCount; p += 1) {
    if (p === 1 || p === pageCount || Math.abs(p - page) <= 2) {
      pages.push(`<button class="character-pagination-page" type="button" data-character-page="${p}" aria-current="${p === page ? "page" : "false"}">${p}</button>`);
    } else if (pages[pages.length - 1] !== `<span class="character-pagination-ellipsis">…</span>`) {
      pages.push(`<span class="character-pagination-ellipsis">…</span>`);
    }
  }
  return `<nav class="character-pagination" aria-label="${escapeHtml(t("board.character.pagination.label", "人物列表分页"))}">
    <button class="character-pagination-control" type="button" data-character-page="previous"${page <= 1 ? " disabled" : ""}>${escapeHtml(t("board.character.pagination.previous", "上一页"))}</button>
    <span class="character-pagination-pages">${pages.join("")}</span>
    <button class="character-pagination-control" type="button" data-character-page="next"${page >= pageCount ? " disabled" : ""}>${escapeHtml(t("board.character.pagination.next", "下一页"))}</button>
    <span class="character-pagination-summary">${escapeHtml(t("board.character.pagination.summary", {
      start: localizedNumber(start),
      end: localizedNumber(end),
      count: localizedNumber(total),
      page: localizedNumber(page),
      pages: localizedNumber(pageCount),
    }))}</span>
  </nav>`;
}

function characterOverviewCardHtml(label, valueHtml) {
  if (!valueHtml) return "";
  return `<div class="character-overview-card">
    <span class="character-overview-label">${escapeHtml(label)}</span>
    <div class="character-overview-value">${valueHtml}</div>
  </div>`;
}

function renderHistoricalCharacterDetail(character) {
  if (!character) return `<p class="empty">${escapeHtml(t("search.noResults"))}</p>`;
  const name = characterDisplayName(character);
  const portrait = characterPortraitRecord(character);
  const culture = characterCultureObj(character);
  const religion = characterReligionObj(character);
  const ig = byInterestGroup.get(character.interest_group_key);
  const ideology = ideologyByKey.get(character.ideology_key);
  const homeRegion = character.home_region_key ? byStateRegion.get(character.home_region_key) : null;
  const watermarkIcon = characterRoleIconPath(character.primary_role || "politician");

  const countryLinksHtml = (character.country_tags || []).map((tag) => {
    const c = byTag.get(tag);
    if (!c) return `<code>${escapeHtml(tag)}</code>`;
    return conceptPill({
      label: countryRefLabel(c),
      className: "character-country-link",
      kind: "country",
      key: tag,
      title: tag,
      href: conceptHref("country", tag),
    });
  }).join("");

  const rolePillsHtml = (character.roles || []).map((r) => (
    `<span class="pill tag-pill character-role-pill"><img class="character-role-pill-icon" src="${characterRoleIconPath(r)}" alt="" aria-hidden="true" onerror="this.remove()"><span>${escapeHtml(characterRoleLabel(r))}</span></span>`
  )).join("");

  const dlcPillsHtml = (character.dlc_keys || []).map((dk) => {
    const opt = characterDlcOption(dk);
    return `<span class="pill tag-pill tag-dlc character-dlc-pill" data-concept-kind="dlc" data-concept-key="${escapeHtml(dk)}">${opt ? dlcIconHtml(opt) : ""}<span>${escapeHtml(t(`enum.companyDlc.${dk}`, opt?.label || dk))}</span></span>`;
  }).join("");

  const dnaNoteHtml = portrait
    ? `<span class="character-dna-status is-valid">DNA: <code>${escapeHtml(character.dna_key)}</code></span>`
    : character.has_valid_dna
      ? `<span class="character-dna-status is-defined">${escapeHtml(t("board.character.dnaDefinedNoPortrait", { key: character.dna_key }))}</span>`
      : `<span class="character-dna-status is-none">${escapeHtml(t("board.character.dnaMissingNote", "未配置固定 DNA（局内随机外貌）"))}</span>`;

  const appearancePills = (character.appearances || []).map((app) => (
    tagPill(characterAppearanceLabel(app), characterAppearanceTagClass(app), "", `character-appearance:${app}`)
  )).join("");

  const breadcrumbHtml = `<div class="character-detail-nav">
    <button class="detail-back-button character-back-button" type="button" data-character-detail-back="characters">
      <img class="lucide-icon" src="assets/lucide/icons/arrow-left.svg" alt="" aria-hidden="true">
      <span>${escapeHtml(t("board.character.backToList", "返回人物列表"))}</span>
    </button>
    <span class="character-detail-crumb">${escapeHtml(t("nav.character", "人物"))} / ${escapeHtml(name)}</span>
  </div>`;

  const heroInnerHtml = portrait
    ? `<div class="character-detail-hero has-portrait">
        <figure class="character-detail-portrait">
          <div class="character-detail-portrait-frame is-portrait-loading">
            <img class="character-portrait-img" src="${escapeHtml(portrait.portrait)}" alt="${escapeHtml(name)}" width="640" height="800" loading="eager" decoding="async" onerror="window.handleCharacterPortraitError?.(this)">
          </div>
        </figure>
        <div class="character-detail-hero-body">
          <div class="character-hero-title-row">
            <h2>${escapeHtml(name)}</h2>
            ${victorianCenturyBadge(character)}
          </div>
          <div class="character-hero-meta-row">
            <code class="character-hero-key">${escapeHtml(character.key)}</code>
            ${appearancePills}
          </div>
          <div class="character-hero-dna-row">${dnaNoteHtml}</div>
        </div>
        <img class="character-hero-watermark" src="${watermarkIcon}" alt="" aria-hidden="true" onerror="this.remove()">
      </div>`
    : `<div class="character-detail-hero no-portrait">
        ${characterBadgeHtml(character, "is-hero-badge")}
        <div class="character-detail-hero-body">
          <div class="character-hero-title-row">
            <h2>${escapeHtml(name)}</h2>
            ${victorianCenturyBadge(character)}
          </div>
          <div class="character-hero-meta-row">
            <code class="character-hero-key">${escapeHtml(character.key)}</code>
            ${appearancePills}
          </div>
          <div class="character-hero-dna-row">${dnaNoteHtml}</div>
        </div>
        <img class="character-hero-watermark" src="${watermarkIcon}" alt="" aria-hidden="true" onerror="this.remove()">
      </div>`;

  const overviewGridHtml = `<div class="character-overview-grid">
    ${characterOverviewCardHtml(t("board.character.field.countries", "归属国家"), countryLinksHtml ? `<span class="link-list">${countryLinksHtml}</span>` : escapeHtml(t("board.character.noFixedCountry", "无固定归属国家")))}
    ${characterOverviewCardHtml(t("board.character.field.role", "角色身份"), rolePillsHtml ? `<span class="link-list">${rolePillsHtml}</span>` : escapeHtml(t("ui.none")))}
    ${characterOverviewCardHtml(t("board.character.field.gender", "性别"), escapeHtml(character.female ? t("enum.gender.female", "女性") : t("enum.gender.male", "男性")))}
    ${character.birth_date ? characterOverviewCardHtml(t("board.character.field.birth", "出生日期"), escapeHtml(character.birth_date)) : ""}
    ${character.age ? characterOverviewCardHtml(t("board.character.field.age", "设定年龄"), escapeHtml(character.age)) : ""}
    ${(character.earliest_usage_date || character.latest_usage_date) ? characterOverviewCardHtml(t("board.character.field.usageWindow", "登场时间窗"), escapeHtml(`${character.earliest_usage_date || "—"} ~ ${character.latest_usage_date || "—"}`)) : ""}
    ${characterOverviewCardHtml(t("board.character.field.culture", "文化"), culture ? conceptPill({ kind: "culture", key: culture.key, label: entityText(culture), href: conceptHref("culture", culture.key) }) : escapeHtml(character.culture_is_primary ? t("board.character.primaryCulture", "国家主流文化") : t("board.character.unknownCulture", "未指定文化")))}
    ${characterOverviewCardHtml(t("board.character.field.religion", "宗教"), religion ? conceptPill({ kind: "religion", key: religion.key, label: entityText(religion), href: conceptHref("religion", religion.key) }) : escapeHtml(character.religion_key || t("ui.none")))}
    ${homeRegion ? characterOverviewCardHtml(t("board.character.field.homeRegion", "故乡地域"), conceptPill({ kind: "stateRegion", key: homeRegion.key, label: entityText(homeRegion), href: conceptHref("stateRegion", homeRegion.key) })) : (character.home_region_key ? characterOverviewCardHtml(t("board.character.field.homeRegion", "故乡地域"), `<code>${escapeHtml(character.home_region_key)}</code>`) : "")}
    ${characterOverviewCardHtml(t("board.character.field.interestGroup", "利益集团"), ig ? conceptPill({ kind: "interestGroup", key: ig.key, label: entityText(ig), href: conceptHref("interestGroup", ig.key) }) : escapeHtml(character.interest_group_key || t("ui.none")))}
    ${characterOverviewCardHtml(t("board.character.field.ideology", "个人意识形态"), ideology ? conceptPill({ kind: "ideology", key: ideology.key, label: entityText(ideology), href: conceptHref("ideology", ideology.key) }) : escapeHtml(character.ideology_key || t("ui.none")))}
    ${character.commander_rank ? characterOverviewCardHtml(t("board.character.field.commanderRank", "军衔设定"), `<code>${escapeHtml(character.commander_rank)}</code>`) : ""}
    ${character.holding_type ? characterOverviewCardHtml(t("board.character.field.holdingType", "资产建筑类型"), `<code>${escapeHtml(character.holding_type)}</code>`) : ""}
    ${dlcPillsHtml ? characterOverviewCardHtml(t("board.company.dlc", "资料片"), `<span class="link-list">${dlcPillsHtml}</span>`) : ""}
  </div>`;

  const traitHref = (k) => (typeof buildAppUrl === "function" ? buildAppUrl(`/character/traits/${encodeURIComponent(k)}`) : `#/character/traits/${encodeURIComponent(k)}`);
  const traitsHtml = (character.traits || []).map((tKey) => {
    const trait = characterTraitByKey.get(tKey);
    const label = characterTraitName(tKey);
    const iconHtml = trait?.icon ? `<img class="character-trait-pill-icon" src="${escapeHtml(trait.icon)}" alt="" loading="lazy" onerror="this.remove()">` : "";
    if (trait && (typeof siteEntityLinkable !== "function" || siteEntityLinkable("characterTrait"))) {
      return `<a class="pill tag-pill tag-trait character-trait-pill" data-concept-kind="characterTrait" data-concept-key="${escapeHtml(tKey)}" data-concept-label="${escapeHtml(label)}" href="${escapeHtml(traitHref(tKey))}" title="${escapeHtml(tKey)}">${iconHtml}<span>${escapeHtml(label)}</span></a>`;
    }
    return `<span class="pill tag-pill tag-trait character-trait-pill" data-concept-kind="characterTrait" data-concept-key="${escapeHtml(tKey)}" data-concept-label="${escapeHtml(label)}">${iconHtml}<span>${escapeHtml(label)}</span></span>`;
  }).join("");

  const conditionsHtml = renderCharacterConditionsHtml(character);
  const relationsHtml = renderCharacterBidirectionalLinksHtml(character);
  const overridesHtml = renderCharacterStartingOverridesHtml(character);
  const sourceFilesHtml = [
    ...(character.starting_history_files || []).map((f) => `<div class="character-source-line"><span class="character-source-badge">${escapeHtml(t("board.character.appearance.starting", "开局在场"))}</span><code>${escapeHtml(f)}</code></div>`),
    ...(character.source_files || []).map((f) => `<div class="character-source-line"><span class="character-source-badge">${escapeHtml(t("board.character.field.templateSource", "定义来源"))}</span><code>${escapeHtml(f)}</code></div>`),
    character.dna_source_file ? `<div class="character-source-line"><span class="character-source-badge">DNA</span><code>${escapeHtml(normalizeCharacterDnaSourcePath(character.dna_source_file))}</code></div>` : "",
  ].filter(Boolean).join("");

  return `<article class="character-detail">
    ${breadcrumbHtml}
    ${heroInnerHtml}
    ${overviewGridHtml}
    <section class="character-detail-section">
      <h3>${escapeHtml(t("board.character.field.traits", "人物特质"))}</h3>
      <div class="character-traits">${traitsHtml || `<span class="empty">${escapeHtml(t("ui.none"))}</span>`}</div>
    </section>
    ${overridesHtml}
    ${conditionsHtml}
    ${relationsHtml}
    ${sourceFilesHtml ? `<section class="character-detail-section"><h3>${escapeHtml(t("board.character.field.sources", "游戏文件来源"))}</h3><div class="character-source-list">${sourceFilesHtml}</div></section>` : ""}
  </article>`;
}

function renderCharacterConditionsHtml(character) {
  if (typeof renderParadoxConditionCardHtml !== "function") return "";
  const blocks = [];

  for (const ub of character.usage_blocks || []) {
    const kindTitle = t(`board.character.usage.${ub.kind}`, ub.kind);
    const windowStr = (ub.earliest_date || ub.latest_date) ? `${ub.earliest_date || "—"} – ${ub.latest_date || "—"}` : "";
    const sections = [];
    if (ub.country_trigger_raw) {
      sections.push({ key: `${ub.kind}_country`, title: t("board.character.cond.country", "国家条件"), raw: ub.country_trigger_raw, scope: "country" });
    }
    if (ub.interest_group_trigger_raw) {
      sections.push({ key: `${ub.kind}_ig`, title: t("board.character.cond.ig", "集团条件"), raw: ub.interest_group_trigger_raw, scope: "interest_group" });
    }
    if (ub.company_trigger_raw) {
      sections.push({ key: `${ub.kind}_company`, title: t("board.character.cond.company", "公司条件"), raw: ub.company_trigger_raw, scope: "company" });
    }
    if (!sections.length && ub.raw) {
      sections.push({ key: ub.kind, title: t("board.character.cond.usage", "出现条件"), raw: ub.raw, scope: "country" });
    }
    const cardHtml = sections.length ? renderParadoxConditionCardHtml({ sections, scope: "country" }) : "";
    if (cardHtml) {
      blocks.push(`<div class="character-condition-block">
        <div class="character-condition-subhead">
          <strong>${escapeHtml(kindTitle)}</strong>
          ${windowStr ? `<span>${escapeHtml(windowStr)}</span>` : ""}
        </div>
        ${cardHtml}
      </div>`);
    }
  }

  const extraSections = [];
  if (character.inline_trigger_raw) {
    extraSections.push({ key: "inline_trigger", title: t("board.character.cond.trigger", "触发条件"), raw: character.inline_trigger_raw, scope: "country" });
  }
  if (character.on_created_raw) {
    extraSections.push({ key: "on_created", title: t("board.character.cond.onCreated", "创建效果"), raw: character.on_created_raw, scope: "character" });
  }
  if (extraSections.length) {
    const extraHtml = renderParadoxConditionCardHtml({ sections: extraSections, scope: "country" });
    if (extraHtml) blocks.push(`<div class="character-condition-block">${extraHtml}</div>`);
  }

  if (!blocks.length) return "";
  return `<section class="character-detail-section">
    <h3>${escapeHtml(t("board.character.field.conditions", "登场与触发条件"))}</h3>
    <div class="character-condition-blocks">${blocks.join("")}</div>
  </section>`;
}

function renderCharacterStartingOverridesHtml(character) {
  const list = character.starting_overrides || [];
  if (!list.length) return "";
  const items = list.map((item) => {
    const country = byTag.get(item.country_tag);
    const entries = Object.entries(item.overrides || {}).map(([k, v]) => `<code>${escapeHtml(k)}=${escapeHtml(Array.isArray(v) ? v.join(",") : String(v))}</code>`).join(" ");
    if (!entries) return "";
    return `<div class="character-override-row">
      ${country ? conceptPill({
        label: countryRefLabel(country),
        kind: "country",
        key: item.country_tag,
        title: item.country_tag,
        href: conceptHref("country", item.country_tag),
      }) : `<code>${escapeHtml(item.country_tag)}</code>`}
      <span class="character-override-values">${entries}</span>
    </div>`;
  }).filter(Boolean).join("");
  if (!items) return "";
  return `<section class="character-detail-section">
    <h3>${escapeHtml(t("board.character.field.startingOverrides", "1836 开局历史覆写"))}</h3>
    <div class="character-override-list">${items}</div>
  </section>`;
}

function renderCharacterBidirectionalLinksHtml(character) {
  const refs = character.references || {};
  const blocks = [];
  const toUrl = (routePath) => (typeof buildAppUrl === "function" ? buildAppUrl(routePath) : `#${routePath}`);
  const canLinkRoute = (route, kind) => (
    (typeof siteRouteAvailable !== "function" || siteRouteAvailable(route))
    && (typeof siteEntityLinkable !== "function" || siteEntityLinkable(kind))
  );

  if (refs.companies?.length) {
    const allowCompanyLink = canLinkRoute("company", "company");
    const companyCards = refs.companies.map((key) => {
      const comp = byCompany.get(key);
      if (!comp) return `<code>${escapeHtml(key)}</code>`;
      const iconHtml = typeof companyIconHtml === "function" ? companyIconHtml(comp) : "";
      const inner = `
        <span class="character-company-ref-icon">${iconHtml}</span>
        <span class="character-company-ref-copy"><strong>${escapeHtml(entityText(comp))}</strong><code>${escapeHtml(key)}</code></span>
      `;
      if (!allowCompanyLink) {
        return `<span class="character-company-ref-card is-static">${inner}</span>`;
      }
      return `<a class="character-company-ref-card" href="${escapeHtml(toUrl(`/company/${encodeURIComponent(key)}`))}">${inner}</a>`;
    }).join("");
    blocks.push(`<div class="character-ref-group"><h4>${escapeHtml(t("board.character.ref.companies", "关联公司"))}</h4><div class="character-content-links">${companyCards}</div></div>`);
  }

  if (refs.journals?.length) {
    const allowJournalLink = canLinkRoute("journal", "journal");
    const pills = refs.journals.map((id) => {
      const je = journalEntries.find((j) => (j.id || j.script_key) === id);
      const label = je ? (je.locales?.[localeRuntime.current === "zh-Hans" ? "zhHans" : "en"]?.name || je.locales?.en?.name || id) : id;
      if (!allowJournalLink) {
        return `<span class="character-content-link is-static"><strong>${escapeHtml(label)}</strong><code>${escapeHtml(id)}</code></span>`;
      }
      return `<a class="character-content-link" href="${escapeHtml(toUrl(`/journal/${encodeURIComponent(id)}`))}"><strong>${escapeHtml(label)}</strong><code>${escapeHtml(id)}</code></a>`;
    }).join("");
    blocks.push(`<div class="character-ref-group"><h4>${escapeHtml(t("board.character.ref.journals", "关联日志"))}</h4><div class="character-content-links">${pills}</div></div>`);
  }

  if (refs.events?.length) {
    const allowEventLink = canLinkRoute("event", "event");
    const pills = refs.events.map((id) => {
      const ev = eventByKey.get(id);
      const label = ev ? (ev.locales?.[localeRuntime.current === "zh-Hans" ? "zhHans" : "en"]?.title || ev.locales?.en?.title || id) : id;
      if (!allowEventLink) {
        return `<span class="character-content-link is-static"><strong>${escapeHtml(label)}</strong><code>${escapeHtml(id)}</code></span>`;
      }
      return `<a class="character-content-link" href="${escapeHtml(toUrl(`/event/${encodeURIComponent(id)}`))}"><strong>${escapeHtml(label)}</strong><code>${escapeHtml(id)}</code></a>`;
    }).join("");
    blocks.push(`<div class="character-ref-group"><h4>${escapeHtml(t("board.character.ref.events", "关联事件"))}</h4><div class="character-content-links">${pills}</div></div>`);
  }

  if (refs.decisions?.length) {
    const allowDecisionLink = canLinkRoute("decision", "decision");
    const pills = refs.decisions.map((id) => {
      const dec = decisions.find((d) => (d.id || d.script_key) === id);
      const label = dec ? (dec.locales?.[localeRuntime.current === "zh-Hans" ? "zhHans" : "en"]?.name || dec.locales?.en?.name || id) : id;
      if (!allowDecisionLink) {
        return `<span class="character-content-link is-static"><strong>${escapeHtml(label)}</strong><code>${escapeHtml(id)}</code></span>`;
      }
      return `<a class="character-content-link" href="${escapeHtml(toUrl(`/decision/${encodeURIComponent(id)}`))}"><strong>${escapeHtml(label)}</strong><code>${escapeHtml(id)}</code></a>`;
    }).join("");
    blocks.push(`<div class="character-ref-group"><h4>${escapeHtml(t("board.character.ref.decisions", "关联决议"))}</h4><div class="character-content-links">${pills}</div></div>`);
  }

  if (!blocks.length) return "";
  return `<section class="character-detail-section">
    <h3>${escapeHtml(t("board.character.field.relations", "双向关联条目"))}</h3>
    <div class="character-ref-groups">${blocks.join("")}</div>
  </section>`;
}

/* ───────────────────────── 人物特质视图与详情 ───────────────────────── */

const CHARACTER_TRAIT_TIER_ROMAN = ["I", "II", "III", "IV", "V"];
let cachedTraitChainSource = null;
let cachedTraitChainByKey = new Map();

/** 根据 replace_keys 单向进阶关系建立同族特质等级链（跳过公共前置 inexperienced） */
function characterTraitChainMap() {
  if (cachedTraitChainSource === characterTraits) return cachedTraitChainByKey;
  cachedTraitChainSource = characterTraits;
  cachedTraitChainByKey = new Map();
  const byKey = new Map(characterTraits.map((tr) => [tr.key, tr]));
  const adj = new Map();
  const isUpgradableEdge = (lowKey, highKey) => {
    if (!lowKey || !highKey || lowKey === "inexperienced" || highKey === "inexperienced") return false;
    const low = byKey.get(lowKey);
    const high = byKey.get(highKey);
    if (!low || !high) return false;
    return (high.replace_keys || []).includes(lowKey) && !(low.replace_keys || []).includes(highKey);
  };
  for (const tr of characterTraits) {
    for (const targetKey of tr.replace_keys || []) {
      if (!isUpgradableEdge(targetKey, tr.key)) continue;
      if (!adj.has(targetKey)) adj.set(targetKey, new Set());
      if (!adj.has(tr.key)) adj.set(tr.key, new Set());
      adj.get(targetKey).add(tr.key);
      adj.get(tr.key).add(targetKey);
    }
  }
  const visited = new Set();
  for (const key of adj.keys()) {
    if (visited.has(key)) continue;
    const comp = [];
    const queue = [key];
    visited.add(key);
    while (queue.length) {
      const cur = queue.shift();
      comp.push(byKey.get(cur));
      for (const next of adj.get(cur) || []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    comp.sort((a, b) => {
      if ((b.replace_keys || []).includes(a.key)) return -1;
      if ((a.replace_keys || []).includes(b.key)) return 1;
      return (a.value ?? 99) - (b.value ?? 99) || a.key.localeCompare(b.key);
    });
    if (comp.length >= 2) {
      for (const item of comp) cachedTraitChainByKey.set(item.key, comp);
    }
  }
  return cachedTraitChainByKey;
}

function characterTraitTypeLabel(type) {
  const hit = CHARACTER_TRAIT_TYPE_OPTIONS.find(([key]) => key === type);
  return hit ? t(hit[1], hit[2]) : String(type || "");
}

function characterTraitCardHtml(trait) {
  const name = characterTraitName(trait);
  const vcHtml = characterVcDlcIconHtml(trait);
  return `<button class="character-trait-card" type="button" data-character-trait-key="${escapeHtml(trait.key)}" aria-current="${String(state.selectedCharacterTrait === trait.key)}" title="${escapeHtml(name)}">
    ${vcHtml ? `<span class="character-trait-card-vc">${vcHtml}</span>` : ""}
    <span class="character-trait-card-icon">
      <img src="${escapeHtml(trait.icon)}" alt="${escapeHtml(name)}" loading="lazy" onerror="this.remove()">
    </span>
    <strong class="character-trait-card-name">${escapeHtml(name)}</strong>
  </button>`;
}

function characterTraitGridHtml(filteredTraits) {
  if (!filteredTraits.length) {
    return `<div class="character-trait-grid"><p class="empty">${escapeHtml(t("search.noResults"))}</p></div>`;
  }
  const chainMap = characterTraitChainMap();
  const visibleSet = new Set(filteredTraits.map((tr) => tr.key));
  const emitted = new Set();
  const blocks = [];

  for (const trait of filteredTraits) {
    if (emitted.has(trait.key)) continue;
    const chain = chainMap.get(trait.key);
    const activeMembers = chain ? chain.filter((member) => visibleSet.has(member.key)) : [];
    if (activeMembers.length >= 2) {
      for (const member of activeMembers) emitted.add(member.key);
      if (typeof getSiteManifest === "function" && getSiteManifest().features?.singleRowTraitFamily) {
        const count = activeMembers.length;
        const spanClass = count <= 8 ? `is-span-${count}` : "is-span-full";
        blocks.push(`<div class="character-trait-family-group ${spanClass}" data-trait-family="${escapeHtml(activeMembers[0].key)}" data-trait-group-size="${count}">
          ${activeMembers.map((member) => characterTraitCardHtml(member)).join("")}
        </div>`);
      } else {
        const span = Math.min(3, activeMembers.length);
        blocks.push(`<div class="character-trait-family-group is-span-${span}" data-trait-family="${escapeHtml(activeMembers[0].key)}">
          ${activeMembers.map((member) => characterTraitCardHtml(member)).join("")}
        </div>`);
      }
    } else {
      emitted.add(trait.key);
      blocks.push(characterTraitCardHtml(trait));
    }
  }

  return `<div class="character-trait-grid">${blocks.join("")}</div>`;
}

function characterTraitCompactListRowHtml(trait, tierRoman = "") {
  const name = characterTraitName(trait);
  const vcHtml = characterVcDlcIconHtml(trait);
  const holderCount = Number(trait.character_count || 0);
  return `<button class="character-trait-list-item" type="button" data-character-trait-key="${escapeHtml(trait.key)}" aria-current="${String(state.selectedCharacterTrait === trait.key)}" title="${escapeHtml(name)}">
    ${tierRoman ? `<span class="character-trait-list-tier">${escapeHtml(tierRoman)}</span>` : ""}
    <span class="character-trait-list-icon">
      <img src="${escapeHtml(trait.icon)}" alt="" loading="lazy" onerror="this.remove()">
    </span>
    <span class="character-trait-list-copy">
      <strong class="character-trait-list-name">${escapeHtml(name)}</strong>
      <small class="character-trait-list-type">${escapeHtml(characterTraitTypeLabel(trait.type))}</small>
    </span>
    <span class="character-trait-list-tail">
      ${vcHtml}
      ${holderCount > 0 ? `<small class="character-trait-list-count">${localizedNumber(holderCount)}</small>` : ""}
    </span>
  </button>`;
}

function characterTraitCompactListHtml(filteredTraits) {
  if (!filteredTraits.length) {
    return `<div class="character-trait-compact-list"><p class="empty">${escapeHtml(t("search.noResults"))}</p></div>`;
  }
  const chainMap = characterTraitChainMap();
  const visibleSet = new Set(filteredTraits.map((tr) => tr.key));
  const emitted = new Set();
  const blocks = [];

  for (const trait of filteredTraits) {
    if (emitted.has(trait.key)) continue;
    const chain = chainMap.get(trait.key);
    const activeMembers = chain ? chain.filter((member) => visibleSet.has(member.key)) : [];
    if (activeMembers.length >= 2) {
      for (const member of activeMembers) emitted.add(member.key);
      blocks.push(`<div class="character-trait-list-family" data-trait-family="${escapeHtml(activeMembers[0].key)}">
        ${activeMembers.map((member) => {
          const fullIdx = chain.indexOf(member);
          const tierRoman = CHARACTER_TRAIT_TIER_ROMAN[fullIdx] || String(fullIdx + 1);
          return characterTraitCompactListRowHtml(member, tierRoman);
        }).join("")}
      </div>`);
    } else {
      emitted.add(trait.key);
      blocks.push(characterTraitCompactListRowHtml(trait));
    }
  }

  return `<div class="character-trait-compact-list">${blocks.join("")}</div>`;
}

function renderCharacterTraitDetail(trait) {
  if (!trait) return `<p class="empty">${escapeHtml(t("search.noResults"))}</p>`;
  const name = characterTraitName(trait);
  const desc = characterTraitDesc(trait);
  const modifierBlocks = CHARACTER_TRAIT_MODIFIER_SCOPES.map(([scopeKey, msgKey, fallback, iconPaths]) => {
    const list = trait.modifiers?.[scopeKey] || [];
    if (!list.length) return "";
    const iconsHtml = (iconPaths || []).map((src) => `<img class="character-trait-scope-heading-icon" src="${src}" alt="" aria-hidden="true">`).join("");
    return `<div class="character-trait-mod-group">
      <h4>${iconsHtml}<span>${escapeHtml(t(msgKey, fallback))}</span></h4>
      ${modifierPills(list)}
    </div>`;
  }).filter(Boolean).join("");

  const toUrl = (routePath) => (typeof buildAppUrl === "function" ? buildAppUrl(routePath) : `#${routePath}`);
  const chain = characterTraitChainMap().get(trait.key);
  const tierSwitcherHtml = chain?.length >= 2
    ? `<nav class="character-trait-tier-switcher" aria-label="${escapeHtml(t("board.characterTrait.tierChain", "进阶等级"))}">
        <span class="character-trait-tier-switcher-label">${escapeHtml(t("board.characterTrait.tierChain", "进阶等级"))}</span>
        <div class="character-trait-tier-switcher-list">
          ${chain.map((member, idx) => {
            const memberName = characterTraitName(member);
            const tierRoman = CHARACTER_TRAIT_TIER_ROMAN[idx] || String(idx + 1);
            const active = member.key === trait.key;
            return `<a class="character-trait-tier-link${active ? " is-active" : ""}" href="${escapeHtml(toUrl(`/character/traits/${encodeURIComponent(member.key)}`))}"${active ? ' aria-current="page"' : ""}>
              <span class="character-trait-tier-num">${escapeHtml(tierRoman)}</span>
              <img class="character-trait-tier-icon" src="${escapeHtml(member.icon)}" alt="" onerror="this.remove()">
              <span>${escapeHtml(memberName)}</span>
            </a>`;
          }).join("")}
        </div>
      </nav>`
    : "";

  const replaceLinks = (trait.replace_keys || []).map((k) => {
    const target = characterTraitByKey.get(k);
    const label = characterTraitName(k);
    return target
      ? `<a class="pill tag-pill tag-trait character-trait-pill" data-concept-kind="characterTrait" data-concept-key="${escapeHtml(k)}" data-concept-label="${escapeHtml(label)}" href="${escapeHtml(toUrl(`/character/traits/${encodeURIComponent(k)}`))}">${target.icon ? `<img class="character-trait-pill-icon" src="${escapeHtml(target.icon)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<span>${escapeHtml(label)}</span></a>`
      : `<code>${escapeHtml(k)}</code>`;
  }).join("");

  const replacedByLinks = (trait.replaced_by_keys || []).map((k) => {
    const target = characterTraitByKey.get(k);
    const label = characterTraitName(k);
    return target
      ? `<a class="pill tag-pill tag-trait character-trait-pill" data-concept-kind="characterTrait" data-concept-key="${escapeHtml(k)}" data-concept-label="${escapeHtml(label)}" href="${escapeHtml(toUrl(`/character/traits/${encodeURIComponent(k)}`))}">${target.icon ? `<img class="character-trait-pill-icon" src="${escapeHtml(target.icon)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<span>${escapeHtml(label)}</span></a>`
      : `<code>${escapeHtml(k)}</code>`;
  }).join("");

  let interpreterHtml = "";
  if (typeof renderParadoxConditionCardHtml === "function") {
    const condSections = [];
    if (trait.possible_raw) {
      condSections.push({ key: "possible", title: t("board.characterTrait.possible", "获取条件"), raw: trait.possible_raw, scope: "character" });
    }
    const condCard = condSections.length ? renderParadoxConditionCardHtml({ sections: condSections, scope: "character" }) : "";
    let weightCard = "";
    if (trait.weight_raw) {
      if (String(trait.weight_raw).trim().startsWith("{") && typeof renderParadoxWeightBlockHtml === "function") {
        weightCard = renderParadoxWeightBlockHtml({
          title: t("board.characterTrait.weight", "生成权重"),
          raw: `join_weight = ${trait.weight_raw}`,
          scope: "character",
          key: "weight",
        });
      } else {
        weightCard = `<div class="character-trait-scalar-weight"><span>${escapeHtml(t("board.characterTrait.weight", "生成权重"))}</span><strong>${escapeHtml(String(trait.weight_raw))}</strong></div>`;
      }
    }
    if (condCard || weightCard) {
      interpreterHtml = `<section class="character-detail-section">
        <h3>${escapeHtml(t("board.characterTrait.rules", "获取条件与权重"))}</h3>
        <div class="character-condition-blocks">${condCard}${weightCard}</div>
      </section>`;
    }
  }

  const holders = characterRecords
    .filter((ch) => (ch.traits || []).includes(trait.key))
    .sort((left, right) => {
      const lp = characterHasPortrait(left) ? 1 : 0;
      const rp = characterHasPortrait(right) ? 1 : 0;
      if (lp !== rp) return rp - lp;
      const lname = characterDisplayName(left);
      const rname = characterDisplayName(right);
      return localizedCompare(lname, rname) || (left.key || "").localeCompare(right.key || "");
    });
  const holdersHtml = holders.map((ch) => {
    const displayName = characterDisplayName(ch);
    const holderHref = typeof buildAppUrl === "function" ? buildAppUrl(`/character/${encodeURIComponent(ch.key)}`) : `#/character/${encodeURIComponent(ch.key)}`;
    return `<a class="character-trait-holder-card" href="${escapeHtml(holderHref)}" data-concept-kind="character" data-concept-key="${escapeHtml(ch.key)}" data-concept-label="${escapeHtml(displayName)}">
      ${characterBadgeHtml(ch, "is-mini")}
      <span class="character-trait-holder-name">${escapeHtml(displayName)}</span>
    </a>`;
  }).join("");
  const holdersSectionHtml = holders.length
    ? `<details class="character-trait-holders" open>
        <summary class="character-trait-holders-summary">
          <span class="character-trait-holders-title">${escapeHtml(t("board.characterTrait.holders", "持有此特质的历史人物"))} (${localizedNumber(holders.length)})</span>
          <button class="character-filter-jump-btn" type="button" data-filter-by-trait="${escapeHtml(trait.key)}">${escapeHtml(t("board.characterTrait.filterCharacters", "在人物列表筛选"))}</button>
        </summary>
        <div class="character-trait-holders-grid">${holdersHtml}</div>
      </details>`
    : `<section class="character-detail-section">
        <div class="character-section-head-row">
          <h3>${escapeHtml(t("board.characterTrait.holders", "持有此特质的历史人物"))} (${localizedNumber(0)})</h3>
        </div>
        <span class="empty">${escapeHtml(t("ui.none"))}</span>
      </section>`;

  const breadcrumbHtml = `<div class="character-detail-nav">
    <button class="detail-back-button character-back-button" type="button" data-character-detail-back="traits">
      <img class="lucide-icon" src="assets/lucide/icons/arrow-left.svg" alt="" aria-hidden="true">
      <span class="character-trait-back-label-wide">${escapeHtml(t("board.characterTrait.backToWall", "返回图标墙"))}</span>
      <span class="character-trait-back-label-narrow">${escapeHtml(t("board.characterTrait.backToList", "返回特质列表"))}</span>
    </button>
    <span class="character-detail-crumb">${escapeHtml(t("nav.character", "人物"))} / ${escapeHtml(t("board.character.tab.traits", "人物特质"))} / ${escapeHtml(name)}</span>
  </div>`;

  const heroHtml = `<div class="character-detail-hero no-portrait is-trait-hero">
    <span class="character-trait-detail-icon"><img src="${escapeHtml(trait.icon)}" alt="" onerror="this.remove()"></span>
    <div class="character-detail-hero-body">
      <div class="character-hero-title-row">
        <h2>${escapeHtml(name)}</h2>
        ${victorianCenturyBadge(trait)}
      </div>
      <div class="character-hero-meta-row">
        <code class="character-hero-key">${escapeHtml(trait.key)}</code>
        <span class="character-trait-type-pill is-${escapeHtml(trait.type)}">${escapeHtml(characterTraitTypeLabel(trait.type))}</span>
        ${trait.value != null ? `<span class="character-appearance-pill">${escapeHtml(t("board.characterTrait.tierValue", { value: trait.value }, `等级 ${trait.value}`))}</span>` : ""}
      </div>
      ${desc ? `<p class="character-trait-desc">${escapeHtml(desc)}</p>` : ""}
    </div>
    <img class="character-hero-watermark" src="${escapeHtml(trait.icon)}" alt="" aria-hidden="true" onerror="this.remove()">
  </div>`;

  return `<article class="character-detail character-trait-detail">
    ${breadcrumbHtml}
    ${heroHtml}
    ${tierSwitcherHtml}
    ${modifierBlocks ? `<section class="character-detail-section"><h3>${escapeHtml(t("board.characterTrait.modifiers", "属性修正"))}</h3><div class="character-trait-mod-groups">${modifierBlocks}</div></section>` : ""}
    ${(replaceLinks || replacedByLinks) ? `<section class="character-detail-section">
      <h3>${escapeHtml(t("board.characterTrait.relations", "替换与互斥关系"))}</h3>
      ${replaceLinks ? `<div class="character-ref-group"><h4>${escapeHtml(t("board.characterTrait.replaces", "会替换 / 互斥以下特质"))}</h4><div class="link-list">${replaceLinks}</div></div>` : ""}
      ${replacedByLinks ? `<div class="character-ref-group"><h4>${escapeHtml(t("board.characterTrait.replacedBy", "会被以下高阶特质替换"))}</h4><div class="link-list">${replacedByLinks}</div></div>` : ""}
    </section>` : ""}
    ${interpreterHtml}
    ${holdersSectionHtml}
    ${trait.source_file ? `<section class="character-detail-section"><h3>${escapeHtml(t("board.character.field.sources", "游戏文件来源"))}</h3><code>${escapeHtml(trait.source_file)}</code></section>` : ""}
  </article>`;
}

/* ───────────────────────── 双向挂载辅助（国家 / 公司 / 内容） ───────────────────────── */

function characterMiniChipHtml(character, options = {}) {
  if (!character) return "";
  const name = characterDisplayName(character);
  const roleLabel = character.primary_role ? characterRoleLabel(character.primary_role) : "";
  const timeText = characterTimeWindowSummary(character);
  const metaParts = options.hideAppearance
    ? [roleLabel, timeText]
    : [characterAppearanceLabel(character.primary_appearance), roleLabel, timeText];
  const charHref = typeof buildAppUrl === "function" ? buildAppUrl(`/character/${encodeURIComponent(character.key)}`) : `#/character/${encodeURIComponent(character.key)}`;
  if (typeof siteEntityLinkable === "function" && !siteEntityLinkable("character")) {
    return `<span class="character-mini-chip is-static">
      ${characterBadgeHtml(character, "is-mini")}
      <span class="character-mini-chip-copy">
        <strong>${escapeHtml(name)}</strong>
        <small>${escapeHtml(metaParts.filter(Boolean).join(" · "))}</small>
      </span>
    </span>`;
  }
  return `<a class="character-mini-chip" href="${escapeHtml(charHref)}">
    ${characterBadgeHtml(character, "is-mini")}
    <span class="character-mini-chip-copy">
      <strong>${escapeHtml(name)}</strong>
      <small>${escapeHtml(metaParts.filter(Boolean).join(" · "))}</small>
    </span>
  </a>`;
}

function renderRelatedCharactersSectionHtml(kind, refKey) {
  if (!characterBoardAvailable() || !refKey) return "";
  const refMap = {
    company: characterRefs?.byCompany,
    journal: characterRefs?.byJournal,
    event: characterRefs?.byEvent,
    decision: characterRefs?.byDecision,
  }[kind];
  const keys = refMap?.[refKey] || [];
  const rows = keys.map((k) => byCharacter.get(k)).filter(Boolean);
  if (!rows.length) return "";
  const titleKey = kind === "company" ? "board.company.historicalExecutives" : "board.content.relatedCharacters";
  const titleFallback = kind === "company" ? "历史高管" : "关联人物";
  return `<section class="related-characters-section">
    <h3>${escapeHtml(t(titleKey, titleFallback))} (${localizedNumber(rows.length)})</h3>
    <div class="character-mini-chip-grid">${rows.map((ch) => characterMiniChipHtml(ch)).join("")}</div>
  </section>`;
}

function renderCountryCharactersTabHtml(country) {
  if (!country || !characterBoardAvailable()) return "";
  const bucket = characterRefs?.byCountry?.[country.tag] || { starting: [], template: [], event: [] };
  const groups = [
    ["starting", "board.character.appearance.starting", "1836 开局在场", bucket.starting || []],
    ["template", "board.character.appearance.template", "历史模板（条件登场）", bucket.template || []],
    ["event", "board.character.appearance.eventInline", "事件或日志生成", bucket.event || []],
  ];
  const total = groups.reduce((sum, [, , , keys]) => sum + keys.length, 0);
  if (!total) {
    return `<h3>${escapeHtml(t("board.country.tabs.characters", "人物"))}</h3>
      <p class="empty">${escapeHtml(t("board.country.charactersEmpty", "该国家暂无收录的历史人物模板或事件角色。"))}</p>`;
  }
  const sectionsHtml = groups.map(([key, msgKey, fallback, keys]) => {
    const list = keys.map((k) => byCharacter.get(k)).filter(Boolean);
    if (!list.length) return "";
    return `<details class="country-characters-group" open>
      <summary><span>${escapeHtml(t(msgKey, fallback))}</span><strong>${localizedNumber(list.length)}</strong></summary>
      <div class="character-mini-chip-grid">${list.map((ch) => characterMiniChipHtml(ch, { hideAppearance: true })).join("")}</div>
    </details>`;
  }).filter(Boolean).join("");

  return `<h3>${escapeHtml(t("board.country.tabs.characters", "人物"))} (${localizedNumber(total)})</h3>
    <div class="country-characters-groups">${sectionsHtml}</div>`;
}
