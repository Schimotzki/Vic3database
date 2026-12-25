/*
 * Pdx Interpreter v3 — Module 03: Scope Context State Machine & Entity Pills
 *
 * Manages Clausewitz scope transitions (country / state / ig / character / building / treaty...)
 * across Trigger / Weight / Effect modalities and resolves game entities into design-language pills.
 */
import {
  PDX_DLC_FEATURE_KEYS,
  PDX_INVARIANT_PAIR_KEYS,
  PDX_KIND_COLOR,
  pdxCode,
  pdxEsc,
  pdxIsRootRef,
  pdxLoc,
  pdxSanitizeInlineLoc,
  pdxStripPrefix,
  pdxZ,
} from "./02-tables-and-i18n.mjs";

const PDX_MODES = Object.freeze({
  TRIGGER: "trigger",
  WEIGHT: "weight",
  EFFECT: "effect",
  SHARED: "shared",
});

function pdxCreateContext(options = {}) {
  const scope = options.scope || "country";
  return {
    mode: options.mode || PDX_MODES.TRIGGER,
    company: options.company || null,
    entity: options.entity || options.company || null,
    scope,
    rootScope: options.rootScope || scope,
    ownerLabel: options.ownerLabel || "",
    inOrBranch: Boolean(options.inOrBranch),
    knownPairSigs: options.knownPairSigs || null,
    richTooltipLinks: Boolean(options.richTooltipLinks),
    expandLogicTooltips: Boolean(options.expandLogicTooltips),
    selfEntityKey: String(options.selfEntityKey || ""),
    shownRelatedIds: options.shownRelatedIds || new Set(),
  };
}

function pdxChildCtx(ctx, scope, extra = {}) {
  const sameRoot = scope === ctx.scope;
  return {
    ...ctx,
    scope,
    ownerLabel: "",
    inOrBranch: false,
    knownPairSigs: sameRoot ? ctx.knownPairSigs : null,
    ...extra,
  };
}

function pdxExtendKnownFacts(ctx, nodes) {
  const next = new Set(ctx.knownPairSigs || []);
  for (const n of nodes || []) {
    if (n.kind === "pair" && !n.used && PDX_INVARIANT_PAIR_KEYS.has(n.key) && n.op === "=") {
      next.add(`${ctx.scope}:${n.key}=${pdxStripPrefix(n.value)}`);
    }
  }
  return next.size ? { ...ctx, knownPairSigs: next } : ctx;
}

function pdxConceptIcon(file) {
  return `<img class="pdx-ico-img" src="assets/concept-icons/${file}" alt="" loading="lazy">`;
}

function pdxImg(src) {
  return `<img class="pdx-ico-img" src="${pdxEsc(src)}" alt="" loading="lazy" onerror="this.remove()">`;
}

function pdxAssetTable(name) {
  const scope = typeof window !== "undefined" ? window : globalThis;
  return scope[name] || {};
}

const pdxSearchIdxCache = new WeakMap();
function pdxGetSearchIdxMap() {
  const scope = typeof window !== "undefined" ? window : globalThis;
  const idx = scope.VIC3_SEARCH_INDEX;
  if (!idx || !Array.isArray(idx.entries)) return null;
  let map = pdxSearchIdxCache.get(idx);
  if (!map) {
    map = new Map();
    for (const entry of idx.entries) {
      if (entry?.id && entry.names) map.set(entry.id, entry);
    }
    pdxSearchIdxCache.set(idx, map);
  }
  return map;
}

function pdxSearchIndexLabel(prefix, key) {
  if (!key) return "";
  const entry = pdxGetSearchIdxMap()?.get(`${prefix}:${key}`);
  const names = entry?.names;
  if (!names) return "";
  return pdxZ(names["zh-Hans"] || names.en || "", names.en || names["zh-Hans"] || "");
}

function pdxSearchIndexAliases(prefix, key) {
  if (!key) return [];
  const aliases = pdxGetSearchIdxMap()?.get(`${prefix}:${key}`)?.aliases;
  if (!aliases) return [];
  const list = pdxZ(aliases["zh-Hans"], aliases.en);
  return Array.isArray(list) ? list : [];
}

const PDX_COUNTRY_SHORT_ZH_ALIASES = {
  USA: ["美国"],
  FRA: ["法国"],
  GBR: ["英国"],
  GER: ["德国"],
  RUS: ["俄国"],
  TUR: ["奥斯曼"],
  MUG: ["莫卧儿帝国", "莫卧儿"],
  BIC: ["英属东印度公司", "东印度公司"],
  DEI: ["荷属东印度"],
};

function pdxPrettyKey(key) {
  return String(key || "")
    .replace(/^(state_trait_|ig_trait_|ig_|ideology_|law_type:|law_|building_|bg_|pm_|je_|modifier_|movement_|decree_|institution_|lobby_|wargoal_)/, "")
    .replace(/_/g, " ");
}

