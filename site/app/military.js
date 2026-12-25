const MILITARY_CULTURE_GRAPHICS_OPTIONS = [
  { key: "default", labelKey: "board.military.cultureGraphics.default" },
  { key: "east_asian", labelKey: "board.military.cultureGraphics.east_asian" },
  { key: "south_asian", labelKey: "board.military.cultureGraphics.south_asian" },
  { key: "african", labelKey: "board.military.cultureGraphics.african" },
  { key: "arabic", labelKey: "board.military.cultureGraphics.arabic" },
  { key: "decentralised_americas", labelKey: "board.military.cultureGraphics.decentralised_americas" },
  { key: "polynesian", labelKey: "board.military.cultureGraphics.polynesian" },
];

const MILITARY_SHIP_CORE_SLOTS = [
  "ship_mod_slot_armor",
  "ship_mod_slot_guns",
  "ship_mod_slot_propulsion",
  "ship_mod_slot_range",
];

const MILITARY_SHIP_CORE_STAT_ORDER = [
  "ship_hit_points_max_add",
  "ship_armor_add",
  "ship_hull_damage_add",
  "ship_crew_damage_add",
  "ship_critical_hit_chance_add",
  "ship_critical_hit_multiplier_add",
  "ship_accuracy_add",
  "ship_movement_speed_add",
  "ship_vulnerability_add",
  "ship_screening_add",
  "ship_crew_max_add",
  "ship_supply_capacity_add",
];

const MILITARY_SHIP_SECONDARY_STAT_ORDER = [
  "ship_visibility_add",
  "ship_detection_add",
  "ship_readiness_gain_add",
  "ship_power_projection_add",
  "ship_blockade_strength_add",
  "ship_carrying_capacity_add",
  "ship_marine_capacity_add",
  "ship_max_distance_to_port_add",
  "ship_construction_progress_max_add",
];

const MILITARY_STAT_ICON_MAP = {
  unit_offense_add: "assets/military-stats/offense.webp",
  unit_defense_add: "assets/military-stats/defense.webp",
  max_manpower: "assets/military-stats/manpower.webp",
  supply_capacity: "assets/military-stats/overseas_supply.webp",
  unit_morale_loss_add: "assets/military-stats/morale.webp",
  unit_morale_loss_mult: "assets/military-stats/morale.webp",
  unit_morale_damage_mult: "assets/military-stats/morale.webp",
  unit_morale_recovery_mult: "assets/military-stats/morale.webp",
  ship_hit_points_max_add: "assets/military-stats/hull_healthpoints_navy.webp",
  ship_crew_max_add: "assets/military-stats/total_crew_navy.webp",
  ship_armor_add: "assets/military-stats/armor_navy.webp",
  ship_movement_speed_add: "assets/military-stats/speed_navy.webp",
  ship_supply_capacity_add: "assets/military-stats/supplies_navy.webp",
  ship_carrying_capacity_add: "assets/military-stats/carry_capacity_navy.webp",
  ship_marine_capacity_add: "assets/military-stats/marine_capacity.webp",
  ship_hull_damage_add: "assets/military-stats/hull_damage_navy.webp",
  ship_hull_damage_mult: "assets/military-stats/hull_damage_navy.webp",
  ship_crew_damage_add: "assets/military-stats/crew_damage_navy.webp",
  ship_crew_damage_mult: "assets/military-stats/crew_damage_navy.webp",
  ship_critical_hit_chance_add: "assets/military-stats/critical_chance_navy.webp",
  ship_critical_hit_chance_mult: "assets/military-stats/critical_chance_navy.webp",
  ship_critical_hit_multiplier_add: "assets/military-stats/critical_damage_navy.webp",
  ship_accuracy_add: "assets/military-stats/accuracy.webp",
  ship_accuracy_mult: "assets/military-stats/accuracy.webp",
  ship_readiness_gain_add: "assets/military-stats/readiness_gain.webp",
  ship_readiness_gain_mult: "assets/military-stats/readiness_gain.webp",
  ship_vulnerability_add: "assets/military-stats/vulnerability.webp",
  ship_vulnerability_mult: "assets/military-stats/vulnerability.webp",
  ship_screening_add: "assets/military-stats/screening.webp",
  ship_screening_mult: "assets/military-stats/screening.webp",
  ship_detection_add: "assets/military-stats/detection_navy.webp",
  ship_detection_mult: "assets/military-stats/detection_navy.webp",
  ship_visibility_add: "assets/military-stats/visibility.webp",
  ship_visibility_mult: "assets/military-stats/visibility.webp",
  ship_blockade_strength_add: "assets/military-stats/blockade_strength_navy.webp",
  ship_blockade_strength_mult: "assets/military-stats/blockade_strength_navy.webp",
  ship_supply_efficiency_add: "assets/military-stats/supplies_navy.webp",
  ship_power_projection_add: "assets/military-stats/project_power.webp",
  ship_power_projection_mult: "assets/military-stats/project_power.webp",
  ship_construction_progress_max_add: "assets/military-stats/ship_construction.webp",
  ship_suffered_hull_damage_mult: "assets/military-stats/hull_damage_navy.webp",
  ship_suffered_crew_damage_mult: "assets/military-stats/crew_damage_navy.webp",
  ship_suffered_crit_chance_mult: "assets/military-stats/critical_chance_navy.webp",
  ship_suffered_accuracy_mult: "assets/military-stats/accuracy.webp",
  ship_battle_condition_accuracy_penalty_mult: "assets/military-stats/accuracy.webp",
  ship_naval_invasion_efficiency_mult: "assets/military-stats/marine_capacity.webp",
  flagship: "assets/military-stats/flagship.webp",
};

const MILITARY_NEGATIVE_IS_GOOD_KEYS = new Set([
  "ship_battle_condition_accuracy_penalty_mult",
  "ship_suffered_hull_damage_mult",
  "ship_suffered_crew_damage_mult",
  "ship_suffered_crit_chance_mult",
  "ship_suffered_accuracy_mult",
  "ship_vulnerability_add",
  "ship_vulnerability_mult",
  "ship_visibility_add",
  "ship_visibility_mult",
  "unit_morale_loss_add",
  "unit_morale_loss_mult",
]);

function militaryBoardAvailable() {
  return Boolean(dataIndex?.chunks?.military || combatUnitTypes.length || shipTypes.length || mobilizationOptions.length);
}

function militaryFullDatasetAvailable() {
  return Boolean(combatUnitGroups.length || shipGroups.length || mobilizationOptionGroups.length || shipModifications.length);
}

function militaryDisplayName(item) {
  return item?.display_name || entityText(item, "name", entityText(item, "nameFallback", item?.key || ""));
}

function militaryDescriptionText(item) {
  return entityText(item, "description", "");
}

function militaryStatIconHtml(key, altTitle = "") {
  const src = MILITARY_STAT_ICON_MAP[key]
    || (String(key || "").endsWith("_accuracy_mult") ? "assets/military-stats/accuracy.webp" : "");
  if (!src) return "";
  return `<img class="military-stat-icon" src="${escapeHtml(src)}" alt="" aria-hidden="true"${altTitle ? ` title="${escapeHtml(altTitle)}"` : ""} onerror="this.hidden=true">`;
}

function militaryUnitImagePath(unit) {
  const images = unit?.combat_unit_images || [];
  const selectedGraphics = state.militaryCultureGraphics || "default";
  if (selectedGraphics !== "default") {
    const matched = images.find((imgItem) => Array.isArray(imgItem.graphics) && imgItem.graphics.includes(selectedGraphics));
    if (matched?.site_path) return matched.site_path;
  }
  const fallbackImg = images.find((imgItem) => imgItem.is_fallback);
  if (fallbackImg?.site_path) return fallbackImg.site_path;
  return unit?.icon?.site_path || `assets/combat-units/${encodeURIComponent(unit?.key || "")}.webp`;
}

function handleMilitaryShipVisualError(img, groupIconPath = "") {
  if (!img) return;
  const container = img.closest(".military-ship-silhouette, .military-ship-detail-silhouette");
  if (!img.dataset.fallbackApplied && groupIconPath) {
    img.dataset.fallbackApplied = "1";
    if (container) container.classList.add("is-emblem-fallback");
    img.src = groupIconPath;
    return;
  }
  img.onerror = null;
  if (container) container.hidden = true;
  else img.hidden = true;
}

function militaryFormatModifierValue(mod, overrideValue = null) {
  if (!mod) return "";
  if (mod.is_boolean && overrideValue === null) {
    return mod.value_raw === "yes" ? t("board.military.yes", "是") : t("board.military.no", "否");
  }
  const num = Number(overrideValue !== null ? overrideValue : mod.value);
  if (!Number.isFinite(num)) return String(mod.value_raw || "");
  if (mod.is_percent) {
    const pct = num * 100;
    const dec = Number.isInteger(mod.decimals) ? mod.decimals : 2;
    const rounded = Number(pct.toFixed(dec));
    const sign = rounded > 0 ? "+" : "";
    return `${sign}${localizedNumber(rounded)}%`;
  }
  const dec = Number.isInteger(mod.decimals) ? Math.max(mod.decimals, 3) : 3;
  const rounded = Number(num.toFixed(dec));
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${localizedNumber(rounded)}`;
}

function militaryFormatAbsoluteValue(mod, overrideValue = null) {
  if (!mod) return "—";
  const num = Number(overrideValue !== null ? overrideValue : mod.value);
  if (!Number.isFinite(num)) return String(mod.value_raw || "—");
  if (mod.is_percent) {
    const pct = num * 100;
    const dec = Number.isInteger(mod.decimals) ? mod.decimals : 2;
    return `${localizedNumber(Number(pct.toFixed(dec)))}%`;
  }
  const dec = Number.isInteger(mod.decimals) ? Math.max(mod.decimals, 3) : 3;
  return localizedNumber(Number(num.toFixed(dec)));
}

function militaryFormatPlainNumber(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  return localizedNumber(Number(num.toFixed(decimals)));
}

function militaryEffectiveColor(mod) {
  if (!mod) return "neutral";
  if (MILITARY_NEGATIVE_IS_GOOD_KEYS.has(mod.key)) return "bad";
  return mod.color || "neutral";
}

function militaryPolarityClass(mod, overrideValue = null) {
  if (!mod) return "is-neutral";
  const num = Number(overrideValue !== null ? overrideValue : mod.value);
  if (!Number.isFinite(num) || Math.abs(num) < 1e-9) return "is-neutral";
  const color = militaryEffectiveColor(mod);
  if (color === "bad") return num > 0 ? "is-bad" : "is-good";
  if (color === "good") return num > 0 ? "is-good" : "is-bad";
  return "is-neutral";
}

function militaryTechName(ref) {
  if (!ref) return "";
  const tech = technologyByKey.get(ref.key || ref);
  return tech ? entityText(tech) : (entityText(ref) || ref.key || String(ref));
}

function militarySingleTechPillHtml(ref) {
  if (!ref) return "";
  const key = typeof ref === "string" ? ref : ref.key || "";
  if (!key) return "";
  const label = militaryTechName(ref);
  if (typeof conceptPill === "function" && typeof conceptTooltipMetadata === "function") {
    const metadata = conceptTooltipMetadata(label, "tag-technology", "technology", key);
    return conceptPill({
      label,
      className: "tag-technology",
      title: key,
      kind: "technology",
      key,
      href: typeof conceptHref === "function" ? conceptHref("technology", key) : `#/technology/${encodeURIComponent(key)}`,
      search: label,
      category: metadata.category,
      description: metadata.description,
      html: `<span>${escapeHtml(label)}</span>`,
    });
  }
  const techHref = typeof buildAppUrl === "function" ? buildAppUrl(`/technology/${encodeURIComponent(key)}`) : `#/technology/${encodeURIComponent(key)}`;
  return `<a class="pill tag-technology" data-concept-kind="technology" data-concept-key="${escapeHtml(key)}" data-concept-label="${escapeHtml(label)}" data-concept-search="${escapeHtml(label)}" href="${escapeHtml(techHref)}"><span>${escapeHtml(label)}</span></a>`;
}

