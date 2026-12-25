// 本文件自己的缓存后缀（来自 index.html 里 <script src="…?v=…"> 的 v 值）；页面里「没有自带后缀」的资源与动态脚本用它跟着换新网址。
const assetCacheToken = (() => {
  try { return new URL(document.currentScript?.src || "", location.href).searchParams.get("v") || ""; } catch { return ""; }
})();

function matchesRefSet(selectedSet, refs) {
  if (selectedSet.size === 0) return true;
  const keys = new Set((refs || []).map((item) => item.key));
  for (const key of selectedSet) {
    if (keys.has(key)) return true;
  }
  return false;
}

function countryTagPills(country) {
  return [
    victorianCenturyBadge(country),
    statusPills(country),
    tagPill(countryTypeTagLabel(country), "tag-type", "", `country-type:${countryTypeTagLabel(country)}`),
    tagPill(countryTierLabel(country.tier), "tag-tier", "", `country-tier:${country.tier || ""}`),
    groupedTraitPills(country.primaryCultureHeritageGroups, country.primaryCultureHeritages, "tag-heritage-group", "tag-heritage"),
    groupedTraitPills(country.primaryCultureLanguageGroups, country.primaryCultureLanguages, "tag-language-group", "tag-language"),
    refPills(country.primaryCultureTraditions, "tag-tradition"),
    refPills(country.locationStrategicRegions, "tag-region"),
  ].filter(Boolean).join("");
}

function statusPills(country) {
  const pills = [];
  if (country.existsAtStart === "是") pills.push(tagPill(t("board.country.status.startsInPlay"), "good", "", "country-status:start"));
  if (country.isReleasable === "是") pills.push(tagPill(t("board.country.status.releasable"), "tag-release", "", "country-status:releasable"));
  if (country.isMajorFormable === "是") pills.push(tagPill(t("board.country.status.majorFormable"), "warn", "", "country-formation:major"));
  else if (country.isMinorFormable === "是") pills.push(tagPill(t("board.country.status.minorFormable"), "warn", "", "country-formation:minor"));
  if (country.isSpecial === "是") pills.push(tagPill(t("board.country.status.special"), "special", "", "country-status:special"));
  if (country.isDualHeritage === "是") pills.push(tagPill(t("board.country.status.dualHeritage"), "tag-dual", "", "country-status:dual-heritage"));
  return pills.join("");
}

function groupedTraitPills(groups, traits, groupClass, traitClass) {
  const items = [];
  const traitsByGroup = new Map();
  const remaining = [];
  for (const trait of traits || []) {
    if (trait?.group_key) {
      if (!traitsByGroup.has(trait.group_key)) traitsByGroup.set(trait.group_key, []);
      traitsByGroup.get(trait.group_key).push(trait);
    } else if (trait?.key) {
      remaining.push(trait);
    }
  }
  const orderedGroups = [...(groups || [])].sort(groupClass.includes("heritage") ? sortHeritageGroupRef : sortRefByName);
  for (const group of orderedGroups) {
    if (!group?.key) continue;
    const label = entityText(group);
    const metadata = conceptTooltipMetadata(label, groupClass, "cultureTraitGroup", group.key);
    items.push(conceptPill({
      label,
      className: groupClass,
      title: group.key,
      kind: "cultureTraitGroup",
      key: group.key,
      category: metadata.category,
      description: metadata.description,
    }));
    items.push(victorianCenturyBadge(group));
    for (const trait of traitsByGroup.get(group.key) || []) {
      const label = entityText(trait);
      const metadata = conceptTooltipMetadata(label, traitClass, "cultureTrait", trait.key);
      items.push(conceptPill({
        label,
        className: traitClass,
        title: trait.key,
        kind: "cultureTrait",
        key: trait.key,
        category: metadata.category,
        description: metadata.description,
      }));
      items.push(victorianCenturyBadge(trait));
    }
    traitsByGroup.delete(group.key);
  }
  for (const traits of traitsByGroup.values()) {
    for (const trait of traits) {
      const label = entityText(trait);
      const metadata = conceptTooltipMetadata(label, traitClass, "cultureTrait", trait.key);
      items.push(conceptPill({
        label,
        className: traitClass,
        title: trait.key,
        kind: "cultureTrait",
        key: trait.key,
        category: metadata.category,
        description: metadata.description,
      }));
      items.push(victorianCenturyBadge(trait));
    }
  }
  for (const trait of remaining) {
    const label = entityText(trait);
    const metadata = conceptTooltipMetadata(label, traitClass, "cultureTrait", trait.key);
    items.push(conceptPill({
      label,
      className: traitClass,
      title: trait.key,
      kind: "cultureTrait",
      key: trait.key,
      category: metadata.category,
      description: metadata.description,
    }));
    items.push(victorianCenturyBadge(trait));
  }
  return items.join("");
}

function refPills(items, className) {
  return (items || []).map((item) => refConceptPill(item, className)).join("");
}

function limitedRefPills(items, className, limit = 10) {
  const refs = items || [];
  const visible = refs.slice(0, limit).map((item) => refConceptPill(item, className)).join("");
  const more = refs.length > limit ? tagPill(`另有 ${refs.length - limit} 项`, "tag-more") : "";
  return `${visible}${more}`;
}

function strategicRegionTagPills(region) {
  const regionName = strategicRegionName(region);
  return [
    victorianCenturyBadge(region),
    relationshipRefPills(region.starting_owners, "", "strategic-region-starting-owner", (label) => `“${regionName}”在1836年开局时由${label}拥有。`, 8),
    relationshipRefPills(region.homeland_cultures, "", "strategic-region-homeland-culture", (label) => `“${label}”在“${regionName}”拥有本土地域。`, 10),
  ].filter(Boolean).join("");
}

function geographicRegionTagPills(region) {
  const regionName = geographicRegionDisplayName(region);
  return [
    victorianCenturyBadge(region),
    relationshipRefPills(geographicRegionStrategicRegions(region), "tag-region", "geographic-region-strategic-region", () => `“${regionName}”包含该战略区域。`, 6),
    tagPill(`${geographicRegionStateRegions(region).length} 个地域`, "tag-muted", "", "geographic-region-state-region-count"),
  ].filter(Boolean).join("");
}

function tagTooltipMetadata(label, className, sourceKey, semanticKey) {
  const classKeys = String(className || "").split(/\s+/).filter(Boolean);
  const semanticPrefix = String(semanticKey || "").split(":")[0];
  const definitionKey = [semanticKey, semanticPrefix, sourceKey, ...classKeys]
    .find((key) => key && TAG_TOOLTIP_DEFINITIONS[key]);
  const definition = TAG_TOOLTIP_DEFINITIONS[definitionKey] || {};
  const defaults = TAG_TOOLTIP_DEFAULTS.tag || {};
  const key = semanticKey || sourceKey || label || "";
  const category = definition.categoryKey ? t(definition.categoryKey) : defaults.categoryKey ? t(defaults.categoryKey) : definition.category || defaults.category || "";
  const descriptionTemplate = definition.descriptionKey ? t(definition.descriptionKey) : defaults.descriptionKey ? t(defaults.descriptionKey) : definition.description || defaults.description;
  const description = formatTooltipDescription(descriptionTemplate, { label, key, category });
  return { key, category, description };
}

function conceptTooltipMetadata(label, className, kind, key) {
  const classKeys = String(className || "").split(/\s+/).filter(Boolean);
  const definitionKey = [key, kind, ...classKeys].find((candidate) => candidate && TAG_TOOLTIP_DEFINITIONS[candidate]);
  const definition = TAG_TOOLTIP_DEFINITIONS[definitionKey] || {};
  const defaults = TAG_TOOLTIP_DEFAULTS[kind] || {};
  if (!definition.category && !definition.categoryKey && !definition.description && !definition.descriptionKey && !defaults.category && !defaults.categoryKey && !defaults.description && !defaults.descriptionKey) return {};
  const category = definition.categoryKey ? t(definition.categoryKey) : defaults.categoryKey ? t(defaults.categoryKey) : definition.category || defaults.category || "";
  const descriptionTemplate = definition.descriptionKey ? t(definition.descriptionKey) : defaults.descriptionKey ? t(defaults.descriptionKey) : definition.description || defaults.description || "";
  const description = formatTooltipDescription(descriptionTemplate, { label, key, category });
  return { category, description };
}

function conceptDataAttributes({
  kind = "",
  key = "",
  label = "",
  search = "",
  category = "",
  description = "",
  secondaryDescription = "",
}) {
  const conceptKey = key || label || "";
  const conceptSearch = search || label || conceptKey;
  return [
    kind ? `data-concept-kind="${escapeHtml(kind)}"` : "",
    conceptKey ? `data-concept-key="${escapeHtml(conceptKey)}"` : "",
    label ? `data-concept-label="${escapeHtml(label)}"` : "",
    conceptSearch ? `data-concept-search="${escapeHtml(conceptSearch)}"` : "",
    category ? `data-concept-category="${escapeHtml(category)}"` : "",
    description ? `data-concept-description="${escapeHtml(description)}"` : "",
    secondaryDescription ? `data-concept-secondary-description="${escapeHtml(secondaryDescription)}"` : "",
  ].filter(Boolean).join(" ");
}

function conceptTag(label, kind = "", key = "", search = "", tooltipLabel = "") {
  if (!label) return "";
  const conceptKey = key || label;
  const resolvedTooltipLabel = tooltipLabel || label;
  const metadata = conceptTooltipMetadata(resolvedTooltipLabel, "", kind, conceptKey);
  const attrs = conceptDataAttributes({
    kind,
    key: conceptKey,
    label: resolvedTooltipLabel,
    search: search || resolvedTooltipLabel,
    category: metadata.category,
    description: metadata.description,
  });
  return `<span class="tag concept-tag" ${attrs}>${escapeHtml(label)}</span>`;
}

const RELIGION_ICON_FILE_OVERRIDES = {
  confucian: "confucianism.webp",
  oriental_orthodox: "coptic.webp",
};

const INTEREST_GROUP_ICON_FILE_OVERRIDES = {
  ig_intelligentsia: "intelligensia.webp",
};

function pillIconImgHtml(path, className = "pill-icon") {
  if (!path) return "";
  return `<img class="${escapeHtml(className)}" src="${escapeHtml(path)}" alt="" aria-hidden="true" loading="lazy" decoding="async" onerror="this.remove()">`;
}

function conceptPillIconHtml(kind, key, label = "") {
  if (!kind || !key || kind === "country") return "";
  if (kind === "stateRegion") return pillIconImgHtml("assets/concept-icons/state.png");
  if (kind === "strategicRegion") return pillIconImgHtml("assets/concept-icons/active_interest.png");
  if (kind === "geographicRegion") return pillIconImgHtml("assets/concept-icons/maplist_btn.png");
  if (kind === "institution") return pillIconImgHtml("assets/concept-icons/schools.png");
  if (kind === "powerBloc") return pillIconImgHtml("assets/concept-icons/all_powerblocs.png");
  if (kind === "treaty") return pillIconImgHtml("assets/concept-icons/diplomatic_treaties.png");
  if (kind === "character") return pillIconImgHtml("assets/concept-icons/character.png");
  if (kind === "culture") return pillIconImgHtml("assets/concept-icons/state_homelands.png");
  if (kind === "cultureTrait" || kind === "cultureTraitGroup") return pillIconImgHtml("assets/concept-icons/culture_icon.png");
  if (kind === "stateTrait") {
    const obj = typeof stateTraitByKey !== "undefined" ? stateTraitByKey.get(key) : null;
    const file = String(obj?.icon || "").split(/[\\/]/).pop().replace(/\.dds$/i, ".png")
      || `${key.replace(/^state_trait_/, "")}.png`;
    return file && file !== ".png" ? pillIconImgHtml(`assets/state-traits/${encodeURIComponent(file)}`) : "";
  }
  if (kind === "building") {
    const record = typeof buildingRecordByKey !== "undefined" ? buildingRecordByKey.get(key) : null;
    const path = record?.icon?.site_path
      || (typeof buildingIconFileByKey !== "undefined" && buildingIconFileByKey[key] ? `assets/buildings/${encodeURIComponent(buildingIconFileByKey[key])}` : "");
    return pillIconImgHtml(path);
  }
  if (kind === "prestigeGood") return pillIconImgHtml(prestigeGoodIconPath(key));
  if (kind === "goods") {
    if (key.startsWith("prestige_good_")) return pillIconImgHtml(prestigeGoodIconPath(key));
    const obj = typeof goodByKey !== "undefined" ? goodByKey.get(key) : null;
    const path = obj?.icon?.site_path || `assets/goods/${encodeURIComponent(key)}.webp`;
    return pillIconImgHtml(path);
  }
  if (kind === "company") {
    const obj = typeof byCompany !== "undefined" ? byCompany.get(key) : null;
    return pillIconImgHtml(companyIconPath(obj?.icon));
  }
  if (kind === "law") {
    const obj = typeof lawByKey !== "undefined" ? lawByKey.get(key) : null;
    if (obj?.icon) return lawIconHtml(obj, "pill-icon");
    if (key.startsWith("law_")) {
      const base = key.replace(/^law_/, "");
      return webpPreferredImageHtml({
        className: "pill-icon",
        path: `assets/laws/${encodeURIComponent(base)}.png`,
        alt: "",
        fallback: "this.remove()",
      });
    }
    return "";
  }
  if (kind === "interestGroup") {
    const obj = typeof byInterestGroup !== "undefined" ? byInterestGroup.get(key) : null;
    if (obj?.texture) {
      const path = interestGroupIconPath(obj.texture);
      return path ? pillIconImgHtml(path) : "";
    }
    const file = INTEREST_GROUP_ICON_FILE_OVERRIDES[key] || `${key.replace(/^ig_/, "")}.webp`;
    return pillIconImgHtml(`assets/interest-groups/${encodeURIComponent(file)}`);
  }
  if (kind === "interestGroupTrait") {
    const obj = typeof interestGroupTraitByKey !== "undefined" ? interestGroupTraitByKey.get(key) : null;
    const file = String(obj?.icon || "").split(/[\\/]/).pop().replace(/\.dds$/i, ".png")
      || `${key.replace(/^ig_trait_/, "")}.png`;
    return file && file !== ".png" ? pillIconImgHtml(`assets/interest-group-traits/${encodeURIComponent(file)}`) : "";
  }
  if (kind === "party") {
    const partyKey = /_party$/.test(key) ? key : `${key}_party`;
    return pillIconImgHtml(`assets/political-parties/${encodeURIComponent(partyKey)}.webp`);
  }
  if (kind === "treatyArticle") return pillIconImgHtml(`assets/treaty-articles/${encodeURIComponent(key)}.webp`);
  if (kind === "diplomaticAction") return pillIconImgHtml(`assets/diplomatic-actions/${encodeURIComponent(key)}.webp`);
  if (kind === "technology") {
    const obj = typeof technologyByKey !== "undefined" ? technologyByKey.get(key) : null;
    const fileName = fileBaseName(obj?.icon).replace(/\.dds$/i, ".webp");
    return fileName && fileName !== fileBaseName(obj?.icon) ? pillIconImgHtml(`assets/technologies/${encodeURIComponent(fileName)}`) : "";
  }
  if (kind === "combatUnit") return pillIconImgHtml(`assets/combat-units/${encodeURIComponent(key)}.webp`);
  if (kind === "shipType") return pillIconImgHtml(`assets/ship-types/${encodeURIComponent(key)}.webp`);
  if (kind === "shipModification") {
    const obj = typeof shipModificationByKey !== "undefined" ? shipModificationByKey.get(key) : null;
    return obj?.icon?.site_path ? pillIconImgHtml(obj.icon.site_path) : "";
  }
  if (kind === "mobilizationOption") return pillIconImgHtml(`assets/mobilization-options/${encodeURIComponent(key)}.webp`);
  if (kind === "military") {
    if (key.startsWith("ship_type_")) return pillIconImgHtml(`assets/ship-types/${encodeURIComponent(key)}.webp`);
    if (key.startsWith("combat_unit_type_")) return pillIconImgHtml(`assets/combat-units/${encodeURIComponent(key)}.webp`);
    if (key.startsWith("mobilization_option_")) return pillIconImgHtml(`assets/mobilization-options/${encodeURIComponent(key)}.webp`);
    return "";
  }
  if (kind === "ideology") {
    const obj = typeof ideologyByKey !== "undefined" ? ideologyByKey.get(key) : null;
    const path = obj?.icon ? ideologyIconPath(obj.icon) : "";
    return path ? webpPreferredImageHtml({ className: "pill-icon", path, alt: "", fallback: "this.remove()" }) : "";
  }
  if (kind === "characterTrait") {
    const obj = typeof characterTraitByKey !== "undefined" ? characterTraitByKey.get(key) : null;
    const path = obj?.icon || `assets/character-traits/${encodeURIComponent(key)}.webp`;
    return pillIconImgHtml(path);
  }
  if (kind === "characterRole") {
    if (typeof characterRoleIconPath === "function") return pillIconImgHtml(characterRoleIconPath(key));
    return pillIconImgHtml(`assets/character-roles/${encodeURIComponent(key)}.webp`);
  }
  if (kind === "religion") {
    const obj = typeof religionByKey !== "undefined" ? religionByKey.get(key) : null;
    const iconFile = String(obj?.icon_source || "").split(/[\\/]/).pop().replace(/\.dds$/i, ".webp")
      || RELIGION_ICON_FILE_OVERRIDES[key]
      || `${key}.webp`;
    return iconFile ? pillIconImgHtml(`assets/event-icons/religion_icons/${encodeURIComponent(iconFile)}`) : "";
  }
  if (kind === "journal") {
    const path = typeof window !== "undefined" ? window.PDX_JOURNAL_ICONS?.[key] : "";
    return pillIconImgHtml(path);
  }
  if (kind === "modifier") {
    const file = typeof window !== "undefined" ? window.PDX_MODIFIER_ICONS?.[key] : "";
    return file ? pillIconImgHtml(`assets/modifier-icons/${encodeURIComponent(file)}.png`) : "";
  }
  if (kind === "dlc") {
    const list = typeof characterDlcOptions !== "undefined" ? characterDlcOptions : (typeof companyDlcOptions !== "undefined" ? companyDlcOptions : []);
    const option = list.find((item) => item.key === key);
    return option?.icon ? pillIconImgHtml(`assets/dlc/${encodeURIComponent(option.icon)}`) : "";
  }
  return "";
}

function stripTrailingCountryTag(label, tag) {
  const text = String(label || "").trim();
  const code = String(tag || "").trim();
  if (!text || !code) return text;
  const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`\\s*[\\(（]${escaped}[\\)）]\\s*$`), "").trim();
}

function countryPillInnerHtml(tag, label) {
  const code = String(tag || "").trim();
  const name = stripTrailingCountryTag(label, code);
  if (!code) return escapeHtml(name || label || "");
  if (!name || name === code) return `<span class="pill-tag-code">${escapeHtml(code)}</span>`;
  return `<span class="pill-tag-code">${escapeHtml(code)}</span><span class="pill-label">${escapeHtml(name)}</span>`;
}