function pdxResolveEntity(kind, rawKey, ctx) {
  const key = pdxStripPrefix(rawKey);
  const company = ctx?.company;
  const out = { key, label: "", icon: "", href: "", conceptKind: kind, tag: "" };
  const name = (entity) => (typeof entityText === "function" && entity ? entityText(entity) : "");

  if (kind === "country") {
    const tag = key.toUpperCase();
    const country = typeof byTag !== "undefined" ? byTag.get(tag) : null;
    const ref = [...(company?.referenced_countries || []), ...(company?.related_countries || [])].find((item) => (item.tag || item.key) === tag);
    const msgLabel = typeof translateMessage === "function" ? translateMessage(`country:${tag}.name`, "") : "";
    out.tag = tag;
    out.label = name(country) || name(ref) || pdxSearchIndexLabel("country", tag) || msgLabel || "";
    out.href = `#/country/${encodeURIComponent(tag)}`;
    out.key = tag;
    return out;
  }
  if (kind === "state") {
    const obj = typeof byStateRegion !== "undefined" ? byStateRegion.get(key) : null;
    const ref = (company?.referenced_state_regions || []).find((item) => item.key === key)
      || (company?.preferred_headquarters || []).find((item) => item.key === key);
    const msgLabel = typeof translateMessage === "function" ? translateMessage(`state_region:${key}.name`, "") : "";
    out.label = name(obj) || name(ref) || pdxSearchIndexLabel("state_region", key) || msgLabel || pdxLoc(key) || pdxPrettyKey(key);
    out.icon = pdxConceptIcon("state.png");
    out.href = `#/state-region/${encodeURIComponent(key)}`;
    out.conceptKind = "stateRegion";
    return out;
  }
  if (kind === "strategicRegion") {
    const obj = typeof byStrategicRegion !== "undefined" ? byStrategicRegion.get(key) : null;
    const ref = (company?.referenced_strategic_regions || []).find((item) => item.key === key);
    out.label = name(obj) || name(ref) || pdxSearchIndexLabel("strategic_region", key) || pdxLoc(key) || pdxPrettyKey(key);
    out.icon = pdxConceptIcon("active_interest.png");
    out.href = `#/strategic-region/${encodeURIComponent(key)}`;
    return out;
  }
  if (kind === "geographicRegion") {
    const obj = typeof byGeographicRegion !== "undefined" ? byGeographicRegion.get(key) : null;
    const ref = (company?.referenced_geographic_regions || []).find((item) => item.key === key);
    out.label = name(obj) || name(ref) || pdxSearchIndexLabel("geographic_region", key) || pdxLoc(key) || pdxPrettyKey(key);
    out.icon = pdxConceptIcon("maplist_btn.png");
    out.href = `#/geographic-region/${encodeURIComponent(key)}`;
    return out;
  }
  if (kind === "stateTrait") {
    const obj = typeof stateTraitByKey !== "undefined" ? stateTraitByKey.get(key) : null;
    out.label = name(obj) || pdxLoc(key) || pdxPrettyKey(key);
    // the trait's own `icon` field is authoritative (e.g. burmese_teak uses resources_lumber); the key-derived name is only a fallback
    const iconFile = String(obj?.icon || "").split(/[\\/]/).pop().replace(/\.dds$/i, "") || key.replace(/^state_trait_/, "");
    out.icon = pdxImg(`assets/state-traits/${iconFile}.png`);
    return out;
  }
  if (kind === "building") {
    const obj = typeof buildingByKey !== "undefined" ? buildingByKey.get(key) : null;
    const record = typeof buildingRecordByKey !== "undefined" ? buildingRecordByKey.get(key) : null;
    const ref = [...(company?.building_types || []), ...(company?.extension_building_types || []), ...(company?.referenced_buildings || [])]
      .find((item) => item.key === key);
    out.label = name(obj) || name(record) || name(ref) || pdxSearchIndexLabel("building", key) || pdxLoc(key) || pdxPrettyKey(key);
    const iconPath = record?.icon?.site_path || (typeof buildingIconFileByKey !== "undefined" && buildingIconFileByKey[key] ? `assets/buildings/${buildingIconFileByKey[key]}` : "");
    if (iconPath) out.icon = pdxImg(iconPath);
    if ((typeof siteViewAvailable !== "function" || siteViewAvailable("building"))
      && (typeof economyBoardAvailable !== "function" || economyBoardAvailable("building"))) {
      out.href = `#/building/${encodeURIComponent(key)}`;
    }
    return out;
  }
  if (kind === "good") {
    const obj = (typeof goodByKey !== "undefined" && goodByKey.get(key)) || (typeof prestigeGoodByKey !== "undefined" && prestigeGoodByKey.get(key)) || null;
    out.label = name(obj) || pdxSearchIndexLabel("goods", key) || pdxSearchIndexLabel("prestigeGood", key) || pdxLoc(key) || pdxPrettyKey(key);
    const iconPath = obj?.icon?.site_path || (key.startsWith("prestige_good_") ? "" : `assets/goods/${encodeURIComponent(key)}.webp`);
    if (iconPath) out.icon = pdxImg(iconPath);
    if ((typeof siteViewAvailable !== "function" || siteViewAvailable("goods"))
      && (typeof economyBoardAvailable !== "function" || economyBoardAvailable("goods"))) {
      out.href = `#/goods/${encodeURIComponent(key)}`;
    }
    return out;
  }
  if (kind === "company") {
    const obj = typeof byCompany !== "undefined" ? byCompany.get(key) : null;
    out.label = name(obj) || pdxSearchIndexLabel("company", key) || pdxLoc(key) || pdxPrettyKey(key);
    if (obj && typeof companyIconPath === "function") {
      const path = companyIconPath(obj.icon);
      if (path) out.icon = pdxImg(path);
    }
    out.href = `#/company/${encodeURIComponent(key)}`;
    return out;
  }
  if (kind === "law") {
    const obj = typeof lawByKey !== "undefined" ? lawByKey.get(key) : null;
    out.label = name(obj) || pdxSearchIndexLabel("law", key) || pdxLoc(key) || pdxPrettyKey(key);
    if (obj && typeof lawIconHtml === "function") out.icon = lawIconHtml(obj, "pdx-ico-img");
    out.href = `#/law/${encodeURIComponent(key)}`;
    return out;
  }
  if (kind === "lawAmendment") {
    const obj = typeof amendmentByKey !== "undefined" ? amendmentByKey.get(key) : null;
    out.label = name(obj) || pdxSearchIndexLabel("law_amendment", key) || pdxLoc(key) || pdxPrettyKey(key);
    out.href = `#/law/amendments/${encodeURIComponent(key)}`;
    return out;
  }
  if (kind === "technology") {
    const obj = typeof technologyByKey !== "undefined" ? technologyByKey.get(key) : null;
    const ref = [...(company?.required_technologies || []), ...(company?.ai_will_do_technologies || [])].find((item) => item.key === key);
    out.label = name(obj) || name(ref) || pdxSearchIndexLabel("technology", key) || pdxLoc(key) || pdxPrettyKey(key);
    if (obj && typeof technologyIconHtml === "function") out.icon = technologyIconHtml(obj, "pdx-ico-img");
    out.href = `#/technology/${encodeURIComponent(key)}`;
    return out;
  }
  if (kind === "interestGroup") {
    const obj = typeof byInterestGroup !== "undefined" ? byInterestGroup.get(key) : null;
    out.label = name(obj) || pdxSearchIndexLabel("interest_group", key) || pdxLoc(key) || pdxPrettyKey(key);
    if (obj && typeof interestGroupIconHtml === "function") out.icon = interestGroupIconHtml(obj, "pdx-ico-img");
    if (typeof siteViewAvailable !== "function" || siteViewAvailable("interest-group")) {
      out.href = `#/interest-group/${encodeURIComponent(key)}`;
    }
    return out;
  }
  if (kind === "igTrait") {
    const obj = typeof interestGroupTraitByKey !== "undefined" ? interestGroupTraitByKey.get(key) : null;
    out.label = name(obj) || pdxSearchIndexLabel("interest_group_trait", key) || pdxLoc(key) || pdxPrettyKey(key);
    const iconFile = String(obj?.icon || "").split(/[\\/]/).pop().replace(/\.dds$/i, ".png") || `${key.replace(/^ig_trait_/, "")}.png`;
    if (iconFile && iconFile !== ".png") out.icon = pdxImg(`assets/interest-group-traits/${iconFile}`);
    out.conceptKind = "interestGroupTrait";
    return out;
  }
  if (kind === "institution") {
    out.label = pdxLoc(key) || pdxPrettyKey(key);
    out.icon = pdxConceptIcon("schools.png");
    return out;
  }
  if (kind === "decree") {
    out.label = pdxLoc(key) || pdxPrettyKey(key);
    return out;
  }
  if (kind === "party") {
    const partyKey = /_party$/.test(key) ? key : `${key}_party`;
    const stem = partyKey.replace(/_party$/, "");
    const obj = typeof parties !== "undefined" ? parties.find((item) => item.key === partyKey) : null;
    out.key = partyKey;
    out.label = name(obj) || pdxSearchIndexLabel("party", partyKey) || pdxLoc(partyKey) || pdxLoc(`party_${stem}`) || pdxLoc(`party_${stem}s`) || pdxPrettyKey(stem);
    out.icon = pdxImg(`assets/political-parties/${partyKey}.webp`);
    if ((typeof siteViewAvailable !== "function" || siteViewAvailable("party"))
      && (typeof partyBoardAvailable !== "function" || partyBoardAvailable())) {
      out.href = `#/party/${encodeURIComponent(partyKey)}`;
    }
    return out;
  }
  if (kind === "ideology") {
    const ideoKey = key.replace(/^ideology_/, "ideology_");
    const obj = typeof ideologyByKey !== "undefined" ? ideologyByKey.get(ideoKey) : null;
    out.label = name(obj) || pdxSearchIndexLabel("ideology", ideoKey) || pdxLoc(ideoKey) || pdxPrettyKey(ideoKey);
    if (obj && typeof ideologyIconHtml === "function") out.icon = ideologyIconHtml(obj, "pdx-ico-img");
    if (typeof siteViewAvailable !== "function" || siteViewAvailable("ideology")) {
      out.href = `#/ideology/${encodeURIComponent(ideoKey)}`;
    }
    return out;
  }
  if (kind === "culture") {
    const obj = typeof byCulture !== "undefined" ? byCulture.get(key) : null;
    const ref = (company?.referenced_cultures || []).find((item) => item.key === key);
    const msgLabel = typeof translateMessage === "function" ? translateMessage(`culture:${key}.name`, "") : "";
    out.label = name(obj) || name(ref) || pdxSearchIndexLabel("culture", key) || msgLabel || pdxLoc(key) || pdxPrettyKey(key);
    out.icon = pdxConceptIcon("state_homelands.png");
    out.href = `#/culture/${encodeURIComponent(key)}`;
    return out;
  }
  if (kind === "cultureTrait") {
    const obj = (typeof cultureTraitByKey !== "undefined" && cultureTraitByKey.get(key)) || (typeof cultureTraitGroupByKey !== "undefined" && cultureTraitGroupByKey.get(key)) || null;
    const msgLabel = typeof translateMessage === "function"
      ? (translateMessage(`culture_trait:${key}.name`, "") || translateMessage(`culture_trait_group:${key}.name`, ""))
      : "";
    out.label = name(obj) || pdxSearchIndexLabel("culture_trait", key) || msgLabel || pdxLoc(key) || pdxPrettyKey(key);
    out.icon = pdxConceptIcon("culture_icon.png");
    return out;
  }
  if (kind === "religion") {
    const obj = typeof religionByKey !== "undefined" ? religionByKey.get(key) : null;
    out.label = name(obj) || pdxSearchIndexLabel("religion", key) || pdxLoc(key) || pdxPrettyKey(key);
    const iconFile = String(obj?.icon_source || "").split(/[\\/]/).pop().replace(/\.dds$/i, ".webp");
    if (iconFile) out.icon = pdxImg(`assets/event-icons/religion_icons/${iconFile}`);
    if (typeof siteViewAvailable !== "function" || siteViewAvailable("religion")) {
      out.href = `#/religion/${encodeURIComponent(key)}`;
    }
    return out;
  }
  if (kind === "military") {
    out.label = pdxLoc(key) || pdxPrettyKey(key);
    if (key.startsWith("ship_type_")) out.icon = pdxImg(`assets/ship-types/${key}.webp`);
    else if (key.startsWith("combat_unit_type_")) out.icon = pdxImg(`assets/combat-units/${key}.webp`);
    else if (key.startsWith("mobilization_option_")) out.icon = pdxImg(`assets/mobilization-options/${key}.webp`);
    return out;
  }
  if (kind === "event") {
    const obj = typeof eventByKey !== "undefined" ? eventByKey.get(key) : null;
    const rawTitle = (typeof eventText === "function" && obj ? eventText(obj, "title", key) : "") || pdxSearchIndexLabel("event", key) || "";
    const locTitle = pdxLoc(key);
    out.label = pdxSanitizeInlineLoc(locTitle || rawTitle) || key;
    if (typeof eventIconUrl === "function" && obj) {
      const iconUrl = eventIconUrl(obj);
      if (iconUrl) out.icon = pdxImg(iconUrl);
    }
    if ((typeof siteViewAvailable !== "function" || siteViewAvailable("event"))
      && (typeof eventBoardAvailable !== "function" || eventBoardAvailable())) {
      out.href = `#/event/${encodeURIComponent(key)}`;
    }
    return out;
  }
  if (kind === "character") {
    const obj = typeof byCharacter !== "undefined" ? byCharacter.get(key) : null;
    out.label = name(obj) || pdxSearchIndexLabel("character", key) || pdxLoc(key) || pdxPrettyKey(key);
    out.icon = pdxConceptIcon("character.png");
    const validChars = pdxAssetTable("PDX_SCRIPT_LOC").validCharacters;
    const inCatalog = obj ? true : (validChars ? Boolean(validChars[key]) : true);
    if (inCatalog
      && (typeof siteViewAvailable !== "function" || siteViewAvailable("character"))
      && typeof characterBoardAvailable === "function" && characterBoardAvailable()) {
      out.href = `#/character/${encodeURIComponent(key)}`;
    }
    return out;
  }
  if (kind === "characterTrait") {
    const obj = typeof characterTraitByKey !== "undefined" ? characterTraitByKey.get(key) : null;
    out.label = name(obj) || pdxSearchIndexLabel("characterTrait", key) || pdxLoc(key) || pdxPrettyKey(key);
    if (obj?.icon) out.icon = pdxImg(obj.icon);
    if ((typeof siteViewAvailable !== "function" || siteViewAvailable("character"))
      && typeof characterBoardAvailable === "function" && characterBoardAvailable()) {
      out.href = `#/character/traits/${encodeURIComponent(key)}`;
    }
    return out;
  }
  if (kind === "journal") {
    // journals are not loaded on the company route, so name and icon come from the generated asset table
    out.label = pdxSanitizeInlineLoc(pdxSearchIndexLabel("journal", key) || pdxLoc(key)) || pdxPrettyKey(key);
    const icon = pdxAssetTable("PDX_JOURNAL_ICONS")[key];
    if (icon) out.icon = pdxImg(icon);
    out.href = `#/journal/${encodeURIComponent(key)}`;
    return out;
  }
  if (kind === "modifier") {
    out.label = pdxLoc(key) || pdxPrettyKey(key);
    const file = pdxAssetTable("PDX_MODIFIER_ICONS")[key];
    if (file) out.icon = pdxImg(`assets/modifier-icons/${file}.png`);
    return out;
  }
  if (kind === "dlc") {
    const dlcKey = PDX_DLC_FEATURE_KEYS[key] || (/^dlc\d+$/i.test(key) ? key.toLowerCase() : "");
    const dlcList = typeof characterDlcOptions !== "undefined" ? characterDlcOptions : (typeof companyDlcOptions !== "undefined" ? companyDlcOptions : []);
    const option = dlcList.find((item) => item.key === dlcKey) || null;
    out.key = dlcKey || key;
    out.label = dlcKey && typeof t === "function" ? t(`enum.companyDlc.${dlcKey}`) : key;
    if (dlcKey) out.icon = pdxImg(`assets/dlc/${option?.icon || `${dlcKey}.png`}`);
    return out;
  }
  if (kind === "treaty") {
    out.label = pdxLoc(key) || pdxPrettyKey(key);
    out.icon = pdxConceptIcon("diplomatic_treaties.png");
    return out;
  }
  if (kind === "article") {
    const list = (typeof data !== "undefined" && Array.isArray(data?.treatyArticles)) ? data.treatyArticles : [];
    const obj = list.find((item) => item.key === key);
    out.label = name(obj) || pdxLoc(key) || pdxPrettyKey(key);
    out.icon = pdxConceptIcon("diplomatic_treaties.png");
    return out;
  }
  if (kind === "powerBloc") {
    out.label = pdxLoc(key) || pdxPrettyKey(key);
    out.icon = pdxConceptIcon("all_powerblocs.png");
    return out;
  }
  if (kind === "decision") {
    const obj = typeof decisions !== "undefined" ? decisions.find((item) => (item.id || item.script_key) === key) : null;
    const rawDecLabel = (typeof decisionText === "function" && obj ? decisionText(obj, "name", "") : "") || pdxSearchIndexLabel("decision", key) || pdxLoc(key);
    out.label = pdxSanitizeInlineLoc(rawDecLabel) || pdxPrettyKey(key);
    if (typeof siteViewAvailable !== "function" || siteViewAvailable("decision")) {
      out.href = `#/decision/${encodeURIComponent(key)}`;
    }
    return out;
  }
  if (
    kind === "buildingGroup"
    || kind === "productionMethod"
    || kind === "politicalMovement"
    || kind === "popType"
    || kind === "subjectType"
    || kind === "diplomaticAction"
    || kind === "politicalLobby"
    || kind === "warGoal"
  ) {
    const listMap = {
      diplomaticAction: typeof data !== "undefined" ? data?.diplomaticActions : null,
    };
    const obj = Array.isArray(listMap[kind]) ? listMap[kind].find((item) => item.key === key) : null;
    const extraLoc = kind === "warGoal" ? pdxLoc(`war_goal_${key}`) : "";
    out.label = name(obj) || pdxLoc(key) || extraLoc || pdxPrettyKey(key);
    if (kind === "diplomaticAction" && obj) {
      out.icon = pdxImg(`assets/diplomatic-actions/${key}.webp`);
    }
    if (kind === "popType") {
      const popObj = typeof popTypeByKey !== "undefined" ? popTypeByKey.get(key) : null;
      if (popObj) out.label = name(popObj) || out.label;
      if (ctx?.rootScope === "pop") {
        out.icon = pdxImg(`assets/pops/${key}.webp`);
        if ((typeof siteViewAvailable !== "function" || siteViewAvailable("pop"))
          && typeof popBoardAvailable === "function" && popBoardAvailable()) {
          out.href = `#/qualifications/professions/${encodeURIComponent(key)}`;
        }
      }
    }
    return out;
  }
  out.label = pdxLoc(key) || pdxPrettyKey(key);
  return out;
}