function militaryInlineUnlockTechHtml(techRefs) {
  const list = (techRefs || []).filter(Boolean);
  if (!list.length) return `<span class="military-base-tag">${escapeHtml(t("board.military.baseUnlock", "初始可用"))}</span>`;
  return list.map((ref) => militarySingleTechPillHtml(ref)).join("");
}

function militaryTechChipsHtml(techRefs) {
  const list = (techRefs || []).filter(Boolean);
  if (!list.length) return `<span class="military-base-tag">${escapeHtml(t("board.military.baseUnlock", "初始可用"))}</span>`;
  return `<div class="military-pill-flow">${list.map((ref) => militarySingleTechPillHtml(ref)).join("")}</div>`;
}

function militaryCardTechHtml(techRefs) {
  const list = (techRefs || []).filter(Boolean);
  if (!list.length) return `<span class="military-base-tag">${escapeHtml(t("board.military.baseUnlock", "初始可用"))}</span>`;
  return list.slice(0, 1).map((ref) => militarySingleTechPillHtml(ref)).join("");
}

function militaryGoodsInlineHtml(entry, delta = 0) {
  const goodKey = entry?.good_key || "";
  const good = goodByKey.get(goodKey);
  const label = good ? economyDisplayName(good) : (entityText(entry) || goodKey || entry?.key || "");
  const qty = entry?.is_percent
    ? militaryFormatModifierValue(entry)
    : militaryFormatPlainNumber(entry?.value, 2);
  let deltaText = "";
  if (delta && Math.abs(delta) > 1e-9) {
    const sign = delta > 0 ? "+" : "";
    deltaText = ` (${sign}${militaryFormatPlainNumber(delta, 2)})`;
  }
  const titleText = `${label} ${qty}${deltaText}`;
  return `<span class="military-good-inline" title="${escapeHtml(titleText)}">
    <img src="assets/goods/${encodeURIComponent(goodKey)}.webp" alt="${escapeHtml(label)}" decoding="async" onerror="this.hidden=true">
    <strong class="military-good-qty">${escapeHtml(qty)}</strong>
    ${deltaText ? `<small class="military-good-delta">${escapeHtml(deltaText)}</small>` : ""}
  </span>`;
}

function militaryModifiersTableHtml(modifiers, { skipKeys = null, emptyText = "", showIcons = true } = {}) {
  const list = (modifiers || []).filter((mod) => !skipKeys || !skipKeys.has(mod.key));
  if (!list.length) {
    return emptyText ? `<p class="military-empty-inline">${escapeHtml(emptyText)}</p>` : "";
  }
  return `<div class="military-mod-list">${list.map((mod) => `
    <div class="military-mod-row">
      <span class="military-mod-label-wrap">
        ${showIcons ? militaryStatIconHtml(mod.key) : ""}
        <span class="military-mod-label">${escapeHtml(entityText(mod) || mod.key)}</span>
      </span>
      <strong class="military-mod-val ${militaryPolarityClass(mod)}">${escapeHtml(militaryFormatModifierValue(mod))}</strong>
    </div>
  `).join("")}</div>`;
}

function militaryCompactIconStatsHtml(modifiers) {
  const list = (modifiers || []).filter(Boolean);
  if (!list.length) return "";
  return `<div class="military-tier-icon-stats">${list.map((mod) => {
    const fullName = entityText(mod) || mod.key;
    const valStr = militaryFormatModifierValue(mod);
    const polarity = militaryPolarityClass(mod);
    const iconHtml = militaryStatIconHtml(mod.key);
    if (iconHtml) {
      return `<span class="military-icon-stat" title="${escapeHtml(`${fullName} ${valStr}`)}">${iconHtml}<strong class="military-mod-val ${polarity}">${escapeHtml(valStr)}</strong></span>`;
    }
    return `<span class="military-icon-stat is-text" title="${escapeHtml(`${fullName} ${valStr}`)}"><span class="military-icon-stat-label">${escapeHtml(fullName)}</span><strong class="military-mod-val ${polarity}">${escapeHtml(valStr)}</strong></span>`;
  }).join("")}</div>`;
}

function militaryConditionCardHtml(sections, scope = "country") {
  const valid = (sections || []).filter((sec) => String(sec?.raw || "").trim());
  if (!valid.length) return "";
  if (typeof renderParadoxConditionCardHtml === "function") {
    const html = renderParadoxConditionCardHtml({ sections: valid, scope, extraClass: "pdx-card-wide-label" });
    if (html) return html;
  }
  return `<div class="military-raw-list">${valid.map((sec) => `
    <div class="military-raw-block">
      <div class="military-raw-title">${escapeHtml(sec.title)}</div>
      <pre class="military-raw-pre">${escapeHtml(sec.raw)}</pre>
    </div>
  `).join("")}</div>`;
}