function conceptPill({
  label,
  className = "",
  title = "",
  hideNativeTitle = false,
  kind = "",
  key = "",
  href,
  noLink = false,
  search = "",
  category = "",
  description = "",
  secondaryDescription = "",
  html = "",
}) {
  if (!label && !html) return "";
  const classText = className ? ` ${className}` : "";
  const conceptKey = key || title || label || "";
  const displayLabel = kind === "country" && conceptKey ? (stripTrailingCountryTag(label, conceptKey) || conceptKey) : label;
  const manifest = typeof getSiteManifest === "function" ? getSiteManifest() : null;
  let resolvedHref = noLink ? "" : (href !== undefined ? href : conceptHref(kind, conceptKey));
  let filterFallbackAttrs = "";
  if (resolvedHref) {
    let routeSeg = "";
    let filterArg = "";
    if (resolvedHref.startsWith("#/")) {
      const segs = resolvedHref.replace(/^#\/?/, "").split("?")[0].split("/");
      routeSeg = segs[0] || "";
      filterArg = segs[1] ? decodeURIComponent(segs[1]) : "";
    } else if (resolvedHref.startsWith("/")) {
      const parsed = typeof parsePathnameSegments === "function" ? parsePathnameSegments(resolvedHref.split("?")[0]) : null;
      routeSeg = parsed?.parts?.[0] || "";
      filterArg = parsed?.parts?.[1] || "";
    }
    if (routeSeg && typeof siteRouteAvailable === "function" && !siteRouteAvailable(routeSeg)) {
      if (manifest?.entities?.fallbackMode === "filter-character" && (manifest.entities.filterRoutes || []).includes(routeSeg) && filterArg && (typeof datasetCapabilityAvailable !== "function" || datasetCapabilityAvailable(routeSeg))) {
        filterFallbackAttrs = ` data-filter-route="${escapeHtml(routeSeg)}" data-filter-key="${escapeHtml(filterArg)}" role="button" tabindex="0"`;
      }
      resolvedHref = "";
    }
  } else if (!noLink && kind && conceptKey && manifest?.entities?.fallbackMode === "filter-character") {
    const filterRouteByKind = {
      country: "country",
      culture: "culture",
      religion: "religion",
      ideology: "ideology",
      interestGroup: "interest-group",
    };
    const routeSeg = filterRouteByKind[kind] || "";
    if (routeSeg && (manifest.entities.filterRoutes || []).includes(routeSeg) && (typeof datasetCapabilityAvailable !== "function" || datasetCapabilityAvailable(routeSeg))) {
      filterFallbackAttrs = ` data-filter-route="${escapeHtml(routeSeg)}" data-filter-key="${escapeHtml(conceptKey)}" role="button" tabindex="0"`;
    }
  }
  const attrs = [
    `class="pill concept-pill${classText}"`,
    conceptDataAttributes({
      kind,
      key: conceptKey,
      label: displayLabel,
      search,
      category,
      description,
      secondaryDescription,
    }),
    filterFallbackAttrs.trim(),
    !resolvedHref && !filterFallbackAttrs && typeof siteDatasetUnavailableMessage === "function" && siteDatasetUnavailableMessage(kind)
      ? `title="${escapeHtml(siteDatasetUnavailableMessage(kind))}"`
      : "",
  ].filter(Boolean).join(" ");
  let content = html;
  if (!content) {
    if (kind === "country" && conceptKey) {
      content = countryPillInnerHtml(conceptKey, label);
    } else {
      const iconHtml = conceptPillIconHtml(kind, conceptKey, label);
      content = iconHtml ? `${iconHtml}<span class="pill-label">${escapeHtml(label)}</span>` : escapeHtml(label);
    }
  }
  if (resolvedHref) return `<a ${attrs} href="${escapeHtml(resolvedHref)}">${content}</a>`;
  return `<span ${attrs}>${content}</span>`;
}

function conceptHref(kind, key) {
  if (!key) return "";
  if (typeof siteEntityLinkable === "function" && !siteEntityLinkable(kind)) return "";
  if (!siteSearchKindAvailable(kind)) return "";
  const toUrl = (routePath) => (typeof buildAppUrl === "function" ? buildAppUrl(routePath) : `#${routePath}`);
  if (kind === "country") return toUrl(`/country/${encodeURIComponent(key)}`);
  if (kind === "culture") return toUrl(`/culture/${encodeURIComponent(key)}`);
  if (kind === "stateRegion") return toUrl(`/state-region/${encodeURIComponent(key)}`);
  if (kind === "strategicRegion") return toUrl(`/strategic-region/${encodeURIComponent(key)}`);
  if (kind === "geographicRegion") return toUrl(`/geographic-region/${encodeURIComponent(key)}`);
  if (kind === "company") return toUrl(`/company/${encodeURIComponent(key)}`);
  if (kind === "building") {
    if (typeof economyBoardAvailable === "function" && !economyBoardAvailable("building")) return "";
    return toUrl(`/building/${encodeURIComponent(key)}`);
  }
  if (kind === "goods" || kind === "prestigeGood") {
    if (typeof economyBoardAvailable === "function" && !economyBoardAvailable("goods")) return "";
    return toUrl(`/goods/${encodeURIComponent(key)}`);
  }
  if (kind === "interestGroup") return toUrl(`/interest-group/${encodeURIComponent(key)}`);
  if (kind === "party") {
    if (typeof partyBoardAvailable === "function" && !partyBoardAvailable()) return "";
    const partyKey = /_party$/.test(key) ? key : `${key}_party`;
    return toUrl(`/party/${encodeURIComponent(partyKey)}`);
  }
  if (kind === "ideology") return toUrl(`/ideology/${encodeURIComponent(key)}`);
  if (kind === "law") return toUrl(`/law/${encodeURIComponent(key)}`);
  if (kind === "lawAmendment") return toUrl(`/law/amendments/${encodeURIComponent(key)}`);
  if (kind === "technology") return toUrl(`/technology/${encodeURIComponent(key)}`);
  if (kind === "religion") return toUrl(`/religion/${encodeURIComponent(key)}`);
  if (kind === "journal") {
    if (typeof journalBoardAvailable === "function" && !journalBoardAvailable()) return "";
    return toUrl(`/journal/${encodeURIComponent(key)}`);
  }
  if (kind === "event") {
    if (typeof eventBoardAvailable === "function" && !eventBoardAvailable()) return "";
    return toUrl(`/event/${encodeURIComponent(key)}`);
  }
  if (kind === "decision") {
    if (typeof decisionBoardAvailable === "function" && !decisionBoardAvailable()) return "";
    return toUrl(`/decision/${encodeURIComponent(key)}`);
  }
  if (kind === "achievement") {
    if (typeof achievementBoardAvailable === "function" && !achievementBoardAvailable()) return "";
    return toUrl(`/achievement/${encodeURIComponent(key)}`);
  }
  if (kind === "character" || kind === "characterTrait") {
    if (typeof characterBoardAvailable !== "function" || !characterBoardAvailable()) return "";
    return kind === "character"
      ? toUrl(`/character/${encodeURIComponent(key)}`)
      : toUrl(`/character/traits/${encodeURIComponent(key)}`);
  }
  if (kind === "combatUnit" || kind === "mobilizationOption" || kind === "shipType" || kind === "shipModification") {
    if (typeof militaryBoardAvailable !== "function" || !militaryBoardAvailable()) return "";
    if (kind === "combatUnit") return toUrl(`/military/army/units/${encodeURIComponent(key)}`);
    if (kind === "mobilizationOption") return toUrl(`/military/army/mobilization/${encodeURIComponent(key)}`);
    if (kind === "shipType") return toUrl(`/military/navy/ships/${encodeURIComponent(key)}`);
    return toUrl(`/military/navy/modifications/${encodeURIComponent(key)}`);
  }
  return "";
}

function kindFromRef(item) {
  if (item?.tag) return "country";
  if (item?.id?.startsWith("country:")) return "country";
  if (item?.id?.startsWith("culture:")) return "culture";
  if (item?.id?.startsWith("state_region:")) return "stateRegion";
  if (item?.id?.startsWith("strategic_region:")) return "strategicRegion";
  if (item?.id?.startsWith("geographic_region:")) return "geographicRegion";
  if (item?.id?.startsWith("interest_group:")) return "interestGroup";
  if (item?.id?.startsWith("interest_group_trait:")) return "interestGroupTrait";
  if (item?.id?.startsWith("ideology:")) return "ideology";
  if (item?.id?.startsWith("law:")) return "law";
  if (item?.id?.startsWith("culture_trait_group:")) return "cultureTraitGroup";
  if (item?.id?.startsWith("culture_trait:")) return "cultureTrait";
  if (item?.id?.startsWith("building:")) return "building";
  if (item?.id?.startsWith("goods:") || item?.id?.startsWith("prestige_good:")) return "goods";
  if (item?.id?.startsWith("state_trait:")) return "stateTrait";
  return "";
}

function relationshipRefPills(items, className, semanticKey, description, limit = 10) {
  const refs = items || [];
  const relation = { semanticKey, description };
  const visible = refs.slice(0, limit).map((item) => refConceptPill(item, className, relation)).join("");
  const more = refs.length > limit ? tagPill(`另有 ${refs.length - limit} 项`, "tag-more") : "";
  return `${visible}${more}`;
}

function refConceptPill(item, className = "", relation = null) {
  if (!item) return "";
  const key = item.tag || item.key || "";
  const kind = kindFromRef(item) || inferConceptKind(key);
  const label = kind === "country"
    ? countryRefLabel(item)
    : kind === "strategicRegion"
    ? strategicRegionName(byStrategicRegion.get(key) || item)
    : kind === "geographicRegion"
      ? geographicRegionDisplayName(byGeographicRegion.get(key) || item)
    : entityText(item);
  const metadata = conceptTooltipMetadata(label, className, kind, key);
  const relationMetadata = relation?.semanticKey
    ? tagTooltipMetadata(label, className, "", relation.semanticKey)
    : null;
  const relationDescription = typeof relation?.description === "function"
    ? relation.description(label, item)
    : "";
  return conceptPill({
    label,
    className,
    title: key,
    kind,
    key,
    href: conceptHref(kind, key),
    category: relationMetadata?.category || metadata.category,
    description: relationDescription || relationMetadata?.description || metadata.description,
  });
}

function inferConceptKind(key) {
  if (!key) return "";
  if (byTag.has(key)) return "country";
  if (byCulture.has(key)) return "culture";
  if (byStateRegion.has(key)) return "stateRegion";
  if (byStrategicRegion.has(key)) return "strategicRegion";
  if (byGeographicRegion.has(key)) return "geographicRegion";
  if (byInterestGroup.has(key)) return "interestGroup";
  if (byParty.has(key)) return "party";
  if (interestGroupTraitByKey.has(key)) return "interestGroupTrait";
  if (ideologyByKey.has(key)) return "ideology";
  if (cultureTraitByKey.has(key)) return "cultureTrait";
  if (stateTraitByKey.has(key)) return "stateTrait";
  if (buildingByKey.has(key)) return "building";
  if (goodsByKey.has(key)) return "goods";
  if (technologyByKey.has(key)) return "technology";
  if (String(key).startsWith("building_")) return "building";
  if (String(key).startsWith("goods_") || String(key).startsWith("prestige_good_")) return "goods";
  return "";
}

function tagPill(label, className = "", title = "", semanticKey = "", html = "") {
  if (!label) return "";
  const metadata = tagTooltipMetadata(label, className, title, semanticKey);
  return conceptPill({
    label,
    className: `tag-pill${className ? ` ${className}` : ""}`,
    title,
    hideNativeTitle: true,
    kind: "tag",
    key: metadata.key,
    category: metadata.category,
    description: metadata.description,
    html,
  });
}

function victorianCenturyBadge(item) {
  if (!standaloneSiteConfig || !isVictorianCenturyEntry(item)) return "";
  const isAdded = item.vc_change_kind === "added";
  const title = t(isAdded ? "vc.badge.addedTitle" : "vc.badge.adjustedTitle");
  return tagPill(t(isAdded ? "vc.badge.added" : "vc.badge.adjusted"), `tag-vc ${isAdded ? "tag-vc-added" : "tag-vc-adjusted"}`, title);
}

function isVictorianCenturyEntry(item) {
  return hasVictorianCenturyChange(item);
}

function recentUpdateVersionLabel() {
  return String(data.meta?.victoria3_version || loadedDataVersion || "").trim();
}

function recentUpdateFromVersion() {
  return String(data.meta?.recent_update_from || "").trim();
}

function recentUpdateBadge(item, options = {}) {
  const updates = companyRecentUpdates(item);
  if (!updates.length) return "";
  const badges = updates.map((entry) => {
    const isAdded = entry.kind === "added";
    const version = String(entry.version || recentUpdateVersionLabel() || "").trim();
    const from = String(entry.from || "").trim();
    const fullLabel = t(isAdded ? "recentUpdate.badge.added" : "recentUpdate.badge.adjusted", {
      version: version || (isAdded ? "New" : "Updated"),
    });
    const title = from
      ? t(isAdded ? "recentUpdate.badge.addedTitle" : "recentUpdate.badge.adjustedTitle", { from })
      : t(isAdded ? "recentUpdate.badge.addedFallback" : "recentUpdate.badge.adjustedFallback", { version: version || "" });
    if (options.compact) {
      const compactLabel = version || (isAdded ? "NEW" : "UPD");
      return `<span class="company-recent-corner-badge ${isAdded ? "is-added" : "is-adjusted"}" title="${escapeHtml(title)}" aria-label="${escapeHtml(fullLabel)}">${escapeHtml(compactLabel)}</span>`;
    }
    return tagPill(fullLabel, `tag-recent-update ${isAdded ? "tag-recent-added" : "tag-recent-adjusted"}`, title);
  }).filter(Boolean);
  if (!badges.length) return "";
  return options.compact ? `<span class="company-recent-badges-wrap">${badges.join("")}</span>` : badges.join("");
}

function countryTypeTagLabel(country) {
  return t(`enum.countryType.${country?.countryType}`) || countryTypeTagLabels[country?.countryType] || country?.countryType || "";
}

function field(label, value) {
  const html = value || `<span class="empty">${escapeHtml(t("ui.none"))}</span>`;
  return `<dt>${escapeHtml(label)}</dt><dd>${html}</dd>`;
}

function linkedTerms(keys, names, kind) {
  const links = (keys || []).map((key, index) => {
    if (!key) return "";
    const name = names?.[index] || key;
    const conceptKind = kind === "state-region" ? "stateRegion" : kind;
    return conceptPill({
      label: name,
      kind: conceptKind,
      key,
      title: key,
      href: conceptHref(conceptKind, key) || `#/${kind}/${encodeURIComponent(key)}`,
    });
  }).filter(Boolean);
  return links.length ? `<span class="link-list">${links.join("")}</span>` : "";
}

function countryLinks(tags, names) {
  const links = (tags || []).map((tag, index) => {
    if (!tag) return "";
    return conceptPill({
      label: countryRefLabel(byTag.get(tag) || { tag }),
      kind: "country",
      key: tag,
      title: tag,
      href: conceptHref("country", tag),
    });
  }).filter(Boolean);
  return links.length ? `<span class="link-list">${links.join("")}</span>` : "";
}

function cultureLinks(items) {
  const links = (items || []).map((item) => {
    if (!item?.key) return "";
    return refConceptPill(item);
  }).filter(Boolean);
  return links.length ? `<span class="link-list">${links.join("")}</span>` : "";
}

function stateRegionLinks(items) {
  const links = (items || []).map((item) => {
    if (!item?.key) return "";
    return refConceptPill(item);
  }).filter(Boolean);
  return links.length ? `<span class="link-list">${links.join("")}</span>` : "";
}

function countryStartingStateRegionLinks(country) {
  const items = (country?.startingStates || []).map((key) => {
    const stateRegion = byStateRegion.get(key);
    const label = `${entityText(stateRegion) || key}${isSplitStartingStateForCountry(stateRegion, country.tag) ? t("board.country.splitStartingState") : ""}`;
    return conceptPill({ label, kind: "stateRegion", key, title: key, href: conceptHref("stateRegion", key) });
  });
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function isSplitStartingStateForCountry(stateRegion, tag) {
  if (!stateRegion || !tag) return false;
  const owners = stateRegion.starting_province_owners || [];
  return owners.length > 1 && owners.some((owner) => owner.tag === tag);
}

function strategicRegionLinks(items) {
  const links = (items || []).map((item) => {
    if (!item?.key) return "";
    const region = byStrategicRegion.get(item.key) || item;
    return refConceptPill({ ...region, id: region.id || `strategic_region:${item.key}` });
  }).filter(Boolean);
  return links.length ? `<span class="link-list">${links.join("")}</span>` : "";
}

function geographicRegionLinks(items) {
  const links = (items || []).map((item) => {
    if (!item?.key) return "";
    const region = byGeographicRegion.get(item.key) || item;
    return refConceptPill({ ...region, id: region.id || `geographic_region:${item.key}` });
  }).filter(Boolean);
  return links.length ? `<span class="link-list">${links.join("")}</span>` : "";
}

function companyAssociationLinks(items) {
  const links = (items || []).map((item) => {
    const company = item.company;
    if (!company?.key) return "";
    const label = entityText(company) || company.key;
    return conceptPill({
      label,
      className: `resource-pill company-link-pill ${item.kind === "special" ? "extension-building-pill" : ""}`,
      title: company.key,
      kind: "company",
      key: company.key,
      href: conceptHref("company", company.key),
      html: `${companyIconHtml(company)}<span>${escapeHtml(label)}</span>`,
    });
  }).filter(Boolean);
  return links.length ? `<span class="link-list company-association-list">${links.join("")}</span>` : "";
}

function companiesForStateRegion(stateRegion) {
  const stateKey = stateRegion?.key || "";
  if (!stateKey) return [];
  return companies.map((company) => {
    const isHeadquarters = (company.preferred_headquarters || []).some((item) => item.key === stateKey);
    const isReferenced = (company.referenced_state_regions || []).some((item) => item.key === stateKey);
    if (!isHeadquarters && !isReferenced) return null;
    return {
      company,
      kind: isHeadquarters ? "headquarters" : "special",
    };
  }).filter(Boolean).sort((a, b) => (
    Number(b.kind === "headquarters") - Number(a.kind === "headquarters")
    || localizedCompare(entityText(a.company), entityText(b.company))
    || a.company.key.localeCompare(b.company.key)
  ));
}

function sourceSuffix(source) {
  if (!source) return "";
  const sourceKey = {
    国家定义: "countryDefinition",
    历史开局: "startingHistory",
    首个主流文化: "primaryCulture",
  }[source];
  const label = sourceKey ? t(`board.country.religionSource.${sourceKey}`) : source;
  return ` <span class="minor">${escapeHtml(t("ui.source", { source: label }))}</span>`;
}

function listText(values) {
  const items = (values || []).map((item) => {
    const label = typeof item === "string" ? item : entityText(item);
    const title = typeof item === "string" ? "" : item?.key && item.key !== label ? ` title="${escapeHtml(item.key)}"` : "";
    return label ? `<span class="pill"${title}>${escapeHtml(label)}</span>` : "";
  }).filter(Boolean);
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function traitPill(trait, className = "") {
  if (!trait?.key) return "";
  const label = entityText(trait);
  const metadata = conceptTooltipMetadata(label, className, "cultureTrait", trait.key);
  return conceptPill({
    label,
    className,
    kind: "cultureTrait",
    key: trait.key,
    title: trait.key,
    category: metadata.category,
    description: metadata.description,
  });
}

function traitGroupPill(group, className = "") {
  if (!group?.key) return "";
  const label = entityText(group);
  const metadata = conceptTooltipMetadata(label, className, "cultureTraitGroup", group.key);
  return conceptPill({
    label,
    className,
    kind: "cultureTraitGroup",
    key: group.key,
    title: group.key,
    category: metadata.category,
    description: metadata.description,
  });
}

function traitList(traits, className = "") {
  const items = (traits || []).map((trait) => `${traitPill(trait, className)}${victorianCenturyBadge(trait)}`).filter(Boolean);
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function traitGroupList(groups) {
  const items = (groups || []).map((group) => `${traitGroupPill(group)}${victorianCenturyBadge(group)}`).filter(Boolean);
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function goodsList(goods) {
  const items = (goods || []).map((item) => conceptPill({
    label: entityText(item),
    kind: "goods",
    key: item.key,
    title: item.key,
  }));
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function cappedResourceList(resources) {
  const items = (resources || []).map((item) => resourcePill(item, item.amount));
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function discoverableResourceAmount(item, fallback = "") {
  const amount = numericResourceAmount(item?.amount);
  if (amount !== null) return amount;
  const discovered = numericResourceAmount(item?.discovered_amount);
  const undiscovered = numericResourceAmount(item?.undiscovered_amount);
  if (discovered !== null && undiscovered !== null) return discovered + undiscovered;
  if (discovered !== null) return discovered;
  if (undiscovered !== null) return undiscovered;
  return fallback;
}

function numericResourceAmount(value) {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function discoverableResourceList(resources) {
  const items = (resources || []).map((item) => {
    const amount = discoverableResourceAmount(item);
    return resourcePill(item, amount);
  });
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function allResourceList(cappedResources, discoverableResources) {
  const cappedItems = (cappedResources || []).map((item) => resourcePill(item, item.amount));
  const discItems = (discoverableResources || []).map((item) => {
    const amount = discoverableResourceAmount(item);
    return resourcePill(item, amount, "discoverable-pill");
  });
  const items = [...cappedItems, ...discItems];
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function buildingList(buildings, className = "tag-arable") {
  const items = (buildings || []).map((item) => buildingPill(item, className));
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function resourcePill(item, amount = "", extraClass = "") {
  const name = entityText(item) || item?.key || "";
  const suffix = amount !== "" && amount !== null ? ` · ${escapeHtml(amount)}` : "";
  const metadata = buildingTooltipMetadata(item);
  return conceptPill({
    label: `${name}${amount !== "" && amount !== null ? ` ${amount}` : ""}`,
    className: `resource-pill image-pill${extraClass ? ` ${extraClass}` : ""}`,
    title: item?.key || "",
    kind: "building",
    key: item?.key || "",
    category: metadata.category,
    description: metadata.description,
    html: `${buildingIconHtml(item?.key, name)}<span>${escapeHtml(name)}${suffix}</span>`,
  });
}

function buildingPill(item, className = "") {
  const name = entityText(item) || item?.key || "";
  const classText = className ? ` ${className}` : "";
  const extensionBadge = className.includes("extension-building-pill") ? `<span class="building-kind-badge">${t("board.company.expansionBadge", "扩展")}</span>` : "";
  const metadata = buildingTooltipMetadata(item);
  return conceptPill({
    label: name,
    className: `resource-pill image-pill${classText}`,
    title: item?.key || "",
    kind: "building",
    key: item?.key || "",
    category: metadata.category,
    description: metadata.description,
    html: `${buildingIconHtml(item?.key, name)}${extensionBadge}<span>${escapeHtml(name)}</span>`,
  });
}

function buildingTooltipMetadata(item) {
  const label = entityText(item) || item?.key || "";
  return conceptTooltipMetadata(label, "", "building", item?.key || label);
}

function stateTraitPills(traits, stateRegion = null, { showVictorianCenturyBadge = true } = {}) {
  const items = (traits || []).map((trait) => `${stateTraitPill(trait, stateRegion)}${showVictorianCenturyBadge ? victorianCenturyBadge(trait) : ""}`);
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function stateTraitPill(trait, stateRegion = null) {
  const label = entityText(trait) || trait?.key || "";
  const metadata = conceptTooltipMetadata(label, "", "stateTrait", trait?.key || label);
  const description = stateTraitTooltipDescription(trait);
  const secondaryDescription = stateTraitTooltipSecondaryDescription(trait, stateRegion);
  return conceptPill({
    label,
    className: "tag-state-trait",
    title: trait?.key || "",
    kind: "stateTrait",
    key: trait?.key || "",
    category: metadata.category,
    description,
    secondaryDescription,
  });
}

function stateTraitTooltipDescription(trait) {
  const summary = (trait?.modifiers || []).map(modifierSummaryLabel).filter(Boolean);
  const parts = [];
  if (summary.length) parts.push(summary.join("\n"));
  if ((trait?.required_techs_for_colonization || []).length) parts.push(`${t("board.region.colonizationTechnologies", "殖民所需科技")}：${technologyRefNames(trait.required_techs_for_colonization)}`);
  if ((trait?.disabling_technologies || []).length) parts.push(`${t("board.region.disablingTechnologies", "失效科技")}：${technologyRefNames(trait.disabling_technologies)}`);
  parts.push(...stateTraitTechnologyModifierTextLines(trait?.technology_modifiers));
  return parts.join("\n");
}

function stateTraitTooltipSecondaryDescription(trait, stateRegion = null) {
  const isGeneric = /(?:^|[\\/])00_generic_traits\.txt$/i.test(String(trait?.source_file || ""));
  const otherRegions = (stateTraitRegionsByKey.get(trait?.key || "") || [])
    .filter((region) => region.key && region.key !== stateRegion?.key)
    .map((region) => entityText(region) || region.key);
  return !isGeneric && otherRegions.length ? `${t("board.region.otherTraitRegions", "拥有该特质的地区")}：\n${otherRegions.join("、")}` : "";
}

function stateTraitEffectList(traits) {
  if (!(traits || []).length) {
    return `<p class="empty compact">${t("board.region.noTraits", "无地区特质。")}</p>`;
  }
  if (typeof getSiteManifest === "function" && getSiteManifest().features?.resourceSubsiteDetail) {
    return `<div class="rule-list">${traits.map((trait) => {
      const categoryHtml = traitCategoryPills(trait.categories);
      const effectLines = (trait.modifiers || []).map((mod) => {
        const label = modifierSummaryLabel(mod);
        const tone = modifierEffectTone(mod);
        return label ? `<div class="erwr-trait-effect-line erwr-effect-${tone}" data-mod-key="${escapeHtml(mod.key)}">${escapeHtml(label)}</div>` : "";
      }).filter(Boolean).join("");
      const colTechHtml = (trait.required_techs_for_colonization || []).length
        ? `<div class="erwr-trait-tech-line">${escapeHtml(t("board.region.colonizationTechnologies", "殖民科技"))}：${technologyRefNames(trait.required_techs_for_colonization)}</div>` : "";
      const disTechHtml = (trait.disabling_technologies || []).length
        ? `<div class="erwr-trait-tech-line">${escapeHtml(t("board.region.disablingTechnologies", "失效科技"))}：${technologyRefNames(trait.disabling_technologies)}</div>` : "";
      const techModHtml = stateTraitTechnologyModifierLinesHtml(trait.technology_modifiers);
      return `
      <article class="rule-item" data-trait-key="${escapeHtml(trait.key)}">
        <div class="trait-card-layout">
          ${traitIconHtml(trait, "state")}
          <div class="trait-card-content">
            <div class="rule-head">
              <span class="erwr-trait-title-row">
                <strong>${escapeHtml(entityText(trait) || trait.key)}${victorianCenturyBadge(trait)}</strong>
                ${categoryHtml ? `<span class="erwr-trait-categories">${categoryHtml}</span>` : ""}
              </span>
              <span class="minor">${escapeHtml(trait.key)}</span>
            </div>
            <div class="erwr-trait-effects">${effectLines}${colTechHtml}${disTechHtml}${techModHtml}</div>
          </div>
        </div>
      </article>`;
    }).join("")}</div>`;
  }
  return `<div class="rule-list">${traits.map((trait) => `
    <article class="rule-item">
      <div class="trait-card-layout">
        ${traitIconHtml(trait, "state")}
        <div class="trait-card-content">
          <div class="rule-head">
            <strong>${escapeHtml(entityText(trait) || trait.key)}${victorianCenturyBadge(trait)}</strong>
            <span class="minor">${escapeHtml(trait.key)}</span>
          </div>
          <dl class="mini-grid">
            ${field(t("board.region.type", "类型"), traitCategoryPills(trait.categories))}
            ${field(t("board.region.effect", "效果"), modifierPills(trait.modifiers))}
            ${field(t("board.region.colonizationTechnologies", "殖民科技"), technologyPills(trait.required_techs_for_colonization))}
            ${field(t("board.region.disablingTechnologies", "失效科技"), technologyPills(trait.disabling_technologies))}
            ${field(t("board.region.technologyModifiers"), stateTraitTechnologyModifiersHtml(trait.technology_modifiers))}
          </dl>
        </div>
      </div>
    </article>
  `).join("")}</div>`;
}

function stateTraitCategoryLabel(category) {
  const key = String(category?.key || "").trim();
  if (!key) return "";
  const enumMsgId = `enum.stateTraitCategory.${key}`;
  const enumLabel = localeRuntime.messages?.[enumMsgId] || localeRuntime.englishMessages?.[enumMsgId] || "";
  const locLabel = category?.loc?.name ? translateMessage(category.loc.name, "") : "";
  if (localeRuntime.current === "zh-Hans") {
    return (locLabel && locLabel !== key ? locLabel : "") || enumLabel || key;
  }
  return enumLabel || (locLabel && locLabel !== key ? locLabel : "") || key;
}

function traitCategoryPills(categories) {
  const items = (categories || []).map((category) => tagPill(
    stateTraitCategoryLabel(category),
    category.key === "mapi" ? "tag-mapi" : "tag-effect",
    category.key,
    category.key === "mapi" ? "mapi-category" : "state-trait-category",
  ));
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function modifierPills(modifiers) {
  const items = (modifiers || []).map((modifier) => {
    const isMapi = modifier.key === "state_market_access_price_impact";
    const tone = isMapi ? "" : modifierEffectTone(modifier);
    const toneClass = tone ? ` is-${tone}` : "";
    const bcAttr = modifier?.battle_condition_key ? ` data-battle-condition-key="${escapeHtml(modifier.battle_condition_key)}"` : "";
    return `<span class="pill tag-pill ${isMapi ? "tag-mapi" : `tag-effect${toneClass}`}"${bcAttr}>${escapeHtml(modifierSummaryLabel(modifier))}</span>`;
  });
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function technologyPills(items, className = "tag-technology") {
  const refs = (items || []).map((item) => {
    const key = typeof item === "string" ? item : item?.key;
    const technology = technologyByKey.get(key);
    return technology || (typeof item === "string" ? { key } : item);
  }).filter((item) => item.key);
  return refItemsPills(refs, "technology", className);
}

function technologyRefNames(items) {
  return (items || []).map((item) => {
    const key = typeof item === "string" ? item : item?.key;
    return entityText(technologyByKey.get(key) || (typeof item === "string" ? { key } : item));
  }).filter(Boolean).join("、");
}

function stateTraitTechnologyModifiersHtml(techModifiers) {
  const rows = (techModifiers || []).map((entry) => {
    const techsHtml = technologyPills(entry?.technologies);
    const modsHtml = modifierPills(entry?.modifiers);
    if (!techsHtml || !modsHtml) return "";
    return `<div class="trait-tech-modifier-row">${techsHtml}${modsHtml}</div>`;
  }).filter(Boolean);
  return rows.length ? `<div class="trait-tech-modifier-list">${rows.join("")}</div>` : "";
}

function stateTraitTechnologyModifierLinesHtml(techModifiers) {
  return (techModifiers || []).map((entry) => {
    const techNames = technologyRefNames(entry?.technologies);
    const modSpans = (entry?.modifiers || []).map((mod) => {
      const label = modifierSummaryLabel(mod);
      if (!label) return "";
      const tone = modifierEffectTone(mod);
      return `<span class="erwr-effect-${tone}">${escapeHtml(label)}</span>`;
    }).filter(Boolean);
    if (!techNames || !modSpans.length) return "";
    const prefix = t("board.region.technologyModifierWithTech", { tech: techNames });
    return `<div class="erwr-trait-tech-line">${escapeHtml(prefix)}${escapeHtml(t("ui.colon"))}${modSpans.join(" ")}</div>`;
  }).filter(Boolean).join("");
}

function stateTraitTechnologyModifierTextLines(techModifiers) {
  return (techModifiers || []).map((entry) => {
    const techNames = technologyRefNames(entry?.technologies);
    const modsText = (entry?.modifiers || []).map(modifierSummaryLabel).filter(Boolean).join("、");
    if (!techNames || !modsText) return "";
    return `${t("board.region.technologyModifierWithTech", { tech: techNames })}${t("ui.colon")}${modsText}`;
  }).filter(Boolean);
}

// Explicit game semantics: an unknown modifier stays neutral, regardless of sign.
const modifierBenefitDirections = {
  country_authority_mult: 1, country_bureaucracy_mult: 1, country_influence_mult: 1,
  country_prestige_mult: 1, country_minting_mult: 1, country_max_companies_add: 1,
  country_agitator_slots_add: 1, country_free_charters_add: 1,
  country_diplomatic_play_maneuvers_mult: 1, country_max_weekly_construction_progress_add: 1,
  country_resource_discovery_chance_mult: 1, country_government_dividends_efficiency_add: 1,
  country_company_throughput_bonus_add: 1, country_law_enactment_speed_mult: 1, country_tech_spread_mult: 1,
  country_loan_interest_rate_add: -1, country_loan_interest_rate_mult: -1,
  country_military_goods_cost_mult: -1, country_infamy_generation_mult: -1,
  country_infamy_generation_against_unrecognized_mult: -1, country_war_exhaustion_casualties_mult: -1,
  country_legitimacy_ideological_incoherence_mult: -1, country_radicals_from_legitimacy_mult: -1,
  state_bureaucracy_population_base_cost_factor_mult: -1, state_decree_cost_mult: -1,
  state_mortality_mult: -1, state_mortality_turmoil_mult: -1, state_turmoil_effects_mult: -1,
  state_radicals_from_political_movements_mult: -1, political_movement_radicalism_add: -1,
  state_middle_strata_expected_sol_add: -1, state_expected_sol_from_literacy: -1,
  state_harvest_condition_disease_outbreak_impact_mult: -1, state_harvest_condition_flood_impact_mult: -1,
  state_radicalism_increases_cultural_erasure_mult: -1, state_radicalism_increases_open_prejudice_mult: -1,
  state_radicalism_increases_violent_hostility_mult: -1,
  state_education_access_add: 1, state_education_access_wealth_add: 1, state_literacy_growth_add: 1,
  state_infrastructure_mult: 1, state_infrastructure_from_population_add: 1, state_infrastructure_from_population_max_add: 1,
  state_infrastructure_from_automobiles_consumption_add: 1, state_market_access_price_impact: 1,
  state_incorporation_speed_mult: 1, state_construction_mult: 1, state_tax_capacity_add: 1,
  state_migration_pull_mult: 1, state_trade_capacity_mult: 1, state_max_trade_advantage_from_capacity_add: 1,
  state_pop_qualifications_mult: 1, state_working_adult_ratio_add: 1, state_birth_rate_mult: 1,
  state_loyalists_from_political_movements_mult: 1, state_pollution_reduction_health_mult: 1,
  building_cash_reserves_mult: 1, building_economy_of_scale_level_cap_add: 1, building_training_rate_mult: 1,
  state_building_construction_sector_max_level_add: 1,
  military_formation_organization_gain_mult: 1, ship_crew_damage_mult: 1, ship_hull_damage_mult: 1,
  ship_ship_type_supply_ship_supply_capacity_mult: 1,
  country_ship_group_capital_ships_construction_progress_max_add: 1,
  unit_offense_mult: 1, unit_defense_mult: 1, unit_army_offense_mult: 1, unit_army_defense_mult: 1,
  unit_army_defense_add: 1, unit_experience_gain_mult: 1, unit_kill_rate_add: 1,
  unit_morale_recovery_mult: 1, unit_morale_loss_mult: -1,
  unit_morale_damage_mult: 1, unit_recovery_rate_add: 1, unit_supply_consumption_mult: -1,
  battle_defense_owned_province_mult: 1, battle_offense_owned_province_mult: 1,
  character_advancement_speed_add: 1,
  country_infamy_decay_mult: 1, country_leverage_generation_mult: 1,
  country_loyalists_from_legitimacy_mult: 1, country_gold_reserve_limit_mult: 1,
  country_tax_income_add: 1, country_tech_research_speed_mult: 1,
  country_weekly_innovation_mult: 1, country_weekly_innovation_max_add: 1,
  country_bureaucracy_investment_cost_factor_mult: -1,
  country_construction_goods_cost_mult: -1, country_navy_goods_cost_mult: -1,
  country_ship_construction_efficiency_add: 1,
  state_infrastructure_add: 1, state_infrastructure_from_population_mult: 1,
  state_infrastructure_from_population_max_mult: 1,
  state_trade_advantage_mult: 1, state_assimilation_mult: 1, state_conversion_mult: 1,
  state_colony_growth_speed_mult: 1, state_colony_growth_creation_factor: 1,
  state_non_homeland_colony_growth_speed_mult: 1, state_non_homeland_mortality_mult: -1,
  state_peasants_education_access_add: 1,
  building_group_bg_ranching_standard_of_living_add: 1,
  building_group_bg_extraction_construction_efficiency_add: 1,
  military_formation_army_movement_speed_mult: 1, military_formation_fleet_movement_speed_mult: 1,
  ship_accuracy_mult: 1, ship_armor_mult: 1, ship_detection_mult: 1,
  ship_hit_points_max_mult: 1, ship_supply_capacity_mult: 1, ship_visibility_mult: -1,
  ship_critical_hit_chance_mult: 1, ship_critical_hit_multiplier_mult: 1,
};

function modifierEffectTone(modifier) {
  const raw = modifier?.value;
  const value = raw === null || raw === undefined || raw === "" ? NaN : Number(raw);
  if (!Number.isFinite(value) || value === 0) return "neutral";
  if (modifier?.polarity === "neutral") return "neutral";
  let direction = modifier?.polarity === "good" ? 1 : modifier?.polarity === "bad" ? -1 : 0;
  const key = String(modifier?.key || "");
  if (!direction) direction = Object.hasOwn(modifierBenefitDirections, key) ? modifierBenefitDirections[key] : 0;
  if (!direction && (
    /^building_(?:group_)?[a-z0-9_]+_throughput_add$/.test(key)
    || /^state_[a-z0-9_]+_investment_pool_efficiency_mult$/.test(key)
    || /^country_(?:production|military|society)_tech_(?:research_speed|spread)_mult$/.test(key)
    || /^country_institution_[a-z0-9_]+_max_investment_add$/.test(key)
    || /^country_ship_(?:group|type)_[a-z0-9_]+_construction_efficiency_add$/.test(key)
    || /^ship_ship_type_[a-z0-9_]+_(?:hull|crew)_damage_mult$/.test(key)
    || /^unit_combat_unit_type_[a-z0-9_]+_(?:offense|defense)_(?:add|mult)$/.test(key)
    || /^interest_group_ig_[a-z0-9_]+_approval_add$/.test(key)
    || /^country_[a-z0-9_]+_cultural_acceptance_(?:add|mult)$/i.test(key)
    || /^country_fervor_target_[a-z0-9_]+_add$/.test(key)
    || /^goods_output_[a-z0-9_]+_mult$/.test(key)
  )) direction = 1;
  if (!direction && (
    /^building_(?:group_)?[a-z0-9_]+_mortality_mult$/.test(key)
    || /^building_(?:group_)?[a-z0-9_]+_employee_mult$/.test(key)
    || /^country_institution_cost_[a-z0-9_]+_mult$/.test(key)
  )) direction = -1;
  return direction ? (value * direction > 0 ? "positive" : "negative") : "neutral";
}

function modifierValueHtml(modifier) {
  const value = cleanGameLocalizationText(renderTextSpec({ message: modifier?.loc?.value, fallback: modifierValueLabel(modifier) }));
  return value ? `
    <strong class="modifier-value modifier-effect-${modifierEffectTone(modifier)}">${escapeHtml(value)}</strong>` : "";
}

function modifierEffectHtml(modifier) {
  return `<span class="modifier-effect-label">${escapeHtml(modifierNameLabel(modifier))}</span> ${modifierValueHtml(modifier)}`;
}

function modifierSummaryLabel(modifier) {
  const label = modifierNameLabel(modifier);
  const value = modifierValueLabel(modifier);
  return [label, value].filter(Boolean).join(" ");
}

function resolveDynamicModifierName(rawKey) {
  const key = String(rawKey || "").trim();
  const isEn = typeof localeRuntime !== "undefined" && localeRuntime.current === "en";
  const resolveCultureName = (rawCulture) => {
    const cultureKey = rawCulture.toLowerCase();
    const culture = typeof byCulture !== "undefined" ? byCulture.get(cultureKey) : null;
    const cultureName = cleanGameLocalizationText(culture ? entityText(culture) : "")
      || (typeof pdxLoc === "function" ? pdxLoc(cultureKey) : "");
    if (!cultureName) {
      return culture ? humanizeGameLocalizationKey(cultureKey, true) : "";
    }
    return cultureName;
  };
  const acceptanceMatch = key.match(/^country_([a-z0-9_]+)_cultural_acceptance_(?:add|mult)$/i);
  if (acceptanceMatch) {
    const cultureName = resolveCultureName(acceptanceMatch[1]);
    if (!cultureName) return "";
    return isEn ? `Acceptance of ${cultureName} Culture` : `${cultureName}文化的接纳度`;
  }
  const fervorMatch = key.match(/^country_fervor_target_([a-z0-9_]+)_add$/i);
  if (fervorMatch) {
    const cultureName = resolveCultureName(fervorMatch[1]);
    if (!cultureName) return "";
    return isEn ? `Proportional Fervor for the ${cultureName} Culture` : `${cultureName}文化的热情`;
  }
  return "";
}

function modifierNameLabel(modifier) {
  const key = String(modifier?.key || "").trim();
  const rawLabel = cleanGameLocalizationText(entityText(modifier));
  const hasLocalizedLabel = Boolean(rawLabel) && (!key || rawLabel.toLowerCase() !== key.toLowerCase());
  const label = (hasLocalizedLabel ? rawLabel : "")
    || resolveDynamicModifierName(key)
    || humanizeGameLocalizationKey(key, false);
  return label ? `${label.charAt(0).toLocaleUpperCase()}${label.slice(1)}` : "";
}

function modifierValueLabel(modifier) {
  const rawValue = modifier?.value;
  const numericValue = rawValue === null || rawValue === undefined || rawValue === "" ? NaN : Number(rawValue);
  if (!Number.isFinite(numericValue)) {
    return modifier?.value_raw === "yes" ? "" : cleanGameLocalizationText(modifier?.value_raw || "");
  }
  const percentage = typeof modifier?.percent === "boolean" ? modifier.percent : isPercentageModifierKey(modifier?.key || "");
  const displayedValue = percentage ? numericValue * 100 : numericValue;
  const sign = displayedValue > 0 ? "+" : "";
  return `${sign}${localizedNumber(displayedValue)}${percentage ? "%" : ""}`;
}

function isPercentageModifierKey(key) {
  return key === "state_market_access_price_impact"
    || key.endsWith("_mult")
    || key.includes("_throughput_add")
    || key.includes("_efficiency_add")
    || key.includes("_speed_add")
    || key.includes("_rate_add");
}

function interestGroupFlavorList(groups) {
  const items = (groups || []).filter(Boolean);
  if (!items.length) {
    return `<p class="empty compact">${t("board.ideology.noInterestGroupFlavor", "松散政权没有常规利益集团风味数据。")}</p>`;
  }
  return `<div class="interest-group-list">${items.map(interestGroupFlavorCard).join("")}</div>`;
}

function interestGroupFlavorCard(group) {
  const displayName = interestGroupDisplayName(group);
  const flavoredNameTag = group.display_name?.is_flavored ? tagPill(t("board.ideology.renamed", "改名"), "tag-ig-changed", group.display_name.key) : "";
  const changedTraits = !sameKeySet(group.base_traits, group.active_traits);
  const changedIdeologies = (group.added_ideologies || []).length || (group.removed_ideologies || []).length;
  return `
    <article id="interest-group-flavor-target-${escapeHtml(group.key)}" class="rule-item interest-group-card interest-group-flavor-target" tabindex="-1" style="${interestGroupStyle(group)}">
      <div class="rule-head interest-group-head">
        <span class="interest-group-title">
          <span class="interest-group-color" aria-hidden="true"></span>
          <strong>${escapeHtml(displayName)}</strong>
          ${!group.display_name?.is_flavored ? tagPill(t("board.ideology.base", "基础"), "tag-muted") : ""}
        </span>
        <span class="minor">${escapeHtml(group.key)}</span>
      </div>
      <dl class="mini-grid interest-group-grid">
        ${flavoredNameTag ? field(t("board.ideology.flavorName", "风味名"), flavoredNameTag) : ""}
        ${field(t("board.ideology.traits", "特质"), interestGroupTraitDetailsHtml(group.active_traits, changedTraits))}
        ${field(t("board.ideology.title", "意识形态"), activeIdeologyPills(group))}
        ${changedIdeologies ? field(t("board.ideology.added", "新增"), ideologyPills(group.added_ideologies, "tag-ig-added")) : ""}
        ${changedIdeologies ? field(t("board.ideology.removed", "移除"), ideologyPills(group.removed_ideologies, "tag-ig-removed")) : ""}
        ${field(t("board.ideology.characterIdeologies", "个人意识形态"), ideologyPills(group.character_ideologies, "tag-ideology"))}
        ${field(t("board.ideology.rules", "规则"), interestGroupRuleSummary(group.applied_rules))}
      </dl>
      ${interestGroupRuleDetails(group.applied_rules)}
    </article>
  `;
}

function interestGroupDisplayName(group) {
  const name = entityText(group.display_name || group);
  const baseName = entityText(byInterestGroup.get(group.key) || group);
  if (group.display_name?.is_flavored && baseName && baseName !== name) {
    return t("board.ideology.flavoredGroupName", { name, base: baseName });
  }
  return name;
}

function interestGroupNamePill(group) {
  const key = group.display_name?.key || group.key;
  const label = interestGroupDisplayName(group);
  return conceptPill({
    label,
    className: group.display_name?.is_flavored ? "tag-ig-changed" : "tag-muted",
    title: key,
    kind: "interestGroup",
    key: group.key,
    search: label,
  });
}

function interestGroupTraitPills(traits, options = {}) {
  const normalizedOptions = typeof options === "string" ? { className: options } : options;
  const items = (traits || []).map((trait, index) => {
    const approval = interestGroupTraitApprovalText(trait);
    const title = [trait.key, approval, entityText(trait, "modifierSummary", ""), entityText(trait, "description", "")].filter(Boolean).join(t("ui.semicolon", "；"));
    const orderedClass = index < 3 ? `tag-ig-trait-${index + 1}` : "tag-effect";
    const classes = [
      normalizedOptions.className || orderedClass,
      normalizedOptions.base ? "tag-base-adopted" : "",
      normalizedOptions.changed ? "tag-changed-outline" : "",
    ].filter(Boolean).join(" ");
    return conceptPill({
      label: entityText(trait),
      className: classes,
      title,
      kind: "interestGroupTrait",
      key: trait.key,
      search: searchNames(trait.id || `interest_group_trait:${trait.key}`).join(" "),
    });
  }).filter(Boolean);
  return items.length ? `<span class="link-list">${items.join("")}</span>` : "";
}

function interestGroupTraitDetailsHtml(traits, changed = false) {
  const items = (traits || []).map((trait) => interestGroupTraitDetailCard(trait, changed)).filter(Boolean);
  return items.length ? `<div class="interest-group-trait-list">${items.join("")}</div>` : "";
}

function interestGroupTraitDetailCard(trait, changed = false) {
  if (!trait) return "";
  const approval = interestGroupTraitApprovalText(trait);
  const summary = entityText(trait, "modifierSummary", "");
  const desc = cleanDescriptionText(entityText(trait, "description", ""));
  const name = entityText(trait);
  const className = changed ? " interest-group-trait-card-changed" : "";
  return `
    <article class="interest-group-trait-card${className}" data-concept-kind="interestGroupTrait" data-concept-key="${escapeHtml(trait.key || "")}" data-concept-label="${escapeHtml(name)}" data-concept-search="${escapeHtml(searchNames(trait.id || `interest_group_trait:${trait.key}`).join(" "))}">
      <div class="trait-card-layout">
        ${traitIconHtml(trait, "interest-group")}
        <div class="trait-card-content">
          <div class="interest-group-trait-head">
            <strong>${escapeHtml(name)}</strong>
            ${approval ? `<span>${escapeHtml(approval)}</span>` : ""}
          </div>
          ${(trait.modifiers || []).length ? `<p>${trait.modifiers.map(modifierEffectHtml).join("<br>")}</p>` : summary ? `<p>${summary.split(/；|;/).map((line) => escapeHtml(line.trim())).filter(Boolean).join("<br>")}</p>` : ""}
          ${desc ? `<p class="minor">${escapeHtml(desc)}</p>` : ""}
        </div>
      </div>
    </article>
  `;
}

function traitIconHtml(trait, kind) {
  const iconPath = String(trait?.icon || "");
  const fileName = iconPath
    ? iconPath.split(/[\\/]/).at(-1).replace(/\.dds$/i, ".png")
    : String(trait?.key || "").replace(/^ig_trait_/, "").replace(/^state_trait_/, "") + ".png";
  if (!fileName || fileName === ".png") return "";
  const folder = kind === "interest-group" ? "interest-group-traits" : "state-traits";
  const alt = escapeHtml(entityText(trait, "name", t("board.ideology.trait", "特质")));
  return `<img class="trait-icon" src="assets/${folder}/${escapeHtml(fileName)}" alt="${alt}" onerror="this.hidden=true">`;
}

function activeIdeologyPills(group) {
  const addedKeys = new Set((group.added_ideologies || []).map((item) => item.key));
  return ideologyPillGroups(group.active_ideologies, (ideology) => (
    addedKeys.has(ideology.key) ? "tag-ig-added" : "tag-muted"
  ));
}

function focusInterestGroupFlavorResult(countryTag, groupKey) {
  requestAnimationFrame(() => {
    const target = document.querySelector(`#interest-group-flavor-target-${CSS.escape(groupKey)}`);
    if (!target || state.selectedTag !== countryTag) return;
    const section = target.closest("details");
    if (section) section.open = true;
    target.scrollIntoView({ block: "center" });
    target.classList.add("interest-group-flavor-focus");
    target.focus({ preventScroll: true });
    window.setTimeout(() => target.classList.remove("interest-group-flavor-focus"), 1800);
  });
}

function ideologyPills(ideologyRefs, className = "tag-ideology") {
  return ideologyPillGroups(ideologyRefs, className);
}

function ideologyPillGroups(ideologyRefs, className = "tag-ideology") {
  const groups = ideologyTypeOptions.map((type) => ({
    ...type,
    items: [...(ideologyRefs || [])]
      .filter((ideology) => ideologyTypeKey(ideologyByKey.get(ideology?.key) || ideology) === type.key)
      .sort(sortRefByName),
  })).filter((type) => type.items.length > 0);
  return groups.map((type) => {
    const resolvedItems = type.items.map((ideology) => ({
      ideology,
      source: ideologyByKey.get(ideology?.key) || ideology,
    }));
    const byName = new Map();
    for (const entry of resolvedItems) {
      const name = entityText(entry.source);
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(entry.source);
    }
    const items = resolvedItems.map(({ ideology, source }) => {
      const resolvedClassName = typeof className === "function" ? className(ideology) : className;
      const duplicates = byName.get(entityText(source)) || [];
      const disambig = duplicates.length > 1 ? ideologyDisambiguationLabel(source, duplicates) : "";
      return ideologyPill(ideology, resolvedClassName, disambig);
    }).filter(Boolean);
    return `<div class="ideology-pill-group"><span class="ideology-pill-group-label">${escapeHtml(ideologyTypeLabel(type.key))}${t("ui.colon", "：")}</span><span class="link-list">${items.join("")}</span></div>`;
  }).join("");
}

function ideologyDisambiguationLabel(ideology, duplicates) {
  if (!ideology?.key) return "";
  const countryCandidates = (target) => {
    const usage = relatedIdeologyUsage(target);
    const seen = new Map();
    for (const country of [...(usage.activeCountries || []), ...(usage.addedCountries || [])]) {
      if (country?.tag && !seen.has(country.tag)) seen.set(country.tag, country);
    }
    return [...seen.values()];
  };
  const ownCountries = countryCandidates(ideology);
  if (ownCountries.length === 1) {
    const ownTag = ownCountries[0].tag;
    const tagUsedElsewhere = duplicates.some((other) => other.key !== ideology.key && countryCandidates(other).some((c) => c.tag === ownTag));
    if (!tagUsedElsewhere) return entityText(ownCountries[0]) || ownTag;
  }
  const stripPrefix = (key) => String(key || "").replace(/^ideology_/, "");
  const parts = duplicates.map((item) => stripPrefix(item.key).split("_"));
  let commonPrefixLen = 0;
  if (parts.length > 1) {
    const minLen = Math.min(...parts.map((p) => p.length));
    while (commonPrefixLen < minLen && parts.every((p) => p[commonPrefixLen] === parts[0][commonPrefixLen])) {
      commonPrefixLen++;
    }
  }
  const ownParts = stripPrefix(ideology.key).split("_");
  const remainder = ownParts.slice(commonPrefixLen).filter(Boolean);
  if (remainder.length) return remainder.join("_");
  return ownParts.join("_");
}

function ideologyPill(ideology, className = "tag-ideology", disambig = "") {
  if (!ideology?.key) return "";
  const source = ideologyByKey.get(ideology.key) || ideology;
  // 类型标题“运动：”替代了名称后的“(运动)”后缀。
  const label = entityText(source);
  const iconHtml = conceptPillIconHtml("ideology", ideology.key, label);
  const disambigHtml = disambig ? `<span class="ideology-pill-disambig">(${escapeHtml(disambig)})</span>` : "";
  const html = disambig
    ? `${iconHtml}<span class="pill-label">${escapeHtml(label)} ${disambigHtml}</span>`
    : "";
  return conceptPill({
    label,
    className: `${className} ideology-tooltip-trigger`.trim(),
    title: ideologyLawStanceTooltip(source),
    hideNativeTitle: true,
    kind: "ideology",
    key: ideology.key,
    search: searchNames(source.id || `ideology:${source.key}`).join(" "),
    href: conceptHref("ideology", ideology.key),
    html,
  });
}

function ideologyRefPill(key, className = "tag-ideology") {
  const ideology = ideologyByKey.get(key) || { key };
  return ideologyPill(ideology, className);
}

function ideologyLawGroupTooltip(ideology) {
  const groups = ideologyLawGroupNames(ideology);
  return [ideology?.key, groups.length ? `相关法律组：${groups.join("、")}` : ""].filter(Boolean).join("；");
}

function ideologyLawStanceTooltip(ideology) {
  const law = state.detailKind === "law" ? lawByKey.get(state.selectedLaw) : null;
  const stanceLaw = law ? lawByKey.get(lawStanceSourceKey(law)) || law : null;
  const stance = stanceLaw && (ideology?.law_stances || []).find((item) => item.law_key === stanceLaw.key);
  const stanceText = stance ? `对${lawDisplayName(law)}：${lawStanceLabel(stance.stance)}` : "";
  return [ideologyLawGroupTooltip(ideology), stanceText].filter(Boolean).join("；");
}

function ideologyLawGroupNames(ideology) {
  const seen = new Map();
  for (const stance of ideology?.law_stances || []) {
    if (!stance.law_group_key || seen.has(stance.law_group_key)) continue;
    seen.set(stance.law_group_key, entityText(lawGroupByKey.get(stance.law_group_key) || stance, lawGroupByKey.has(stance.law_group_key) ? "name" : "lawGroupName", stance.law_group_key));
  }
  return [...seen.entries()]
    .sort((a, b) => orderValue(ideologyLawGroupOrderMap, a[0]) - orderValue(ideologyLawGroupOrderMap, b[0]) || localizedCompare(a[1], b[1]))
    .map(([, name]) => name);
}

function ideologyTypeKey(ideology) {
  const source = fileBaseName(ideology?.source_file);
  if (source === "03_ig_ideologies_movement.txt") return "movement";
  if (source.includes("character")) return "character";
  return "interestGroup";
}

function lawStanceCount(ideology) {
  return (ideology?.law_stances || []).length;
}

function cleanIdeologyDescription(value) {
  return cleanDescriptionText(value);
}

function cleanDescriptionText(value) {
  return cleanGameLocalizationText(value);
}

function cleanGameLocalizationText(value) {
  const isEn = typeof localeRuntime !== "undefined" && localeRuntime.current === "en";
  const harvestConditionNames = {
    drought: ["干旱", "Drought"], flood: ["洪水", "Flood"], frost: ["霜冻", "Frost"], wildfire: ["野火", "Wildfire"], hailstorm: ["雹暴", "Hailstorm"], locust_swarm: ["蝗群", "Locust Swarm"], heatwave: ["热浪", "Heatwave"], disease_outbreak: ["疫病爆发", "Disease Outbreak"], extreme_winds: ["强风", "Extreme Winds"], torrential_rains: ["暴雨", "Torrential Rains"], pollinator_surge: ["授粉昆虫激增", "Pollinator Surge"], optimal_sunlight: ["阳光极佳", "Optimal Sunlight"], moderate_rainfall: ["降雨适中", "Moderate Rainfall"], tsunami: ["海啸", "Tsunami"], earthquake: ["地震", "Earthquake"],
  };
  const harvestConditionText = (key) => harvestConditionNames[key]?.[isEn ? 1 : 0] || humanizeGameLocalizationKey(key, true);
  return String(value || "")
    .replace(/\\_/g, "_")
    .replace(/\[GetDefine\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)(?:\|[^\]]+)?\]/g, (_, group, key) => (
      isEn ? `[Game runtime value: ${group}.${key}]` : `[游戏运行时数值：${group}.${key}]`
    ))
    .replace(/\[GetStaticModifier\(\s*['"]([^'"]+)['"]\s*\)\.GetDesc\]/g, (_, key) => (
      isEn ? `[Modifier evaluated in game: ${humanizeGameLocalizationKey(key, false)}]` : `[修正在游戏中计算：${humanizeGameLocalizationKey(key, false)}]`
    ))
    .replace(/@([A-Za-z0-9_]+)!/g, (_, key) => {
      const aliases = { aut: "authority", inf: "influence", bur: "bureaucracy" };
      return ` ${gameLocalizationReferenceLabel(`concept_${aliases[key] || key}`)} `;
    })
    .replace(/\[GetHarvestConditionType\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)\.GetName\]/g, (_, key) => harvestConditionText(key))
    .replace(/\[THIS\.GetCountry\.GetName(?:NoFormatting)?\]/gi, isEn ? "Target country" : "该国")
    .replace(/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetAdjective(?:NoFormatting)?\]/gi, isEn ? "this country's" : "本国")
    .replace(/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetName(?:NoFormatting)?\]/gi, isEn ? "this country" : "本国")
    .replace(/\[Concept\(\s*'([^']+)'\s*,\s*'([^']+)'\s*\)\]/gi, (_, conceptKey, displayKey) => (
      gameLocalizationReferenceLabel(displayKey.replace(/^\$|\$$/g, "") || conceptKey)
    ))
    .replace(/\[Nbsp\]/gi, " ")
    .replace(/\[(concept_[A-Za-z0-9_]+)\]/gi, (_, key) => gameLocalizationReferenceLabel(key))
    .replace(/\$([A-Za-z0-9_:.]+)(?:\|[^$]+)?\$/g, (_, key) => gameLocalizationReferenceLabel(key))
    .replace(/#!/g, "")
    .replace(/#[A-Za-z0-9_]+(?::\d+)?\s*/g, "")
    .replace(/#$/g, "")
    .replace(/@[A-Za-z0-9_]+!|!(?=[\p{L},.;:，。；：])|!+$/gu, (match) => match.startsWith("@") ? match : "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}


function gameLocalizationReferenceLabel(key) {
  const normalizedKey = String(key || "").replace(/^\$|\$$/g, "");
  const entity = buildingByKey.get(normalizedKey)
    || goodsByKey.get(normalizedKey)
    || byInterestGroup.get(normalizedKey)
    || ideologyByKey.get(normalizedKey)
    || lawByKey.get(normalizedKey)
    || technologyByKey.get(normalizedKey);
  if (entity) return entityText(entity);
  if (normalizedKey.startsWith("concept_")) return humanizeGameLocalizationKey(normalizedKey.slice("concept_".length), false);
  if (normalizedKey.startsWith("ship_group_")) return humanizeGameLocalizationKey(normalizedKey.slice("ship_group_".length), true);
  if (normalizedKey.startsWith("ig_variant_")) return humanizeGameLocalizationKey(normalizedKey.slice("ig_variant_".length), true);
  return humanizeGameLocalizationKey(normalizedKey, true);
}

function humanizeGameLocalizationKey(key, titleCase) {
  const words = String(key || "").replace(/[_:.]+/g, " ").trim();
  if (!titleCase) return words.toLocaleLowerCase();
  return words.replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase());
}

function ideologyInterestGroupRefs(ideology) {
  const related = relatedIdeologyUsage(ideology);
  const map = new Map();
  for (const group of [...related.baseInterestGroups, ...related.characterInterestGroups]) {
    if (group?.key) map.set(group.key, group);
  }
  for (const country of countries || []) {
    for (const group of country.interestGroups || []) {
      if (!group?.key) continue;
      const hasIdeology = [
        ...(group.active_ideologies || []),
        ...(group.added_ideologies || []),
        ...(group.removed_ideologies || []),
      ].some((item) => item.key === ideology?.key);
      if (hasIdeology) map.set(group.key, byInterestGroup.get(group.key) || group);
    }
  }
  return [...map.values()].filter((group) => group?.key);
}

function ideologyOccurrenceRefs(ideology) {
  const keys = new Set();
  const related = relatedIdeologyUsage(ideology);
  const file = fileBaseName(ideology?.source_file).toLowerCase();
  if (related.baseInterestGroups.length || related.characterInterestGroups.length) keys.add("default");
  if ((related.flavorUsage || []).length || file.includes("flavor") || file.includes("event")) keys.add("flavor");
  if (file.includes("tech") || file.includes("technology") || (ideology.unlock_technologies || []).length) keys.add("technology");
  if (file.includes("journal") || (ideology.unlock_journal_entries || []).length) keys.add("journal");
  return [...keys].map((key) => ({ key, loc: { name: `enum.ideologyOccurrence.${key}` } }));
}

function ideologyLawGroupRefs(ideology) {
  const map = new Map();
  for (const stance of ideology?.law_stances || []) {
    if (!stance.law_group_key || map.has(stance.law_group_key)) continue;
    map.set(stance.law_group_key, {
      key: stance.law_group_key,
      id: `law_group:${stance.law_group_key}`,
      loc: { name: stance.loc?.lawGroupName },
    });
  }
  return [...map.values()].sort(sortIdeologyLawGroup);
}

function lawStanceGroupsHtml(ideology) {
  const groups = groupLawStances(ideology?.law_stances || []);
  if (!groups.length) return `<p class="empty compact">${t("board.ideology.noLawStances", "没有法律态度数据。")}</p>`;
  return `<div class="vic3-law-groups">${groups.map((group) => `
    <section class="vic3-law-group">
      <h3>${escapeHtml(t("board.ideology.stanceToward", { group: group.name }))}</h3>
      <div class="vic3-law-lines">
        ${lawAttitudeLinesHtml(group.items)}
      </div>
    </section>
  `).join("")}</div>`;
}

function groupLawStances(stances) {
  const groups = new Map();
  for (const stance of stances || []) {
    const key = stance.law_group_key || "";
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        name: entityText(lawGroupByKey.get(key) || stance, lawGroupByKey.has(key) ? "name" : "lawGroupName", key || t("enum.lawGroupCategory.uncategorized", "未分组")),
        items: [],
      });
    }
    groups.get(key).items.push(stance);
  }
  return [...groups.values()].sort((a, b) => sortIdeologyLawGroup(a, b));
}

function lawStanceChip(stance) {
  const law = lawByKey.get(stance.law_key);
  const name = entityText(law || stance, law ? "name" : "lawName", stance.law_key);
  const stanceLabel = lawStanceLabel(stance.stance);
  const className = `law-pill ${lawStanceClassName(stance.stance)}`;
  const iconHtml = conceptPillIconHtml("law", stance.law_key, name);
  return conceptPill({
    label: `${name} ${stanceLabel}`,
    className,
    title: [stance.law_key, stance.stance].filter(Boolean).join("；"),
    kind: "law",
    key: stance.law_key,
    search: name,
    html: `${iconHtml}<span class="law-name">${escapeHtml(name)}</span><span class="law-stance-label">${escapeHtml(stanceLabel)}</span>`,
  });
}

function lawAttitudeLinesHtml(stances) {
  const grouped = new Map();
  for (const stance of stances || []) {
    const key = stance.stance || "neutral";
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(stance);
  }
  const separator = escapeHtml(t("ui.listSeparator", "、"));
  return lawStanceDisplayOrder
    .filter((stance) => grouped.has(stance))
    .map((stance) => {
      const items = grouped.get(stance).sort((a, b) => (
        localizedCompare(entityText(lawByKey.get(a.law_key) || a, lawByKey.has(a.law_key) ? "name" : "lawName", a.law_key), entityText(lawByKey.get(b.law_key) || b, lawByKey.has(b.law_key) ? "name" : "lawName", b.law_key))
      ));
      const linksHtml = items.map((item) => {
        const law = lawByKey.get(item.law_key);
        const name = entityText(law || item, law ? "name" : "lawName", item.law_key);
        if (!name) return "";
        const href = conceptHref("law", item.law_key);
        const attrs = conceptDataAttributes({
          kind: "law",
          key: item.law_key,
          label: name,
          search: searchNames(law?.id || `law:${item.law_key}`).join(" ") || name,
        });
        return href
          ? `<a class="vic3-law-link" href="${escapeHtml(href)}" ${attrs}>${escapeHtml(name)}</a>`
          : `<span ${attrs}>${escapeHtml(name)}</span>`;
      }).filter(Boolean).join(separator);
      return `
        <div class="vic3-law-line ${lawStanceClassName(stance)}">
          <span>${escapeHtml(lawStanceSentencePrefix(stance))} </span>${linksHtml}
        </div>
      `;
    }).join("");
}

function lawStanceSentencePrefix(stance) {
  return t(`enum.lawStance.${stance}`, stance || "");
}

function resolveJournalSourceRef(rawKey) {
  const key = String(rawKey || "").trim();
  if (!key) return null;
  const candidate = key.startsWith("je_") ? key : `je_${key}`;
  if (Array.isArray(journalEntries) && journalEntries.length) {
    const matched = journalEntries.find((row) => {
      const id = typeof journalId === "function" ? journalId(row) : (row?.id || row?.script_key || "");
      return id === key || id === candidate;
    });
    if (matched) {
      const id = typeof journalId === "function" ? journalId(matched) : (matched?.id || matched?.script_key || candidate);
      const name = typeof journalText === "function" ? journalText(matched, "name", id) : id;
      return { key: id, name, linkable: typeof journalBoardAvailable === "function" ? journalBoardAvailable() : false };
    }
  }
  const scriptLoc = window.PDX_SCRIPT_LOC;
  if (scriptLoc) {
    const langTable = localeRuntime.current === "en" ? scriptLoc.en : scriptLoc.zh;
    const fallbackTable = localeRuntime.current === "en" ? scriptLoc.zh : scriptLoc.en;
    if (key.startsWith("je_") && (langTable?.[key] || fallbackTable?.[key])) {
      return {
        key,
        name: langTable?.[key] || fallbackTable?.[key] || key,
        linkable: typeof journalBoardAvailable === "function" ? journalBoardAvailable() : false,
      };
    }
    if (langTable?.[candidate] || fallbackTable?.[candidate]) {
      return {
        key: candidate,
        name: langTable?.[candidate] || fallbackTable?.[candidate] || candidate,
        linkable: typeof journalBoardAvailable === "function" ? journalBoardAvailable() : false,
      };
    }
  }
  return null;
}

function ideologyUnlockTagsHtml(ideology) {
  const tags = [
    ...(ideology.unlock_technologies || []).map((item) => technologyPill(item, "tag-technology")),
    ...(ideology.unlock_journal_entries || []).map((item) => {
      const resolved = resolveJournalSourceRef(item.key);
      const displayName = resolved?.name || entityText(item);
      const targetKey = resolved?.key || item.key;
      return conceptPill({
        label: t("board.ideology.journalEntryValue", { name: displayName }),
        className: "tag-journal",
        title: targetKey,
        kind: "journal",
        key: targetKey,
        search: searchNames(item.id || targetKey).join(" "),
        href: conceptHref("journal", targetKey),
      });
    }),
  ].filter(Boolean);
  if (!tags.length) return "";
  return `
    <div class="ideology-unlock-tags" aria-label="${escapeHtml(t("board.ideology.unlockSources", "解锁来源"))}">
      ${tags.join("")}
    </div>
  `;
}

function ideologyRuleSourceLabel(ideology) {
  const sources = uniqueUnlockSourceRows(ideology.unlock_sources || []);
  if (!sources.length) return "";
  return `
    <section class="vic3-special-usage ideology-source-usage">
      <h3>${t("board.ideology.source", "来源")}</h3>
      <dl class="field-grid">
        ${sources.slice(0, 12).map((source) => field(ideologySourceKindLabel(source.kind), ideologySourceHtml(source))).join("")}
      </dl>
    </section>
  `;
}

function uniqueUnlockSourceRows(sources) {
  const seen = new Set();
  const result = [];
  for (const source of sources || []) {
    const key = [source.kind, source.source_key, source.source_file, source.loc?.conditionSummary].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(source);
  }
  return result;
}

function ideologySourceKindLabel(kind) {
  return t(`enum.ideologySourceKind.${kind}`, t("board.ideology.source", "来源"));
}

function ideologyTypeLabel(key) {
  return t(`enum.ideologyType.${key}`, key || t("board.ideology.title", "意识形态"));
}

function ideologyOccurrenceLabel(key) {
  return t(`enum.ideologyOccurrence.${key}`, key || "");
}

function ideologyLawFilterGroupLabel(key) {
  return t(`enum.ideologyLawFilterGroup.${key}`, key || "");
}

function ideologySourceHtml(source) {
  const sourceKey = source.source_key || "";
  const sourceName = entityText(source, "sourceName", sourceKey);
  const conditionSummary = renderTextSpec({ message: source.loc?.conditionSummary, fallback: "" });
  let primaryHtml = "";
  if (source.kind === "interest_group_flavor" && byInterestGroup.has(sourceKey)) {
    const group = byInterestGroup.get(sourceKey);
    primaryHtml = conceptPill({
      label: entityText(group) || sourceName || sourceKey,
      className: "tag-ig",
      title: sourceKey,
      kind: "interestGroup",
      key: sourceKey,
      href: conceptHref("interestGroup", sourceKey),
    });
  } else if (source.kind === "event_or_journal") {
    const journalRef = resolveJournalSourceRef(sourceKey);
    if (journalRef) {
      primaryHtml = conceptPill({
        label: journalRef.name,
        className: "tag-journal",
        title: journalRef.key,
        kind: "journal",
        key: journalRef.key,
        href: journalRef.linkable ? conceptHref("journal", journalRef.key) : "",
      });
    } else if (typeof eventByKey !== "undefined" && eventByKey?.has(sourceKey)) {
      const ev = eventByKey.get(sourceKey);
      const evName = typeof eventText === "function" ? eventText(ev, "title", sourceKey) : sourceKey;
      primaryHtml = conceptPill({
        label: evName,
        className: "tag-event",
        title: sourceKey,
        kind: "event",
        key: sourceKey,
        href: conceptHref("event", sourceKey),
      });
    }
  }
  if (!primaryHtml) {
    primaryHtml = escapeHtml(sourceName !== sourceKey ? t("board.ideology.sourceNameWithKey", { name: sourceName, key: sourceKey }) : sourceKey);
  }
  const techHtml = (source.technologies || []).map((item) => technologyPill(item, "tag-technology")).filter(Boolean).join(" ");
  const journalHtml = (source.journal_entries || []).map((item) => {
    const resolved = resolveJournalSourceRef(item.key);
    const label = resolved?.name || entityText(item);
    const targetKey = resolved?.key || item.key;
    return conceptPill({
      label,
      className: "tag-journal",
      title: targetKey,
      kind: "journal",
      key: targetKey,
      href: conceptHref("journal", targetKey),
    });
  }).filter(Boolean).join(" ");
  const parts = [
    primaryHtml,
    techHtml,
    journalHtml,
    conditionSummary && conditionSummary !== t("board.law.scriptCondition", "脚本条件") ? escapeHtml(conditionSummary) : "",
    escapeHtml(fileBaseName(source.source_file)),
  ].filter(Boolean);
  return `<span class="ideology-source-row">${parts.join("；")}</span>`;
}

function ideologySourceText(source) {
  const sourceName = entityText(source, "sourceName", source.source_key);
  const conditionSummary = renderTextSpec({ message: source.loc?.conditionSummary, fallback: "" });
  const parts = [
    sourceName !== source.source_key ? t("board.ideology.sourceNameWithKey", { name: sourceName, key: source.source_key }) : source.source_key,
    ideologyUnlockRefsText(source.technologies, t("board.ideology.technology", "科技")),
    ideologyUnlockRefsText(source.journal_entries, t("board.ideology.journalEntry", "日志条目")),
    conditionSummary && conditionSummary !== t("board.law.scriptCondition", "脚本条件") ? conditionSummary : "",
    fileBaseName(source.source_file),
  ].filter(Boolean);
  return escapeHtml(parts.join("；"));
}

function ideologyUnlockRefsText(items, label) {
  if (!(items || []).length) return "";
  return t("board.ideology.namedRefs", { label, values: (items || []).map((item) => entityText(item)).join(t("ui.listSeparator", "、")) });
}

function ideologyReplacementUsageHtml(related) {
  const rows = (related?.flavorUsage || [])
    .map((rule) => field(ideologyFlavorUsageLabel(rule), ideologyFlavorUsageValue(rule)))
    .filter(Boolean);
  if (!rows.length) return "";
  return `
    <section class="vic3-special-usage ideology-replacement-usage">
      <h3>${t("board.ideology.occurrenceAndReplacement", "出现和替换")}</h3>
      <dl class="field-grid">${rows.join("")}</dl>
    </section>
  `;
}

function ideologyFlavorUsageLabel(rule) {
  return t(`enum.ideologyFlavorUsage.${rule.kind}`, t("board.ideology.flavor", "风味"));
}

function ideologyFlavorUsageValue(rule) {
  const refs = [];
  if (rule.kind === "replaces" && rule.ideologyKey) refs.push(ideologyRefPill(rule.ideologyKey, "tag-ig-removed"));
  if (rule.kind === "replaced_by" && rule.ideologyKey) refs.push(ideologyRefPill(rule.ideologyKey, "tag-ig-added"));
  const countryHtml = fullCountryLinks(rule.countries);
  const ideologyHtml = refs.length ? `<span class="link-list">${refs.join("")}</span>` : "";
  return [ideologyHtml, countryHtml].filter(Boolean).join("");
}

function ideologyFlavorDefinitionHtml(ideology) {
  if (ideology?.flavor_definition_status !== "unassigned") return "";
  return `
    <section class="vic3-special-usage ideology-flavor-definition">
      <h3>${t("board.ideology.flavorDefinition", "风味定义")}</h3>
      <p>${escapeHtml(renderTextSpec({ message: ideology.loc?.flavorDefinitionNote, fallback: t("board.ideology.unassignedFlavorNote", "风味意识形态定义；当前脚本未分配给任何利益集团。") }))}</p>
      <dl class="field-grid">
        ${field(t("board.ideology.status", "状态"), tagPill(t("board.ideology.unassigned", "未分配"), "tag-muted"))}
        ${field(t("board.ideology.file", "文件"), escapeHtml(fileBaseName(ideology.source_file)))}
      </dl>
    </section>
  `;
}

function ideologyWeightSectionHtml(ideology) {
  const requirements = ideology.character_requirements || {};
  const leaderWeight = ideology.interest_group_leader_weight;
  const nonLeaderWeight = ideology.non_interest_group_leader_weight;
  if (!requirements.country && !requirements.interest_group_leader && !requirements.non_interest_group_leader && !leaderWeight && !nonLeaderWeight) return "";
  const hasReq = Boolean(requirements.country || requirements.interest_group_leader || requirements.non_interest_group_leader);
  const reqSection = typeof renderIdeologyRequirementsInterpreterHtml === "function"
    ? (renderIdeologyRequirementsInterpreterHtml(ideology) || (hasReq ? `<section class="ideology-weight-group"><h3>${escapeHtml(t("board.ideology.requirements", localeRuntime.current === "zh-Hans" ? "角色生成要求" : "Character requirements"))}</h3><p class="empty compact">${escapeHtml(localeRuntime.current === "zh-Hans" ? "无额外条件限制。" : "No additional restrictions.")}</p></section>` : ""))
    : [
      weightRequirementHtml(t("board.ideology.countryRequirement", "国家要求"), requirements.country),
      weightRequirementHtml(t("board.ideology.leaderRequirement", "领袖要求"), requirements.interest_group_leader),
      weightRequirementHtml(t("board.ideology.nonLeaderRequirement", "非领袖要求"), requirements.non_interest_group_leader),
    ].filter(Boolean).join("");
  const sections = [
    reqSection,
    weightListHtml(t("board.ideology.leaderWeight", "领袖权重"), leaderWeight, "ig"),
    weightListHtml(t("board.ideology.nonLeaderWeight", "非领袖权重"), nonLeaderWeight, "country"),
  ].filter(Boolean).join("");
  return `
    <details class="collapsible-detail-section ideology-weight-section">
      <summary><span>${t("board.ideology.characterWeight", "角色权重")}</span><small>${t("board.ideology.requirementsAndModifiers", "要求与权重修正")}</small></summary>
      <div class="collapsible-detail-body ideology-weight-body">
        ${sections}
      </div>
    </details>
  `;
}

function weightRequirementHtml(label, requirement) {
  if (!requirement) return "";
  return `
    <section class="ideology-weight-group">
      <h3>${escapeHtml(label)}</h3>
      <p>${escapeHtml(renderTextSpec({ message: requirement.loc?.summary, fallback: t("board.law.scriptCondition", "脚本条件") }))}</p>
      ${conditionRefPills(requirement)}
      ${rawDetails(t("board.law.conditionScript", "条件脚本"), requirement.raw)}
    </section>
  `;
}

function weightListHtml(label, weight, scope = "country") {
  const entries = weight?.entries || [];
  if (!entries.length) return "";
  return `
    <section class="ideology-weight-group">
      <h3>${escapeHtml(label)}</h3>
      <div class="ideology-weight-list">
        ${entries.map((entry) => weightEntryHtml(entry, scope)).join("")}
      </div>
    </section>
  `;
}

function weightEntryHtml(entry, scope = "country") {
  const label = entry.kind === "multiply"
    ? t("board.ideology.weightMultiplier", { value: formatWeightValue(entry.value) })
    : entry.loc?.conditionSummary
      ? t(entry.kind === "base" ? "board.ideology.weightBase" : "board.ideology.weightAdd", { value: formatSignedWeight(entry.value) })
      : t("board.ideology.weightBase", { value: formatWeightValue(entry.value) });
  const condHtml = entry.condition_raw && typeof renderIdeologyWeightEntryConditionHtml === "function"
    ? renderIdeologyWeightEntryConditionHtml(entry, scope)
    : (() => {
      const conditionSummary = renderTextSpec({ message: entry.loc?.conditionSummary, fallback: "" });
      const refs = conditionRefPills(entry);
      return `${conditionSummary ? `<p>${escapeHtml(conditionSummary)}</p>` : ""}${refs}${rawDetails(t("board.law.conditionScript", "条件脚本"), entry.condition_raw)}`;
    })();
  return `
    <article class="ideology-weight-entry">
      <div class="ideology-weight-entry-head">
        <strong>${escapeHtml(label)}</strong>
        ${entry.desc ? `<span>${escapeHtml(weightDescLabel(entry.desc))}</span>` : ""}
      </div>
      ${condHtml}
    </article>
  `;
}

function conditionRefPills(condition) {
  const parts = [
    refItemsPills(condition.interest_groups, "interestGroup", ""),
    refItemsPills(condition.laws, "law", "tag-law"),
    refItemsPills(condition.technologies, "technology", "tag-technology"),
    refItemsPills(condition.journal_entries, "", "tag-journal"),
    refItemsPills(condition.traits, "characterTrait", "tag-trait"),
  ].filter(Boolean);
  return parts.length ? `<div class="ideology-weight-refs">${parts.join("")}</div>` : "";
}

function refItemsPills(items, kind, className) {
  const pills = (items || []).map((item) => {
    if (kind === "technology") return technologyPill(item, className);
    const label = entityText(item);
    const metadata = conceptTooltipMetadata(label, className, kind, item.key);
    return conceptPill({
      label,
      className,
      title: item.key,
      kind,
      key: item.key,
      href: conceptHref(kind, item.key),
      category: metadata.category,
      description: metadata.description,
    });
  }).filter(Boolean);
  return pills.length ? `<span class="link-list">${pills.join("")}</span>` : "";
}

function technologyPill(item, className = "tag-technology") {
  const key = typeof item === "string" ? item : item?.key || "";
  if (!key) return "";
  const technology = technologyByKey.get(key);
  const label = entityText(technology || (typeof item === "string" ? { key } : item));
  const metadata = conceptTooltipMetadata(label, "", "technology", key);
  return conceptPill({
    label,
    className,
    title: key,
    kind: "technology",
    key,
    href: conceptHref("technology", key),
    search: label,
    category: metadata.category,
    description: metadata.description,
    html: `${technologyIconHtml(technology, "technology-reference-icon")}<span>${escapeHtml(label)}</span>`,
  });
}

function formatSignedWeight(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value || "");
  return number > 0 ? `+${number}` : String(number);
}

function formatWeightValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? String(number) : String(value || "");
}

function weightDescLabel(desc) {
  if (desc === "base_value") return t("board.ideology.baseValue", "基础值");
  return desc || "";
}

function lawStanceLabel(stance) {
  return t(`enum.lawStance.${stance}`, stance || "");
}

function lawStanceClassName(stance) {
  return {
    strongly_approve: "stance-strongly-approve",
    approve: "stance-approve",
    neutral: "stance-neutral",
    disapprove: "stance-disapprove",
    strongly_disapprove: "stance-strongly-disapprove",
  }[stance] || "stance-neutral";
}

function relatedIdeologyUsage(ideology) {
  const key = ideology?.key || "";
  const baseInterestGroups = [];
  const characterInterestGroups = [];
  const activeCountries = new Map();
  const addedCountries = new Map();
  const removedCountries = new Map();
  const flavorUsage = new Map();
  if (!key) {
    return { baseInterestGroups, characterInterestGroups, activeCountries: [], addedCountries: [], removedCountries: [], flavorUsage: [] };
  }
  if (ideologyUsageCache.has(key)) return ideologyUsageCache.get(key);
  for (const group of interestGroups || []) {
    if ((group.ideologies || []).some((item) => item.key === key)) baseInterestGroups.push(group);
    if ((group.character_ideologies || []).some((item) => item.key === key)) characterInterestGroups.push(group);
  }
  for (const country of countries || []) {
    for (const group of country.interestGroups || []) {
      if ((group.active_ideologies || []).some((item) => item.key === key)) activeCountries.set(country.tag, country);
      if ((group.added_ideologies || []).some((item) => item.key === key)) addedCountries.set(country.tag, country);
      if ((group.removed_ideologies || []).some((item) => item.key === key)) removedCountries.set(country.tag, country);
      classifyFlavorIdeologyUsage(key, group, country, flavorUsage);
    }
  }
  const result = {
    baseInterestGroups: baseInterestGroups.sort(sortRefByName),
    characterInterestGroups: characterInterestGroups.sort(sortRefByName),
    activeCountries: [...activeCountries.values()].sort(sortCountriesByTag),
    addedCountries: [...addedCountries.values()].sort(sortCountriesByTag),
    removedCountries: [...removedCountries.values()].sort(sortCountriesByTag),
    flavorUsage: [...flavorUsage.values()].map((rule) => ({
      ...rule,
      countries: [...rule.countries.values()].sort(sortCountriesByTag),
    })).sort((a, b) => localizedCompare(ideologyFlavorUsageLabel(a), ideologyFlavorUsageLabel(b))),
  };
  ideologyUsageCache.set(key, result);
  return result;
}

function classifyFlavorIdeologyUsage(key, group, country, out) {
  for (const rule of group.applied_rules || []) {
    const added = rule.added_ideologies || [];
    const removed = rule.removed_ideologies || [];
    if (!added.length && !removed.length) continue;
    const pairedAddedKeys = new Set();
    const pairedRemovedKeys = new Set();
    for (const addedIdeology of added) {
      for (const removedIdeology of removed) {
        if (!sharedIdeologyLawGroupKeys(addedIdeology.key, removedIdeology.key).length) continue;
        pairedAddedKeys.add(addedIdeology.key);
        pairedRemovedKeys.add(removedIdeology.key);
        if (addedIdeology.key === key) {
          addIdeologyFlavorUsage(out, {
            kind: "replaces",
            ideologyKey: removedIdeology.key,
            ideologyName: entityText(removedIdeology),
            country,
          });
        }
        if (removedIdeology.key === key) {
          addIdeologyFlavorUsage(out, {
            kind: "replaced_by",
            ideologyKey: addedIdeology.key,
            ideologyName: entityText(addedIdeology),
            currentKey: removedIdeology.key,
            currentName: entityText(removedIdeology),
            country,
          });
        }
      }
    }
    for (const addedIdeology of added) {
      if (addedIdeology.key === key && !pairedAddedKeys.has(addedIdeology.key)) {
        addIdeologyFlavorUsage(out, {
          kind: "added",
          country,
        });
      }
    }
    for (const removedIdeology of removed) {
      if (removedIdeology.key === key && !pairedRemovedKeys.has(removedIdeology.key)) {
        addIdeologyFlavorUsage(out, {
          kind: "removed",
          country,
        });
      }
    }
  }
}

function sharedIdeologyLawGroupKeys(leftKey, rightKey) {
  const left = new Set(((ideologyByKey.get(leftKey)?.law_stances) || []).map((stance) => stance.law_group_key).filter(Boolean));
  const right = new Set(((ideologyByKey.get(rightKey)?.law_stances) || []).map((stance) => stance.law_group_key).filter(Boolean));
  return [...left].filter((key) => right.has(key));
}

function addIdeologyFlavorUsage(out, rule) {
  const label = [rule.kind, rule.ideologyKey || "", rule.currentKey || ""].join(":");
  if (!out.has(label)) {
    out.set(label, {
      label,
      kind: rule.kind,
      ideologyKey: rule.ideologyKey,
      ideologyName: rule.ideologyName,
      currentKey: rule.currentKey,
      currentName: rule.currentName,
      countries: new Map(),
    });
  }
  if (rule.country?.tag) out.get(label).countries.set(rule.country.tag, rule.country);
}

function interestGroupRefPills(groups, className = "") {
  const pills = (groups || []).map((group) => conceptPill({
    label: entityText(group),
    className,
    title: group.key,
    kind: "interestGroup",
    key: group.key,
    search: searchNames(group.id || `interest_group:${group.key}`).join(" "),
  })).filter(Boolean);
  return pills.length ? `<span class="link-list">${pills.join("")}</span>` : "";
}

function limitedCountryLinks(items, limit = 36) {
  const countriesToShow = (items || []).slice(0, limit);
  const links = countriesToShow.map((country) => conceptPill({
    label: countryRefLabel(country),
    kind: "country",
    key: country.tag,
    title: country.tag,
    href: conceptHref("country", country.tag),
  })).join("");
  const more = (items || []).length > limit ? tagPill(t("ui.moreCountries", { count: localizedNumber((items || []).length - limit) }), "tag-more") : "";
  return links || more ? `<span class="link-list">${links}${more}</span>` : "";
}

function fullCountryLinks(items) {
  const links = (items || []).map((country) => conceptPill({
    label: countryRefLabel(country),
    kind: "country",
    key: country.tag,
    title: country.tag,
    href: conceptHref("country", country.tag),
  })).join("");
  return links ? `<span class="link-list full-link-list">${links}</span>` : "";
}

function interestGroupRuleSummary(rules) {
  const names = unique((rules || []).flatMap((rule) => [
    ...(rule.names || []).map((item) => entityText(item)),
    ...(rule.traits || []).map((item) => entityText(item)),
    ...(rule.added_ideologies || []).map((item) => entityText(item)),
  ]).filter(Boolean));
  if (!names.length) return tagPill(t("board.ideology.baseDefault", "基础默认"), "tag-muted");
  return tagPill(t("board.ideology.ruleCount", { count: localizedNumber(rules.length) }), "tag-special", names.join(t("ui.semicolon", "；")));
}

function interestGroupRuleDetails(rules) {
  if (!(rules || []).length) return "";
  return `
    <details class="script-details interest-group-rule-details">
      <summary>${t("board.ideology.matchingRules", "匹配规则")}</summary>
      <div class="interest-group-rule-list">
        ${rules.map((rule) => {
          const condHtml = rule.condition_raw && typeof renderInterestGroupRuleConditionHtml === "function"
            ? renderInterestGroupRuleConditionHtml(rule)
            : "";
          const fallbackCond = !condHtml && rule.condition_raw
            ? `<div class="minor">${interestGroupLineBreaks(rule.condition_summary_zh || renderTextSpec({ message: rule.loc?.conditionSummary, fallback: t("board.ideology.default", "默认") }))}</div>`
            : "";
          return `
          <section class="interest-group-rule">
            ${condHtml ? "" : fallbackCond}
            <dl class="mini-grid">
              ${field(t("board.ideology.name", "名称"), interestGroupEffectRefPills(rule.names, "interestGroup", "tag-ig-changed"))}
              ${field(t("board.ideology.traits", "特质"), interestGroupEffectRefPills(rule.traits, "interestGroupTrait", "tag-changed-outline"))}
              ${field(t("board.ideology.added", "新增"), interestGroupEffectRefPills(rule.added_ideologies, "ideology", "tag-ig-added"))}
              ${field(t("board.ideology.removed", "移除"), interestGroupEffectRefPills(rule.removed_ideologies, "ideology", "tag-ig-removed"))}
            </dl>
            ${condHtml || rawDetails(t("board.law.conditionScript", "条件脚本"), rule.condition_raw)}
          </section>
        `;
        }).join("")}
      </div>
    </details>
  `;
}

function interestGroupLineBreaks(value) {
  return String(value || "").split(/；|;/).map((line) => escapeHtml(line.trim())).filter(Boolean).join("<br>");
}

function interestGroupEffectRefPills(items, kind, className) {
  const pills = (items || []).map((item) => conceptPill({
    label: entityText(item),
    className,
    title: item.key,
    kind,
    key: item.key,
    href: conceptHref(kind, item.key),
  })).filter(Boolean);
  return pills.length ? `<span class="link-list">${pills.join("")}</span>` : "";
}

function interestGroupTraitApprovalText(trait) {
  const parts = [];
  if (trait?.min_approval) parts.push(t("board.ideology.minimumApproval", { value: interestGroupApprovalLabel(trait.min_approval) }));
  if (trait?.max_approval) parts.push(t("board.ideology.maximumApproval", { value: interestGroupApprovalLabel(trait.max_approval) }));
  return parts.join("；");
}

function interestGroupApprovalLabel(value) {
  return t(`interestGroup.approval.${value}`, value || "");
}

function sameKeySet(left, right) {
  const leftKeys = (left || []).map((item) => item.key).filter(Boolean).sort();
  const rightKeys = (right || []).map((item) => item.key).filter(Boolean).sort();
  return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index]);
}

function interestGroupStyle(group) {
  const hex = byInterestGroup.get(group?.key)?.color?.hex || group?.color?.hex || "";
  return hex ? `--interest-group-color:${escapeHtml(hex)}` : "";
}

function stateRegionTagPills(stateRegion) {
  return [
    stateRegion?.vc_change_kind === "added" ? victorianCenturyBadge(stateRegion) : "",
    refPills(stateRegion.strategic_regions, "tag-region"),
    stateRegionMapiPill(stateRegion),
    stateTraitPills(stateRegion.traits, stateRegion, { showVictorianCenturyBadge: false }),
  ].filter(Boolean).join("");
}

function stateRegionMapiPill(stateRegion) {
  if (!(stateRegion.traits || []).some((trait) => trait.has_mapi)) return "";
  return tagPill("MAPI", "tag-mapi", "MAPI", "mapi-summary");
}

function companyKindText(company) {
  return t(`enum.companyKind.${companyKindKey(company)}`) || companyKindKey(company);
}

function companyKindKey(company) {
  if (company?.company_kind) return company.company_kind;
  if (company?.key === "company_paradox") return "easter_egg";
  return company?.flavored_company ? "historical" : "generic";
}

function prestigeGoodsKindKey(company) {
  if (company?.prestige_goods_kind) return company.prestige_goods_kind;
  const goods = company?.possible_prestige_goods || [];
  const hasGeneric = goods.some((item) => String(item?.key || "").startsWith("prestige_good_generic_"));
  const hasSpecial = goods.some((item) => item?.key && !String(item.key).startsWith("prestige_good_generic_"));
  if (!goods.length) return "none";
  if (hasGeneric && hasSpecial) return "mixed";
  if (hasGeneric) return "generic_only";
  return "special_only";
}

function companyDlcKey(company) {
  return company?.dlc_key || "base";
}

function companyDlcLabel(company) {
  return entityText(company, "dlcName") || t(`enum.companyDlc.${companyDlcKey(company)}`) || companyDlcKey(company);
}

function companyPrestigeLabel(company) {
  return t(`enum.prestigeGoodsKind.${prestigeGoodsKindKey(company)}`) || "";
}

function companyOwnershipPill(company, includeDefault = false) {
  const catKey = company?.category || "capitalist_owned";
  const label = companyCategoryLabel(company, includeDefault);
  if (!label) return "";
  return `<button type="button" class="pill tag-pill tag-company-ownership is-clickable-filter" data-company-ownership-filter="${escapeHtml(catKey)}" data-semantic-key="company-ownership-category:${escapeHtml(catKey)}" title="${escapeHtml(catKey)}">${escapeHtml(label)}</button>`;
}

function companyTagPills(company) {
  return [
    victorianCenturyBadge(company),
    recentUpdateBadge(company),
    limitedRefPills(company.referenced_strategic_regions, "tag-region", 4),
    limitedRefPills(company.referenced_geographic_regions, "tag-region", 3),
    companyOwnershipPill(company, false),
    companyKindKey(company) === "easter_egg" ? tagPill(companyKindText(company), "tag-special") : "",
  ].filter(Boolean).join("");
}

function companyCategoryLabel(company, includeDefault = false) {
  if (!company?.category) {
    if (!includeDefault) return "";
    const option = companyCategoryOptions.find((item) => item.key === "capitalist_owned");
    return option ? companyCategoryOptionLabel(option) : (localeRuntime.current === "en" ? "Capitalist Ownership" : "资本家控股");
  }
  const option = companyCategoryOptions.find((item) => item.key === company.category);
  if (option) return companyCategoryOptionLabel(option);
  return entityText(company, "category", company.category) || company.category;
}

function companyMetaLine(company) {
  return [
    company.preferred_headquarters?.length ? `${t("board.company.headquarters", "总部倾向")}：${refNames(company.preferred_headquarters, " / ")}` : "",
    company.referenced_cultures?.length ? `${t("board.company.relatedCultures", "限定文化")}：${refNames(company.referenced_cultures, " / ")}` : "",
  ].filter(Boolean).join(t("ui.semicolon", "；"));
}

function companyDlcIconPill(company) {
  if (companyDlcKey(company) === "base") return "";
  const option = companyDlcOptions.find((item) => item.key === companyDlcKey(company));
  const label = companyDlcLabel(company);
  const key = companyDlcKey(company);
  return tagPill(
    label,
    "tag-dlc company-dlc-pill",
    key,
    `company-dlc:${key}`,
    option ? dlcIconHtml(option) : "",
  );
}

function companyPrestigeGoodsPills(company) {
  if (!(company.possible_prestige_goods || []).length) return "";
  const kind = prestigeGoodsKindKey(company);
  // "special" goods need no journal; "generic" ones are unlocked through a journal entry
  const kindTag = kind === "special_only" || kind === "generic_only"
    ? tagPill(companyPrestigeLabel(company), `tag-prestige-kind is-${kind === "special_only" ? "special" : "generic"}`, kind, `company-prestige-kind:${kind}`)
    : "";
  return `${limitedHtmlItems((company.possible_prestige_goods || []).map((item) => companyPrestigeGoodPill(item)), 3)}${kindTag}`;
}

function companyPrestigeGoodPill(item) {
  if (!item) return "";
  const key = item.key || "";
  const label = entityText(item) || key;
  return conceptPill({
    label,
    className: "tag-good prestige-good-pill",
    title: key,
    kind: "goods",
    key,
    category: t("board.company.prestigeGoods", "名贵商品"),
    description: t("board.company.prestigeGoodsDescription", { name: label }),
    html: `${goodsIconHtml(item, "prestige-good-icon")}<span>${escapeHtml(label)}</span>`,
  });
}

function goodsIconHtml(item, className = "prestige-good-icon") {
  const path = prestigeGoodIconPath(item?.key || "");
  if (!path) return "";
  return `<img class="${escapeHtml(className)}" src="${path}" alt="">`;
}

function prestigeGoodIconPath(key) {
  if (!key) return "";
  const override = prestigeGoodIconOverrides.get(key);
  const base = String(key).replace(/^prestige_good_/, "");
  const fileName = override || `${base}_prestige.png`;
  return `assets/prestige-goods/${encodeURIComponent(fileName)}`;
}

function companyBuildingStrip(company) {
  const main = (company.building_types || []).map((item) => companyBuildingPill(item));
  const extension = (company.extension_building_types || []).map((item) => companyBuildingPill(item, "extension-building-pill"));
  if (!main.length && !extension.length) return "";
  const separator = main.length && extension.length ? `<span class="company-building-separator" aria-hidden="true"></span>` : "";
  return `${main.join("")}${separator}${extension.join("")}`;
}

function companyBuildingPill(item, className = "") {
  const name = entityText(item) || item?.key || "";
  if (!name) return "";
  const classText = className ? ` ${className}` : "";
  const metadata = buildingTooltipMetadata(item);
  return conceptPill({
    label: name,
    className: `resource-pill image-pill company-building-pill${classText}`,
    title: item?.key || "",
    kind: "building",
    key: item?.key || "",
    category: metadata.category,
    description: metadata.description,
    html: buildingIconHtml(item?.key, name),
  });
}

function resourceSummaryPills(stateRegion) {
  const resourcePills = [
    ...(stateRegion.capped_resources || []).map((item) => resourcePill(item, item.amount)),
    ...(stateRegion.discoverable_resources || []).map((item) => {
      const amount = discoverableResourceAmount(item);
      return resourcePill(item, amount);
    }),
  ];
  return limitedHtmlItems(resourcePills, 6);
}

function stateRegionTooltipResourceHtml(stateRegion) {
  const resources = [
    ...(stateRegion?.capped_resources || []).map((item) => stateRegionTooltipResourceChip(item, item.amount)),
    ...(stateRegion?.discoverable_resources || []).map((item) => {
      const amount = discoverableResourceAmount(item);
      return stateRegionTooltipResourceChip(item, amount);
    }),
    ...(stateRegion?.arable_resources || []).map((item) => stateRegionTooltipResourceChip(item)),
  ].filter(Boolean);
  return resources.length ? `<span class="tooltip-resource-summary">${resources.join("")}</span>` : "";
}

function stateRegionTooltipResourceChip(item, amount = "") {
  const label = entityText(item) || item?.key || "";
  if (!label) return "";
  const icon = buildingIconHtml(item?.key);
  const count = amount !== "" && amount !== null ? `<span class="tooltip-resource-count">${escapeHtml(amount)}</span>` : "";
  const fallback = icon ? "" : `<span class="tooltip-resource-fallback">${escapeHtml(label)}</span>`;
  return `<span class="tooltip-resource-chip" aria-label="${escapeHtml(label)}">${icon}${fallback}${count}</span>`;
}

function agricultureSummaryPills(stateRegion) {
  const arableResources = (stateRegion.arable_resources || []).map((item) => buildingPill(item, "tag-arable"));
  return arableResources.join("");
}

function stateRegionBuildingStrip(stateRegion) {
  const resources = [
    ...(stateRegion.capped_resources || []).map((item) => buildingChip(item, item.amount, "resource-chip")),
    ...(stateRegion.discoverable_resources || []).map((item) => {
      const amount = discoverableResourceAmount(item);
      return buildingChip(item, amount, "resource-chip discoverable-chip");
    }),
  ];
  const agriculture = (stateRegion.arable_resources || []).map((item) => buildingChip(item, "", "resource-chip arable-chip"));
  const items = [...resources, ...agriculture].filter(Boolean);
  return items.length ? items.join("") : "";
}

function buildingChip(item, amount = "", className = "") {
  const name = entityText(item) || item?.key || "";
  const count = amount !== "" && amount !== null ? `<span class="building-chip-count">${escapeHtml(amount)}</span>` : "";
  const classText = className ? ` ${className}` : "";
  const defaults = TAG_TOOLTIP_DEFAULTS.building || {};
  const attrs = conceptDataAttributes({
    kind: "building",
    key: item?.key || name,
    label: name,
    search: name,
    category: defaults.category || "",
    description: formatTooltipDescription(defaults.description, { label: name, key: item?.key || name, category: defaults.category || "" }),
  });
  return `<span class="building-chip${classText}" ${attrs}>${buildingIconHtml(item?.key, name)}${count}</span>`;
}

function limitedHtmlItems(items, limit) {
  const filtered = (items || []).filter(Boolean);
  if (filtered.length <= limit) return filtered.join("");
  return `${filtered.slice(0, limit).join("")}${tagPill(t("ui.moreItems", { count: localizedNumber(filtered.length - limit) }), "tag-more")}`;
}

function sameTraditionCultures(traditions, groups) {
  const blocks = (traditions || []).map((tradition) => {
    const related = groups?.[tradition.key] || [];
    if (!related.length) return "";
    return `
      <div class="inline-block">
        <span class="minor">${escapeHtml(entityText(tradition))}</span>
        ${cultureLinks(related)}
      </div>
    `;
  }).filter(Boolean);
  return blocks.length ? blocks.join("") : "";
}

function dynamicNameList(country) {
  const list = country.dynamicNameVariants || [];
  if (!list.length) {
    return `<p class="empty compact">${escapeHtml(t("board.country.dynamic.noNames"))}</p>`;
  }
  const sorted = [...list].sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));
  return `<div class="rule-list">${sorted.map((variant) => {
    const condHtml = typeof renderCountryVariantConditionHtml === "function"
      ? renderCountryVariantConditionHtml(variant.trigger_raw, { key: "trigger", title: t("board.country.flags.triggerCondition"), unwrap: "trigger" })
      : rawDetails(t("board.country.dynamic.conditionScript"), variant.trigger_raw);
    const revYes = variant.is_revolutionary === true || variant.is_revolutionary === "yes" || variant.is_revolutionary === "是";
    const revHtml = revYes ? field(t("board.country.dynamic.revolutionary"), localizedBoolean(variant.is_revolutionary)) : "";
    const refsHtml = condHtml ? "" : field(t("board.country.dynamic.references"), refsText(variant));
    return `
    <article class="rule-item">
      <div class="rule-head">
        <strong>${escapeHtml(entityText(variant) || variant.name_key)}</strong>
        <span class="minor">${escapeHtml(variant.name_key)}</span>
      </div>
      <dl class="mini-grid">
        ${field(t("board.country.dynamic.adjective"), escapeHtml(entityText(variant, "adjective", "") || variant.adjective_key || ""))}
        ${field(t("board.country.dynamic.priority"), escapeHtml(variant.priority || "0"))}
        ${revHtml}
        ${refsHtml}
      </dl>
      ${condHtml}
    </article>
  `;
  }).join("")}</div>`;
}

function dynamicStateNameList(stateRegion) {
  const variants = visibleDynamicStateNameVariants(stateRegion);
  if (!variants.length) {
    return `<p class="empty compact">${t("board.region.noNameVariants", "无地区名称变体。")}</p>`;
  }
  if (typeof getSiteManifest === "function" && getSiteManifest().features?.resourceSubsiteDetail && (typeof renderDynamicStateNameConditionHtml === "function" || typeof renderDynamicNameTrigger === "function")) {
    const rows = (stateRegion.dynamic_name_variants || []).map((v) => {
      const loc = v.loc && (v.loc.name || "");
      const displayName = loc ? (entityText(v) || v.name_key || "") : (v.name_key || "");
      const triggerHtml = v.trigger_raw
        ? (typeof renderDynamicStateNameConditionHtml === "function"
          ? renderDynamicStateNameConditionHtml(v.trigger_raw, { inline: true })
          : renderDynamicNameTrigger(v.trigger_raw))
        : "";
      return `<div class="erwr-name-variant">
        <span class="erwr-name-variant-name">${escapeHtml(displayName)}</span>
        ${triggerHtml}
      </div>`;
    });
    return `<div class="erwr-name-variants">${rows.join("")}</div>`;
  }
  return `<div class="rule-list">${variants.map((variant) => `
    <article class="rule-item">
      <div class="rule-head">
        <strong>${escapeHtml(entityText(variant) || variant.name_key)}</strong>
        <span class="minor">${escapeHtml(variant.name_key)}</span>
      </div>
      <dl class="mini-grid">
        ${field(t("board.region.appliedName", "采用名称"), escapeHtml(entityText(variant) || variant.name_key || ""))}
        ${field(t("board.region.source", "来源"), escapeHtml(fileBaseName(variant.source_file)))}
      </dl>
      ${typeof renderDynamicStateNameConditionHtml === "function"
        ? renderDynamicStateNameConditionHtml(variant.trigger_raw)
        : rawDetails(t("board.region.appliedCondition", "采用条件"), variant.trigger_raw)}
    </article>
  `).join("")}</div>`;
}

function dynamicMapColorList(country) {
  if (!(country.dynamicMapColorRules || []).length) {
    return `<p class="empty compact">${escapeHtml(t("board.country.dynamic.noMapColors"))}</p>`;
  }
  return `<div class="rule-list">${country.dynamicMapColorRules.map((rule) => {
    const condHtml = typeof renderCountryVariantConditionHtml === "function"
      ? renderCountryVariantConditionHtml(rule.possible_raw, { key: "possible", title: t("board.country.flags.triggerCondition"), unwrap: "possible" })
      : rawDetails(t("board.country.dynamic.conditionScript"), rule.possible_raw);
    const refsHtml = condHtml ? "" : field(t("board.country.dynamic.references"), refsText(rule));
    return `
    <article class="rule-item color-rule">
      <div class="rule-head">
        <span class="color-name">
          <span class="country-color" style="${colorStyle(rule.color_hex)}" aria-hidden="true"></span>
          <strong>${escapeHtml(rule.key)}</strong>
        </span>
        <span class="minor">${escapeHtml(rule.color_key)} ${escapeHtml(rule.color_hex)}</span>
      </div>
      <dl class="mini-grid">
        ${field(t("board.country.dynamic.color"), colorValue(rule.color_hex, splitNumbers(rule.color_rgb)))}
        ${refsHtml}
      </dl>
      ${condHtml}
    </article>
  `;
  }).join("")}</div>`;
}

function renderCountryFlagVariantCardHtml(country, variant) {
  const triggerCardHtml = typeof renderCountryVariantConditionHtml === "function"
    ? renderCountryVariantConditionHtml(variant.triggerRaw, { key: "trigger", title: t("board.country.flags.triggerCondition"), unwrap: "trigger" })
    : rawDetails(t("board.country.flags.triggerCondition"), variant.triggerRaw);
  const exportTagHtml = (variant.exportKey && variant.exportKey !== variant.key)
    ? conceptTag(variant.exportKey, "tag", `country-flag-variant:${variant.exportKey}`)
    : "";
  const triggerMetaHtml = triggerCardHtml
    ? ""
    : field(t("board.country.flags.trigger"), escapeHtml(localizedFlagTriggerSummary(variant.triggerSummary)));
  const subjectCantonHtml = variant.subjectCanton
    ? field(t("board.country.flags.subjectCanton"), escapeHtml(variant.subjectCanton))
    : "";
  const showOverlord = variant.allowOverlordCanton === true || variant.allowOverlordCanton === "yes" || variant.allowOverlordCanton === "是";
  const overlordCantonHtml = showOverlord
    ? field(t("board.country.flags.overlordCanton"), localizedBoolean(variant.allowOverlordCanton))
    : "";
  return `
    <article class="country-flag-variant-card">
      <img class="country-flag-variant-image" src="${escapeHtml(variant.image)}" alt="${escapeHtml(countryFlagVariantAlt(country, variant))}">
      <div class="country-flag-variant-body">
        <div class="rule-head country-flag-variant-head">
          <strong>${escapeHtml(variant.key)}</strong>
          ${exportTagHtml}
        </div>
        <dl class="mini-grid country-flag-variant-meta">
          ${field(t("board.country.dynamic.priority"), escapeHtml(String(variant.priority ?? 0)))}
          ${triggerMetaHtml}
          ${subjectCantonHtml}
          ${overlordCantonHtml}
        </dl>
        ${triggerCardHtml}
      </div>
    </article>
  `;
}

function countryFlagVariantSection(country) {
  const flagInfo = countryFlagData[country?.tag];
  const variants = flagInfo?.variants || [];
  if (!variants.length) return "";
  const sorted = [...variants].sort((a, b) => Number(b.priority ?? 0) - Number(a.priority ?? 0));
  const FLAG_PREVIEW_LIMIT = 12;
  const visible = sorted.slice(0, FLAG_PREVIEW_LIMIT);
  const extra = sorted.slice(FLAG_PREVIEW_LIMIT);
  const toggleLabel = localeRuntime?.current === "zh-Hans"
    ? `展开其余 ${localizedNumber(extra.length)} 面国旗变体`
    : `Show ${extra.length} more flag variants`;
  const extraBlock = extra.length ? `
    <div class="country-flag-variant-grid country-flag-variant-extra" hidden>
      ${extra.map((variant) => renderCountryFlagVariantCardHtml(country, variant)).join("")}
    </div>
    <button type="button" class="country-flag-variant-toggle" data-more-count="${extra.length}" aria-expanded="false">${escapeHtml(toggleLabel)}</button>
  ` : "";
  const body = `
    <div class="country-flag-variant-grid">
      ${visible.map((variant) => renderCountryFlagVariantCardHtml(country, variant)).join("")}
    </div>
    ${extraBlock}
  `;
  return `<section class="country-flag-variant-section"><div class="country-flag-variant-section-heading"><h3>${escapeHtml(t("board.country.flags.title"))}</h3><span class="minor">${escapeHtml(t("board.country.flags.count", { count: localizedNumber(variants.length) }))}</span></div>${body}</section>`;
}

function countryFlagVariantAlt(country, variant) {
  const name = entityText(country) || country?.tag || t("board.country.flags.countryAlt");
  return `${name} ${variant.key || variant.exportKey || t("board.country.flags.flagAlt")}`;
}

function localizedFlagTriggerSummary(value) {
  const messageKey = {
    默认候选: "defaultCandidate",
    控制印度的一部分地区: "controlsPartOfIndia",
    使用英国旗帜: "usesBritishFlag",
    君主制: "monarchy",
    共和制: "republic",
    委员会共和制: "councilRepublic",
    神权制: "theocracy",
  }[value];
  return messageKey ? t(`board.country.flags.${messageKey}`) : value || t("board.country.flags.defaultCandidate");
}

function localizedBoolean(value) {
  if (value === true || value === "yes" || value === "是") return escapeHtml(t("ui.yes"));
  if (value === false || value === "no" || value === "否") return escapeHtml(t("ui.no"));
  return value == null ? "" : escapeHtml(String(value));
}

function refsText(rule) {
  const parts = [];
  if (rule.referenced_tags) parts.push(`${t("board.country.reference.country")}${t("ui.colon")}${rule.referenced_tags}`);
  if (rule.referenced_cultures) parts.push(`${t("board.country.reference.culture")}${t("ui.colon")}${rule.referenced_cultures}`);
  if (rule.referenced_laws) parts.push(`${t("board.country.reference.law")}${t("ui.colon")}${rule.referenced_laws}`);
  if (rule.referenced_journal_entries) parts.push(`${t("board.country.reference.journalEntry")}${t("ui.colon")}${rule.referenced_journal_entries}`);
  if (rule.referenced_variables) parts.push(`${t("board.country.reference.variable")}${t("ui.colon")}${rule.referenced_variables}`);
  return parts.length ? escapeHtml(parts.join(t("ui.clauseSeparator"))) : "";
}

function rawDetails(label, value) {
  if (!value) return "";
  return `
    <details class="script-details">
      <summary>${escapeHtml(label)}</summary>
      <pre>${escapeHtml(value)}</pre>
    </details>
  `;
}

function lawIconHtml(law, className = "law-icon") {
  const baseName = fileBaseName(law?.icon).replace(/\.(dds|png|webp|tga)$/i, "");
  if (!baseName) return "";
  const alt = entityText(law, "name", t("board.law.title", "法律"));
  const path = `assets/laws/${encodeURIComponent(baseName)}.png`;
  return webpPreferredImageHtml({ className, path, alt, errorAction: "remove" });
}

function technologyIconHtml(technology, className = "technology-icon") {
  const fileName = fileBaseName(technology?.icon).replace(/\.dds$/i, ".webp");
  if (!fileName || fileName === fileBaseName(technology?.icon)) return "";
  const title = entityText(technology, "name", technology?.key || t("entity.technology", "科技"));
  return `<img class="${escapeHtml(className)}" src="assets/technologies/${encodeURIComponent(fileName)}" alt="" title="${escapeHtml(title)}" onerror="this.remove()">`;
}

function achievementIconHtml(achievement, className = "achievement-icon") {
  const key = achievement?.key || "";
  if (!key) return "";
  const title = entityText(achievement, "name", key);
  return `<img class="${escapeHtml(className)}" src="assets/achievements/${encodeURIComponent(key)}.webp" alt="" title="${escapeHtml(title)}" onerror="this.hidden=true">`;
}

function economyEntityIconHtml(entity, category, className = "economy-icon") {
  const key = entity?.key || "";
  const iconPath = entity?.icon?.site_path || entity?.icon_path || "";
  if (!iconPath) return "";
  const fileName = fileBaseName(iconPath || entity?.icon?.source || "");
  const path = iconPath;
  if (fileName && !fileName.toLowerCase().endsWith(".webp")) return "";
  const title = entityText(entity, "name", key);
  return `<img class="${escapeHtml(className)}" src="${escapeHtml(path)}" alt="" title="${escapeHtml(title)}" onerror="this.hidden=true">`;
}

function lawPill(law) {
  if (!law?.key) return "";
  return conceptPill({
    label: entityText(law),
    className: "tag-law",
    title: law.key,
    kind: "law",
    key: law.key,
    href: conceptHref("law", law.key),
  });
}

function sortIdeologyRefsByType(left, right) {
  return orderValue(ideologyTypeOrder, ideologyTypeKey(ideologyByKey.get(left?.key) || left))
    - orderValue(ideologyTypeOrder, ideologyTypeKey(ideologyByKey.get(right?.key) || right))
    || sortRefByName(left, right);
}

function lawPills(keys) {
  const pills = (keys || []).map((key) => lawPill(lawByKey.get(key) || { key })).filter(Boolean);
  return pills.length ? `<span class="link-list">${pills.join("")}</span>` : "";
}

function collapsibleDetailSection(title, html, meta = "") {
  const body = String(html || "").trim();
  if (!body) return "";
  return `
    <details class="collapsible-detail-section">
      <summary>
        <span>${escapeHtml(title)}</span>
        ${meta ? `<small>${escapeHtml(meta)}</small>` : ""}
      </summary>
      <div class="collapsible-detail-body">${body}</div>
    </details>
  `;
}

function buildingIconHtml(key) {
  const fileName = buildingIconFileByKey[key];
  if (!fileName) return "";
  const path = `assets/buildings/${encodeURIComponent(fileName)}`;
  return `<img class="resource-icon" src="${path}" decoding="async" alt="">`;
}

function companyIconHtml(company) {
  const label = entityText(company) || company?.key || t("entity.company", "公司");
  const title = [label, company?.icon].filter(Boolean).join("；");
  const path = companyIconPath(company?.icon);
  if (!path) return `<span class="company-icon-placeholder" title="${escapeHtml(title)}">司</span>`;
  return webpPreferredImageHtml({
    className: "company-logo",
    path,
    alt: "",
    title,
    errorAction: "broken",
  });
}

function companyIconPath(icon) {
  const sourceName = fileBaseName(icon);
  const baseName = sourceName.replace(/\.(dds|png|webp|tga)$/i, ".png");
  if (!baseName || !/\.png$/i.test(baseName)) return "";
  return `assets/companies/${encodeURIComponent(baseName)}`;
}

function countryFlagIconHtml(country, className = "country-flag-inline") {
  const image = countryDefaultFlagImage(country);
  if (!image) return "";
  const label = entityText(country) || country?.tag || "country";
  const tag = country?.tag || "";
  const title = [label, tag].filter(Boolean).join(" ");
  return `<img class="${escapeHtml(className)}" src="${escapeHtml(image)}" alt="" title="${escapeHtml(title)}">`;
}

function countryDefaultFlagImage(country) {
  const tag = country?.tag || country?.key || "";
  if (!tag) return "";
  const variants = countryFlagData[tag]?.variants || [];
  return variants.find((variant) => variant.key === tag)?.image || variants[0]?.image || "";
}

function ideologyIconHtml(ideology, className = "ideology-icon") {
  const label = entityText(ideology, "name", t("board.ideology.title", "意识形态"));
  const title = [label, ideology?.key].filter(Boolean).join("；");
  const path = ideologyIconPath(ideology?.icon) || (ideology ? "assets/ideologies/no_ideology.png" : "");
  if (!path) return `<span class="${escapeHtml(className)} ideology-icon-placeholder" title="${escapeHtml(title)}"></span>`;
  return webpPreferredImageHtml({ className, path, alt: "", title, fallbackSrc: "assets/ideologies/no_ideology.png" });
}

function withAssetCacheToken(path) {
  if (!assetCacheToken || !path.startsWith("assets/ideologies/")) return path;
  const [resource, ...fragments] = path.split("#");
  const queryStart = resource.indexOf("?");
  const base = queryStart < 0 ? resource : resource.slice(0, queryStart);
  const query = new URLSearchParams(queryStart < 0 ? "" : resource.slice(queryStart + 1));
  query.set("v", assetCacheToken);
  return `${base}?${query}${fragments.length ? `#${fragments.join("#")}` : ""}`;
}

function webpPreferredImageHtml({ className, path, alt, title = "", fallbackSrc = "", errorAction = "" }) {
  const escapedClass = escapeHtml(className);
  const escapedPath = escapeHtml(withAssetCacheToken(path));
  const escapedAlt = escapeHtml(alt);
  const titleAttribute = title ? ` title="${escapeHtml(title)}"` : "";
  const fallbackAttribute = `${fallbackSrc ? ` data-image-fallback="${escapeHtml(fallbackSrc)}"` : ""}${errorAction ? ` data-image-error-action="${escapeHtml(errorAction)}"` : ""}`;
  if (!standaloneWebpAssetPaths.has(path)) {
    return `<img class="${escapedClass}" src="${escapedPath}" decoding="async" alt="${escapedAlt}"${titleAttribute}${fallbackAttribute}>`;
  }
  const webpPath = escapeHtml(withAssetCacheToken(path.replace(/\.png$/i, ".webp")));
  return `<picture><source srcset="${webpPath}" type="image/webp"><img class="${escapedClass}" src="${escapedPath}" decoding="async" alt="${escapedAlt}"${titleAttribute}${fallbackAttribute}></picture>`;
}

// error 不冒泡；capture 同时覆盖随后由详情/列表插入的图片。
document.addEventListener("error", (event) => {
  const image = event.target;
  if (image?.tagName !== "IMG") return;
  if (image.dataset.imageErrorHandler === "military-ship-visual") {
    handleMilitaryShipVisualError(image, image.dataset.imageFallback || "");
    return;
  }
  const fallback = image.dataset.imageFallback;
  if (fallback) {
    delete image.dataset.imageFallback;
    // picture 的 source 优先于 img.src；回退前移除它，避免仍重试失败的 WebP。
    image.closest("picture")?.querySelectorAll("source").forEach((source) => source.remove());
    image.src = fallback;
  } else if (image.dataset.imageErrorAction === "remove") {
    image.remove();
  } else if (image.dataset.imageErrorAction === "broken") {
    image.classList.add("is-broken");
  }
}, true);

function ideologyIconPath(icon) {
  const rawBase = fileBaseName(icon);
  if (!rawBase) return "";
  const baseName = rawBase.replace(/\.(dds|png|webp|tga)$/i, ".png");
  if (!/\.png$/i.test(baseName)) return "";
  return `assets/ideologies/${encodeURIComponent(baseName)}`;
}

function interestGroupIconHtml(group, className = "interest-group-icon") {
  const label = entityText(group, "name", t("board.ideology.interestGroup", "利益集团"));
  const path = interestGroupIconPath(group?.texture);
  if (!path) return `<span class="${escapeHtml(className)} interest-group-icon-placeholder" title="${escapeHtml(label)}"></span>`;
  return `<img class="${escapeHtml(className)}" src="${path}" alt="" title="${escapeHtml(label)}" onerror="if(window.handleCharacterChipIconError&&this.closest('.character-dense-icon-chip')){window.handleCharacterChipIconError(this);}else{this.hidden=true;}">`;
}

function interestGroupIconPath(texture) {
  const baseName = fileBaseName(texture).replace(/\.dds$/i, ".webp");
  if (!baseName || baseName === fileBaseName(texture)) return "";
  return `assets/interest-groups/${encodeURIComponent(baseName)}`;
}

function dlcIconHtml(option) {
  if (!option?.icon) return "";
  return `<img class="dlc-icon" src="assets/dlc/${encodeURIComponent(option.icon)}" alt="" onerror="this.hidden=true">`;
}

function fileBaseName(file) {
  return String(file || "").split(/[\\/]/).pop() || "";
}

function colorValue(hex, rgb) {
  if (!hex) return "";
  const hexText = String(hex).toUpperCase();
  const rgbText = Array.isArray(rgb) && rgb.length ? `RGB ${rgb.join(", ")}` : "";
  return `
    <span class="color-value">
      <span class="country-color" style="${colorStyle(hex)}" aria-hidden="true"></span>
      <span>${escapeHtml(hexText)}</span>
      <span class="minor">${escapeHtml(rgbText)}</span>
    </span>
  `;
}

function colorStyle(hex) {
  return hex ? `background:${escapeHtml(hex)}` : "";
}

function countryBorderStyle(hex) {
  return hex ? `--country-color:${escapeHtml(hex)}` : "";
}

function countryNameText(country) {
  const variants = countryVariantNames(country);
  const suffix = variants.length
    ? `<span class="name-variants">（${escapeHtml(variants.join("/"))}）</span>`
    : "";
  return `${escapeHtml(entityText(country) || country.name || country.tag || "")}${suffix}`;
}

function stateRegionNameText(stateRegion) {
  const variants = stateRegionVariantNames(stateRegion);
  const suffix = variants.length
    ? `<span class="name-variants">（${escapeHtml(variants.join("/"))}）</span>`
    : "";
  return `${escapeHtml(entityText(stateRegion) || stateRegion.key)}${suffix}`;
}

function countryVariantNames(country) {
  const names = [];
  const seen = new Set([entityText(country) || country.name || country.tag || ""]);
  for (const variant of country.dynamicNameVariants || []) {
    const name = entityText(variant) || variant.name_key || "";
    if (!name || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  return names;
}

function stateRegionVariantNames(stateRegion) {
  return visibleDynamicStateNameVariants(stateRegion).map((variant) => entityText(variant) || variant.name_key);
}

function conditionDetails(label, condition) {
  if (!condition) return "";
  const summary = renderTextSpec({
    message: condition.loc?.summary || condition.loc?.conditionSummary,
    fallback: t("board.law.scriptCondition", "脚本条件"),
  });
  return `${summary ? `<p><strong>${escapeHtml(label)}${escapeHtml(t("ui.colon", "："))}</strong>${escapeHtml(summary)}</p>` : ""}${rawDetails(label, condition.raw || condition.condition_raw)}`;
}

function visibleDynamicStateNameVariants(stateRegion) {
  const seen = new Set([entityText(stateRegion) || stateRegion.key]);
  const visible = [];
  for (const variant of stateRegion.dynamic_name_variants || []) {
    const name = entityText(variant, "name", "");
    if (!name || name === variant.name_key || seen.has(name)) continue;
    seen.add(name);
    visible.push(variant);
  }
  return visible;
}

function countryCapitalText(country) {
  const capital = entityText(byStateRegion.get(country.capital), "name", country.capital) || country.capital || t("ui.none");
  const stateRegion = byStateRegion.get(country.capital);
  const strategicRegionNames = (stateRegion?.strategic_regions || [])
    .map((region) => t("board.country.strategicRegionSummary", { name: strategicRegionName(byStrategicRegion.get(region.key) || region) }));
  const suffix = strategicRegionNames.length ? t("ui.parenthetical", { value: strategicRegionNames.join(t("ui.listSeparator")) }) : "";
  return escapeHtml(t("board.country.capitalSummary", { capital, suffix }));
}

function stateRegionSummaryText(stateRegion) {
  return t("board.region.startingOwnersSummary", { owners: countryRefNames(stateRegion.starting_owners) });
}

function refNames(items, separator = t("ui.listSeparator")) {
  const names = (items || []).map(refName).filter(Boolean);
  return names.length ? names.join(separator) : t("ui.none");
}

function refName(item) {
  if (!item) return "";
  if (item.tag) return countryRefLabel(item);
  if (item.key && byStrategicRegion.has(item.key)) return strategicRegionName(byStrategicRegion.get(item.key));
  if (item.key && byStateRegion.has(item.key)) return entityText(byStateRegion.get(item.key)) || item.key;
  return entityText(item);
}

function countryNameWithTag(tag) {
  return countryRefLabel({ tag });
}

function countryRefNames(items, separator = t("ui.listSeparator")) {
  const names = (items || []).map(countryRefLabel).filter(Boolean);
  return names.length ? names.join(separator) : t("ui.none");
}

function countryRefLabel(item) {
  if (!item) return "";
  const tag = item.tag || item.key || "";
  if (!tag) return "";
  const country = byTag.get(tag);
  const name = entityText(item) || entityText(country) || tag;
  return `${name}(${tag})`;
}

function strategicRegionName(region) {
  const rawName = entityText(region) || region?.key || "";
  if (!isWrappedLocalizationKey(rawName)) return rawName;
  const stateKey = rawName.slice(1, -1);
  const stateRegion = byStateRegion.get(stateKey);
  return entityText(stateRegion) || stateKey || rawName;
}

function isSeaStrategicRegion(region) {
  return String(region?.source_file || "").includes("water_strategic_regions")
    || isWrappedLocalizationKey(entityText(region));
}

function isSeaStateRegion(stateRegion) {
  return seaStateRegionKeys.has(stateRegion?.key);
}

function isWrappedLocalizationKey(value) {
  return typeof value === "string" && value.length > 2 && value.startsWith("$") && value.endsWith("$");
}

function stateRegionBorderStyle(stateRegion) {
  const regionKey = stateRegion.strategic_regions?.[0]?.key;
  const hex = byStrategicRegion.get(regionKey)?.map_color?.hex || "";
  return countryBorderStyle(hex);
}

function firstStrategicRegionOrder(stateRegion) {
  const values = (stateRegion.strategic_regions || []).map((region) => orderValue(strategicRegionOrderByKey, region.key));
  return values.length ? Math.min(...values) : Number.MAX_SAFE_INTEGER;
}

function stateRegionResourceCount(stateRegion) {
  return (stateRegion.arable_resources || []).length
    + (stateRegion.capped_resources || []).length
    + (stateRegion.discoverable_resources || []).length;
}

function buildStateKeyByProvinceColor() {
  const map = new Map();
  for (const stateRegion of stateRegions) {
    for (const color of stateRegion.province_colors || []) {
      map.set(normalizeProvinceColorKey(color), stateRegion.key);
    }
  }
  return map;
}

function stateRegionResourceValue(stateRegion, resourceKey) {
  const capped = (stateRegion.capped_resources || []).find((item) => item.key === resourceKey);
  const discoverable = (stateRegion.discoverable_resources || []).find((item) => item.key === resourceKey);
  if (capped || discoverable) {
    const amount = Number(capped?.amount || 0) + Number(discoverable ? discoverableResourceAmount(discoverable, 0) : 0);
    return {
      value: amount,
      detail: String(amount),
    };
  }
  const arable = (stateRegion.arable_resources || []).find((item) => item.key === resourceKey);
  if (arable) {
    const arableLand = Number(stateRegion.arable_land || 0);
    return {
      value: arableLand || 1,
      detail: arableLand ? `耕地 ${arableLand}` : "可建",
    };
  }
  return {
    value: 0,
    detail: "",
  };
}

function cultureRelationForStateRegion(stateRegion, selectedCulture) {
  if (!selectedCulture) return { rank: 0, label: "未选择文化" };
  if (isSeaStateRegion(stateRegion)) return { rank: 0, label: "海域" };
  const homelands = stateRegion.homeland_cultures || [];
  if (homelands.some((cultureRef) => cultureRef.key === selectedCulture.key)) {
    return { rank: 5, label: t("map.cultureRelation.homeland", { culture: entityText(selectedCulture) }) };
  }
  let best = { rank: 0, label: "无关系" };
  for (const cultureRef of homelands) {
    const culture = byCulture.get(cultureRef.key);
    if (!culture) continue;
    const relation = cultureRelation(selectedCulture, culture);
    if (relation.rank > best.rank) best = relation;
  }
  return best;
}

function cultureRelation(selectedCulture, culture) {
  if (selectedCulture.language?.key && selectedCulture.language.key === culture.language?.key) {
    return { rank: 4, label: t("map.cultureRelation.sameLanguage", { culture: entityText(culture) }) };
  }
  if (selectedCulture.language_group?.key && selectedCulture.language_group.key === culture.language_group?.key) {
    return { rank: 3, label: t("map.cultureRelation.sameLanguageGroup", { culture: entityText(culture) }) };
  }
  if (selectedCulture.heritage?.key && selectedCulture.heritage.key === culture.heritage?.key) {
    return { rank: 2, label: t("map.cultureRelation.sameHeritage", { culture: entityText(culture) }) };
  }
  if (selectedCulture.heritage_group?.key && selectedCulture.heritage_group.key === culture.heritage_group?.key) {
    return { rank: 1, label: t("map.cultureRelation.sameHeritageGroup", { culture: entityText(culture) }) };
  }
  return { rank: 0, label: "无关系" };
}

function cultureRelationColor(rank, isSea) {
  if (isSea) return MAP_SEA_COLOR;
  if (rank === 5) return "#1f5f8b";
  if (rank === 4) return "#238a7d";
  if (rank === 3) return "#77b9a8";
  if (rank === 2) return "#8a5a9e";
  if (rank === 1) return "#cab6dc";
  return "#eee9df";
}

function mapModeLabel(mode) {
  if (mode === "country") return "开局归属";
  if (mode === "strategicRegion") return "战略区域";
  if (mode === "terrain") return t("map.terrainView", "地形视图");
  if (mode === "mapi") return t("map.mapiView", "MAPI视图");
  if (mode === "company") return "公司关联";
  if (mode === "cultureFilter") return "文化筛选";
  if (mode === "resourceSelection") return "资源潜力";
  if (mode === "stateStatistics") return t("board.stateStatistics.title", "地域资源与人口统计");
  if (mode === "culture") return "文化关系";
  if (mode === "trait") return "地区特质";
  return "资源潜力";
}

function mapSubjectLabel() {
  const option = mapSubjectOptions(state.mapMode).find((item) => item.value === state.mapSubject);
  return option?.label || state.mapSubject || "";
}

function automaticMapSubjectLabel(mode) {
  if (mode === "country") return "开局归属";
  if (mode === "company") return "当前公司列表";
  if (mode === "cultureFilter") return cultureFilterMapLabel();
  if (mode === "resourceSelection") return selectedResourceMapLabel();
  return mapModeLabel(mode);
}

function selectedResourceMapLabel() {
  const labels = [...state.resourceFilters]
    .map((key) => resourceFilterLabel(resourceFilterByKey.get(key)))
    .filter(Boolean);
  if (!labels.length) return t("filter.strategicRegions");
  return labels.length > 3
    ? `${labels.slice(0, 3).join(t("ui.listSeparator"))}${t("ui.listSeparator")}${t("ui.moreItems", { count: labels.length - 3 })}`
    : labels.join(t("ui.listSeparator"));
}

function cultureFilterMapLabel() {
  const labels = [
    ...selectedTraitFilterLabels(state.heritageGroups, "传承组"),
    ...selectedTraitFilterLabels(state.heritages, "传承"),
    ...selectedTraitFilterLabels(state.languageGroups, "语言组"),
    ...selectedTraitFilterLabels(state.languages, "语言"),
  ];
  if (state.tradition) {
    const tradition = cultureTraitByKey.get(state.tradition);
    labels.push(t("map.cultureRelation.tradition", { tradition: entityText(tradition) || state.tradition }));
  }
  if (!labels.length) return "未选择文化特质";
  return labels.length > 3 ? `${labels.slice(0, 3).join("、")}等 ${labels.length} 项` : labels.join("、");
}

function selectedTraitFilterLabels(values, prefix) {
  return [...values].map((key) => {
    const trait = cultureTraitByKey.get(key);
    return `${prefix}：${entityText(trait) || key}`;
  });
}

function formatMapLabelValue(value) {
  return Number.isFinite(Number(value)) ? String(Number(value)) : String(value || "");
}

function normalizeProvinceColorKey(value) {
  const match = String(value || "").trim().match(/^x?([0-9a-fA-F]{6})$/);
  return match ? `x${match[1].toUpperCase()}` : "";
}

function rgbToProvinceColor(r, g, b) {
  return `x${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function interpolateColor(fromHex, toHex, amount) {
  const from = hexToRgb(fromHex);
  const to = hexToRgb(toHex);
  const ratio = clampNumber(amount, 0, 1);
  const rgb = from.map((value, index) => Math.round(value + (to[index] - value) * ratio));
  return rgbToHexString(rgb);
}

function hexToRgb(hex) {
  const value = String(hex || "#000000").replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return [0, 0, 0];
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function rgbToHexString(rgb) {
  return `#${rgb.map((value) => clampNumber(value, 0, 255).toString(16).padStart(2, "0")).join("")}`;
}

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || 0));
}

function searchPlaceholder() {
  if (state.view === "culture") return t("board.culture.searchPlaceholder");
  if (state.view === "character") return t("board.character.searchPlaceholder");
  if (state.view === "name-pool") return t("board.namePool.searchPlaceholder");
  if (state.view === "region") return t("board.region.searchPlaceholder");
  if (state.view === "company") return t("board.company.searchPlaceholder");
  if (state.view === "ideology") return t("board.ideology.searchPlaceholder");
  if (state.view === "law") {
    return state.lawTab === "amendments"
      ? t("board.law.amendments.searchPlaceholder", "搜索修正案、法律或效果")
      : t("board.law.searchPlaceholder");
  }
  if (state.view === "event") return t("board.event.searchPlaceholder");
  return t("board.country.searchPlaceholder");
}

function unitColorText(country) {
  const values = [
    country.primaryUnitColor && t("board.country.unitColor.primary", { value: country.primaryUnitColor }),
    country.secondaryUnitColor && t("board.country.unitColor.secondary", { value: country.secondaryUnitColor }),
    country.tertiaryUnitColor && t("board.country.unitColor.tertiary", { value: country.tertiaryUnitColor }),
  ].filter(Boolean);
  return values.length ? escapeHtml(values.join(t("ui.listSeparator"))) : "";
}

function splitNumbers(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  return String(value).split(/\s+/).map(Number).filter(Number.isFinite);
}

function countrySearchBlob(country) {
  return [
    country.tag,
    country.capital,
    country.countryType,
    countryTypeTagLabel(country),
    country.tier,
    country.isDualHeritage === "是" ? "双传承" : "",
    country.religion,
    ...country.primaryCultures,
    ...refSearchParts(country.primaryCultureHeritageGroups),
    ...refSearchParts(country.primaryCultureHeritages),
    ...refSearchParts(country.primaryCultureLanguageGroups),
    ...refSearchParts(country.primaryCultureLanguages),
    ...refSearchParts(country.primaryCultureTraditions),
    ...refSearchParts(country.primaryCultureHomelandStrategicRegions),
    ...refSearchParts(country.primaryCultureHomelandStateRegions),
    ...refSearchParts(country.locationStrategicRegions),
    ...refSearchParts(country.locationStateRegions),
    ...refSearchParts(country.formationStrategicRegions),
    ...refSearchParts(country.formationStateRegions),
    ...country.startingStates,
    ...country.formationStates,
    ...country.releaseStates,
    ...country.canFormTags,
    country.specialMechanic,
    ...(country.specialTags || []),
    country.colorHex,
    ...(country.dynamicNameVariants || []).flatMap((variant) => [
      variant.name_key,
      variant.adjective_key,
      entityText(variant),
      entityText(variant, "adjective", ""),
      variant.referenced_tags,
      variant.referenced_cultures,
      variant.referenced_laws,
      variant.referenced_journal_entries,
      variant.referenced_variables,
    ]),
  ].join(" ").toLowerCase();
}

function cultureSearchBlob(culture) {
  return [
    culture.key,
    culture.religion?.key,
    ...refSearchParts([culture.heritage_group, culture.heritage, culture.language_group, culture.language]),
    ...refSearchParts(culture.traditions),
    ...refSearchParts(culture.homeland_strategic_regions),
    ...refSearchParts(culture.homeland_state_regions),
    ...refSearchParts(culture.related_countries),
    ...refSearchParts(culture.obsessions),
    ...refSearchParts(culture.taboos),
  ].join(" ").toLowerCase();
}

function stateRegionSearchBlob(stateRegion) {
  return [
    ...searchNames(stateRegion.id || `state_region:${stateRegion.key}`),
    entityText(stateRegion),
    stateRegion.numeric_id,
    stateRegion.subsistence_building,
    ...refSearchParts(stateRegion.strategic_regions),
    ...refSearchParts(stateRegion.starting_owners),
    ...refSearchParts(stateRegion.homeland_cultures),
    ...refSearchParts(stateRegion.traits),
    ...stateTraitSearchParts(stateRegion.traits),
    ...dynamicStateNameSearchParts(stateRegion.dynamic_name_variants),
    ...refSearchParts(stateRegion.arable_resources),
    ...resourceSearchParts(stateRegion.capped_resources),
    ...resourceSearchParts(stateRegion.discoverable_resources),
  ].join(" ").toLowerCase();
}

function strategicRegionSearchBlob(region) {
  return [
    ...searchNames(region.id || `strategic_region:${region.key}`),
    strategicRegionName(region),
    region.capital_province,
    ...refSearchParts(region.states),
    ...refSearchParts(region.homeland_cultures),
    ...refSearchParts(region.starting_owners),
  ].join(" ").toLowerCase();
}

function geographicRegionSearchBlob(region) {
  return [
    ...searchNames(region.id || `geographic_region:${region.key}`),
    geographicRegionDisplayName(region),
    ...refSearchParts(geographicRegionStrategicRegions(region)),
    ...refSearchParts(geographicRegionStateRegions(region)),
  ].join(" ").toLowerCase();
}

function geographicRegionDisplayName(region) {
  return entityText(region) || region?.key || "";
}

function companySearchBlob(company) {
  return [
    ...searchNames(company.id || `company:${company.key}`),
    entityText(company),
    entityText(company, "description"),
    company.category,
    companyKindText(company),
    companyPrestigeLabel(company),
    companyDlcLabel(company),
    company.source_file,
    ...refSearchParts(company.preferred_headquarters),
    ...refSearchParts(company.referenced_state_regions),
    ...refSearchParts(company.referenced_strategic_regions),
    ...refSearchParts(company.referenced_geographic_regions),
    ...refSearchParts(company.referenced_cultures),
    ...refSearchParts(company.referenced_countries),
    ...refSearchParts(company.building_types),
    ...refSearchParts(company.extension_building_types),
    ...refSearchParts(company.referenced_buildings),
    ...refSearchParts(company.possible_prestige_goods),
    ...refSearchParts(company.required_technologies),
    ...refSearchParts(company.ai_will_do_technologies),
    company.potential_raw,
    company.attainable_raw,
    company.possible_raw,
    company.prestige_goods_trigger_raw,
    company.ai_will_do_raw,
  ].join(" ").toLowerCase();
}

function ideologySearchBlob(ideology) {
  const typeKey = ideologyTypeKey(ideology);
  return [
    ...searchNames(ideology.id || `ideology:${ideology.key}`),
    entityText(ideology),
    cleanIdeologyDescription(entityText(ideology, "description", "")),
    ideologyTypeLabel(typeKey),
    fileBaseName(ideology.source_file),
    ...refSearchParts(ideology.unlock_technologies),
    ...refSearchParts(ideology.unlock_journal_entries),
    ...(ideology.unlock_sources || []).flatMap((source) => [
      source.source_key,
      entityText(source, "sourceName", source.source_key),
      fileBaseName(source.source_file),
      renderTextSpec({ message: source.loc?.conditionSummary, fallback: "" }),
    ]),
    ideology.flavor_definition_status,
    renderTextSpec({ message: ideology.loc?.flavorDefinitionNote, fallback: "" }),
    ...ideologyWeightSearchParts(ideology),
    ...refSearchParts(ideologyInterestGroupRefs(ideology)),
    ...refSearchParts(ideologyOccurrenceRefs(ideology)),
    ...lawStanceSearchParts(ideology.law_stances),
  ].join(" ").toLowerCase();
}

function lawSearchBlob(law) {
  const group = lawGroupByKey.get(law.group_key);
  return [
    ...searchNames(law.id || `law:${law.key}`),
    entityText(law),
    law.group_key,
    entityText(group || law, group ? "name" : "groupName", law.group_key),
    law.progressiveness,
    entityText(law, "modifierSummary", ""),
    law.parent,
    ...(law.disallowing_laws || []),
    ...(law.enactment_effects || []).map((effect) => (typeof lawEnactmentEffectLabel === "function" ? lawEnactmentEffectLabel(effect) : "")),
    ...(law.disallowed_buildings || []).flatMap((item) => [item.key, entityText(item)]),
    ...(law.removed_buildings_on_activate || []).flatMap((item) => [item.key, entityText(item)]),
    ...(law.modifiers || []).flatMap((modifier) => [modifier.key, entityText(modifier), entityText(modifier, "description", ""), renderTextSpec({ message: modifier.loc?.summary, fallback: "" })]),
    ...conditionSearchParts(law.can_enact),
    ...conditionSearchParts(law.is_visible),
    ...conditionSearchParts(group?.enable),
    ...conditionSearchParts(group?.change_allowed_trigger),
  ].filter(Boolean).join(" ").toLowerCase();
}

function ideologyWeightSearchParts(ideology) {
  return [
    ...conditionSearchParts(ideology.character_requirements?.country),
    ...conditionSearchParts(ideology.character_requirements?.interest_group_leader),
    ...conditionSearchParts(ideology.character_requirements?.non_interest_group_leader),
    ...weightSearchParts(ideology.interest_group_leader_weight),
    ...weightSearchParts(ideology.non_interest_group_leader_weight),
  ];
}

function weightSearchParts(weight) {
  return (weight?.entries || []).flatMap((entry) => [
    entry.kind,
    entry.value,
    entry.desc,
    renderTextSpec({ message: entry.loc?.conditionSummary, fallback: "" }),
    ...conditionSearchParts(entry),
  ]);
}

function conditionSearchParts(condition) {
  if (!condition) return [];
  return [
    renderTextSpec({ message: condition.loc?.summary, fallback: "" }),
    renderTextSpec({ message: condition.loc?.conditionSummary, fallback: "" }),
    ...refSearchParts(condition.interest_groups),
    ...refSearchParts(condition.laws),
    ...refSearchParts(condition.technologies),
    ...refSearchParts(condition.journal_entries),
    ...refSearchParts(condition.traits),
    ...(condition.variables || []),
  ];
}

function lawStanceSearchParts(stances) {
  return (stances || []).flatMap((stance) => [
    stance?.law_group_key,
    entityText(lawGroupByKey.get(stance?.law_group_key) || stance, lawGroupByKey.has(stance?.law_group_key) ? "name" : "lawGroupName", stance?.law_group_key),
    stance?.law_key,
    entityText(lawByKey.get(stance?.law_key) || stance, lawByKey.has(stance?.law_key) ? "name" : "lawName", stance?.law_key),
    stance?.stance,
    lawStanceLabel(stance?.stance),
  ]).filter(Boolean);
}

function refSearchParts(items) {
  return (items || []).flatMap((item) => [
    ...searchNames(item?.id || item?.key || item?.tag || ""),
    item?.key,
    item?.tag,
    entityText(item),
    item?.group_key,
    entityText(item, "groupName", ""),
  ]).filter(Boolean);
}

function resourceSearchParts(items) {
  return (items || []).flatMap((item) => [
    item?.key,
    entityText(item),
    item?.amount,
    item?.discovered_amount,
    item?.undiscovered_amount,
  ]).filter(Boolean);
}

function stateTraitSearchParts(traits) {
  return (traits || []).flatMap((trait) => [
    entityText(trait, "category", ""),
    entityText(trait, "modifierSummary", ""),
    trait?.has_mapi ? "MAPI" : "",
    ...(trait?.categories || []).flatMap((category) => [category.key, stateTraitCategoryLabel(category), entityText(category, "name", "")]),
    ...(trait?.modifiers || []).flatMap((modifier) => [
      modifier.key,
      entityText(modifier),
      entityText(modifier, "description", ""),
      entityText(modifier, "valueDisplay", ""),
      entityText(modifier, "summary", ""),
    ]),
  ]).filter(Boolean);
}

function dynamicStateNameSearchParts(variants) {
  return (variants || []).flatMap((variant) => [
    variant.name_key,
    entityText(variant),
    variant.trigger_raw,
  ]).filter(Boolean);
}

function resourceOptionToken(filter) {
  const label = filter.labelKey ? t(filter.labelKey) : resourceFilterLabel(filter);
  const checked = state.resourceFilters.has(filter.key);
  const icon = resourceFilterIconHtml(filter, label);
  return `
    <button class="filter-token filter-token-with-icon resource-filter-token" type="button" data-filter-token data-resource-filter="${escapeHtml(filter.key)}" data-filter-tooltip="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" aria-pressed="${checked ? "true" : "false"}">
      ${icon || escapeHtml(label)}
    </button>
  `;
}

function resourceFilterIconHtml(filter, label) {
  if (filter?.icon) return `<img class="resource-icon resource-filter-pop-icon" src="assets/${escapeHtml(filter.icon)}" alt="">`;
  const iconKey = (filter?.resources || filter?.arableResources || filter?.companyBuildings || [])[0] || "";
  return buildingIconHtml(iconKey, label);
}

function resourceFilterLabel(filter) {
  if (filter?.labelKey) return t(filter.labelKey);
  const resourceKey = (filter?.resources || filter?.arableResources || filter?.companyBuildings || [])[0] || filter?.key || "";
  const building = buildingByKey.get(resourceKey);
  const localized = building ? entityText(building, "name", "") : "";
  if (localized && localized !== resourceKey) return localized;
  if (typeof localeRuntime !== "undefined" && localeRuntime.current === "en") {
    return filter?.labelEn || filter?.label || resourceKey;
  }
  return filter?.label || filter?.labelEn || resourceKey;
}

function companyDlcOptionToken(option, checked = false) {
  const title = `${t(`enum.companyDlc.${option.key}`)} / ${option.title || option.key}`;
  return `
    <button class="filter-token filter-token-with-icon dlc-filter-token" type="button" data-filter-token data-company-dlc="${escapeHtml(option.key)}" aria-label="${escapeHtml(title)}" title="${escapeHtml(title)}" aria-pressed="${checked ? "true" : "false"}">
      ${dlcIconHtml(option)}
    </button>
  `;
}

function optionToken(kind, value, label, checked = false, extraClass = "") {
  const classText = extraClass ? ` ${extraClass}` : "";
  return `<button class="filter-token${classText}" type="button" data-filter-token data-${kind}="${escapeHtml(value)}" aria-pressed="${checked ? "true" : "false"}">${escapeHtml(label)}</button>`;
}

function buildActiveHint(count) {
  const parts = [];
  const addCount = (labelKey, value) => value && parts.push(t("filter.active.count", { label: t(labelKey), count: localizedNumber(value) }));
  if (state.search) parts.push(t("filter.active.search", { value: state.search }));
  if (state.globalSearch) parts.push(t("filter.active.global", { value: state.globalSearch }));
  if (state.view === "country") addCount("filter.active.status", state.flags.size);
  if (state.view === "country") addCount("filter.active.tier", state.tiers.size);
  if (state.view === "country") addCount("filter.active.type", state.types.size);
  if (state.view !== "ideology" && state.strategicRegions.size) {
    addCount(state.view === "culture" ? "filter.homelandStrategicRegions" : state.view === "company" ? "filter.relatedStrategicRegions" : "filter.strategicRegions", state.strategicRegions.size);
  }
  if (["country", "culture"].includes(state.view)) addCount("filter.active.heritageGroup", state.heritageGroups.size);
  if (["country", "culture"].includes(state.view)) addCount("filter.active.heritage", state.heritages.size);
  if (["country", "culture"].includes(state.view)) addCount("filter.active.languageGroup", state.languageGroups.size);
  if (["country", "culture"].includes(state.view)) addCount("filter.active.language", state.languages.size);
  if ((state.view === "region" || state.view === "company") && state.resourceFilters.size) {
    addCount(state.view === "company" ? "filter.active.buildings" : "filter.resources", state.resourceFilters.size);
  }
  if (state.view === "region" && state.stateTraitFilters.size) {
    const count = state.stateTraitFilters.has("all") ? t("filter.active.all") : localizedNumber(state.stateTraitFilters.size);
    parts.push(t("filter.active.stateTraits", { count }));
  }
  if (state.view === "company") addCount("filter.active.companyType", state.companyKinds.size);
  if (state.view === "company" && state.companyCategories?.size) {
    parts.push(`${t("board.company.category")}：${localizedNumber(state.companyCategories.size)}`);
  }
  if (state.view === "company" && state.companyRestrictionFilter === "restricted") {
    parts.push(translateMessage("board.company.filterRestricted", localeRuntime.current === "en" ? "Culture/country restricted" : "有文化或国家限制"));
  } else if (state.view === "company" && state.companyRestrictionFilter === "unrestricted") {
    parts.push(translateMessage("board.company.filterUnrestricted", localeRuntime.current === "en" ? "No culture/country restriction" : "无文化或国家限制"));
  }
  if (state.view === "company" && state.companyUnincorporatedOnly) {
    parts.push(translateMessage("board.company.filterUnincorporated", localeRuntime.current === "en" ? "No incorporation required" : "无需整合"));
  }
  if (state.view === "company" && state.companyRecentUpdateVersions.size) {
    parts.push(t("board.company.filterRecentVersionsActive", { versions: [...state.companyRecentUpdateVersions].join(" / ") }));
  }
  if (state.view === "company" && state.includeIndustryCharter) parts.push(t("filter.active.industryCharter"));
  if (state.view === "company") addCount("filter.active.prestigeGoods", state.companyPrestigeGoods.size);
  if (state.view === "company") addCount("filter.active.dlc", state.companyDlcs.size);
  if (state.view === "ideology") addCount("filter.active.type", state.ideologyTypes.size);
  if (state.view === "ideology") addCount("filter.active.interestGroup", state.ideologyGroups.size);
  if (state.view === "ideology") addCount("filter.active.occurrence", state.ideologyOccurrences.size);
  if (state.view === "ideology") addCount("filter.active.lawGroup", state.ideologyLawGroups.size);
  if (state.view === "law" && state.lawTab === "amendments") {
    addCount("filter.active.lawAmendmentFeature", state.lawAmendmentFeatures.size);
    addCount("filter.active.lawGroup", state.lawGroups.size);
  } else if (state.view === "law") {
    addCount("filter.active.lawGroup", state.lawGroups.size);
  }
  if (["country", "culture"].includes(state.view) && state.tradition) parts.push(t("filter.active.tradition", { value: getTraitName(state.tradition) }));
  return parts.join(t("ui.listSeparator"));
}

function getTraitName(key) {
  return entityText(cultureTraitByKey.get(key)) || key;
}

function toggleSet(set, value, checked) {
  if (!value) return;
  if (checked) set.add(value);
  else set.delete(value);
}

function setTokenPressed(button, pressed) {
  if (!button) return;
  button.setAttribute("aria-pressed", String(pressed));
}

function syncTokenGroup(container, selectedValue) {
  if (!container) return;
  container.querySelectorAll("[data-filter-token]").forEach((button) => {
    const tokenValue = Object.entries(button.dataset)
      .find(([key]) => key !== "filterToken")?.[1] || "";
    setTokenPressed(button, tokenValue === selectedValue);
  });
}

function syncSetWithOptions(set, options) {
  const allowed = new Set((options || []).map((item) => item.key));
  for (const key of [...set]) {
    if (!allowed.has(key)) {
      set.delete(key);
    }
  }
}

function compactRefs(items) {
  return (items || []).filter((item) => item?.key);
}

function unique(values) {
  return [...new Set(values)];
}

function uniqueByKey(items) {
  const byKey = new Map();
  for (const item of items || []) {
    if (item?.key && !byKey.has(item.key)) byKey.set(item.key, item);
  }
  return [...byKey.values()];
}

function sortRefByName(a, b) {
  return localizedCompare(entityText(a), entityText(b)) || (a.key || a.tag).localeCompare(b.key || b.tag);
}

function sortStrategicRegionRef(a, b) {
  return orderValue(strategicRegionOrderByKey, a.key) - orderValue(strategicRegionOrderByKey, b.key)
    || localizedCompare(strategicRegionName(a), strategicRegionName(b))
    || a.key.localeCompare(b.key);
}

function sortHeritageGroupRef(a, b) {
  return orderValue(heritageGroupOrderByKey, a.key) - orderValue(heritageGroupOrderByKey, b.key) || sortRefByName(a, b);
}

function sortLanguageGroupRef(a, b) {
  return languageGroupSortBucket(a) - languageGroupSortBucket(b) || sortRefByName(a, b);
}

function languageGroupSortBucket(ref) {
  const key = ref?.key || "";
  if (/sinitic|japonic|koreanic|tibeto|hmongic|daic/.test(key)) return 10;
  if (/indo_aryan|dravidian|iranic/.test(key)) return 20;
  if (/semitic|turkic|berber|armenian/.test(key)) return 30;
  if (/germanic|romance|slavic|baltic|celtic|hellenic|uralic|albanic|vasconic/.test(key)) return 40;
  if (/austronesian|austroasiatic/.test(key)) return 50;
  if (/bantu|nilotic|kushitic|mande|kwa|volta|chadic|saharan|songhai|senegambian|kru|gur|furan|khoisan|kordofanian|ubangian|central_sudanic|benue_congo|senufic|mal/.test(key)) return 60;
  if (/algic|arawakan|aymaran|caddoan|cariban|chibchan|chonan|eskaleut|hokan|iroquoian|mayan|misumalpan|muskogean|na_dene|oto_manguean|penutian|quechuan|salishan|siouan|tarascan|tupian|uto_aztecan|pama_nyungan/.test(key)) return 90;
  return 70;
}

function orderValue(orderMap, key) {
  return orderMap.has(key) ? orderMap.get(key) : Number.MAX_SAFE_INTEGER;
}

function orderValueByList(orderList, key) {
  const index = orderList.indexOf(key);
  return index >= 0 ? index : Number.MAX_SAFE_INTEGER;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;");
}

// ---------- 统一双层子导航组件原语（L2 底线轨 + L3 凹槽分段器）与统一加载占位 ----------
function updateSubnavScrollFade(scrollEl) {
  if (!scrollEl) return;
  const maxScroll = Math.max(0, scrollEl.scrollWidth - scrollEl.clientWidth);
  if (maxScroll <= 2) {
    delete scrollEl.dataset.overflowLeft;
    delete scrollEl.dataset.overflowRight;
    return;
  }
  const left = scrollEl.scrollLeft;
  if (left > 2) scrollEl.dataset.overflowLeft = "true";
  else delete scrollEl.dataset.overflowLeft;
  if (left < maxScroll - 2) scrollEl.dataset.overflowRight = "true";
  else delete scrollEl.dataset.overflowRight;
}

function syncSubnavRailOverflow(container) {
  if (!container || typeof container.querySelectorAll !== "function") return;
  const scrollers = container.matches?.(".v3-subnav-rail-scroll")
    ? [container]
    : [...container.querySelectorAll(".v3-subnav-rail-scroll")];
  for (const scrollEl of scrollers) {
    updateSubnavScrollFade(scrollEl);
    if (scrollEl.dataset.overflowBound !== "true") {
      scrollEl.dataset.overflowBound = "true";
      scrollEl.addEventListener("scroll", () => updateSubnavScrollFade(scrollEl), { passive: true });
    }
  }
  if (typeof window !== "undefined" && !window.__v3SubnavResizeBound) {
    window.__v3SubnavResizeBound = true;
    window.addEventListener("resize", () => {
      document.querySelectorAll(".v3-subnav-rail-scroll").forEach(updateSubnavScrollFade);
    }, { passive: true });
  }
}

function renderSubnavRailInnerHtml({ ariaLabel = "", tabs = [], tablistClass = "" } = {}) {
  const tabsHtml = (tabs || []).map((tab) => {
    const active = Boolean(tab.active);
    const attrs = (tab.attrs || []).join(" ");
    const prefixHtml = tab.prefixHtml ? String(tab.prefixHtml) : "";
    const countHtml = tab.badgeHtml
      ? tab.badgeHtml
      : (tab.showCount && tab.count !== null && tab.count !== undefined && tab.count !== "")
        ? `<small class="v3-subnav-count">${escapeHtml(String(tab.count))}</small>`
        : "";
    return `<button class="v3-subnav-tab${tab.extraClass ? ` ${escapeHtml(tab.extraClass)}` : ""}${active ? " is-active" : ""}" type="button" role="tab" aria-selected="${String(active)}"${attrs ? ` ${attrs}` : ""}>${prefixHtml}<span>${escapeHtml(tab.label)}</span>${countHtml ? ` ${countHtml}` : ""}</button>`;
  }).join("");
  return `<div class="v3-subnav-rail-inner"><div class="v3-subnav-rail-scroll"><div class="v3-subnav-tabs${tablistClass ? ` ${escapeHtml(tablistClass)}` : ""}" role="tablist" aria-label="${escapeHtml(ariaLabel)}">${tabsHtml}</div></div></div>`;
}

function renderSegmentedTrackHtml({ ariaLabel = "", items = [], trackClass = "", role = "group" } = {}) {
  const buttonsHtml = (items || []).map((item) => {
    const active = Boolean(item.active);
    const attrs = (item.attrs || []).join(" ");
    const pressedAttr = role === "tablist" ? `aria-selected="${String(active)}"` : `aria-pressed="${String(active)}"`;
    const countHtml = item.count !== null && item.count !== undefined && item.count !== "" && Number(item.count) !== 0
      ? `<small class="v3-segmented-count">${escapeHtml(String(item.count))}</small>`
      : "";
    return `<button class="v3-segmented-btn${item.extraClass ? ` ${escapeHtml(item.extraClass)}` : ""}${active ? " is-active" : ""}" type="button" ${pressedAttr}${attrs ? ` ${attrs}` : ""}><span>${escapeHtml(item.label)}</span>${countHtml}</button>`;
  }).join("");
  return `<div class="v3-segmented-track${trackClass ? ` ${escapeHtml(trackClass)}` : ""}" role="${escapeHtml(role)}" aria-label="${escapeHtml(ariaLabel)}">${buttonsHtml}</div>`;
}

function renderBoardLoadingPlaceholderHtml(text = "") {
  const message = text || (typeof t === "function" ? t("ui.loadingPill", "正在加载数据，请稍候…") : "正在加载数据，请稍候…");
  return `<div class="v3-loading-placeholder" role="status" aria-live="polite">
    <div class="v3-loading-placeholder-head"><span>${escapeHtml(message)}</span></div>
    <div class="v3-loading-skeleton-grid">
      <div class="v3-loading-skeleton-bar"></div>
      <div class="v3-loading-skeleton-bar"></div>
      <div class="v3-loading-skeleton-bar"></div>
      <div class="v3-loading-skeleton-bar"></div>
    </div>
  </div>`;
}

if (typeof document !== "undefined" && typeof window !== "undefined" && !window.__vic3FlagToggleBound) {
  window.__vic3FlagToggleBound = true;
  document.addEventListener("click", (event) => {
    const btn = event.target?.closest?.(".country-flag-variant-toggle");
    if (!btn) return;
    const section = btn.closest(".country-flag-variant-section");
    const extra = section?.querySelector(".country-flag-variant-extra");
    if (!extra) return;
    const expanded = extra.hidden;
    extra.hidden = !expanded;
    btn.setAttribute("aria-expanded", String(expanded));
    const count = Number(btn.dataset.moreCount || 0);
    const isZh = typeof localeRuntime !== "undefined" && localeRuntime?.current === "zh-Hans";
    btn.textContent = expanded
      ? (isZh ? "收起其余国旗变体" : "Show fewer flag variants")
      : (isZh ? `展开其余 ${typeof localizedNumber === "function" ? localizedNumber(count) : count} 面国旗变体` : `Show ${count} more flag variants`);
  });
}