function pdxDynamicEntityRefHtml(trimmedRaw, kind, ctx = null) {
  if (!trimmedRaw) return "";
  const isPopRoot = ctx?.rootScope === "pop";
  if (/^(?:scope|var|global_var|flag):/i.test(trimmedRaw)) return pdxCode(trimmedRaw);
  if (/^(?:root\.)?primary_culture$/i.test(trimmedRaw)) return `<span class="pdx-token">${pdxZ("本国主流文化", "primary culture")}</span>`;
  if (/^owner\.primary_culture$/i.test(trimmedRaw)) return `<span class="pdx-token">${pdxZ("所属国家的主流文化", "owner's primary culture")}</span>`;
  if (/^prev\.primary_culture$/i.test(trimmedRaw)) return `<span class="pdx-token">${pdxZ("上一对象的主流文化", "previous scope's primary culture")}</span>`;
  if (/^this\.primary_culture$/i.test(trimmedRaw)) return `<span class="pdx-token">${pdxZ("当前对象的主流文化", "current primary culture")}</span>`;
  if (/^root\.religion$/i.test(trimmedRaw)) {
    return `<span class="pdx-token">${isPopRoot ? pdxZ("该人群的宗教", "this pop's religion") : pdxZ("本国国教", "state religion")}</span>`;
  }
  if (/^root\.owner$/i.test(trimmedRaw)) {
    return `<span class="pdx-token">${pdxZ("所属国家", "root owner country")}</span>`;
  }
  if (kind === "law" && /^scope:law$/i.test(trimmedRaw)) {
    return `<span class="pdx-token">${pdxZ("当前法律", "this law")}</span>`;
  }
  if (/^scope:actor$/i.test(trimmedRaw) || (kind === "country" && /^actor$/i.test(trimmedRaw))) {
    return `<span class="pdx-token">${pdxZ("当前国家", "this country")}</span>`;
  }
  if (/^prev\.religion$/i.test(trimmedRaw)) {
    return `<span class="pdx-token">${isPopRoot ? pdxZ("该人群的宗教", "this pop's religion") : pdxZ("上一对象的宗教", "previous scope's religion")}</span>`;
  }
  if (/^this\.religion$/i.test(trimmedRaw)) return `<span class="pdx-token">${pdxZ("当前对象的宗教", "current religion")}</span>`;
  if (/^root\.culture$/i.test(trimmedRaw)) {
    return `<span class="pdx-token">${isPopRoot ? pdxZ("该人群的文化", "this pop's culture") : pdxZ("本国主流文化", "root culture")}</span>`;
  }
  if (/^prev\.culture$/i.test(trimmedRaw)) {
    return `<span class="pdx-token">${isPopRoot ? pdxZ("该人群的文化", "this pop's culture") : pdxZ("上一对象的文化", "previous scope's culture")}</span>`;
  }
  if (/^this\.culture$/i.test(trimmedRaw)) return `<span class="pdx-token">${pdxZ("当前对象的文化", "current culture")}</span>`;
  if (/^(?:(?:owner|root|prev|this)\.)?currently_enacting_law(?:\.type)?$/i.test(trimmedRaw)) {
    return `<span class="pdx-token">${pdxZ("当前正在颁布的法律", "currently enacting law")}</span>`;
  }
  if (/^prev$/i.test(trimmedRaw)) return `<span class="pdx-token">${pdxZ("上一作用域对象", "previous scope")}</span>`;
  if (/^root$/i.test(trimmedRaw)) return `<span class="pdx-token">${pdxZ("本国", "this country")}</span>`;
  if (/^this$/i.test(trimmedRaw)) return `<span class="pdx-token">${pdxZ("当前对象", "current scope")}</span>`;
  if (/^owner$/i.test(trimmedRaw)) return `<span class="pdx-token">${pdxZ("所属国家", "the owner")}</span>`;
  if (kind !== "event" && trimmedRaw.includes(".")) return pdxCode(trimmedRaw);
  return "";
}