function parseMobilizationPenaltyBlock(raw) {
  const text = String(raw || "");
  if (!text) return [];
  const effects = [];
  const patterns = [
    { stat: "organization", regex: /add_organization\s*=\s*\{[\s\S]*?multiply\s*=\s*(-?[\d.]+)/g },
    { stat: "morale", regex: /add_morale\s*=\s*\{[\s\S]*?multiply\s*=\s*(-?[\d.]+)/g },
  ];
  for (const { stat, regex } of patterns) {
    let match;
    while ((match = regex.exec(text)) !== null) {
      const mult = Number(match[1]);
      if (Number.isFinite(mult) && Math.abs(mult) > 1e-9) {
        effects.push({ stat, pct: Math.round(mult * 100) });
      }
    }
  }
  return effects;
}

function parseMobilizationPenalties(opt) {
  if (!opt) return [];
  const entries = [
    { timing: "activate_mobilized", raw: opt.on_activate_while_mobilized_raw },
    { timing: "deactivate", raw: opt.on_deactivate_raw },
    { timing: "deactivate_mobilized", raw: opt.on_deactivate_while_mobilized_raw },
  ];
  return entries
    .map(({ timing, raw }) => ({ timing, effects: parseMobilizationPenaltyBlock(raw) }))
    .filter((entry) => entry.effects.length > 0);
}

function formatMobilizationPenaltyEffect(effect) {
  const statLabel = effect.stat === "organization"
    ? t("board.military.penalty.organization", "组织度")
    : t("board.military.penalty.morale", "士气");
  const sign = effect.pct > 0 ? "+" : "";
  return `${statLabel} ${sign}${localizedNumber(effect.pct)}%`;
}

function mobilizationTimingLabel(timing) {
  if (timing === "activate_mobilized") return t("board.military.penalty.activateMob", "动员中开启");
  if (timing === "deactivate") return t("board.military.penalty.deactivate", "关闭时");
  return t("board.military.penalty.deactivateMob", "动员中关闭");
}

function mobilizationShortTimingLabel(timing) {
  if (timing === "activate_mobilized") return t("board.military.penalty.activateMobShort", "开");
  if (timing === "deactivate") return t("board.military.penalty.deactivateShort", "关");
  return t("board.military.penalty.deactivateMobShort", "战时关");
}

function summarizeMobilizationPenalty(opt) {
  if (!opt) return null;
  if (opt.can_be_turned_off === false) {
    return { text: t("board.military.field.cannotTurnOff", "不可关闭"), locked: true };
  }
  const entries = parseMobilizationPenalties(opt);
  if (!entries.length) return null;

  const act = entries.find((e) => e.timing === "activate_mobilized");
  const deact = entries.find((e) => e.timing === "deactivate");
  const deactMob = entries.find((e) => e.timing === "deactivate_mobilized");
  const signature = (e) => (e?.effects || []).map((x) => `${x.stat}:${x.pct}`).join(",");

  if (act && deact && !deactMob && signature(act) === signature(deact)) {
    const effectText = act.effects.map(formatMobilizationPenaltyEffect).join(" / ");
    return { text: t("board.military.penalty.adjustBoth", { effect: effectText }), locked: false };
  }

  const text = entries
    .map((entry) => `${mobilizationShortTimingLabel(entry.timing)} ${entry.effects.map(formatMobilizationPenaltyEffect).join(" / ")}`)
    .join(" · ");
  return { text, locked: false };
}

function militaryActiveTopic() {
  const branch = state.militaryBranch || "army";
  if (branch === "navy") return state.militaryTopic === "modifications" ? "modifications" : "ships";
  if (branch === "general") return "overview";
  return state.militaryTopic === "mobilization" ? "mobilization" : "units";
}

function militaryMatchesQuery(item, query, extraParts = []) {
  const needle = String(query || "").trim().toLocaleLowerCase();
  if (!needle) return true;
  const techParts = (item?.unlocking_technologies || []).flatMap((ref) => {
    const tech = technologyByKey.get(ref.key || ref);
    return [ref.key, tech ? entityText(tech) : "", tech?.name_en, tech?.name_zh];
  });
  const blob = [
    militaryDisplayName(item),
    militaryDescriptionText(item),
    item?.key,
    item?.name_en,
    item?.name_zh,
    ...techParts,
    ...extraParts,
  ].filter(Boolean).join("\n").toLocaleLowerCase();
  return blob.includes(needle);
}

function militaryHeaderHtml(branch, topic, { countText = "", countNote = "", showSearch = false } = {}) {
  const branches = [
    {
      id: "army",
      label: t("board.military.branch.army", "陆军"),
      active: branch === "army",
      showCount: false,
      extraClass: "military-branch-tab",
      attrs: [`data-military-route="/military/army/units"`],
    },
    {
      id: "navy",
      label: t("board.military.branch.navy", "海军"),
      active: branch === "navy",
      showCount: false,
      extraClass: "military-branch-tab",
      attrs: [`data-military-route="/military/navy/ships"`],
    },
    {
      id: "general",
      label: t("board.military.branch.general", "通用"),
      active: branch === "general",
      showCount: false,
      extraClass: "military-branch-tab",
      attrs: [`data-military-route="/military/general"`],
    },
  ];
  const utilityModsCount = shipModifications.filter((m) => m.is_utility).length;
  const topicsByBranch = {
    army: [
      { id: "units", label: t("board.military.topic.units", "陆军兵种"), count: combatUnitTypes.length, route: "/military/army/units" },
      { id: "mobilization", label: t("board.military.topic.mobilization", "陆军动员选项"), count: mobilizationOptions.length, route: "/military/army/mobilization" },
    ],
    navy: [
      { id: "ships", label: t("board.military.topic.ships", "海军舰型"), count: shipTypes.length, route: "/military/navy/ships" },
      { id: "modifications", label: t("board.military.topic.modifications", "舰船改装"), count: utilityModsCount, route: "/military/navy/modifications" },
    ],
    general: [],
  };
  const topics = topicsByBranch[branch] || [];
  const l2RailHtml = `<nav class="v3-subnav-rail military-l2-rail" aria-label="${escapeHtml(t("board.military.overview", "军事资料"))}">
    ${typeof renderSubnavRailInnerHtml === "function"
      ? renderSubnavRailInnerHtml({
          ariaLabel: t("board.military.overview", "军事资料"),
          tabs: branches,
          tablistClass: "military-branch-tabs",
        })
      : ""}
  </nav>`;

  const l3TrackHtml = topics.length && typeof renderSegmentedTrackHtml === "function"
    ? renderSegmentedTrackHtml({
        ariaLabel: t("board.military.overview", "军事资料"),
        trackClass: "military-topic-bar",
        items: topics.map((item) => ({
          label: item.label,
          count: item.count ? localizedNumber(item.count) : "",
          active: topic === item.id,
          extraClass: "military-topic-tab",
          attrs: [`data-military-route="${escapeHtml(item.route)}"`],
        })),
      })
    : "";

  const toolbarHtml = (l3TrackHtml || showSearch) ? `
    <div class="military-toolbar-container">
      <div class="military-toolbar-row">
        ${l3TrackHtml}
        ${showSearch ? `
          <div class="military-nav-tools">
            <form class="military-inline-search" data-military-search-form>
              <input id="militarySearchInput" type="search" autocomplete="off" aria-label="${escapeHtml(t("board.military.searchLabel", "筛选军事条目"))}" value="${escapeHtml(state.militarySearch)}" placeholder="${escapeHtml(t("board.military.searchPlaceholder", "搜索名称、内部键或解锁科技"))}" data-military-search>
              <button type="submit">${escapeHtml(t("board.military.searchSubmit", "搜索"))}</button>
            </form>
            <div class="military-count-wrap">
              ${countText ? `<strong class="economy-count military-count">${escapeHtml(countText)}</strong>` : ""}
              ${countNote ? `<span class="military-count-note">${escapeHtml(countNote)}</span>` : ""}
            </div>
          </div>
        ` : ""}
      </div>
    </div>
  ` : "";

  return `${l2RailHtml}${toolbarHtml}`;
}

function renderMilitaryBoard() {
  const branch = state.militaryBranch || "army";
  const topic = militaryActiveTopic();
  const fullReady = militaryFullDatasetAvailable();

  let bodyHtml = "";
  let detailHtml = "";
  let countText = "";
  let countNote = "";
  let showSearch = false;

  if (!fullReady && branch !== "general") {
    const loadingMilitary = typeof isDataChunkPending === "function" && isDataChunkPending("military");
    bodyHtml = loadingMilitary
      ? (typeof renderBoardLoadingPlaceholderHtml === "function"
        ? renderBoardLoadingPlaceholderHtml()
        : `<div class="military-notice-card"><p>${escapeHtml(t("ui.loadingPill", "正在加载数据，请稍候…"))}</p></div>`)
      : `<div class="military-notice-card"><p>${escapeHtml(t("board.military.legacyUnavailable", { version: loadedDataVersion || dataIndex?.meta?.victoria3_version || "—" }))}</p></div>`;
  } else if (branch === "general") {
    bodyHtml = renderMilitaryGeneralOverviewHtml();
  } else if (branch === "army" && topic === "mobilization") {
    showSearch = true;
    const listData = renderMilitaryMobilizationListHtml();
    bodyHtml = listData.html;
    countText = listData.countText;
    if (isDetailPageRoute() && state.selectedMobilizationOption) {
      detailHtml = renderMobilizationOptionDetailHtml(mobilizationOptionByKey.get(state.selectedMobilizationOption));
    }
  } else if (branch === "army") {
    showSearch = true;
    const listData = renderMilitaryUnitsListHtml();
    bodyHtml = listData.html;
    countText = listData.countText;
    if (isDetailPageRoute() && state.selectedCombatUnit) {
      detailHtml = renderCombatUnitDetailHtml(combatUnitByKey.get(state.selectedCombatUnit));
    }
  } else if (branch === "navy" && topic === "modifications") {
    showSearch = true;
    const listData = renderMilitaryModificationsListHtml();
    bodyHtml = listData.html;
    countText = listData.countText;
  } else if (branch === "navy") {
    showSearch = true;
    const listData = renderMilitaryShipsListHtml();
    bodyHtml = listData.html;
    countText = listData.countText;
    countNote = listData.countNote || "";
    if (isDetailPageRoute() && state.selectedShipType) {
      detailHtml = renderShipTypeDetailHtml(shipTypeByKey.get(state.selectedShipType));
    }
  }

  els.countryList.className = "country-list military-list-root";
  els.countryList.innerHTML = `<section class="military-shell" aria-label="${escapeHtml(t("board.military.overview", "军事资料"))}">${militaryHeaderHtml(branch, topic, { countText, countNote, showSearch })}${bodyHtml}</section>`;
  els.resultCount.textContent = "";
  els.activeHint.textContent = "";
  els.detail.innerHTML = detailHtml;

  if (typeof syncSubnavRailOverflow === "function") syncSubnavRailOverflow(els.countryList);
  bindMilitaryBoardEvents();
}

function renderMilitaryUnitsListHtml() {
  const query = state.militarySearch;
  const groups = [...combatUnitGroups].sort((a, b) => Number(a.order || 99) - Number(b.order || 99));
  const matched = combatUnitTypes.filter((unit) => (
    militaryMatchesQuery(unit, query, [entityText(combatUnitGroupByKey.get(unit.group))])
  ));
  const groupedSections = groups
    .map((group) => ({
      group,
      items: matched
        .filter((unit) => unit.group === group.key)
        .sort((a, b) => Number(a.tier_order || 99) - Number(b.tier_order || 99)),
    }))
    .filter((sec) => sec.items.length > 0);

  const selectedCulture = state.militaryCultureGraphics || "default";
  const cultureBarHtml = `
    <div class="military-culture-switcher" role="radiogroup" aria-label="${escapeHtml(t("board.military.cultureGraphics.label", "文化视觉立绘"))}">
      <span class="military-culture-switcher-label">${escapeHtml(t("board.military.cultureGraphics.label", "文化视觉立绘"))}</span>
      <div class="military-culture-options">
        ${MILITARY_CULTURE_GRAPHICS_OPTIONS.map((opt) => {
          const active = selectedCulture === opt.key;
          return `<button class="military-culture-btn" type="button" role="radio" aria-checked="${String(active)}" data-military-culture="${escapeHtml(opt.key)}">${escapeHtml(t(opt.labelKey))}</button>`;
        }).join("")}
      </div>
      <select class="military-culture-select" data-military-culture-select aria-label="${escapeHtml(t("board.military.cultureGraphics.label", "文化视觉立绘"))}">
        ${MILITARY_CULTURE_GRAPHICS_OPTIONS.map((opt) => `<option value="${escapeHtml(opt.key)}"${selectedCulture === opt.key ? " selected" : ""}>${escapeHtml(t(opt.labelKey))}</option>`).join("")}
      </select>
    </div>
  `;

  const countText = t("board.military.unitsCount", { count: localizedNumber(matched.length) });

  const sectionsHtml = groupedSections.length
    ? groupedSections.map(({ group, items }) => `
      <section class="military-group-section" data-military-group-section="${escapeHtml(group.key)}">
        <div class="military-group-head">
          <h2>${escapeHtml(militaryDisplayName(group))}<small>${localizedNumber(items.length)}</small></h2>
        </div>
        <div class="military-card-grid military-unit-grid">
          ${items.map((unit) => {
            const off = (unit.battle_modifiers || []).find((m) => m.key === "unit_offense_add");
            const def = (unit.battle_modifiers || []).find((m) => m.key === "unit_defense_add");
            const selected = state.selectedCombatUnit === unit.key;
            const iconPath = militaryUnitImagePath(unit);
            const goodsHtml = unit.upkeep_modifiers?.length
              ? unit.upkeep_modifiers.map((g) => militaryGoodsInlineHtml(g)).join("")
              : `<span class="military-muted military-no-upkeep">${escapeHtml(t("board.military.noUpkeep", "无动员消耗"))}</span>`;
            return `
              <article class="military-card military-unit-card" role="button" tabindex="0" data-combat-unit-key="${escapeHtml(unit.key)}" aria-pressed="${String(selected)}">
                <div class="military-card-visual">
                  <img src="${escapeHtml(iconPath)}" alt="" aria-hidden="true" decoding="async" onerror="const b=this.closest('.military-card-visual');if(b)b.hidden=true;else this.hidden=true;">
                </div>
                <div class="military-card-body">
                  <strong class="military-card-title">${escapeHtml(militaryDisplayName(unit))}</strong>
                  <div class="military-card-tech-row">${militaryCardTechHtml(unit.unlocking_technologies)}</div>
                  <div class="military-card-stats">
                    <span class="military-stat-pill" title="${escapeHtml(t("board.military.stat.offense", "进攻"))}">
                      ${militaryStatIconHtml("unit_offense_add")}<b>${escapeHtml(off ? militaryFormatPlainNumber(off.value, 0) : "0")}</b>
                    </span>
                    <span class="military-stat-pill" title="${escapeHtml(t("board.military.stat.defense", "防御"))}">
                      ${militaryStatIconHtml("unit_defense_add")}<b>${escapeHtml(def ? militaryFormatPlainNumber(def.value, 0) : "0")}</b>
                    </span>
                  </div>
                  <div class="military-card-goods military-goods-row is-compact">${goodsHtml}</div>
                </div>
              </article>
            `;
          }).join("")}
        </div>
      </section>
    `).join("")
    : `<p class="military-empty">${escapeHtml(t("board.military.empty", "没有匹配的军事条目。"))}</p>`;

  return {
    countText,
    html: `${cultureBarHtml}<div class="military-groups">${sectionsHtml}</div>`,
  };
}

function renderMilitaryMobilizationListHtml() {
  const query = state.militarySearch;
  const groups = [...mobilizationOptionGroups].sort((a, b) => Number(b.weight || 0) - Number(a.weight || 0) || Number(a.order || 99) - Number(b.order || 99));
  const matched = mobilizationOptions.filter((opt) => (
    militaryMatchesQuery(opt, query, [entityText(mobilizationOptionGroupByKey.get(opt.group))])
  ));
  const groupedSections = groups
    .map((group) => ({
      group,
      items: matched
        .filter((opt) => opt.group === group.key)
        .sort((a, b) => Number(a.order || 99) - Number(b.order || 99)),
    }))
    .filter((sec) => sec.items.length > 0);

  const countText = t("board.military.mobilizationCount", { count: localizedNumber(matched.length) });

  const sectionsHtml = groupedSections.length
    ? groupedSections.map(({ group, items }) => `
      <section class="military-group-section" data-military-group-section="${escapeHtml(group.key)}">
        <div class="military-group-head">
          <h2>${escapeHtml(militaryDisplayName(group))}<small>${localizedNumber(items.length)}</small></h2>
        </div>
        <div class="military-card-grid military-mob-grid">
          ${items.map((opt) => {
            const selected = state.selectedMobilizationOption === opt.key;
            const iconPath = opt.icon?.site_path || `assets/mobilization-options/${encodeURIComponent(opt.key)}.webp`;
            const firstUnitMod = opt.unit_modifiers?.[0];
            const penalty = summarizeMobilizationPenalty(opt);
            return `
              <article class="military-card military-mob-card" role="button" tabindex="0" data-mobilization-key="${escapeHtml(opt.key)}" aria-pressed="${String(selected)}">
                <div class="military-mob-icon">
                  <img src="${escapeHtml(iconPath)}" alt="" aria-hidden="true" decoding="async" onerror="this.hidden=true">
                </div>
                <div class="military-card-body">
                  <strong class="military-card-title">${escapeHtml(militaryDisplayName(opt))}</strong>
                  <div class="military-card-stats">
                    ${firstUnitMod
                      ? `<span>${escapeHtml(entityText(firstUnitMod))} <b class="${militaryPolarityClass(firstUnitMod)}">${escapeHtml(militaryFormatModifierValue(firstUnitMod))}</b></span>`
                      : opt.upkeep_modifiers_unscaled?.length
                        ? `<span class="military-muted">${escapeHtml(t("board.military.field.baseUpkeepMult", { value: militaryFormatModifierValue(opt.upkeep_modifiers_unscaled[0]) }))}</span>`
                        : `<span class="military-muted">${escapeHtml(t("board.military.field.basicSupply", "基础供给"))}</span>`}
                  </div>
                  ${opt.upkeep_modifiers?.length ? `<div class="military-card-goods military-goods-row is-compact">${opt.upkeep_modifiers.map((g) => militaryGoodsInlineHtml(g)).join("")}</div>` : ""}
                  ${penalty ? `<div class="military-card-penalty"><span class="military-penalty-badge${penalty.locked ? " is-locked" : ""}">${escapeHtml(penalty.text)}</span></div>` : ""}
                  <div class="military-card-tech-row">${militaryCardTechHtml(opt.unlocking_technologies)}</div>
                </div>
              </article>
            `;
          }).join("")}
        </div>
      </section>
    `).join("")
    : `<p class="military-empty">${escapeHtml(t("board.military.empty", "没有匹配的军事条目。"))}</p>`;

  return {
    countText,
    html: `<div class="military-groups is-mob-two-col">${sectionsHtml}</div>`,
  };
}

function renderMilitaryShipsListHtml() {
  const query = state.militarySearch;
  const groups = [...shipGroups].sort((a, b) => Number(a.order || 99) - Number(b.order || 99));
  const matched = shipTypes.filter((ship) => (
    militaryMatchesQuery(ship, query, [entityText(shipGroupByKey.get(ship.ship_group))])
  ));

  const groupedSections = groups
    .map((group) => ({
      group,
      items: matched
        .filter((ship) => ship.ship_group === group.key)
        .sort((a, b) => Number(a.order || 99) - Number(b.order || 99)),
    }))
    .filter((sec) => sec.items.length > 0);

  const countText = t("board.military.shipsCount", { count: localizedNumber(matched.length) });
  const countNote = t("board.military.shipDefaultNote", "默认按中档改装计");

  const sectionsHtml = groupedSections.length
    ? groupedSections.map(({ group, items }) => `
      <section class="military-group-section" data-military-group-section="${escapeHtml(group.key)}">
        <div class="military-group-head">
          ${group.icon?.site_path ? `<img class="military-group-icon" src="${escapeHtml(group.icon.site_path)}" alt="" aria-hidden="true" onerror="this.hidden=true">` : ""}
          <h2>${escapeHtml(militaryDisplayName(group))}<small>${localizedNumber(items.length)}</small></h2>
        </div>
        <div class="military-card-grid military-ship-grid">
          ${items.map((ship) => {
            const selected = state.selectedShipType === ship.key;
            const iconPath = ship.icon?.site_path || `assets/ship-types/${encodeURIComponent(ship.key)}.webp`;
            const groupIconPath = group.icon?.site_path || "";
            const computed = computeShipEffectiveStats(ship, getShipConfig(ship));
            const statVal = (key) => {
              const found = computed.effectiveModifiers.find((m) => m.key === key);
              return found ? found.final_value : (ship.stats?.[key] ?? 0);
            };
            return `
              <article class="military-card military-ship-card" role="button" tabindex="0" data-ship-type-key="${escapeHtml(ship.key)}" aria-pressed="${String(selected)}">
                <div class="military-ship-silhouette">
                  <img src="${escapeHtml(iconPath)}" alt="" aria-hidden="true" decoding="async" data-image-error-handler="military-ship-visual" data-image-fallback="${escapeHtml(groupIconPath)}">
                </div>
                <div class="military-card-body">
                  <div class="military-ship-title-row">
                    <strong class="military-card-title">${escapeHtml(militaryDisplayName(ship))}</strong>
                    ${ship.can_be_flagship ? `<span class="military-flagship-icon" title="${escapeHtml(t("board.military.field.flagship", "可作为旗舰"))}">${militaryStatIconHtml("flagship")}</span>` : ""}
                  </div>
                  <div class="military-card-tech-row">${militaryCardTechHtml(ship.unlocking_technologies)}</div>
                  <div class="military-card-stats military-ship-stats-preview">
                    <span class="military-stat-pill" title="${escapeHtml(t("board.military.stat.hp", "生命值"))}">
                      ${militaryStatIconHtml("ship_hit_points_max_add")}<b>${escapeHtml(militaryFormatPlainNumber(statVal("ship_hit_points_max_add"), 0))}</b>
                    </span>
                    <span class="military-stat-pill" title="${escapeHtml(t("board.military.stat.armor", "装甲"))}">
                      ${militaryStatIconHtml("ship_armor_add")}<b>${escapeHtml(militaryFormatPlainNumber(statVal("ship_armor_add"), 0))}</b>
                    </span>
                    <span class="military-stat-pill" title="${escapeHtml(t("board.military.stat.hullDamage", "船体伤害"))}">
                      ${militaryStatIconHtml("ship_hull_damage_add")}<b>${escapeHtml(militaryFormatPlainNumber(statVal("ship_hull_damage_add"), 0))}</b>
                    </span>
                    <span class="military-stat-pill" title="${escapeHtml(t("board.military.stat.speed", "船舰速度"))}">
                      ${militaryStatIconHtml("ship_movement_speed_add")}<b>${escapeHtml(militaryFormatPlainNumber(statVal("ship_movement_speed_add"), 1))}</b>
                    </span>
                  </div>
                </div>
              </article>
            `;
          }).join("")}
        </div>
      </section>
    `).join("")
    : `<p class="military-empty">${escapeHtml(t("board.military.empty", "没有匹配的军事条目。"))}</p>`;

  return {
    countText,
    countNote,
    html: `<div class="military-groups">${sectionsHtml}</div>`,
  };
}

function renderMilitaryModificationsListHtml() {
  const query = state.militarySearch;
  const utilityMods = shipModifications.filter((mod) => mod.is_utility);
  const shipSupportsMod = (ship, modKey) => (
    Object.values(ship.modifications || {}).some((list) => Array.isArray(list) && list.includes(modKey))
  );
  const matched = utilityMods.filter((mod) => {
    const supportedNames = shipTypes
      .filter((ship) => shipSupportsMod(ship, mod.key))
      .map((ship) => militaryDisplayName(ship));
    return militaryMatchesQuery(mod, query, supportedNames);
  });

  const countText = t("board.military.modificationsCount", { count: localizedNumber(matched.length) });

  const gridHtml = matched.length
    ? `<div class="military-utility-grid">
        ${matched.map((mod) => {
          const supported = shipTypes.filter((ship) => shipSupportsMod(ship, mod.key));
          const isFocused = state.selectedShipModification === mod.key;
          const techRefs = (mod.unlocking_technologies || []).filter(Boolean);
          return `
            <article class="military-utility-card${isFocused ? " is-focused" : ""}" data-utility-mod-key="${escapeHtml(mod.key)}">
              <header class="military-utility-head">
                ${mod.icon?.site_path ? `<img src="${escapeHtml(mod.icon.site_path)}" alt="" aria-hidden="true" onerror="this.hidden=true">` : ""}
                <div>
                  <div class="military-mod-title-row">
                    <h3>${escapeHtml(militaryDisplayName(mod))}</h3>
                    ${techRefs.map((ref) => militarySingleTechPillHtml(ref)).join("")}
                  </div>
                  <p>${escapeHtml(militaryDescriptionText(mod) || mod.key)}</p>
                </div>
              </header>
              ${militaryModifiersTableHtml(mod.modifiers)}
              ${mod.construction_goods?.length ? `
                <div class="military-utility-goods-wrap">
                  <span class="military-sub-heading">${escapeHtml(t("board.military.section.constructionGoods", "造船厂建造耗材"))}</span>
                  <div class="military-goods-row">${mod.construction_goods.map((g) => militaryGoodsInlineHtml(g)).join("")}</div>
                </div>
              ` : ""}
              <div class="military-utility-ships-wrap">
                <span class="military-sub-heading">${escapeHtml(t("board.military.supportedShips", "适用舰型"))} (${localizedNumber(supported.length)})</span>
                <div class="military-utility-ships">
                  ${supported.map((ship) => {
                    const shipHref = typeof buildAppUrl === "function" ? buildAppUrl(`/military/navy/ships/${encodeURIComponent(ship.key)}`) : `#/military/navy/ships/${encodeURIComponent(ship.key)}`;
                    return `<a class="pill" data-concept-kind="shipType" data-concept-key="${escapeHtml(ship.key)}" data-concept-label="${escapeHtml(militaryDisplayName(ship))}" href="${escapeHtml(shipHref)}">${escapeHtml(militaryDisplayName(ship))}</a>`;
                  }).join("")}
                </div>
              </div>
            </article>
          `;
        }).join("")}
      </div>`
    : `<p class="military-empty">${escapeHtml(t("board.military.empty", "没有匹配的军事条目。"))}</p>`;

  return {
    countText,
    html: `<section class="military-utility-section is-standalone"><p class="military-utility-hint">${escapeHtml(t("board.military.utilitySectionHint", "适用于舰船 1～3 号通用功能槽位；点击适用舰船可查看详情。"))}</p>${gridHtml}</section>`,
  };
}

function renderCombatUnitDetailHtml(unit) {
  if (!unit) return `<p class="empty">${escapeHtml(t("search.noResults", "没有匹配结果"))}</p>`;
  const groupObj = combatUnitGroupByKey.get(unit.group);
  const iconPath = militaryUnitImagePath(unit);
  const groupUnits = combatUnitTypes
    .filter((u) => u.group === unit.group)
    .sort((a, b) => Number(a.tier_order || 99) - Number(b.tier_order || 99));

  return `
    <article class="military-detail">
      <header class="military-detail-head">
        <button class="detail-back-button" type="button" data-military-back="/military/army/units" aria-label="${escapeHtml(t("board.military.backToList", "返回列表"))}" title="${escapeHtml(t("board.military.backToList", "返回列表"))}">
          <img class="lucide-icon" src="assets/lucide/icons/arrow-left.svg" alt="" aria-hidden="true">
        </button>
        <div class="military-detail-thumb">
          <img src="${escapeHtml(iconPath)}" alt="" aria-hidden="true" onerror="this.hidden=true">
        </div>
        <div class="military-detail-title">
          <div class="military-title-row">
            <h2>${escapeHtml(militaryDisplayName(unit))}</h2>
            ${militaryInlineUnlockTechHtml(unit.unlocking_technologies)}
          </div>
          <p class="military-detail-key">${escapeHtml(unit.key)}</p>
          <div class="military-detail-badges">
            ${groupObj ? `<span class="tag">${escapeHtml(militaryDisplayName(groupObj))}</span>` : ""}
            <span class="tag">${militaryStatIconHtml("max_manpower")} ${escapeHtml(t("board.military.field.manpower", "最大人力"))} ${escapeHtml(militaryFormatPlainNumber(unit.max_manpower ?? 1000, 0))}</span>
            <span class="tag">${militaryStatIconHtml("supply_capacity")} ${escapeHtml(t("board.military.field.supplyCapacity", "补给容量"))} ${escapeHtml(militaryFormatPlainNumber(unit.supply_capacity ?? 0, 0))}</span>
            ${unit.conscript_peasant_levies ? `<span class="tag">${escapeHtml(t("board.military.field.conscriptPeasant", "农民征召兵限制"))}</span>` : ""}
          </div>
        </div>
      </header>

      ${militaryDescriptionText(unit) ? `<p class="military-detail-desc">${escapeHtml(militaryDescriptionText(unit))}</p>` : ""}

      <section class="military-detail-section">
        <h3>${escapeHtml(t("board.military.section.battleModifiers", "战斗属性"))}</h3>
        ${militaryModifiersTableHtml(unit.battle_modifiers, { emptyText: t("board.military.none", "无") })}
      </section>

      ${unit.formation_modifiers?.length ? `
        <section class="military-detail-section">
          <h3>${escapeHtml(t("board.military.section.formationModifiers", "编队修正"))}</h3>
          ${militaryModifiersTableHtml(unit.formation_modifiers)}
        </section>
      ` : ""}

      <section class="military-detail-section">
        <h3>${escapeHtml(t("board.military.section.upkeep", "维护与动员消耗"))}</h3>
        ${unit.upkeep_modifiers?.length
          ? `<div class="military-goods-row">${unit.upkeep_modifiers.map((g) => militaryGoodsInlineHtml(g)).join("")}</div>`
          : `<p class="military-empty-inline">${escapeHtml(t("board.military.none", "无"))}</p>`}
      </section>

      ${groupUnits.length > 1 ? `
        <section class="military-detail-section">
          <h3>${escapeHtml(t("board.military.section.groupComparison", "同组兵种横向对比"))}</h3>
          <div class="military-compare-table-wrap">
            <table class="military-compare-table">
              <thead>
                <tr>
                  <th>${escapeHtml(t("board.military.col.unit", "兵种"))}</th>
                  <th>${escapeHtml(t("board.military.col.tech", "解锁科技"))}</th>
                  <th class="is-num">${escapeHtml(t("board.military.stat.offense", "进攻"))}</th>
                  <th class="is-num">${escapeHtml(t("board.military.stat.defense", "防御"))}</th>
                  <th class="is-num">${escapeHtml(t("board.military.col.moraleLoss", "士气损失"))}</th>
                  <th>${escapeHtml(t("board.military.col.upkeep", "动员消耗"))}</th>
                </tr>
              </thead>
              <tbody>
                ${groupUnits.map((row) => {
                  const isCurrent = row.key === unit.key;
                  const off = (row.battle_modifiers || []).find((m) => m.key === "unit_offense_add");
                  const def = (row.battle_modifiers || []).find((m) => m.key === "unit_defense_add");
                  const moraleLoss = (row.battle_modifiers || []).find((m) => m.key === "unit_morale_loss_add");
                  const rowGoods = row.upkeep_modifiers?.length
                    ? `<div class="military-goods-row is-compact">${row.upkeep_modifiers.map((g) => militaryGoodsInlineHtml(g)).join("")}</div>`
                    : `<span class="military-muted">${escapeHtml(t("board.military.none", "无"))}</span>`;
                  return `
                    <tr class="${isCurrent ? "is-current" : ""}"${isCurrent ? "" : ` data-combat-unit-jump="${escapeHtml(row.key)}" role="button" tabindex="0"`}>
                      <td>
                        <span class="military-compare-unit">
                          <img src="${escapeHtml(militaryUnitImagePath(row))}" alt="" aria-hidden="true" onerror="this.hidden=true">
                          <span>${escapeHtml(militaryDisplayName(row))}</span>
                        </span>
                      </td>
                      <td>${militaryCardTechHtml(row.unlocking_technologies)}</td>
                      <td class="is-num"><strong>${escapeHtml(off ? militaryFormatPlainNumber(off.value, 0) : "0")}</strong></td>
                      <td class="is-num"><strong>${escapeHtml(def ? militaryFormatPlainNumber(def.value, 0) : "0")}</strong></td>
                      <td class="is-num">${escapeHtml(moraleLoss ? militaryFormatPlainNumber(moraleLoss.value, 0) : "0")}</td>
                      <td>${rowGoods}</td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        </section>
      ` : ""}

      ${unit.source_file ? `<p class="military-source-file">${escapeHtml(t("board.military.sourceFile", "源文件"))}: <code>${escapeHtml(unit.source_file)}</code></p>` : ""}
    </article>
  `;
}

function renderMobilizationOptionDetailHtml(opt) {
  if (!opt) return `<p class="empty">${escapeHtml(t("search.noResults", "没有匹配结果"))}</p>`;
  const groupObj = mobilizationOptionGroupByKey.get(opt.group);
  const iconPath = opt.icon?.site_path || `assets/mobilization-options/${encodeURIComponent(opt.key)}.webp`;
  const penaltyEntries = parseMobilizationPenalties(opt);
  const penaltySummary = summarizeMobilizationPenalty(opt);
  const condHtml = militaryConditionCardHtml([
    { key: "possible", title: t("board.military.condPossible", "可用条件"), raw: opt.possible_raw },
  ], "country");

  const penaltyRows = penaltyEntries.flatMap((entry) => entry.effects.map((eff) => ({
    timing: mobilizationTimingLabel(entry.timing),
    statLabel: eff.stat === "organization"
      ? t("board.military.penalty.organization", "组织度")
      : t("board.military.penalty.morale", "士气"),
    valueStr: `${eff.pct > 0 ? "+" : ""}${localizedNumber(eff.pct)}%`,
    isBad: eff.pct < 0,
  })));

  return `
    <article class="military-detail">
      <header class="military-detail-head">
        <button class="detail-back-button" type="button" data-military-back="/military/army/mobilization" aria-label="${escapeHtml(t("board.military.backToList", "返回列表"))}" title="${escapeHtml(t("board.military.backToList", "返回列表"))}">
          <img class="lucide-icon" src="assets/lucide/icons/arrow-left.svg" alt="" aria-hidden="true">
        </button>
        <div class="military-detail-thumb">
          <img src="${escapeHtml(iconPath)}" alt="" aria-hidden="true" onerror="this.hidden=true">
        </div>
        <div class="military-detail-title">
          <div class="military-title-row">
            <h2>${escapeHtml(militaryDisplayName(opt))}</h2>
            ${militaryInlineUnlockTechHtml(opt.unlocking_technologies)}
          </div>
          <p class="military-detail-key">${escapeHtml(opt.key)}</p>
          <div class="military-detail-badges">
            ${groupObj ? `<span class="tag">${escapeHtml(militaryDisplayName(groupObj))}</span>` : ""}
            ${opt.can_be_turned_off === false ? `<span class="tag">${escapeHtml(t("board.military.field.cannotTurnOff", "不可关闭"))}</span>` : ""}
            ${penaltySummary && !penaltySummary.locked ? `<span class="military-penalty-badge">${escapeHtml(penaltySummary.text)}</span>` : ""}
            ${(opt.unlocking_principles || []).map((pKey) => `<span class="tag">${escapeHtml(t("board.military.field.unlockingPrinciples", "国家集团理念"))}: ${escapeHtml(pKey)}</span>`).join("")}
          </div>
        </div>
      </header>

      ${militaryDescriptionText(opt) ? `<p class="military-detail-desc">${escapeHtml(militaryDescriptionText(opt))}</p>` : ""}

      <section class="military-detail-section">
        <h3>${escapeHtml(t("board.military.section.unitModifiers", "军队加成"))}</h3>
        ${militaryModifiersTableHtml(opt.unit_modifiers, { emptyText: t("board.military.none", "无") })}
      </section>

      ${penaltyRows.length ? `
        <section class="military-detail-section military-warning-section">
          <h3>${escapeHtml(t("board.military.section.adjustPenalty", "调整惩罚"))}</h3>
          <div class="military-penalty-list">
            ${penaltyRows.map((row) => `
              <div class="military-mod-row">
                <span class="military-mod-label">${escapeHtml(`${row.timing} · ${row.statLabel}`)}</span>
                <strong class="military-mod-val ${row.isBad ? "is-bad" : "is-good"}">${escapeHtml(row.valueStr)}</strong>
              </div>
            `).join("")}
          </div>
        </section>
      ` : ""}

      <section class="military-detail-section">
        <h3>${escapeHtml(t("board.military.section.upkeep", "维护与动员消耗"))}</h3>
        ${opt.upkeep_modifiers?.length ? `
          <div class="military-sub-heading">${escapeHtml(t("board.military.section.upkeepFixed", "固定商品消耗"))}</div>
          <div class="military-goods-row">${opt.upkeep_modifiers.map((g) => militaryGoodsInlineHtml(g)).join("")}</div>
        ` : ""}
        ${opt.upkeep_modifiers_unscaled?.length ? `
          <div class="military-sub-heading">${escapeHtml(t("board.military.section.upkeepUnscaled", "按基础消耗倍率增加"))}</div>
          <div class="military-goods-row">${opt.upkeep_modifiers_unscaled.map((g) => militaryGoodsInlineHtml(g)).join("")}</div>
        ` : ""}
        ${!opt.upkeep_modifiers?.length && !opt.upkeep_modifiers_unscaled?.length ? `<p class="military-empty-inline">${escapeHtml(t("board.military.none", "无"))}</p>` : ""}
      </section>

      ${condHtml ? `
        <section class="military-detail-section">
          <h3>${escapeHtml(t("board.military.section.conditions", "启用与触发条件"))}</h3>
          ${condHtml}
        </section>
      ` : ""}

      ${opt.source_file ? `<p class="military-source-file">${escapeHtml(t("board.military.sourceFile", "源文件"))}: <code>${escapeHtml(opt.source_file)}</code></p>` : ""}
    </article>
  `;
}

function getShipDefaultSlots(ship) {
  const slots = {};
  if (!ship) return slots;
  for (const slotKey of MILITARY_SHIP_CORE_SLOTS) {
    const modKeys = ship.modifications?.[slotKey];
    if (!Array.isArray(modKeys) || !modKeys.length) continue;
    const mediumKey = modKeys.find((k) => k.endsWith("_medium"));
    slots[slotKey] = mediumKey || modKeys[Math.floor((modKeys.length - 1) / 2)];
  }
  return slots;
}

function getShipConfig(ship) {
  if (!ship) return { slots: {}, utilities: [] };
  if (!state.militaryShipConfigByKey[ship.key]) {
    state.militaryShipConfigByKey[ship.key] = {
      slots: getShipDefaultSlots(ship),
      utilities: [],
    };
  }
  return state.militaryShipConfigByKey[ship.key];
}

function isShipConfigDefault(ship, config) {
  if (!ship || !config) return true;
  if ((config.utilities || []).length > 0) return false;
  const defaults = getShipDefaultSlots(ship);
  for (const slotKey of MILITARY_SHIP_CORE_SLOTS) {
    if ((config.slots?.[slotKey] || "") !== (defaults[slotKey] || "")) return false;
  }
  return true;
}

function evaluateShipStatsRaw(ship, config) {
  const selectedMods = [
    ...Object.values(config.slots || {}),
    ...(config.utilities || []),
  ].map((key) => shipModificationByKey.get(key)).filter(Boolean);

  const modAdds = new Map();
  const modMults = new Map();
  const modObjects = new Map();
  const extraAgainst = new Map();

  for (const mod of selectedMods) {
    for (const m of mod.modifiers || []) {
      modObjects.set(m.key, m);
      if (m.key.startsWith("ship_battle_against_ship_type_")) {
        extraAgainst.set(m.key, (extraAgainst.get(m.key) || 0) + Number(m.value || 0));
      } else if (m.key.endsWith("_mult")) {
        modMults.set(m.key, (modMults.get(m.key) || 0) + Number(m.value || 0));
      } else {
        modAdds.set(m.key, (modAdds.get(m.key) || 0) + Number(m.value || 0));
      }
    }
  }

  const baseStatKeys = new Set((ship.modifiers || []).map((m) => m.key));
  const consumedMultKeys = new Set();

  const effectiveModifiers = (ship.modifiers || []).map((baseMod) => {
    const baseVal = Number(baseMod.value || 0);
    const addVal = modAdds.get(baseMod.key) || 0;
    const multKey = baseMod.key.endsWith("_add") ? baseMod.key.replace(/_add$/, "_mult") : "";
    const multVal = multKey ? (modMults.get(multKey) || 0) : 0;
    if (multKey && modMults.has(multKey)) consumedMultKeys.add(multKey);
    const finalVal = (baseVal + addVal) * (1 + multVal);
    return {
      ...baseMod,
      base_value: baseVal,
      final_value: finalVal,
    };
  });

  const extraModifiers = [];
  for (const [key, val] of [...modAdds.entries(), ...modMults.entries()]) {
    if (baseStatKeys.has(key) || consumedMultKeys.has(key)) continue;
    const sample = modObjects.get(key);
    if (!sample) continue;
    extraModifiers.push({
      ...sample,
      value: val,
    });
  }

  const effectiveAgainst = (ship.against_ship_type_modifiers || []).map((baseMod) => {
    const addVal = extraAgainst.get(baseMod.key) || 0;
    return {
      ...baseMod,
      base_value: Number(baseMod.value || 0),
      final_value: Number(baseMod.value || 0) + addVal,
    };
  });

  const goodsMap = new Map();
  for (const g of ship.construction_goods || []) {
    goodsMap.set(g.good_key, { ...g, value: Number(g.value || 0) });
  }
  for (const mod of selectedMods) {
    for (const g of mod.construction_goods || []) {
      const prev = goodsMap.get(g.good_key);
      if (prev) {
        prev.value += Number(g.value || 0);
      } else {
        goodsMap.set(g.good_key, { ...g, value: Number(g.value || 0) });
      }
    }
  }

  return {
    selectedMods,
    effectiveModifiers,
    extraModifiers,
    effectiveAgainst,
    goodsMap,
  };
}

function computeShipEffectiveStats(ship, config) {
  const current = evaluateShipStatsRaw(ship, config);
  const baseline = evaluateShipStatsRaw(ship, { slots: getShipDefaultSlots(ship), utilities: [] });

  const baselineModVal = new Map(baseline.effectiveModifiers.map((m) => [m.key, m.final_value]));
  const baselineAgainstVal = new Map(baseline.effectiveAgainst.map((m) => [m.key, m.final_value]));

  const effectiveModifiers = current.effectiveModifiers.map((m) => {
    const baseLine = baselineModVal.has(m.key) ? baselineModVal.get(m.key) : m.base_value;
    return {
      ...m,
      delta: m.final_value - baseLine,
    };
  });

  const effectiveAgainst = current.effectiveAgainst.map((m) => {
    const baseLine = baselineAgainstVal.has(m.key) ? baselineAgainstVal.get(m.key) : m.base_value;
    return {
      ...m,
      delta: m.final_value - baseLine,
    };
  });

  const constructionGoods = [];
  for (const g of current.goodsMap.values()) {
    const baseQty = baseline.goodsMap.get(g.good_key)?.value || 0;
    constructionGoods.push({
      ...g,
      delta: g.value - baseQty,
    });
  }

  return {
    selectedMods: current.selectedMods,
    effectiveModifiers,
    extraModifiers: current.extraModifiers,
    effectiveAgainst,
    constructionGoods,
  };
}

function renderEffectiveShipKpiGridHtml(mods, gridClass = "military-ship-kpi-grid") {
  const list = (mods || []).filter(Boolean);
  if (!list.length) return "";
  return `<div class="${gridClass}">${list.map((mod) => {
    const hasDelta = Math.abs(mod.delta || 0) > 1e-9;
    const deltaStr = hasDelta ? militaryFormatModifierValue(mod, mod.delta) : "";
    const deltaClass = hasDelta ? militaryPolarityClass(mod, mod.delta) : "";
    return `
      <div class="military-kpi-card military-mod-row" data-ship-stat-key="${escapeHtml(mod.key)}">
        <span class="military-mod-label-wrap">
          ${militaryStatIconHtml(mod.key)}
          <span class="military-mod-label">${escapeHtml(entityText(mod) || mod.key)}</span>
        </span>
        <span class="military-mod-val-group">
          <strong class="military-mod-val${hasDelta ? ` ${deltaClass}` : ""}">${escapeHtml(militaryFormatAbsoluteValue(mod, mod.final_value))}</strong>
          ${hasDelta ? `<small class="military-stat-delta ${deltaClass}">(${escapeHtml(deltaStr)})</small>` : ""}
        </span>
      </div>
    `;
  }).join("")}</div>`;
}

function renderShipTypeDetailHtml(ship) {
  if (!ship) return `<p class="empty">${escapeHtml(t("search.noResults", "没有匹配结果"))}</p>`;
  const groupObj = shipGroupByKey.get(ship.ship_group);
  const iconPath = ship.icon?.site_path || `assets/ship-types/${encodeURIComponent(ship.key)}.webp`;
  const config = getShipConfig(ship);
  const computed = computeShipEffectiveStats(ship, config);

  const byKey = new Map(computed.effectiveModifiers.map((m) => [m.key, m]));
  const coreMods = MILITARY_SHIP_CORE_STAT_ORDER.map((k) => byKey.get(k)).filter(Boolean);
  const coreKeySet = new Set(MILITARY_SHIP_CORE_STAT_ORDER);
  const secondaryOrdered = MILITARY_SHIP_SECONDARY_STAT_ORDER.map((k) => byKey.get(k)).filter(Boolean);
  const secondaryKeySet = new Set(MILITARY_SHIP_SECONDARY_STAT_ORDER);
  const extraBaseMods = computed.effectiveModifiers.filter((m) => !coreKeySet.has(m.key) && !secondaryKeySet.has(m.key));
  const secondaryMods = [...secondaryOrdered, ...extraBaseMods];

  const slotMatricesHtml = MILITARY_SHIP_CORE_SLOTS.map((slotKey) => {
    const modKeys = ship.modifications?.[slotKey] || [];
    if (!modKeys.length) return "";
    const slotObj = shipModificationSlotByKey.get(slotKey);
    const activeKey = config.slots?.[slotKey] || "";
    const mods = modKeys.map((key) => shipModificationByKey.get(key)).filter(Boolean);
    return `
      <div class="military-slot-card">
        <div class="military-slot-head">
          ${slotObj?.icon?.site_path ? `<img src="${escapeHtml(slotObj.icon.site_path)}" alt="" aria-hidden="true" onerror="this.hidden=true">` : ""}
          <h4>${escapeHtml(slotObj ? militaryDisplayName(slotObj) : slotKey)}</h4>
        </div>
        <div class="military-slot-tiers">
          ${mods.map((mod) => {
            const isSelected = activeKey === mod.key;
            const techRefs = (mod.unlocking_technologies || []).filter(Boolean);
            return `
              <div class="military-tier-item${isSelected ? " is-selected" : ""}" role="button" tabindex="0" data-ship-slot="${escapeHtml(slotKey)}" data-ship-mod="${escapeHtml(mod.key)}" aria-pressed="${String(isSelected)}">
                <div class="military-tier-top">
                  ${mod.icon?.site_path ? `<img src="${escapeHtml(mod.icon.site_path)}" alt="" aria-hidden="true" onerror="this.hidden=true">` : ""}
                  <div class="military-mod-title-row">
                    <strong>${escapeHtml(militaryDisplayName(mod))}</strong>
                    ${techRefs.map((ref) => militarySingleTechPillHtml(ref)).join("")}
                  </div>
                </div>
                ${militaryCompactIconStatsHtml(mod.modifiers)}
                ${mod.construction_goods?.length ? `<div class="military-goods-row is-compact">${mod.construction_goods.map((g) => militaryGoodsInlineHtml(g)).join("")}</div>` : ""}
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }).filter(Boolean).join("");

  const utilityKeys = [...new Set(["ship_mod_slot_utility_1", "ship_mod_slot_utility_2", "ship_mod_slot_utility_3"].flatMap((slotKey) => ship.modifications?.[slotKey] || []))];
  const utilityMods = utilityKeys.map((key) => shipModificationByKey.get(key)).filter(Boolean);
  const utilityLimit = Number(ship.utility_slot_count || 0);
  const selectedUtilities = config.utilities || [];

  const obsoleteHtml = militaryConditionCardHtml([
    { key: "is_obsolete", title: t("board.military.condObsolete", "过时条件"), raw: ship.is_obsolete_raw },
    { key: "is_very_obsolete", title: t("board.military.condVeryObsolete", "严重过时条件"), raw: ship.is_very_obsolete_raw },
  ], "country");

  const hasGoods = computed.constructionGoods.length > 0 || (ship.materiel_goods?.length || 0) > 0;
  const hasSecondaryPanel = computed.effectiveAgainst.length > 0 || (ship.distance_to_port_modifiers?.length || 0) > 0 || Boolean(obsoleteHtml) || ship.vulnerability_exploitation !== null || ship.modification_construction_cost !== null;

  const isDefaultCfg = isShipConfigDefault(ship, config);

  return `
    <article class="military-detail military-ship-detail">
      <div class="military-ship-workspace">
        <div class="military-ship-main-col">
          <header class="military-detail-head is-ship-head">
            <button class="detail-back-button" type="button" data-military-back="/military/navy/ships" aria-label="${escapeHtml(t("board.military.backToList", "返回列表"))}" title="${escapeHtml(t("board.military.backToList", "返回列表"))}">
              <img class="lucide-icon" src="assets/lucide/icons/arrow-left.svg" alt="" aria-hidden="true">
            </button>
            <div class="military-detail-title">
              <div class="military-title-row">
                <h2>${escapeHtml(militaryDisplayName(ship))}</h2>
                ${militaryInlineUnlockTechHtml(ship.unlocking_technologies)}
              </div>
              <p class="military-detail-key">${escapeHtml(ship.key)}</p>
              <div class="military-detail-badges">
                ${groupObj ? `<span class="tag">${escapeHtml(militaryDisplayName(groupObj))}</span>` : ""}
                ${ship.can_be_flagship ? `<span class="tag">${militaryStatIconHtml("flagship")} ${escapeHtml(t("board.military.field.flagship", "可作为旗舰"))}</span>` : ""}
              </div>
            </div>
            <div class="military-ship-detail-silhouette">
              <img src="${escapeHtml(iconPath)}" alt="" aria-hidden="true" data-image-error-handler="military-ship-visual" data-image-fallback="${escapeHtml(groupObj?.icon?.site_path || "")}">
            </div>
          </header>

          ${militaryDescriptionText(ship) ? `<p class="military-detail-desc">${escapeHtml(militaryDescriptionText(ship))}</p>` : ""}

          ${slotMatricesHtml ? `
            <section class="military-detail-section">
              <div class="military-section-head-row">
                <h3>${escapeHtml(t("board.military.section.slotMods", "舰船改装"))}</h3>
                <div class="military-config-actions">
                  <button type="button" data-ship-reset-mods${isDefaultCfg ? " disabled" : ""}>${escapeHtml(t("board.military.action.resetMods", "重置默认"))}</button>
                  <button type="button" data-ship-clear-mods>${escapeHtml(t("board.military.action.clearMods", "查看白板"))}</button>
                </div>
              </div>
              <div class="military-slot-grid">${slotMatricesHtml}</div>
            </section>
          ` : ""}

          ${utilityMods.length ? `
            <section class="military-detail-section">
              <div class="military-section-head-row">
                <h3>${escapeHtml(t("board.military.section.utilityMods", "通用改装"))}</h3>
                <span class="military-slot-quota">${escapeHtml(t("board.military.utilityQuota", { used: localizedNumber(selectedUtilities.length), max: localizedNumber(utilityLimit) }))}</span>
              </div>
              <div class="military-utility-detail-list">
                ${utilityMods.map((mod) => {
                  const isSelected = selectedUtilities.includes(mod.key);
                  const techRefs = (mod.unlocking_technologies || []).filter(Boolean);
                  return `
                    <div class="military-utility-detail-row military-utility-toggle${isSelected ? " is-selected" : ""}" role="button" tabindex="0" data-ship-utility-mod="${escapeHtml(mod.key)}" aria-pressed="${String(isSelected)}">
                      <div class="military-utility-detail-head">
                        ${mod.icon?.site_path ? `<img src="${escapeHtml(mod.icon.site_path)}" alt="" aria-hidden="true" onerror="this.hidden=true">` : ""}
                        <div>
                          <div class="military-mod-title-row">
                            <strong>${escapeHtml(militaryDisplayName(mod))}</strong>
                            ${techRefs.map((ref) => militarySingleTechPillHtml(ref)).join("")}
                          </div>
                          ${militaryDescriptionText(mod) ? `<p>${escapeHtml(militaryDescriptionText(mod))}</p>` : ""}
                        </div>
                      </div>
                      ${militaryModifiersTableHtml(mod.modifiers, { showIcons: false })}
                      ${mod.construction_goods?.length ? `<div class="military-goods-row is-compact">${mod.construction_goods.map((g) => militaryGoodsInlineHtml(g)).join("")}</div>` : ""}
                    </div>
                  `;
                }).join("")}
              </div>
            </section>
          ` : ""}

          ${hasSecondaryPanel ? `
            <section class="military-secondary-panel">
              <h3>${escapeHtml(t("board.military.section.shipSecondaryInfo", "次要与补充参考"))}</h3>

              ${(ship.vulnerability_exploitation !== null || ship.modification_construction_cost !== null) ? `
                <div class="military-detail-badges">
                  ${ship.vulnerability_exploitation !== null ? `<span class="tag">${escapeHtml(t("board.military.field.vulnerabilityExploit", "易损利用系数"))}: ${localizedNumber(ship.vulnerability_exploitation)}</span>` : ""}
                  ${ship.modification_construction_cost !== null ? `<span class="tag">${escapeHtml(t("board.military.field.modCost", "改装建造成本"))}: ${localizedNumber(ship.modification_construction_cost)}</span>` : ""}
                </div>
              ` : ""}

              ${computed.effectiveAgainst.length ? `
                <div class="military-detail-section">
                  <span class="military-sub-heading">${escapeHtml(t("board.military.section.shipAgainst", "对各舰种修正"))}</span>
                  <div class="military-against-list">
                    ${computed.effectiveAgainst.map((mod) => {
                      const target = shipTypeByKey.get(mod.target_ship_key);
                      const targetLabel = target ? militaryDisplayName(target) : mod.target_ship_key;
                      const hasDelta = Math.abs(mod.delta || 0) > 1e-9;
                      const deltaStr = hasDelta ? militaryFormatModifierValue(mod, mod.delta) : "";
                      const shipHref = typeof buildAppUrl === "function" ? buildAppUrl(`/military/navy/ships/${encodeURIComponent(mod.target_ship_key)}`) : `#/military/navy/ships/${encodeURIComponent(mod.target_ship_key)}`;
                      return `
                        <div class="military-against-row">
                          <a class="pill" data-concept-kind="shipType" data-concept-key="${escapeHtml(mod.target_ship_key)}" data-concept-label="${escapeHtml(targetLabel)}" href="${escapeHtml(shipHref)}">${escapeHtml(targetLabel)}</a>
                          <span class="military-against-stat">${escapeHtml(entityText(mod) || mod.key)}</span>
                          <span class="military-mod-val-group">
                            <strong class="military-mod-val ${militaryPolarityClass(mod, mod.final_value)}">${escapeHtml(militaryFormatModifierValue(mod, mod.final_value))}</strong>
                            ${hasDelta ? `<small class="military-stat-delta ${militaryPolarityClass(mod, mod.delta)}">(${escapeHtml(deltaStr)})</small>` : ""}
                          </span>
                        </div>
                      `;
                    }).join("")}
                  </div>
                </div>
              ` : ""}

              ${ship.distance_to_port_modifiers?.length ? `
                <div class="military-detail-section military-warning-section">
                  <span class="military-sub-heading">${escapeHtml(t("board.military.section.shipDistancePenalty", "超距巡航惩罚（离港限制）"))}</span>
                  ${militaryModifiersTableHtml(ship.distance_to_port_modifiers)}
                </div>
              ` : ""}

              ${obsoleteHtml ? `
                <div class="military-detail-section">
                  <span class="military-sub-heading">${escapeHtml(t("board.military.section.obsolescence", "过时科技判定"))}</span>
                  ${obsoleteHtml}
                </div>
              ` : ""}
            </section>
          ` : ""}

          ${ship.source_file ? `<p class="military-source-file">${escapeHtml(t("board.military.sourceFile", "源文件"))}: <code>${escapeHtml(ship.source_file)}</code></p>` : ""}
        </div>

        <aside class="military-ship-stats-aside military-ship-stat-sections" aria-label="${escapeHtml(t("board.military.section.shipStatsSummary", "舰船属性总览"))}">
          <h3>${escapeHtml(t("board.military.section.shipStatsSummary", "舰船属性总览"))}</h3>

          ${coreMods.length ? `
            <div class="military-detail-section">
              <span class="military-sub-heading">${escapeHtml(t("board.military.section.shipCoreStats", "核心战斗与生存"))}</span>
              ${renderEffectiveShipKpiGridHtml(coreMods, "military-ship-kpi-grid")}
            </div>
          ` : ""}

          ${computed.extraModifiers.length ? `
            <div class="military-detail-section military-bonus-section">
              <span class="military-sub-heading">${escapeHtml(t("board.military.section.modBonus", "改装附加效果"))}</span>
              ${militaryModifiersTableHtml(computed.extraModifiers)}
            </div>
          ` : ""}

          ${secondaryMods.length ? `
            <div class="military-detail-section">
              <span class="military-sub-heading">${escapeHtml(t("board.military.section.shipSecondaryStats", "侦察、投射与后勤"))}</span>
              ${renderEffectiveShipKpiGridHtml(secondaryMods, "military-ship-secondary-grid")}
            </div>
          ` : ""}

          ${hasGoods ? `
            <div class="military-detail-section">
              <span class="military-sub-heading">${escapeHtml(t("board.military.section.shipGoods", "建造与日常维护耗材"))}</span>
              <div class="military-goods-split">
                ${computed.constructionGoods.length ? `
                  <div class="military-goods-block">
                    <span class="military-sub-heading">${escapeHtml(t("board.military.section.constructionGoods", "造船厂建造耗材"))}</span>
                    <div class="military-goods-row is-compact">${computed.constructionGoods.map((g) => militaryGoodsInlineHtml(g, g.delta)).join("")}</div>
                  </div>
                ` : ""}
                ${ship.materiel_goods?.length ? `
                  <div class="military-goods-block">
                    <span class="military-sub-heading">${escapeHtml(t("board.military.section.materielGoods", "日常军需维护"))}</span>
                    <div class="military-goods-row is-compact">${ship.materiel_goods.map((g) => militaryGoodsInlineHtml(g)).join("")}</div>
                  </div>
                ` : ""}
              </div>
            </div>
          ` : ""}
        </aside>
      </div>
    </article>
  `;
}

function renderMilitaryGeneralOverviewHtml() {
  const cards = [
    { title: "board.military.plannedTopic.defenseIndustry", desc: "board.military.plannedTopic.defenseIndustryDesc", badge: "board.military.phase2Label" },
    { title: "board.military.plannedTopic.veterancy", desc: "board.military.plannedTopic.veterancyDesc", badge: "board.military.phase2Label" },
    { title: "board.military.plannedTopic.ranks", desc: "board.military.plannedTopic.ranksDesc", badge: "board.military.phase2Label" },
    { title: "board.military.plannedTopic.traits", desc: "board.military.plannedTopic.traitsDesc", badge: "board.military.phase2Label" },
    { title: "board.military.plannedTopic.flags", desc: "board.military.plannedTopic.flagsDesc", badge: "board.military.phase2Label" },
    { title: "board.military.plannedTopic.startingForces", desc: "board.military.plannedTopic.startingForcesDesc", badge: "board.military.phase2Label" },
  ];
  return `
    <section class="military-general-stage">
      <div class="military-notice-card">
        <h2>${escapeHtml(t("board.military.generalBannerTitle", "通用军事与二期规划"))}</h2>
        <p>${escapeHtml(t("board.military.generalBannerDesc"))}</p>
      </div>
      <div class="military-roadmap-grid">
        ${cards.map((card) => `
          <article class="military-roadmap-card">
            <header>
              <h3>${escapeHtml(t(card.title))}</h3>
              <span class="tag">${escapeHtml(t(card.badge))}</span>
            </header>
            <p>${escapeHtml(t(card.desc))}</p>
          </article>
        `).join("")}
      </div>
      <div class="military-roadmap-notes">
        <p>• ${escapeHtml(t("board.military.plannedTopic.armyExtras"))}</p>
        <p>• ${escapeHtml(t("board.military.plannedTopic.navyExtras"))}</p>
      </div>
    </section>
  `;
}

function refreshCurrentShipDetailPreserveScroll() {
  const ship = shipTypeByKey.get(state.selectedShipType);
  if (!ship || !els.detail) return;
  const scrollTop = els.detail.scrollTop;
  els.detail.innerHTML = renderShipTypeDetailHtml(ship);
  els.detail.scrollTop = scrollTop;
  bindMilitaryDetailEvents();
}

function bindMilitaryDetailEvents() {
  els.detail.querySelectorAll("[data-military-back]").forEach((button) => {
    button.addEventListener("click", () => {
      const backRoute = button.dataset.militaryBack || "/military/army/units";
      replaceHash(backRoute);
      void applyHash().then(render);
    });
  });

  els.detail.querySelectorAll("[data-ship-slot]").forEach((button) => {
    const toggleSlotMod = () => {
      const ship = shipTypeByKey.get(state.selectedShipType);
      if (!ship) return;
      const slot = button.dataset.shipSlot;
      const modKey = button.dataset.shipMod;
      const cfg = getShipConfig(ship);
      if (cfg.slots[slot] === modKey) delete cfg.slots[slot];
      else cfg.slots[slot] = modKey;
      refreshCurrentShipDetailPreserveScroll();
    };
    button.addEventListener("click", (event) => {
      if (event.target.closest("a")) return;
      toggleSlotMod();
    });
    button.addEventListener("keydown", (event) => {
      if (event.target.closest("a")) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggleSlotMod();
      }
    });
  });

  els.detail.querySelectorAll("[data-ship-utility-mod]").forEach((button) => {
    const toggleUtilityMod = () => {
      const ship = shipTypeByKey.get(state.selectedShipType);
      if (!ship) return;
      const modKey = button.dataset.shipUtilityMod;
      const cfg = getShipConfig(ship);
      const limit = Math.max(0, Number(ship.utility_slot_count || 0));
      const idx = cfg.utilities.indexOf(modKey);
      if (idx >= 0) {
        cfg.utilities.splice(idx, 1);
      } else if (limit > 0) {
        if (cfg.utilities.length >= limit) cfg.utilities.shift();
        cfg.utilities.push(modKey);
      }
      refreshCurrentShipDetailPreserveScroll();
    };
    button.addEventListener("click", (event) => {
      if (event.target.closest("a")) return;
      toggleUtilityMod();
    });
    button.addEventListener("keydown", (event) => {
      if (event.target.closest("a")) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggleUtilityMod();
      }
    });
  });

  els.detail.querySelectorAll("[data-ship-reset-mods]").forEach((button) => {
    button.addEventListener("click", () => {
      const ship = shipTypeByKey.get(state.selectedShipType);
      if (!ship) return;
      state.militaryShipConfigByKey[ship.key] = {
        slots: getShipDefaultSlots(ship),
        utilities: [],
      };
      refreshCurrentShipDetailPreserveScroll();
    });
  });

  els.detail.querySelectorAll("[data-ship-clear-mods]").forEach((button) => {
    button.addEventListener("click", () => {
      const ship = shipTypeByKey.get(state.selectedShipType);
      if (!ship) return;
      state.militaryShipConfigByKey[ship.key] = {
        slots: {},
        utilities: [],
      };
      refreshCurrentShipDetailPreserveScroll();
    });
  });

  els.detail.querySelectorAll("[data-combat-unit-jump]").forEach((row) => {
    const jump = () => {
      const unitKey = row.dataset.combatUnitJump;
      if (!unitKey) return;
      replaceHash(`/military/army/units/${encodeURIComponent(unitKey)}`);
      void applyHash().then(render);
    };
    row.addEventListener("click", (event) => {
      if (event.target.closest("a")) return;
      jump();
    });
    row.addEventListener("keydown", (event) => {
      if (event.target.closest("a")) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        jump();
      }
    });
  });
}

function bindMilitaryCardActivation(selector, routeForEl) {
  els.countryList.querySelectorAll(selector).forEach((card) => {
    const activate = () => {
      const route = routeForEl(card);
      if (!route) return;
      replaceHash(route);
      void applyHash().then(render);
    };
    card.addEventListener("click", (event) => {
      if (event.target.closest("a")) return;
      activate();
    });
    card.addEventListener("keydown", (event) => {
      if (event.target.closest("a")) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activate();
      }
    });
  });
}

function bindMilitaryBoardEvents() {
  els.countryList.querySelectorAll("[data-military-route]").forEach((button) => {
    button.addEventListener("click", async () => {
      const route = button.dataset.militaryRoute;
      if (!route) return;
      replaceHash(route);
      await applyHash();
      render();
    });
  });

  els.countryList.querySelectorAll("[data-military-culture]").forEach((button) => {
    button.addEventListener("click", () => {
      state.militaryCultureGraphics = button.dataset.militaryCulture || "default";
      renderMilitaryBoard();
    });
  });

  els.countryList.querySelectorAll("[data-military-culture-select]").forEach((select) => {
    select.addEventListener("change", () => {
      state.militaryCultureGraphics = select.value || "default";
      renderMilitaryBoard();
    });
  });

  const searchForm = els.countryList.querySelector("[data-military-search-form]");
  const searchInput = els.countryList.querySelector("[data-military-search]");
  if (searchInput) {
    bindSearchInput(searchInput, () => {
      if (state.militarySearch === searchInput.value) return;
      state.militarySearch = searchInput.value;
      renderMilitaryBoard();
      const nextInput = els.countryList.querySelector("[data-military-search]");
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
      }
    });
  }
  if (searchForm) {
    searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (state.militarySearch === (searchInput?.value || "")) return;
      state.militarySearch = searchInput?.value || "";
      renderMilitaryBoard();
    });
  }

  bindMilitaryCardActivation("[data-combat-unit-key]", (el) => `/military/army/units/${encodeURIComponent(el.dataset.combatUnitKey)}`);
  bindMilitaryCardActivation("[data-mobilization-key]", (el) => `/military/army/mobilization/${encodeURIComponent(el.dataset.mobilizationKey)}`);
  bindMilitaryCardActivation("[data-ship-type-key]", (el) => `/military/navy/ships/${encodeURIComponent(el.dataset.shipTypeKey)}`);

  bindMilitaryDetailEvents();
}