function pdxPill(kind, rawKey, ctx, overrideLabel = "") {
  const trimmedRaw = String(rawKey ?? "").trim();
  const dynHtml = pdxDynamicEntityRefHtml(trimmedRaw, kind, ctx);
  if (dynHtml) return dynHtml;
  const info = pdxResolveEntity(kind, rawKey, ctx);
  if (!info.key) return "";
  const color = PDX_KIND_COLOR[kind] || 11;
  const rawLabel = info.label || info.key;
  const label = /[\[#]/.test(rawLabel) ? (pdxSanitizeInlineLoc(rawLabel) || rawLabel) : rawLabel;
  const rawDisp = overrideLabel || label;
  const dispLabel = /[\[#]/.test(rawDisp) ? (pdxSanitizeInlineLoc(rawDisp) || rawDisp) : rawDisp;
  const attrs = typeof conceptDataAttributes === "function" && info.conceptKind
    ? ` ${conceptDataAttributes({ kind: info.conceptKind, key: info.key, label })}`
    : "";
  const inner = `${info.icon || ""}${info.tag ? `<span class="pdx-tag">${pdxEsc(info.tag)}</span>` : ""}${info.tag && dispLabel === info.key ? "" : `<span class="pdx-pill-text">${pdxEsc(dispLabel)}</span>`}`;
  let href = info.href || "";
  if (href && href.startsWith("#/") && typeof siteRouteAvailable === "function") {
    const routeSeg = href.replace(/^#\/?/, "").split("?")[0].split("/")[0];
    if (!siteRouteAvailable(routeSeg)) href = "";
  }
  if (href) return `<a class="pdx-pill pdx-c${color}" href="${pdxEsc(href)}"${attrs}>${inner}</a>`;
  return `<span class="pdx-pill pdx-c${color}"${attrs}>${inner}</span>`;
}

/** A country reference: c:TAG, or this/root/owner relative to the current rootScope. */
function pdxCountryRefHtml(raw, ctx) {
  const value = String(raw || "").trim();
  if (/^c:/i.test(value)) return pdxPill("country", value, ctx);
  // a bare 3-letter TAG (was_formed_from = PRU, exists = ...) is a country too
  if (/^[A-Z][A-Z0-9]{2}$/.test(value)) return pdxPill("country", value, ctx);
  if (pdxIsRootRef(value)) return `<span class="pdx-token">${pdxZ("本国", "this country")}</span>`;
  if (/^owner$/i.test(value)) return `<span class="pdx-token">${pdxZ("所属国家", "the owner")}</span>`;
  if (/^root\.owner$/i.test(value)) return `<span class="pdx-token">${pdxZ("所属国家", "root owner")}</span>`;
  if (/^(?:scope:)?actor$/i.test(value)) return `<span class="pdx-token">${pdxZ("目标国家", "target country")}</span>`;
  if (/^scope:overlord$/i.test(value)) return `<span class="pdx-token">${pdxZ("宗主国", "overlord")}</span>`;
  if (/^top_overlord$/i.test(value)) return `<span class="pdx-token">${pdxZ("最高宗主国", "top overlord")}</span>`;
  return pdxCode(value);
}

/** Inline static-modifier stat breakdown when `ctx.entity` (e.g. an event option) carries pre-extracted `modifiers`. */
function pdxOptionModifierEffectsNoteHtml(modName, ctx) {
  const cleanName = pdxStripPrefix(modName);
  const list = ctx?.entity?.modifiers;
  if (!cleanName || !Array.isArray(list) || !list.length) return "";
  const hit = list.find((m) => m && m.name === cleanName && Array.isArray(m.effects) && m.effects.length > 0);
  if (!hit) return "";
  const parts = hit.effects.map((eff) => {
    const key = String(eff?.key || "");
    const embeddedLoc = pdxZ(
      eff?.locales?.zhHans || eff?.locales?.en || "",
      eff?.locales?.en || eff?.locales?.zhHans || "",
    );
    const fromMsg = eff?.loc && typeof translateMessage === "function" ? translateMessage(eff.loc, "") : "";
    const fallbackLabel = typeof t === "function"
      ? t("board.event.unnamedModifier", pdxZ("未命名修正项", "Unnamed modifier"))
      : pdxZ("未命名修正项", "Unnamed modifier");
    const label = embeddedLoc || fromMsg || pdxLoc(key) || pdxLoc(`modifier_${key}`) || fallbackLabel;
    const rawVal = eff?.value_raw;
    const num = Number(rawVal);
    let valText = String(rawVal ?? "");
    if (String(rawVal ?? "").trim() !== "" && Number.isFinite(num)) {
      const pct = key.endsWith("_mult")
        || key.endsWith("_success_add")
        || key.endsWith("_attraction_mult")
        || key.endsWith("_pol_str_mult");
      const displayed = pct ? Math.round(num * 10000) / 100 : num;
      const numFormatted = typeof localizedNumber === "function" ? localizedNumber(displayed) : String(displayed);
      valText = `${displayed > 0 ? "+" : ""}${numFormatted}${pct ? "%" : ""}`;
    }
    return `${pdxEsc(label)} <strong>${pdxEsc(valText)}</strong>`;
  });
  return `<span class="pdx-muted">${pdxZ(" — ", " — ")}${parts.join(pdxZ("；", "; "))}</span>`;
}

function pdxLookupVarSources(varName, selfEntityKey = "") {
  const clean = pdxStripPrefix(String(varName || "").replace(/^"|"$/g, ""));
  const list = pdxAssetTable("PDX_SCRIPT_LOC").varSources?.[clean];
  if (!Array.isArray(list)) return [];
  return selfEntityKey ? list.filter((pair) => pair[1] !== selfEntityKey) : list;
}

function pdxLookupLocEntities(locKey) {
  const clean = String(locKey || "").replace(/^"|"$/g, "").trim();
  const list = pdxAssetTable("PDX_SCRIPT_LOC").locEntities?.[clean];
  return Array.isArray(list) ? list : [];
}

function pdxRelatedPillsNoteHtml(pairs, ctx, matchedIds = null) {
  if (!Array.isArray(pairs) || !pairs.length) return "";
  const seen = new Set();
  const pills = [];
  for (const [kind, rawKey] of pairs) {
    const key = kind === "country" ? pdxStripPrefix(rawKey).toUpperCase() : pdxStripPrefix(rawKey);
    const id = `${kind}:${key}`;
    if (!key || seen.has(id) || (matchedIds && matchedIds.has(id)) || ctx?.shownRelatedIds?.has(id)) continue;
    seen.add(id);
    ctx?.shownRelatedIds?.add(id);
    const html = pdxPill(kind, rawKey, ctx);
    if (html) pills.push(html);
    if (pills.length >= 3) break;
  }
  if (!pills.length) return "";
  const sep = pdxZ("、", ", ");
  return `<span class="pdx-related-note"><span class="pdx-related-label">${pdxZ("关联：", "Related:")}</span>${pills.join(`<span class="pdx-related-sep">${sep}</span>`)}</span>`;
}

const PDX_AST_PAIR_KIND_MAP = {
  has_template: "character",
  is_template_used: "character",
  set_heir: "character",
  has_trait: "characterTrait",
  add_trait: "characterTrait",
  remove_trait: "characterTrait",
  owns_entire_state_region: "state",
  owns_treaty_port_in: "state",
  state_region: "state",
  region: "strategicRegion",
  strategic_region: "strategicRegion",
  has_interest_marker_in_region: "strategicRegion",
  is_doing_piracy_in_region: "strategicRegion",
  is_in_geographic_region: "geographicRegion",
  has_state_trait: "stateTrait",
  add_state_trait: "stateTrait",
  remove_state_trait: "stateTrait",
  is_company_type: "company",
  has_company: "company",
  has_law: "law",
  has_law_or_variant: "law",
  is_enacting_law: "law",
  activate_law: "law",
  enact_law: "law",
  start_enactment: "law",
  can_enact_law: "law",
  has_journal_entry: "journal",
  journal_entry: "journal",
  has_technology_researched: "technology",
  can_research: "technology",
  add_technology_researched: "technology",
  add_technology_progress: "technology",
  has_building: "building",
  is_building_type: "building",
  country_has_building_type_monopoly: "building",
  remove_building: "building",
  start_building_construction: "building",
  leading_producer_of: "good",
  has_cultural_obsession: "good",
  has_addiction: "good",
  add_banned_goods: "good",
  remove_banned_goods: "good",
  is_interest_group_type: "interestGroup",
  has_ruling_interest_group: "interestGroup",
  is_party_type: "party",
  PARTY: "party",
  has_ideology: "ideology",
  add_character_ideology: "ideology",
  set_core_ideology: "ideology",
  country_has_primary_culture: "culture",
  has_culture: "culture",
  country_has_state_religion: "religion",
  has_modifier: "modifier",
  add_modifier: "modifier",
  remove_modifier: "modifier",
  add_enactment_modifier: "modifier",
  trigger_event: "event",
};

const PDX_PREFIX_KIND_LIST = [
  [/^c:([A-Z0-9]{3})$/i, "country"],
  [/^s:(STATE_[A-Z0-9_]+)$/i, "state"],
  [/^sr:(region_[a-z0-9_]+)$/i, "strategicRegion"],
  [/^company_type:([a-z0-9_]+)$/i, "company"],
  [/^law_type:([a-z0-9_]+)$/i, "law"],
  [/^(?:bt|b):([a-z0-9_]+)$/i, "building"],
  [/^(?:g|mg|sg):([a-z0-9_]+)$/i, "good"],
  [/^ig:([a-z0-9_]+)$/i, "interestGroup"],
  [/^py:([a-z0-9_]+)$/i, "party"],
  [/^(?:i|ideology):([a-z0-9_]+)$/i, "ideology"],
  [/^cu:([a-z0-9_]+)$/i, "culture"],
  [/^(?:rel|religion):([a-z0-9_]+)$/i, "religion"],
  [/^je:([a-z0-9_]+)$/i, "journal"],
];

function pdxExtractAstEntityPairs(nodes, selfEntityKey = "") {
  const out = [];
  const seen = new Set();
  const add = (kind, rawVal) => {
    const clean = kind === "country" ? pdxStripPrefix(rawVal).toUpperCase() : pdxStripPrefix(rawVal);
    if (!clean || clean === selfEntityKey || /^(?:yes|no|root|this|prev|from|owner)$/i.test(clean)) return;
    if (kind !== "event" && clean.includes(".")) return;
    const id = `${kind}:${clean}`;
    if (!seen.has(id)) {
      seen.add(id);
      out.push([kind, clean]);
    }
  };
  const checkToken = (tok) => {
    const s = String(tok || "").trim();
    if (!s || /^(?:scope|var|global_var|flag):/i.test(s)) return;
    for (const [re, kind] of PDX_PREFIX_KIND_LIST) {
      const m = s.match(re);
      if (m) { add(kind, m[1]); return; }
    }
  };
  const walk = (list, parentKey = "") => {
    for (const n of list || []) {
      checkToken(n.key);
      if (n.kind === "pair") {
        const val = String(n.value || "").replace(/^"|"$/g, "").trim();
        checkToken(val);
        const mapped = PDX_AST_PAIR_KIND_MAP[n.key];
        if (mapped && !/^(?:scope|var|global_var|flag):/i.test(val)) {
          add(mapped, val);
        } else if ((n.key === "was_formed_from" || n.key === "exists") && /^[A-Z][A-Z0-9]{2}$/.test(val)) {
          add("country", val);
        } else if (n.key === "type") {
          if (parentKey === "add_journal_entry" || parentKey === "has_journal_entry") add("journal", val);
          else if (parentKey === "add_amendment" || parentKey === "has_amendment") add("lawAmendment", val);
          else if (parentKey === "create_building") add("building", val);
        } else if (n.key === "name") {
          if (parentKey === "add_modifier" || parentKey === "add_enactment_modifier") add("modifier", val);
          else if (parentKey === "has_variable" || parentKey === "has_global_variable") {
            for (const [sk, sv] of pdxLookupVarSources(val, selfEntityKey)) add(sk, sv);
          }
        } else if (n.key === "id" && parentKey === "trigger_event") {
          add("event", val);
        } else if (n.key === "has_variable" || n.key === "has_global_variable") {
          for (const [sk, sv] of pdxLookupVarSources(val, selfEntityKey)) add(sk, sv);
        } else if ((n.key === "text" && parentKey === "custom_tooltip") || n.key === "custom_tooltip" || n.key === "custom_tooltip_no_bullet" || n.key === "custom_label") {
          for (const [lk, lv] of pdxLookupLocEntities(val)) add(lk, lv);
        }
      } else if (n.kind === "block") {
        walk(n.children, n.key);
      }
    }
  };
  walk(nodes, "");
  return out;
}

function pdxLinkifyTextWithEntitiesHtml(plainText, entityPairs, ctx) {
  const src = String(plainText ?? "");
  const matchedIds = new Set();
  if (!src || !Array.isArray(entityPairs) || !entityPairs.length) {
    return { html: pdxEsc(src), matchedIds };
  }
  const candidates = [];
  const seenPhrase = new Set();
  const pushCand = (phrase, kind, key, id, override = "") => {
    const p = String(phrase || "").trim();
    if (!p || seenPhrase.has(p)) return;
    const isAscii = /^[\x00-\x7F]+$/.test(p);
    const minLen = isAscii ? 3 : (kind === "good" ? 1 : 2);
    if (p.length < minLen) return;
    seenPhrase.add(p);
    candidates.push({ phrase: p, isAscii, kind, key, id, override });
    if (/[‑–—]/.test(p)) {
      const asciiHyphen = p.replace(/[‑–—]/g, "-");
      if (!seenPhrase.has(asciiHyphen)) {
        seenPhrase.add(asciiHyphen);
        candidates.push({ phrase: asciiHyphen, isAscii: /^[\x00-\x7F]+$/.test(asciiHyphen), kind, key, id, override });
      }
    }
  };
  for (const [kind, rawKey] of entityPairs) {
    const info = pdxResolveEntity(kind, rawKey, ctx);
    if (!info.key || !info.label || info.label === info.key) continue;
    const id = `${kind}:${info.key}`;
    pushCand(info.label, kind, rawKey, id, "");
    if (kind === "country") {
      for (const alias of pdxSearchIndexAliases("country", info.key)) {
        pushCand(alias, kind, rawKey, id, alias);
      }
      for (const shortZh of (pdxZ(PDX_COUNTRY_SHORT_ZH_ALIASES[info.key], null) || [])) {
        pushCand(shortZh, kind, rawKey, id, shortZh);
      }
    } else if (kind === "character") {
      const zhSegs = info.label.split(/[·•]/).map((s) => s.trim()).filter(Boolean);
      if (zhSegs.length > 1) {
        const last = zhSegs[zhSegs.length - 1];
        if (last.length >= 2) pushCand(last, kind, rawKey, id, last);
      }
      const enSegs = info.label.split(/\s+/).map((s) => s.trim()).filter(Boolean);
      if (enSegs.length > 1) {
        let last = enSegs[enSegs.length - 1];
        if (/^(?:I|II|III|IV|V|VI|Jr\.?|Sr\.?)$/i.test(last) && enSegs.length > 2) {
          last = enSegs[enSegs.length - 2];
        }
        if (last.length >= 4 && !/^(?:von|van|de|del|la|le|al|el|bin|ibn|the)$/i.test(last)) {
          pushCand(last, kind, rawKey, id, last);
        }
      }
    }
  }
  if (!candidates.length) return { html: pdxEsc(src), matchedIds };
  candidates.sort((a, b) => b.phrase.length - a.phrase.length);

  const isWordCh = (ch) => Boolean(ch) && /[A-Za-z0-9]/.test(ch);
  let outHtml = "";
  let lastIdx = 0;
  let i = 0;
  while (i < src.length) {
    let hit = null;
    for (const cand of candidates) {
      if (matchedIds.has(cand.id)) continue;
      if (i + cand.phrase.length > src.length) continue;
      if (!src.startsWith(cand.phrase, i)) continue;
      if (cand.isAscii) {
        if (isWordCh(src[i - 1]) || isWordCh(src[i + cand.phrase.length])) continue;
      }
      hit = cand;
      break;
    }
    if (hit) {
      if (i > lastIdx) outHtml += pdxEsc(src.slice(lastIdx, i));
      outHtml += pdxPill(hit.kind, hit.key, ctx, hit.override);
      matchedIds.add(hit.id);
      i += hit.phrase.length;
      lastIdx = i;
    } else {
      i += 1;
    }
  }
  if (lastIdx < src.length) outHtml += pdxEsc(src.slice(lastIdx));
  return { html: outHtml, matchedIds };
}

export {
  PDX_MODES,
  pdxCreateContext,
  pdxChildCtx,
  pdxExtendKnownFacts,
  pdxConceptIcon,
  pdxImg,
  pdxAssetTable,
  pdxPrettyKey,
  pdxResolveEntity,
  pdxDynamicEntityRefHtml,
  pdxPill,
  pdxCountryRefHtml,
  pdxOptionModifierEffectsNoteHtml,
  pdxLookupVarSources,
  pdxLookupLocEntities,
  pdxRelatedPillsNoteHtml,
  pdxExtractAstEntityPairs,
  pdxLinkifyTextWithEntitiesHtml,
};
