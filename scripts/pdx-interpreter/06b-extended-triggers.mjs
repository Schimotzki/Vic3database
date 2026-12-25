/*
 * Pdx Interpreter v3 — Module 06b: Extended Cross-Board Trigger Rules & Quantified Iterators
 *
 * Expands Trigger modality coverage across Military, Characters, Decisions, Journal Entries, and Events:
 *  - Official Victoria 3 triggers verified against game scripts and localization/simp_chinese/concepts
 *  - Structured ratio/threshold blocks (army unit fraction, cultural acceptance, pop fractions, institutions, pacts, calc_true_if)
 *  - Parameterized triggers (`scripted_bar_progress(...)`, `goods_production_rank(...)`, `pop_type_percent_state(...)`)
 *  - Universal `any_*` quantified trigger iterators with `count`, `percent`, and `filter` folding
 */
import {
  pdxFindChildBlock,
  pdxFindChildPair,
  pdxMarkAll,
} from "./01-parser.mjs";
import {
  PDX_ACCEPTANCE_STATUS,
  PDX_AI_ATTITUDE_LABELS,
  PDX_COA_ENSIGN_OVERLORDS,
  PDX_COA_TRIGGER_LABELS,
  PDX_COUNTRY_TIER_LABELS,
  PDX_IG_APPROVAL_THRESHOLDS,
  PDX_RELIGIOUS_ACCEPTANCE_MAP,
  pdxBool,
  pdxCmpPair,
  pdxCode,
  pdxCompareText,
  pdxCountPhrase,
  pdxEsc,
  pdxFormatDefineRef,
  pdxFormatDurationNote,
  pdxFormatDurationUnit,
  pdxFormatRelationsThreshold,
  pdxGroup,
  pdxIsDynamicLoc,
  pdxIsZeroCountPair,
  pdxIsZh,
  pdxLeaf,
  pdxLoc,
  pdxNumberText,
  pdxOpSymbol,
  pdxPair2,
  pdxRoleLabel,
  pdxStripPrefix,
  pdxZ,
} from "./02-tables-and-i18n.mjs";
import {
  pdxChildCtx,
  pdxCountryRefHtml,
  pdxDynamicEntityRefHtml,
  pdxPill,
  pdxPrettyKey,
} from "./03-context-and-pills.mjs";
import {
  pdxRegisterBlockMatcher,
  pdxRegisterBlockRules,
  pdxRegisterPairMatcher,
  pdxRegisterPairRules,
  pdxRunStatements,
  pdxSummarizeValueBlock,
} from "./04-rule-registry.mjs";
import {
  pdxFallbackRawBlock,
  pdxLeafOrExtraGroup,
} from "./05-trigger-leaf-and-flow.mjs";
import {
  pdxResolveScopeChainSegments,
} from "./06-domain-flattening.mjs";

function pdxPercentText(rawVal) {
  const num = Number(rawVal);
  if (String(rawVal ?? "").trim() !== "" && Number.isFinite(num)) {
    return `${pdxNumberText(num * 100)}%`;
  }
  return pdxLoc(rawVal) || String(rawVal ?? "");
}

function pdxAcceptanceTierText(rawVal) {
  const tier = PDX_ACCEPTANCE_STATUS[rawVal];
  if (tier) return pdxZ(`${tier.zh}（${tier.score}）`, `${tier.en} (${tier.score})`);
  return pdxLoc(rawVal) || String(rawVal ?? "");
}

function pdxCultureTargetHtml(rawVal, ctx) {
  const val = String(rawVal || "").trim();
  if (/^(prev|this|root)\.culture$/i.test(val)) {
    const isPopRoot = ctx?.rootScope === "pop";
    const head = /^prev/i.test(val)
      ? (isPopRoot ? pdxZ("该人群的文化", "this pop's culture") : pdxZ("上一对象的文化", "previous scope's culture"))
      : /^root/i.test(val)
        ? (isPopRoot ? pdxZ("该人群的文化", "this pop's culture") : pdxZ("本国文化", "root culture"))
        : pdxZ("当前对象的文化", "current culture");
    return `<span class="pdx-token">${head}</span>`;
  }
  if (val.startsWith("scope:")) return pdxCode(val);
  return pdxPill("culture", val, ctx);
}

const PDX_ANY_ITERATOR_SPECS = {
  any_scope_character: { scope: "character", badge: ["角色", "Character"], zh: "本国角色", en: "character in scope" },
  any_character_in_exile_pool: { scope: "character", badge: ["流放池", "Exiles"], zh: "流放池中的角色", en: "character in exile pool" },
  any_character_in_void: { scope: "character", badge: ["角色", "Character"], zh: "虚空中的角色", en: "character in void" },
  any_scope_general: { scope: "character", badge: ["陆军将领", "General"], zh: "本国陆军将领", en: "general in scope" },
  any_scope_admiral: { scope: "character", badge: ["海军将领", "Admiral"], zh: "本国海军将领", en: "admiral in scope" },
  any_scope_politician: { scope: "character", badge: ["政治家", "Politician"], zh: "本国政治家", en: "politician in scope" },
  any_scope_agitator: { scope: "character", badge: ["鼓动者", "Agitator"], zh: "本国鼓动者", en: "agitator in scope" },
  any_military_formation: { scope: "militaryFormation", badge: ["编队", "Formation"], zh: "军事编队", en: "military formation" },
  any_scope_military_formation: { scope: "militaryFormation", badge: ["编队", "Formation"], zh: "所属军事编队", en: "military formation in scope" },
  any_political_movement: { scope: "politicalMovement", badge: ["政治运动", "Movement"], zh: "政治运动", en: "political movement" },
  any_civil_war: { scope: "civilWar", badge: ["内战", "Civil war"], zh: "内战", en: "civil war" },
  any_active_party: { scope: "party", badge: ["政党", "Party"], zh: "现存政党", en: "active party" },
  any_potential_party: { scope: "party", badge: ["政党", "Party"], zh: "潜在政党", en: "potential party" },
  any_scope_pop: { scope: "pop", badge: ["人群", "Pop"], zh: "所属人群", en: "pop in scope" },
  any_neighbouring_state: { scope: "state", badge: ["邻近地区", "Neighbour"], zh: "相邻地区", en: "neighbouring state" },
  any_country: { scope: "foreignCountry", badge: ["国家", "Country"], zh: "国家", en: "country" },
  any_decentralized_country: { scope: "foreignCountry", badge: ["松散部族", "Decentralized"], zh: "松散部族国家", en: "decentralized nation" },
  any_rival_country: { scope: "foreignCountry", badge: ["宿敌", "Rival"], zh: "宿敌国家", en: "rival country" },
  any_diplomatic_play: { scope: "diplomaticPlay", badge: ["外交博弈", "Play"], zh: "外交博弈", en: "diplomatic play" },
  any_scope_diplomatic_pact: { scope: "treaty", badge: ["外交条约", "Pact"], zh: "外交条约", en: "diplomatic pact" },
  any_company: { scope: "company", badge: ["公司", "Company"], zh: "已成立公司", en: "established company" },
  any_scope_culture: { scope: "culture", badge: ["文化", "Culture"], zh: "境内文化", en: "culture in scope" },
  any_primary_culture: { scope: "culture", badge: ["主流文化", "Primary culture"], zh: "主流文化", en: "primary culture" },
  any_trade_route: { scope: "tradeRoute", badge: ["贸易路线", "Trade"], zh: "贸易路线", en: "trade route" },
  any_political_lobby: { scope: "politicalLobby", badge: ["政治游说团", "Lobby"], zh: "政治游说团", en: "political lobby" },
  any_lobby_member: { scope: "ig", badge: ["游说团成员", "Lobby member"], zh: "游说团成员集团", en: "lobby member interest group" },
  any_scope_play_involved: { scope: "foreignCountry", badge: ["博弈参与国", "Play participant"], zh: "外交博弈参与国", en: "country involved in diplomatic play" },
  any_scope_ally: { scope: "allyCountry", badge: ["同盟国", "Ally"], zh: "同盟国", en: "allied country" },
  any_subject_or_below: { scope: "subjectCountry", badge: ["附属国", "Subject"], zh: "附属国（含下级）", en: "subject (or below)" },
  any_in_list: { scope: "listItem", badge: ["列表", "List"], zh: "列表中的对象", en: "item in list" },
  any_in_global_list: { scope: "listItem", badge: ["全局列表", "Global list"], zh: "全局列表中的对象", en: "item in global list" },
  any_diplomatically_relevant_country: { scope: "foreignCountry", badge: ["外交关联国", "Relevant country"], zh: "具有外交关联性的国家", en: "diplomatically relevant country" },
  any_influenced_interest_group: { scope: "ig", badge: ["受影响集团", "Influenced IG"], zh: "受影响的利益集团", en: "influenced interest group" },
  any_scope_war: { scope: "war", badge: ["战争", "War"], zh: "当前参与的战争", en: "war in scope" },
  any_scope_ship: { scope: "military", badge: ["舰船", "Ship"], zh: "所属舰船", en: "ship in scope" },
  any_scope_front: { scope: "front", badge: ["战线", "Front"], zh: "所属战线", en: "front in scope" },
  any_market: { scope: "market", badge: ["市场", "Market"], zh: "市场", en: "market" },
  any_market_goods: { scope: "marketGood", badge: ["市场商品", "Market good"], zh: "市场商品", en: "market good" },
  any_power_bloc: { scope: "powerBloc", badge: ["国家集团", "Power bloc"], zh: "国家集团", en: "power bloc" },
  any_power_bloc_member: { scope: "foreignCountry", badge: ["集团成员", "Bloc member"], zh: "国家集团成员国", en: "power bloc member" },
  any_interest_group_in_government: { scope: "ig", badge: ["执政集团", "In-gov IG"], zh: "执政利益集团", en: "in-government interest group" },
  any_enemy_in_diplo_play: { scope: "foreignCountry", badge: ["博弈敌方", "Play enemy"], zh: "外交博弈敌方国家", en: "enemy in diplomatic play" },
  any_scope_homeland_state: { scope: "state", badge: ["本土地区", "Homeland state"], zh: "本土地区", en: "homeland state" },
  any_combat_unit: { scope: "military", badge: ["战斗单位", "Combat unit"], zh: "战斗单位", en: "combat unit" },
  any_scope_je_involved: { scope: "foreignCountry", badge: ["卷入国", "Involved"], zh: "日志卷入国", en: "involved country" },
  any_princely_state: { scope: "foreignCountry", badge: ["土邦", "Princely state"], zh: "印度土邦", en: "Indian princely state" },
  any_overlord_or_above: { scope: "foreignCountry", badge: ["宗主国", "Overlord"], zh: "宗主国（含上级宗主）", en: "overlord (or above)" },
  any_scope_barracks: { scope: "building", badge: ["兵营", "Barracks"], zh: "本国兵营建筑", en: "barracks in scope" },
  any_supporting_character: { scope: "character", badge: ["支持角色", "Supporter"], zh: "支持该运动的角色", en: "supporting character" },
  any_law: { scope: "law", badge: ["法律", "Law"], zh: "法律", en: "law" },
  any_preferred_law: { scope: "law", badge: ["偏好法律", "Preferred law"], zh: "偏好法律", en: "preferred law" },
  any_scope_country: { scope: "foreignCountry", badge: ["国家", "Country"], zh: "区域内的国家", en: "country in region" },
  any_scope_fleet: { scope: "militaryFormation", badge: ["舰队", "Fleet"], zh: "本国舰队", en: "fleet in scope" },
  any_enemy_in_war: { scope: "foreignCountry", badge: ["交战敌国", "War enemy"], zh: "交战敌国", en: "enemy in war" },
  any_state_region: { scope: "stateRegion", badge: ["地域", "State region"], zh: "地域", en: "state region" },
  any_character_in_siberia: { scope: "character", badge: ["西伯利亚流放池", "Siberian exiles"], zh: "西伯利亚流放池角色", en: "character in Siberian exile pool" },
  any_character: { scope: "character", badge: ["角色", "Character"], zh: "全局角色", en: "character" },
  any_character_role: { scope: "characterRole", badge: ["角色职能", "Role"], zh: "角色职能", en: "character role" },
  any_harvest_condition: { scope: "state", badge: ["收成事件", "Harvest"], zh: "气候/收成事件", en: "harvest condition" },
  any_scope_regional_hqs: { scope: "building", badge: ["地区总部", "Regional HQ"], zh: "所属地区总部", en: "regional headquarters" },
};

const PDX_STRATA_LABELS = {
  lower: { zh: "下层阶级", en: "Lower Strata" },
  poor: { zh: "下层阶级", en: "Lower Strata" },
  middle: { zh: "中层阶级", en: "Middle Strata" },
  middling: { zh: "中层阶级", en: "Middle Strata" },
  upper: { zh: "上层阶级", en: "Upper Strata" },
  rich: { zh: "上层阶级", en: "Upper Strata" },
};

const PDX_SCOPED_METRIC_PROPS = {
  average_sol: { zh: "平均生活水平", en: "average standard of living" },
  standard_of_living: { zh: "生活水平", en: "standard of living" },
  gdp: { zh: "国内生产总值（GDP）", en: "GDP" },
  army_size: { zh: "陆军规模", en: "army size" },
  navy_size: { zh: "海军规模", en: "navy size" },
  army_power_projection: { zh: "陆军力量投射", en: "army power projection" },
  naval_power_projection: { zh: "海军力量投射", en: "naval power projection" },
  prestige: { zh: "威望", en: "prestige" },
  infamy: { zh: "恶名", en: "infamy" },
  legitimacy: { zh: "政府合法性", en: "government legitimacy" },
  government_legitimacy: { zh: "政府合法性", en: "government legitimacy" },
  turmoil: { zh: "动乱度", en: "turmoil", pct: true },
  devastation: { zh: "荒废度", en: "devastation", pct: true },
  literacy_rate: { zh: "识字率", en: "literacy rate", pct: true },
  ig_clout: { zh: "势力占比", en: "clout", pct: true },
  political_movement_radicalism: { zh: "活跃度", en: "activism", pct: true },
  political_movement_support: { zh: "支持度", en: "support", pct: true },
  investment_pool_gross_income: { zh: "投资池总收入", en: "investment pool gross income" },
  level: { zh: "建筑等级", en: "building level" },
  state_population: { zh: "地区人口", en: "state population" },
  global_country_ranking: { zh: "全球国家总排名", en: "global country ranking" },
  goal_value: { zh: "日志目标值", en: "journal goal value" },
  culture_current_fervor: { zh: "当前文化热情", en: "current cultural fervor" },
  infrastructure: { zh: "基础设施", en: "infrastructure" },
  liberty_desire: { zh: "独立倾向", en: "liberty desire" },
  liberty_desire_weekly_progress: { zh: "每周独立倾向变化", en: "weekly liberty desire change" },
  participants: { zh: "参与方数量", en: "number of participants" },
  total_population_including_subjects_share: { zh: "本国及附属国占世界总人口比例", en: "global population share (including subjects)", pct: true },
  net_fixed_income: { zh: "固定净收入", en: "net fixed income" },
  earnings: { zh: "建筑生产率（收益）", en: "building productivity (earnings)" },
  country_ownership_fraction: { zh: "本国国内资产持有占比", en: "domestic ownership share", pct: true },
  gdp_ranking: { zh: "全球 GDP 排名", en: "global GDP ranking" },
  market_access: { zh: "市场接入度", en: "market access", pct: true },
  company_prosperity: { zh: "公司繁荣度", en: "company prosperity" },
  tax_capacity: { zh: "征税能力", en: "tax capacity" },
  tax_capacity_usage: { zh: "征税能力消耗", en: "tax capacity usage" },
  country_innovation: { zh: "国家创新力", en: "innovation" },
  max_innovation: { zh: "创新力上限", en: "maximum innovation" },
  power_projection_value: { zh: "力量投射值", en: "power projection" },
  commander_rank: { zh: "指挥官军衔等级", en: "commander rank" },
  gold_reserves: { zh: "黄金储备", en: "gold reserves" },
  raiding_level: { zh: "劫掠强度等级", en: "raiding level" },
  danubian_federation_remaining_cultures_to_integrate: { zh: "多瑙联邦剩余待整合文化数", en: "remaining cultures to integrate" },
  techs_researched: { zh: "已研究科技数", en: "researched technologies" },
  age: { zh: "年龄", en: "age" },
  popularity: { zh: "人气", en: "popularity" },
  scaled_debt: { zh: "按上限比例计算的债务", en: "scaled debt" },
  country_rank: { zh: "国家位阶等级", en: "country rank" },
  prominence: { zh: "声望地位", en: "prominence" },
  average_expected_sol: { zh: "平均预期生活水平", en: "average expected standard of living" },
  ig_approval: { zh: "支持度", en: "approval" },
  gdp_per_capita_ranking: { zh: "人均 GDP 排名", en: "GDP per capita ranking" },
  pollution_amount: { zh: "地区污染度", en: "state pollution" },
};

function pdxCompareDynamicRhsHtml(op, rawValue, ctx, opts = {}) {
  const valStr = String(rawValue ?? "").trim();
  const valLower = valStr.toLowerCase();
  const opHtml = pdxEsc(pdxOpSymbol(op));
  const defText = pdxFormatDefineRef(valStr);
  if (defText) return `${opHtml} <strong>${pdxEsc(defText)}</strong>`;
  const accTier = PDX_ACCEPTANCE_STATUS[valLower];
  if (accTier) {
    return `${opHtml} <strong>${pdxEsc(pdxZ(`${accTier.zh}（${accTier.score}）`, `${accTier.en} (${accTier.score})`))}</strong>`;
  }
  const relAcc = PDX_RELIGIOUS_ACCEPTANCE_MAP[valLower];
  if (relAcc) {
    return `${opHtml} <strong>${pdxEsc(pdxZ(relAcc.zh, relAcc.en))}</strong>`;
  }
  const igApp = PDX_IG_APPROVAL_THRESHOLDS[valLower];
  if (igApp) {
    return `${opHtml} <strong>${pdxEsc(pdxZ(igApp.zh, igApp.en))}</strong>`;
  }
  const dotIdx = valStr.lastIndexOf(".");
  if (dotIdx > 0) {
    const left = valStr.slice(0, dotIdx);
    const right = valStr.slice(dotIdx + 1).toLowerCase();
    const metric = PDX_SCOPED_METRIC_PROPS[right];
    const chain = pdxResolveScopeChainSegments(left, ctx);
    if (metric && chain) {
      return `${opHtml} ${chain.chainHtml}${pdxZ(` 的${metric.zh}`, `'s ${metric.en}`)}`;
    }
  }
  if (opts.pct) {
    return `${opHtml} <strong>${pdxEsc(pdxPercentText(valStr))}</strong>`;
  }
  return pdxCompareText(op, valStr);
}

function pdxTranslateQuantifiedAnyBlock(node, ctx, spec) {
  const zh = pdxIsZh();
  const childCtx = pdxChildCtx(ctx, spec.scope === "listItem" ? ctx.scope : spec.scope);
  const listVarPair = pdxFindChildPair(node.children, "variable") || pdxFindChildPair(node.children, "list");
  const countPair = pdxFindChildPair(node.children, "count");
  const percentPair = pdxFindChildPair(node.children, "percent");
  const filterBlock = pdxFindChildBlock(node.children, "filter");

  const filterItems = filterBlock ? pdxRunStatements(filterBlock.children, childCtx, "and") : [];
  const bodyItems = pdxRunStatements(node.children, childCtx, "and");
  const targetZh = listVarPair ? `列表 ${pdxCode(listVarPair.value)} 中的对象` : spec.zh;
  const targetEn = listVarPair ? `item in list ${pdxCode(listVarPair.value)}` : spec.en;

  const zeroCount = pdxIsZeroCountPair(countPair);
  let quantZh = "存在任意";
  let quantEn = "Any ";
  if (zeroCount) {
    quantZh = "不存在任何";
    quantEn = "No ";
  } else if (countPair) {
    if (countPair.value === "all") {
      quantZh = "全部";
      quantEn = "Every ";
    } else {
      quantZh = `存在${pdxCountPhrase(countPair, Boolean(ctx?.company))}`;
      quantEn = `${pdxCountPhrase(countPair, Boolean(ctx?.company))}`;
    }
  } else if (percentPair) {
    const pct = pdxPercentText(percentPair.value);
    quantZh = `占比 ${pdxEsc(pdxOpSymbol(percentPair.op))} <strong>${pdxEsc(pct)}</strong> 的`;
    quantEn = `Share ${pdxEsc(pdxOpSymbol(percentPair.op))} <strong>${pdxEsc(pct)}</strong> of `;
  }

  const head = zh
    ? `${quantZh}${targetZh}满足：`
    : `${quantEn}${targetEn}(s) satisfies:`;

  const children = filterItems.length
    ? [pdxGroup(zh ? "筛选范围" : "Filter", zh ? "筛选范围：" : "Among those matching:", filterItems), ...bodyItems]
    : bodyItems;

  if (!countPair && !percentPair && !filterItems.length && bodyItems.length === 1 && bodyItems[0].kind === "leaf") {
    return pdxLeaf(
      node,
      zh ? `任意${targetZh}：${bodyItems[0].html}` : `Any ${targetEn}: ${bodyItems[0].html}`,
      zh ? `没有任何${targetZh}满足：${bodyItems[0].html}` : `No ${targetEn} satisfies: ${bodyItems[0].html}`,
    );
  }
  return pdxGroup(zh ? spec.badge[0] : spec.badge[1], head, children, { ...(zeroCount ? { tone: "neg" } : {}), line: node.line, endLine: node.endLine });
}

const PDX_EXT_BOOL_TRIGGERS = {
  enacting_any_law: ["正在颁布任意法律", "Is enacting any law", "未在颁布任何法律", "Is not enacting any law"],
  is_historical: ["为历史角色", "Is a historical character", "不是历史角色", "Is not a historical character"],
  is_employed: ["处于在职状态", "Is employed", "处于未受雇状态", "Is not employed"],
  is_peasant_under_serfdom: ["处于农奴制下的自给农", "Is a peasant under Serfdom", "非农奴制下的自给农", "Is not a peasant under Serfdom"],
  has_deployed_units: ["有已动员部署的部队", "Has deployed units", "没有已动员部署的部队", "Has no deployed units"],
  is_slave_state: ["为蓄奴州", "Is a slave state", "为自由州（非蓄奴州）", "Is not a slave state"],
  was_exiled: ["曾被流放", "Was previously exiled", "未曾被流放", "Was not previously exiled"],
  has_port_state: ["拥有沿海港口地区", "Has a coastal port state", "没有沿海港口地区", "Has no coastal port state"],
  is_monarch: ["在任君主", "Is a monarch", "不是君主", "Is not a monarch"],
  is_in_void: ["角色当前处于虚空池中", "Character is in the void", "角色未处于虚空池中", "Character is not in the void"],
  is_world_market_hub: ["为世界市场枢纽", "Is a world market hub", "不是世界市场枢纽", "Is not a world market hub"],
  commander_is_available: ["指挥官当前可派遣就位", "Commander is available", "指挥官当前不可用", "Commander is not available"],
  has_military_formation: ["已归属军事编队", "Has a military formation", "尚未归属军事编队", "Has no military formation"],
  has_insurrectionary_interest_groups: ["存在起义叛乱中的利益集团", "Has insurrectionary interest groups", "不存在起义叛乱中的利益集团", "Has no insurrectionary interest groups"],
  state_is_eligible_as_mass_migration_target: ["地区符合大规模移民目的地条件", "State is eligible as a mass migration target", "地区不符合大规模移民目的地条件", "State is not eligible as a mass migration target"],
  interest_group_supports_political_movement: ["利益集团支持某项政治运动", "Interest group supports a political movement", "利益集团未支持任何政治运动", "Interest group does not support a political movement"],
  is_diplomatic_play_undecided_participant: ["为外交博弈中尚未表态的参与方", "Is an undecided participant in the diplomatic play", "不是外交博弈中尚未表态的参与方", "Is not an undecided participant in the diplomatic play"],
  culture_national_awakening_occurred: ["该文化已触发民族觉醒", "Culture has experienced a national awakening", "该文化尚未触发民族觉醒", "Culture has not experienced a national awakening"],
  is_mass_migration_target: ["正作为大规模移民目的地", "Is currently a mass migration target", "当前不是大规模移民目的地", "Is not currently a mass migration target"],
  character_supports_political_movement: ["角色支持政治运动", "Character supports a political movement", "角色不支持政治运动", "Character does not support a political movement"],
  is_objective_completed: ["已完成所选开局战役目标", "Selected campaign objective is completed", "尚未完成所选开局战役目标", "Selected campaign objective is not completed"],
  was_coerced_with_naval_threat: ["条约系在海军武力胁迫下签署", "Treaty was coerced with naval threat", "条约非经海军武力胁迫签署", "Treaty was not coerced with naval threat"],
  has_researchable_technology: ["仍有尚未研发的可研究科技", "Has researchable technology remaining", "已无任何可研发的科技（全科技研发完毕）", "Has no researchable technology remaining"],
  has_global_highest_gdp: ["国内生产总值（GDP）位居世界第一", "Has the highest GDP in the world", "国内生产总值（GDP）未居世界第一", "Does not have the highest GDP in the world"],
  has_global_highest_innovation: ["创新力产出位居世界第一", "Has the highest innovation in the world", "创新力产出未居世界第一", "Does not have the highest innovation in the world"],
  french_treaty_ports: ["在法兰西沿海地区拥有条约港", "Owns a treaty port in coastal France", "在法兰西沿海地区没有条约港", "Owns no treaty port in coastal France"],
  german_treaty_ports: ["在德意志沿海地区拥有条约港", "Owns a treaty port in coastal Germany", "在德意志沿海地区没有条约港", "Owns no treaty port in coastal Germany"],
  british_treaty_ports: ["在不列颠群岛拥有条约港", "Owns a treaty port in the British Isles", "在不列颠群岛没有条约港", "Owns no treaty port in the British Isles"],
  italian_treaty_ports: ["在意大利地区拥有条约港", "Owns a treaty port in Italy", "在意大利地区没有条约港", "Owns no treaty port in Italy"],
  iberian_treaty_ports: ["在伊比利亚沿海地区拥有条约港", "Owns a treaty port in coastal Iberia", "在伊比利亚沿海地区没有条约港", "Owns no treaty port in coastal Iberia"],
  owned_central_asia_region_states: ["完全拥有中亚全部 12 个指定地域", "Owns all 12 required Central Asia state regions", "尚未完全拥有中亚全部 12 个指定地域", "Does not own all 12 required Central Asia state regions"],
  owned_great_plains_region_states: ["完全且无争议地拥有大平原全部 8 个地域", "Owns all 8 Great Plains state regions uncontested", "尚未完全拥有大平原全部 8 个地域", "Does not own all 8 Great Plains state regions uncontested"],
  owned_pacific_coast_region_states: ["完全且无争议地拥有太平洋沿岸全部 8 个地域", "Owns all 8 Pacific Coast state regions uncontested", "尚未完全拥有太平洋沿岸全部 8 个地域", "Does not own all 8 Pacific Coast state regions uncontested"],
  owned_gran_colombia_region_states: ["完全拥有大哥伦比亚全部 8 个地域", "Owns all 8 Gran Colombia state regions", "尚未完全拥有大哥伦比亚全部 8 个地域", "Does not own all 8 Gran Colombia state regions"],
  owned_andes_region_states: ["完全拥有安第斯全部指定地域", "Owns all required Andes state regions", "尚未完全拥有安第斯全部指定地域", "Does not own all required Andes state regions"],
  owned_la_plata_region_states: ["完全拥有拉普拉塔全部 13 个地域", "Owns all 13 La Plata state regions", "尚未完全拥有拉普拉塔全部 13 个地域", "Does not own all 13 La Plata state regions"],
  is_largest_state_in_region: ["是所属地域内最大的地区", "Is the largest state in the state region", "不是所属地域内最大的地区", "Is not the largest state in the state region"],
  is_enforced: ["当前条约条款处于强制执行状态", "Treaty article is currently enforced", "当前条约条款未处于强制执行状态", "Treaty article is not enforced"],
  is_state_religion: ["为本国国教", "Is the state religion", "不是本国国教", "Is not the state religion"],
  country_is_islamic: ["国教为伊斯兰教（逊尼/什叶/伊巴德派）", "State religion is Islamic (Sunni, Shiite, or Ibadi)", "国教非伊斯兰教", "State religion is not Islamic"],
  country_is_subject_type_valid_for_caesaropapism: ["国教为东正教且为殖民地/自治领/特许公司/直辖领", "Orthodox subject of Colony, Dominion, Chartered Company, or Crown Land type", "不满足政教合一附属国宗教与宗属类型条件", "Does not meet Orthodox subject type condition for Caesaropapism"],
  party_has_insurrectionary_member: ["政党内包含正处于起义叛乱中的利益集团", "Party includes an insurrectionary interest group", "政党不含起义叛乱利益集团", "Party has no insurrectionary member"],
  country_has_pending_meiji_restoration: ["存在未激活或进行中的「明治维新」日志", "Has inactive or active Meiji Restoration journal entry", "不存在「明治维新」日志", "Does not have pending Meiji Restoration"],
  country_federation_of_the_americas_trigger: ["已合并国家州位于北美洲或中美洲（除巴拿马外）", "Has an incorporated state in North America or Central America (excl. Panama)", "在北美或中美洲（除巴拿马外）无已合并国家州", "Has no incorporated state in North or Central America (excl. Panama)"],
};

const PDX_EXT_NUM_TRIGGERS = {
  produced_bureaucracy: { zh: "官僚机构产出", en: "Produced bureaucracy" },
  enactment_setback_count: { zh: "立法受挫次数", en: "Law enactment setback count" },
  enactment_phase: { zh: "当前立法阶段", en: "Current enactment phase" },
  loyalty: { zh: "忠诚度", en: "Loyalty" },
  month: { zh: "当前游戏月份（1~12）", en: "Current month (1–12)" },
  real_month: { zh: "当前现实月份", en: "Current real-world month" },
  total_size: { zh: "总人口规模", en: "Total population size" },
  free_arable_land: { zh: "剩余空闲耕地", en: "Free arable land" },
  obstinance: { zh: "抗拒度", en: "Obstinance", pct: true },
  wealth: { zh: "人群财富水平", en: "Pop wealth" },
  has_ruling_interest_group_count: { zh: "执政利益集团数量", en: "Ruling interest group count" },
  scaled_debt: { zh: "债务占上限比例", en: "Scaled debt", pct: true },
  income: { zh: "收入", en: "Income" },
  relative_infrastructure: { zh: "相对基础设施余量", en: "Relative infrastructure balance" },
  enemy_occupation: { zh: "敌军占领比例", en: "Enemy occupation", pct: true },
  net_total_income: { zh: "净总收入", en: "Net total income" },
  state_unemployment_rate: { zh: "地区失业率", en: "State unemployment rate", pct: true },
  military_wage_level: { zh: "军饷档位", en: "Military wage level", map: { very_low: ["极低", "Very Low"], low: ["较低", "Low"], medium: ["中等", "Medium"], high: ["较高", "High"], very_high: ["极高", "Very High"] } },
  enactment_chance: { zh: "当前法律颁布成功率", en: "Current law enactment chance", pct: true },
  enactment_chance_without_enactment_modifier: { zh: "不含修正的法律颁布成功率", en: "Base enactment chance (without modifiers)", pct: true },
  vanguardism_coefficient: { zh: "先锋队主义系数", en: "Vanguardism coefficient" },
  political_movement_military_support: { zh: "政治运动军队支持度", en: "Movement military support", pct: true },
  num_world_market_hub_trade_center_levels: { zh: "世界市场枢纽贸易中心等级", en: "World market hub Trade Center levels" },
  market_goods_exports: { zh: "市场商品出口量", en: "Market goods exports" },
  market_goods_imports: { zh: "市场商品进口量", en: "Market goods imports" },
  techs_researched: { zh: "已研究科技数", en: "Researched technologies" },
  law_estimated_enactment_chance: { zh: "法律预计颁布成功率", en: "Estimated law enactment chance", pct: true },
  state_and_revolution_average_confrontation: { zh: "《国家与革命》平均对抗度", en: "State & Revolution average confrontation" },
  total_population: { zh: "总人口", en: "Total population" },
  culture_current_fervor: { zh: "当前文化热情", en: "Current cultural fervor" },
  party_total_clout: { zh: "政党总势力占比", en: "Party total clout", pct: true },
  private_ownership_fraction: { zh: "私人产权占比", en: "Private ownership share", pct: true },
  prosperity: { zh: "公司繁荣度", en: "Company prosperity" },
  total_country_exports: { zh: "全国商品出口总量", en: "Total country exports" },
  market_goods_export_share: { zh: "市场商品出口占比", en: "Market goods export share", pct: true },
  gdp_per_capita_ranking: { zh: "人均国内生产总值全球排名", en: "Global GDP per capita ranking" },
  total_used_principle_levels: { zh: "已启用的国家集团原则总等级", en: "Total active principle levels" },
  appeasement: { zh: "游说团满意度", en: "Political lobby appeasement" },
  lifetime_piracy_income: { zh: "生涯私掠累计收入", en: "Lifetime piracy income" },
  pollution_amount: { zh: "地区污染度", en: "State pollution" },
};

const PDX_EXT_ENTITY_TRIGGERS = {
  has_strategy: { kind: "loc", zh: "AI 战略倾向为", en: "Has AI strategy" },
  has_ruling_interest_group: { kind: "interestGroup", zh: "执政集团包含", en: "Has ruling interest group" },
  owns_treaty_port_in: { kind: "state", zh: "在以下地域拥有条约港：", en: "Owns a treaty port in" },
  home_country: { kind: "country", zh: "所属母国为", en: "Home country is" },
  has_harvest_condition: { kind: "loc", zh: "正经历气候/收成事件", en: "Has harvest condition" },
  pop_employment_building: { kind: "building", zh: "就职于建筑", en: "Employed in building" },
  can_agitate: { kind: "country", zh: "可前往鼓动宣传的国家为", en: "Can agitate in" },
  is_in_customs_union_with: { kind: "country", zh: "与以下国家处于同一关税同盟：", en: "Is in customs union with" },
  shares_heritage_trait_group_with_any_primary_culture: { kind: "country", zh: "与该国任一主流文化同属一个传承组：", en: "Shares heritage trait group with any primary culture of" },
  could_support_political_movement: { kind: "politicalMovement", zh: "有资格支持的政治运动为", en: "Could support political movement" },
  has_overlapping_interests: { kind: "country", zh: "与以下国家存在利益重叠：", en: "Has overlapping interests with" },
  can_construct_building: { kind: "building", zh: "当前可建造建筑", en: "Can construct building" },
  is_direct_subject_of: { kind: "country", zh: "为以下国家的直属附属国：", en: "Is direct subject of" },
  interest_group_type: { kind: "interestGroup", zh: "所属利益集团类型为", en: "Interest group type is" },
  is_diplomatic_play_ally_of: { kind: "country", zh: "在外交博弈中与以下国家同盟：", en: "Is diplomatic play ally of" },
  shares_heritage_trait_group_with_culture: { kind: "culture", zh: "与以下文化同属一个传承组：", en: "Shares heritage trait group with" },
  shares_language_trait_group_with_culture: { kind: "culture", zh: "与以下文化同属一个语言组：", en: "Shares language trait group with" },
  has_pop_culture: { kind: "culture", zh: "人群文化为", en: "Pop culture is" },
  has_pop_religion: { kind: "religion", zh: "人群宗教为", en: "Pop religion is" },
  has_subject_relation_with: { kind: "country", zh: "与以下国家存在宗属关系：", en: "Has subject relation with" },
  has_party_member: { kind: "interestGroup", zh: "政党成员包含利益集团", en: "Party includes" },
  attacker_warleader: { kind: "country", zh: "战争进攻方主战国为", en: "Attacker warleader is" },
  has_core_ideology: { kind: "ideology", zh: "拥有核心意识形态", en: "Has core ideology" },
  is_same_interest_group_type: { kind: "interestGroup", zh: "与以下对象属于同一利益集团类型：", en: "Is same interest group type as" },
  has_culture: { kind: "culture", zh: "包含文化", en: "Has culture" },
  initiator_is: { kind: "country", zh: "外交博弈发起方为", en: "Initiator is" },
  has_global_variable_map: { kind: "code", zh: "存在全局变量映射表", en: "Has global variable map" },
  is_mass_migration_target_for_culture: { kind: "culture", zh: "正作为以下文化的大规模移民目的地：", en: "Is mass migration target for" },
  is_researching_technology: { kind: "technology", zh: "正在研究科技", en: "Is researching technology" },
  ruler: { kind: "character", zh: "在位统治者为", en: "Ruler is" },
  ideology: { kind: "ideology", zh: "意识形态为", en: "Ideology is" },
  interest_group: { kind: "interestGroup", zh: "所属利益集团为", en: "Interest group is" },
  political_movement: { kind: "politicalMovement", zh: "所属政治运动为", en: "Political movement is" },
  country_definition: { kind: "country", zh: "国家建国定义为", en: "Country definition is" },
  has_objective: { kind: "loc", zh: "开局选择战役目标为", en: "Selected campaign objective is" },
  country_has_building_type_monopoly: { kind: "building", zh: "已对建筑实行国家垄断：", en: "Has state monopoly on" },
  is_ship_type: { kind: "military", zh: "舰船型号为", en: "Ship type is" },
  is_doing_piracy_in_region: { kind: "strategicRegion", zh: "正在该海域执行私掠行动：", en: "Conducting piracy in sea region" },
  has_identity: { kind: "powerBloc", zh: "国家集团核心理念为", en: "Power bloc identity is" },
};

function pdxFormatExtEntity(kind, rawVal, ctx) {
  const val = String(rawVal || "").trim();
  if (/^(prev|this|root|owner|top_overlord)$/i.test(val) || val.includes(".") || /^(scope|var|global_var):/i.test(val)) {
    const ch = pdxResolveScopeChainSegments(val, ctx);
    if (ch) return ch.chainHtml;
    return pdxDynamicEntityRefHtml(val, ctx) || pdxCode(val);
  }
  if (kind === "country") return pdxCountryRefHtml(val, ctx);
  if (kind === "loc") {
    const lbl = pdxLoc(val) || pdxPrettyKey(val);
    return `<strong>${pdxEsc(lbl)}</strong>`;
  }
  if (kind === "code") return pdxCode(val);
  return pdxPill(kind, val, ctx);
}

function pdxRegisterExtendedTriggerRules() {
  const extPairRules = {};
  for (const [k, [yZh, yEn, nZh, nEn]] of Object.entries(PDX_EXT_BOOL_TRIGGERS)) {
    extPairRules[k] = (node) => pdxBool(node, pdxZ(yZh, yEn), pdxZ(nZh, nEn));
  }
  for (const [k, spec] of Object.entries(PDX_EXT_NUM_TRIGGERS)) {
    extPairRules[k] = (node, ctx) => {
      if (spec.map) {
        const mapped = spec.map[String(node.value || "").toLowerCase()];
        if (mapped) {
          return pdxCmpPair(node, pdxZ(`${spec.zh} ${pdxEsc(pdxOpSymbol(node.op))} <strong>${pdxEsc(pdxZ(mapped[0], mapped[1]))}</strong>`, `${spec.en} ${pdxEsc(pdxOpSymbol(node.op))} <strong>${pdxEsc(pdxZ(mapped[0], mapped[1]))}</strong>`));
        }
      }
      const rhs = pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: Boolean(spec.pct) });
      return pdxCmpPair(node, pdxZ(`${spec.zh} ${rhs}`, `${spec.en} ${rhs}`));
    };
  }
  for (const [k, spec] of Object.entries(PDX_EXT_ENTITY_TRIGGERS)) {
    extPairRules[k] = (node, ctx) => {
      const targetHtml = pdxFormatExtEntity(spec.kind, node.value, ctx);
      return pdxPair2(node, pdxZ(`${spec.zh} ${targetHtml}`, `${spec.en} ${targetHtml}`), pdxZ(`非「${spec.zh} ${targetHtml}」`, `Not: ${spec.en} ${targetHtml}`));
    };
  }
  pdxRegisterPairRules("trigger", extPairRules);
  pdxRegisterPairRules("trigger", {
    // ── Military & Warfare ──
    is_at_war(node) {
      return pdxBool(node, pdxZ("处于战争状态", "Is at war"), pdxZ("未处于战争状态", "Is at peace"));
    },
    is_army(node) {
      return pdxBool(node, pdxZ("编队为陆军", "Formation is an army"), pdxZ("编队不是陆军", "Formation is not an army"));
    },
    is_navy(node) {
      return pdxBool(node, pdxZ("编队为海军", "Formation is a navy"), pdxZ("编队不是海军", "Formation is not a navy"));
    },
    is_on_front(node) {
      return pdxBool(node, pdxZ("当前部署在前线", "Is deployed on a front"), pdxZ("当前未部署在前线", "Is not on a front"));
    },
    has_potential_supply(node) {
      return pdxBool(
        node,
        pdxZ("拥有本地补给或可通过贸易进口", "Has local supply or can be imported"),
        pdxZ("没有本地补给且无法通过贸易进口", "Has no local supply and cannot be imported"),
      );
    },
    has_mobilization_option(node, ctx) {
      const p = pdxPill("military", node.value, ctx);
      return pdxPair2(node, pdxZ(`已启用动员选项 ${p}`, `Has mobilization option ${p}`), pdxZ(`未启用动员选项 ${p}`, `Does not have mobilization option ${p}`));
    },
    is_diplomatic_play_committed_participant(node) {
      return pdxBool(node, pdxZ("正在参与外交博弈", "Is a committed participant in a diplomatic play"), pdxZ("未参与外交博弈", "Is not committed to a diplomatic play"));
    },
    is_diplomatic_play_initiator(node) {
      return pdxBool(node, pdxZ("是外交博弈发起国", "Is a diplomatic play initiator"), pdxZ("不是外交博弈发起国", "Is not a diplomatic play initiator"));
    },
    is_diplomatic_play_target(node) {
      return pdxBool(node, pdxZ("是外交博弈目标国", "Is a diplomatic play target"), pdxZ("不是外交博弈目标国", "Is not a diplomatic play target"));
    },
    in_default(node) {
      return pdxBool(node, pdxZ("处于破产违约状态", "Is in default"), pdxZ("未处于破产违约状态", "Is not in default"));
    },

    // ── Law, Politics & Movements ──
    is_enacting_law(node, ctx) {
      const p = pdxPill("law", node.value, ctx);
      return pdxPair2(node, pdxZ(`正在颁布法律 ${p}`, `Is enacting ${p}`), pdxZ(`未在颁布法律 ${p}`, `Is not enacting ${p}`));
    },
    in_election_campaign(node) {
      return pdxBool(node, pdxZ("正处于竞选期", "Is in an election campaign"), pdxZ("不在竞选期", "Is not in an election campaign"));
    },
    is_political_movement_type(node, ctx) {
      const p = pdxPill("politicalMovement", node.value, ctx);
      return pdxPair2(node, pdxZ(`政治运动类型为 ${p}`, `Political movement type is ${p}`), pdxZ(`政治运动类型不是 ${p}`, `Political movement type is not ${p}`));
    },
    political_movement_radicalism(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`政治运动激进度 ${pdxCompareText(node.op, pct)}`, `Political movement radicalism ${pdxCompareText(node.op, pct)}`));
    },
    political_movement_support(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`政治运动支持度 ${pdxCompareText(node.op, pct)}`, `Political movement support ${pdxCompareText(node.op, pct)}`));
    },
    is_insurrectionary(node) {
      return pdxBool(node, pdxZ("正在酝酿暴动", "Is insurrectionary"), pdxZ("未处于暴动状态", "Is not insurrectionary"));
    },
    agitator_supports_enaction(node) {
      return pdxBool(node, pdxZ("该鼓动者支持当前正在颁布的法律", "Agitator supports the currently enacting law"), pdxZ("该鼓动者不支持当前颁布的法律", "Agitator does not support the enacting law"));
    },
    ig_approval(node) {
      return pdxCmpPair(node, pdxZ(`利益集团支持度 ${pdxCompareText(node.op, node.value)}`, `Interest group approval ${pdxCompareText(node.op, node.value)}`));
    },
    electoral_confidence(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`选举信任度 ${pdxCompareText(node.op, pct)}`, `Electoral Confidence ${pdxCompareText(node.op, pct)}`));
    },
    "ROOT.electoral_confidence"(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`本国选举信任度 ${pdxCompareText(node.op, pct)}`, `Country Electoral Confidence ${pdxCompareText(node.op, pct)}`));
    },
    ai_avoids_radicals(node) {
      return pdxBool(node, pdxZ("AI 倾向避免激进派增长", "AI seeks to avoid radicals"), pdxZ("AI 不刻意规避激进派", "AI does not prioritize avoiding radicals"));
    },
    ai_wants_radicals(node) {
      return pdxBool(node, pdxZ("AI 倾向推动激进变革", "AI favors radicalism"), pdxZ("AI 不倾向激进变革", "AI does not favor radicalism"));
    },
    is_political_lobby_type(node, ctx) {
      const p = pdxPill("politicalLobby", node.value, ctx);
      return pdxPair2(node, pdxZ(`政治游说团类型为 ${p}`, `Political lobby type is ${p}`), pdxZ(`政治游说团类型不是 ${p}`, `Political lobby type is not ${p}`));
    },
    is_member_of_any_lobby(node) {
      return pdxBool(node, pdxZ("已加入任意政治游说团", "Is a member of any political lobby"), pdxZ("未加入任何政治游说团", "Is not a member of any political lobby"));
    },
    is_civil_war_type(node) {
      const val = String(node.value || "").toLowerCase();
      const label = val === "revolution"
        ? pdxZ("革命", "Revolution")
        : val === "secession"
          ? pdxZ("分离运动", "Secession")
          : (pdxLoc(node.value) || node.value);
      return pdxPair2(node, pdxZ(`内战类型为 <strong>${pdxEsc(label)}</strong>`, `Civil war type is <strong>${pdxEsc(label)}</strong>`), pdxZ(`内战类型不是 <strong>${pdxEsc(label)}</strong>`, `Civil war type is not <strong>${pdxEsc(label)}</strong>`));
    },
    empty_agitator_slots(node) {
      return pdxCmpPair(node, pdxZ(`空闲鼓动者槽位 ${pdxCompareText(node.op, node.value)}`, `Empty agitator slots ${pdxCompareText(node.op, node.value)}`));
    },
    weekly_profit(node) {
      return pdxCmpPair(node, pdxZ(`每周利润 ${pdxCompareText(node.op, node.value)}`, `Weekly profit ${pdxCompareText(node.op, node.value)}`));
    },
    is_homeland_of_country_cultures(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`是 ${ref} 主流文化的本土地区`, `Is a homeland of ${ref}'s primary cultures`), pdxZ(`不是 ${ref} 主流文化的本土地区`, `Is not a homeland of ${ref}'s primary cultures`));
    },
    is_treaty_port(node) {
      return pdxBool(node, pdxZ("该地区为条约港", "State is a Treaty Port"), pdxZ("该地区不是条约港", "State is not a Treaty Port"));
    },
    is_valid_lobby_target(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`可作为针对 ${ref} 的有效政治游说团目标`, `Is a valid political lobby target for ${ref}`), pdxZ(`不可作为针对 ${ref} 的政治游说团目标`, `Is not a valid political lobby target for ${ref}`));
    },
    civil_war_progress_high(node) {
      return pdxBool(node, pdxZ("内战进度较高（≥ 75%）", "Civil war progress is high (≥ 75%)"), pdxZ("内战进度未达高危水平", "Civil war progress is below high threshold"));
    },
    civil_war_progress_medium(node) {
      return pdxBool(node, pdxZ("内战进度处于中等以上（≥ 50%）", "Civil war progress is at least medium (≥ 50%)"), pdxZ("内战进度低于中等水平", "Civil war progress is below medium threshold"));
    },
    civil_war_is_socialist_revolution(node) {
      return pdxBool(node, pdxZ("内战性质为社会主义革命", "Civil war is a socialist revolution"), pdxZ("内战性质不是社会主义革命", "Civil war is not a socialist revolution"));
    },

    // ── Diplomacy, Subjects & Country Capacities ──
    is_subject_of(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`是 ${ref} 的附属国`, `Is a subject of ${ref}`), pdxZ(`不是 ${ref} 的附属国`, `Is not a subject of ${ref}`));
    },
    is_subject_type(node, ctx) {
      const p = pdxPill("subjectType", node.value, ctx);
      return pdxPair2(node, pdxZ(`附属类型为 ${p}`, `Subject type is ${p}`), pdxZ(`附属类型不是 ${p}`, `Subject type is not ${p}`));
    },
    owns_entire_state_region_uncontested(node, ctx) {
      const p = pdxPill("state", node.value, ctx);
      return pdxPair2(node, pdxZ(`无争议地完全拥有 ${p} 整个地域`, `Uncontestedly owns the entire ${p} state region`), pdxZ(`并未无争议完全拥有 ${p}`, `Does not uncontestedly own all of ${p}`));
    },
    country_or_subject_owns_entire_state_region_uncontested(node, ctx) {
      const p = pdxPill("state", node.value, ctx);
      return pdxPair2(node, pdxZ(`本国或其附属国无争议完全拥有 ${p} 整个地域`, `Country or subject uncontestedly owns all of ${p}`), pdxZ(`本国及其附属国未无争议完全拥有 ${p}`, `Neither country nor subject uncontestedly owns all of ${p}`));
    },
    is_country_alive(node) {
      return pdxBool(node, pdxZ("国家仍在地图上存续", "Country exists on the map"), pdxZ("国家已灭亡", "Country no longer exists"));
    },
    country_is_colonial_or_company(node) {
      return pdxBool(node, pdxZ("为殖民地或特许公司政权", "Is a colonial or company country"), pdxZ("不是殖民地或特许公司政权", "Is neither a colonial nor a company country"));
    },
    liberty_desire(node) {
      return pdxCmpPair(node, pdxZ(`独立倾向 ${pdxCompareText(node.op, node.value)}`, `Liberty Desire ${pdxCompareText(node.op, node.value)}`));
    },
    infamy(node) {
      return pdxCmpPair(node, pdxZ(`恶名 ${pdxCompareText(node.op, pdxLoc(node.value) || node.value)}`, `Infamy ${pdxCompareText(node.op, pdxLoc(node.value) || node.value)}`));
    },
    prestige(node) {
      return pdxCmpPair(node, pdxZ(`威望 ${pdxCompareText(node.op, node.value)}`, `Prestige ${pdxCompareText(node.op, node.value)}`));
    },
    bureaucracy(node) {
      return pdxCmpPair(node, pdxZ(`行政力结余 ${pdxCompareText(node.op, node.value)}`, `Bureaucracy balance ${pdxCompareText(node.op, node.value)}`));
    },
    authority(node) {
      return pdxCmpPair(node, pdxZ(`权威力结余 ${pdxCompareText(node.op, node.value)}`, `Authority balance ${pdxCompareText(node.op, node.value)}`));
    },
    influence(node) {
      return pdxCmpPair(node, pdxZ(`影响力结余 ${pdxCompareText(node.op, node.value)}`, `Influence balance ${pdxCompareText(node.op, node.value)}`));
    },
    has_claim(node, ctx) {
      const target = /^s:/i.test(node.value) ? pdxPill("state", node.value, ctx) : pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`拥有对 ${target} 的宣称`, `Has a claim on ${target}`), pdxZ(`没有对 ${target} 的宣称`, `Has no claim on ${target}`));
    },
    binds(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`条约约束对象包含 ${ref}`, `Treaty binds ${ref}`), pdxZ(`条约未约束 ${ref}`, `Treaty does not bind ${ref}`));
    },
    has_type(node, ctx) {
      const p = pdxPill("article", node.value, ctx);
      return pdxPair2(node, pdxZ(`条款类型为 ${p}`, `Article type is ${p}`), pdxZ(`条款类型不是 ${p}`, `Article type is not ${p}`));
    },
    target_country(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`目标国为 ${ref}`, `Target country is ${ref}`), pdxZ(`目标国不是 ${ref}`, `Target country is not ${ref}`));
    },
    source_country(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`来源国为 ${ref}`, `Source country is ${ref}`), pdxZ(`来源国不是 ${ref}`, `Source country is not ${ref}`));
    },
    first_country(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`缔约方一为 ${ref}`, `First party is ${ref}`), pdxZ(`缔约方一不是 ${ref}`, `First party is not ${ref}`));
    },
    second_country(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`缔约方二为 ${ref}`, `Second party is ${ref}`), pdxZ(`缔约方二不是 ${ref}`, `Second party is not ${ref}`));
    },
    has_diplomatic_relevance(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`对 ${ref} 具有外交关联性`, `Has diplomatic relevance to ${ref}`), pdxZ(`对 ${ref} 无外交关联性`, `Has no diplomatic relevance to ${ref}`));
    },
    has_claim_by(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`${ref} 拥有对该地区的宣称`, `${ref} has a claim on this state`), pdxZ(`${ref} 没有对该地区的宣称`, `${ref} has no claim on this state`));
    },
    owes_obligation_to(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`对 ${ref} 负有义务`, `Owes an obligation to ${ref}`), pdxZ(`对 ${ref} 不负有义务`, `Does not owe an obligation to ${ref}`));
    },
    is_adjacent_to_country(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`与 ${ref} 接壤`, `Is adjacent to ${ref}`), pdxZ(`不与 ${ref} 接壤`, `Is not adjacent to ${ref}`));
    },
    is_adjacent_to_state(node, ctx) {
      const target = /^s:/i.test(node.value) ? pdxPill("state", node.value, ctx) : pdxCode(node.value);
      return pdxPair2(node, pdxZ(`与地区 ${target} 接壤`, `Is adjacent to ${target}`), pdxZ(`不与地区 ${target} 接壤`, `Is not adjacent to ${target}`));
    },
    can_research(node, ctx) {
      const p = pdxPill("technology", node.value, ctx);
      return pdxPair2(node, pdxZ(`当前可研究科技 ${p}`, `Can currently research ${p}`), pdxZ(`当前不可研究科技 ${p}`, `Cannot currently research ${p}`));
    },
    leading_producer_of(node, ctx) {
      const g = pdxPill("good", node.value, ctx);
      return pdxPair2(node, pdxZ(`是 ${g} 的全球头号生产国`, `Is the leading global producer of ${g}`), pdxZ(`不是 ${g} 的全球头号生产国`, `Is not the leading global producer of ${g}`));
    },
    is_player(node) {
      return pdxBool(node, pdxZ("由玩家操控", "Is player-controlled"), pdxZ("由 AI 操控", "Is AI-controlled"));
    },
    has_game_rule(node) {
      const label = pdxLoc(node.value) || node.value;
      return pdxPair2(node, pdxZ(`启用游戏规则 <strong>${pdxEsc(label)}</strong>`, `Game rule <strong>${pdxEsc(label)}</strong> is active`), pdxZ(`未启用游戏规则 <strong>${pdxEsc(label)}</strong>`, `Game rule <strong>${pdxEsc(label)}</strong> is not active`));
    },

    // ── Characters ──
    is_ruler_of_own_country(node) {
      return pdxBool(node, pdxZ("是本国现任统治者", "Is ruler of their own country"), pdxZ("不是本国现任统治者", "Is not ruler of their own country"));
    },
    is_heir_of_own_country(node) {
      return pdxBool(node, pdxZ("是本国继承人", "Is heir of their own country"), pdxZ("不是本国继承人", "Is not heir of their own country"));
    },
    is_ruler(node) {
      return pdxBool(node, pdxZ("身份为统治者", "Is a ruler"), pdxZ("身份不是统治者", "Is not a ruler"));
    },
    is_heir(node) {
      return pdxBool(node, pdxZ("身份为继承人", "Is an heir"), pdxZ("身份不是继承人", "Is not an heir"));
    },
    is_ig_leader(node) {
      return pdxBool(node, pdxZ("是利益集团领袖", "Is an interest group leader"), pdxZ("不是利益集团领袖", "Is not an interest group leader"));
    },
    is_commander(node) {
      return pdxBool(node, pdxZ("担任军事指挥官", "Is a military commander"), pdxZ("未担任军事指挥官", "Is not a commander"));
    },
    is_female(node) {
      return pdxBool(node, pdxZ("角色为女性", "Character is female"), pdxZ("角色为男性", "Character is male"));
    },
    is_noble(node) {
      return pdxBool(node, pdxZ("具有贵族出身", "Is of noble birth"), pdxZ("非贵族出身", "Is not of noble birth"));
    },
    is_immortal(node) {
      return pdxBool(node, pdxZ("角色处于不朽状态", "Character is immortal"), pdxZ("角色非不朽状态", "Character is mortal"));
    },
    is_busy(node) {
      return pdxBool(node, pdxZ("角色当前正忙于其他事务", "Character is busy"), pdxZ("角色当前空闲", "Character is available"));
    },
    is_character_alive(node) {
      return pdxBool(node, pdxZ("角色在世", "Character is alive"), pdxZ("角色已故", "Character is deceased"));
    },
    character_is_valid_for_events(node) {
      return pdxBool(node, pdxZ("角色满足事件登场有效性检查", "Character is valid for events"), pdxZ("角色不可用于事件", "Character is not valid for events"));
    },
    is_template_used(node, ctx) {
      const p = pdxPill("character", node.value, ctx);
      return pdxPair2(node, pdxZ(`历史角色模板 ${p} 已生成过`, `Historical template ${p} has already spawned`), pdxZ(`历史角色模板 ${p} 尚未生成`, `Historical template ${p} has not spawned yet`));
    },
    is_in_regional_exile_pool(node) {
      return pdxBool(node, pdxZ("位于本区域流放池中", "Is in the regional exile pool"), pdxZ("不在本区域流放池中", "Is not in the regional exile pool"));
    },
    popularity(node) {
      return pdxCmpPair(node, pdxZ(`角色人气 ${pdxCompareText(node.op, pdxLoc(node.value) || node.value)}`, `Popularity ${pdxCompareText(node.op, pdxLoc(node.value) || node.value)}`));
    },
    prominence(node) {
      const raw = String(node.value || "");
      const disp = raw.includes("PROMINENCE_IMPORTANT_THRESHOLD")
        ? pdxZ("重要人物阈值", "important threshold")
        : (pdxLoc(raw) || raw);
      return pdxCmpPair(node, pdxZ(`角色地位 ${pdxCompareText(node.op, disp)}`, `Character prominence ${pdxCompareText(node.op, disp)}`));
    },
    has_role(node, ctx) {
      const roleKey = node.value.replace(/^character_role_/, "");
      const roleLabel = ctx?.richTooltipLinks
        ? pdxRoleLabel(node.value)
        : ((typeof characterRoleLabel === "function" ? characterRoleLabel(roleKey) : "") || pdxLoc(node.value) || pdxPrettyKey(roleKey));
      return pdxPair2(node, pdxZ(`角色身份为 <strong>${pdxEsc(roleLabel)}</strong>`, `Character role is <strong>${pdxEsc(roleLabel)}</strong>`), pdxZ(`角色身份不是 <strong>${pdxEsc(roleLabel)}</strong>`, `Character role is not <strong>${pdxEsc(roleLabel)}</strong>`));
    },
    pop_acceptance(node) {
      const statusText = pdxAcceptanceTierText(node.value);
      return pdxCmpPair(node, pdxZ(`人群接纳度 ${pdxEsc(pdxOpSymbol(node.op))} <strong>${pdxEsc(statusText)}</strong>`, `Pop acceptance ${pdxEsc(pdxOpSymbol(node.op))} <strong>${pdxEsc(statusText)}</strong>`));
    },
    religion(node, ctx) {
      const p = pdxPill("religion", node.value, ctx);
      return pdxPair2(node, pdxZ(`宗教为 ${p}`, `Religion is ${p}`), pdxZ(`宗教不是 ${p}`, `Religion is not ${p}`));
    },
    has_discrimination_trait_group(node, ctx) {
      const p = pdxPill("cultureTrait", node.value, ctx);
      return pdxPair2(node, pdxZ(`具有文化特质组 ${p}`, `Has cultural trait group ${p}`), pdxZ(`不具有文化特质组 ${p}`, `Lacks cultural trait group ${p}`));
    },
    has_addiction(node, ctx) {
      const p = pdxPill("good", node.value, ctx);
      return pdxPair2(node, pdxZ(`对 ${p} 成瘾`, `Has ${p} addiction`), pdxZ(`未对 ${p} 成瘾`, `Has no ${p} addiction`));
    },
    has_cultural_obsession(node, ctx) {
      const p = pdxPill("good", node.value, ctx);
      return pdxPair2(node, pdxZ(`文化痴迷 ${p}`, `Has cultural obsession with ${p}`), pdxZ(`无 ${p} 文化痴迷`, `Has no cultural obsession with ${p}`));
    },

    // ── States, Economy, Markets & Pops ──
    is_capital(node) {
      return pdxBool(node, pdxZ("为首都地区", "Is the capital state"), pdxZ("不是首都地区", "Is not the capital state"));
    },
    is_split_state(node) {
      return pdxBool(node, pdxZ("为分裂地区", "Is a split state"), pdxZ("不是分裂地区", "Is not a split state"));
    },
    is_under_colonization(node) {
      return pdxBool(node, pdxZ("正处于殖民中", "Is under colonization"), pdxZ("未处于殖民中", "Is not under colonization"));
    },
    has_colonial_growth(node) {
      return pdxBool(node, pdxZ("具有殖民增长能力", "Has colonial growth"), pdxZ("无殖民增长能力", "Has no colonial growth"));
    },
    is_not_in_geographic_region(node, ctx) {
      const p = pdxPill("geographicRegion", node.value, ctx);
      return pdxPair2(node, pdxZ(`不位于地理区域 ${p}`, `Not in geographic region ${p}`), pdxZ(`位于地理区域 ${p}`, `In geographic region ${p}`));
    },
    has_port(node) {
      return pdxBool(node, pdxZ("拥有港口连接", "Has a port"), pdxZ("没有港口", "Has no port"));
    },
    turmoil(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`动乱 ${pdxCompareText(node.op, pct)}`, `Turmoil ${pdxCompareText(node.op, pct)}`));
    },
    devastation(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`荒废度 ${pdxCompareText(node.op, pct)}`, `Devastation ${pdxCompareText(node.op, pct)}`));
    },
    literacy_rate(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`识字率 ${pdxCompareText(node.op, pct)}`, `Literacy ${pdxCompareText(node.op, pct)}`));
    },
    average_sol(node) {
      return pdxCmpPair(node, pdxZ(`平均生活水平 ${pdxCompareText(node.op, node.value)}`, `Average Standard of Living ${pdxCompareText(node.op, node.value)}`));
    },
    sol(node) {
      return pdxCmpPair(node, pdxZ(`生活水平 ${pdxCompareText(node.op, node.value)}`, `Standard of Living ${pdxCompareText(node.op, node.value)}`));
    },
    occupancy(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`雇佣率 ${pdxCompareText(node.op, pct)}`, `Occupancy ${pdxCompareText(node.op, pct)}`));
    },
    cash_reserves_ratio(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`资金储备比例 ${pdxCompareText(node.op, pct)}`, `Cash reserves ratio ${pdxCompareText(node.op, pct)}`));
    },
    percent(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`占比 ${pdxCompareText(node.op, pct)}`, `Percentage ${pdxCompareText(node.op, pct)}`));
    },
    has_active_production_method(node, ctx) {
      const p = pdxPill("productionMethod", node.value, ctx);
      return pdxPair2(node, pdxZ(`已启用生产方式 ${p}`, `Uses production method ${p}`), pdxZ(`未启用生产方式 ${p}`, `Does not use production method ${p}`));
    },
    is_building_group(node, ctx) {
      const p = pdxPill("buildingGroup", node.value, ctx);
      return pdxPair2(node, pdxZ(`属于建筑组 ${p}`, `Belongs to building group ${p}`), pdxZ(`不属于建筑组 ${p}`, `Does not belong to building group ${p}`));
    },
    is_pop_type(node, ctx) {
      const p = pdxPill("popType", node.value, ctx);
      return pdxPair2(node, pdxZ(`人群职业为 ${p}`, `Pop profession is ${p}`), pdxZ(`人群职业不是 ${p}`, `Pop profession is not ${p}`));
    },
    pop_has_primary_culture(node) {
      return pdxBool(node, pdxZ("人群属于本国主流文化", "Pop belongs to a primary culture"), pdxZ("人群不属于本国主流文化", "Pop does not belong to a primary culture"));
    },
    is_primary_culture_of(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`是 ${ref} 的主流文化`, `Is a primary culture of ${ref}`), pdxZ(`不是 ${ref} 的主流文化`, `Is not a primary culture of ${ref}`));
    },
    company_is_prosperous(node) {
      return pdxBool(node, pdxZ("公司处于繁荣状态", "Company is prosperous"), pdxZ("公司未处于繁荣状态", "Company is not prosperous"));
    },
    can_potentially_produce_prestige_goods(node) {
      return pdxBool(node, pdxZ("具备产出名贵商品的潜力", "Can potentially produce Prestige Goods"), pdxZ("不具备名贵商品产出条件", "Cannot produce Prestige Goods"));
    },
    is_producing_prestige_goods(node) {
      return pdxBool(node, pdxZ("正在产出名贵商品", "Is producing Prestige Goods"), pdxZ("未产出名贵商品", "Is not producing Prestige Goods"));
    },
    market_goods_pricier(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`市场价格高于基准价 ${pdxCompareText(node.op, pct)}`, `Market price above base ${pdxCompareText(node.op, pct)}`));
    },
    market_goods_cheaper(node) {
      const pct = pdxPercentText(node.value);
      return pdxCmpPair(node, pdxZ(`市场价格低于基准价 ${pdxCompareText(node.op, pct)}`, `Market price below base ${pdxCompareText(node.op, pct)}`));
    },
    market_goods_production(node) {
      return pdxCmpPair(node, pdxZ(`市场产出量 ${pdxCompareText(node.op, node.value)}`, `Market production ${pdxCompareText(node.op, node.value)}`));
    },
    market_goods_consumption(node) {
      return pdxCmpPair(node, pdxZ(`市场消费量 ${pdxCompareText(node.op, node.value)}`, `Market consumption ${pdxCompareText(node.op, node.value)}`));
    },
    market_goods_has_goods_shortage(node) {
      return pdxBool(node, pdxZ("存在商品短缺", "Has a goods shortage"), pdxZ("无商品短缺", "Has no goods shortage"));
    },

    // ── Journal Entries & High-Frequency Cross-Board Metrics ──
    is_goal_complete(node) {
      return pdxBool(node, pdxZ("日志目标已达成", "Journal goal is complete"), pdxZ("日志目标尚未达成", "Journal goal is not complete"));
    },
    is_involved_in_journal_entry(node, ctx) {
      const p = pdxPill("journal", node.value, ctx);
      return pdxPair2(node, pdxZ(`参与日志条目 ${p}`, `Is involved in journal entry ${p}`), pdxZ(`未参与日志条目 ${p}`, `Is not involved in journal entry ${p}`));
    },
    journal_entry(node, ctx) {
      const p = pdxPill("journal", node.value, ctx);
      return pdxPair2(node, pdxZ(`关联日志条目为 ${p}`, `Journal entry is ${p}`), pdxZ(`关联日志条目不是 ${p}`, `Journal entry is not ${p}`));
    },
    global_country_ranking(node, ctx) {
      return pdxCmpPair(node, pdxZ(`全球国家总排名 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Global country ranking ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    is_ai(node) {
      return pdxBool(node, pdxZ("由 AI 控制", "Controlled by AI"), pdxZ("由玩家控制（非 AI）", "Player-controlled (not AI)"));
    },
    country_tier(node) {
      const tierKey = pdxStripPrefix(node.value).toLowerCase();
      const tierObj = PDX_COUNTRY_TIER_LABELS[tierKey];
      const label = tierObj ? pdxZ(tierObj.zh, tierObj.en) : (pdxLoc(`country_tier_${tierKey}`) || pdxLoc(tierKey) || node.value);
      if (node.op === "=" || node.op === "==" || node.op === "!=") {
        return pdxPair2(node, pdxZ(`国家位阶为 <strong>${pdxEsc(label)}</strong>`, `Country tier is <strong>${pdxEsc(label)}</strong>`), pdxZ(`国家位阶不是 <strong>${pdxEsc(label)}</strong>`, `Country tier is not <strong>${pdxEsc(label)}</strong>`));
      }
      return pdxCmpPair(node, pdxZ(`国家位阶 ${pdxEsc(pdxOpSymbol(node.op))} <strong>${pdxEsc(label)}</strong>`, `Country tier ${pdxEsc(pdxOpSymbol(node.op))} <strong>${pdxEsc(label)}</strong>`));
    },
    has_government_type(node) {
      const gLabel = pdxLoc(node.value) || pdxPrettyKey(node.value);
      return pdxPair2(node, pdxZ(`政体类型为 <strong>${pdxEsc(gLabel)}</strong>`, `Government type is <strong>${pdxEsc(gLabel)}</strong>`), pdxZ(`政体类型不是 <strong>${pdxEsc(gLabel)}</strong>`, `Government type is not <strong>${pdxEsc(gLabel)}</strong>`));
    },
    investment_pool_gross_income(node, ctx) {
      return pdxCmpPair(node, pdxZ(`投资池总收入 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Investment pool gross income ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    pop_employment_building_group(node, ctx) {
      const bg = pdxPill("buildingGroup", node.value, ctx);
      return pdxPair2(node, pdxZ(`人群受雇于建筑组 ${bg}`, `Pop employed in building group ${bg}`), pdxZ(`人群未受雇于建筑组 ${bg}`, `Pop not employed in building group ${bg}`));
    },
    has_famine(node) {
      return pdxBool(node, pdxZ("正发生饥荒", "Experiencing famine"), pdxZ("未发生饥荒", "Not experiencing famine"));
    },
    has_game_started(node) {
      return pdxBool(node, pdxZ("游戏已正式开始", "Game has started"), pdxZ("游戏尚未开始（开局准备阶段）", "Game has not started yet"));
    },
    army_size(node, ctx) {
      return pdxCmpPair(node, pdxZ(`陆军规模 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Army size ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    navy_size(node, ctx) {
      return pdxCmpPair(node, pdxZ(`海军规模 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Navy size ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    army_power_projection(node, ctx) {
      return pdxCmpPair(node, pdxZ(`陆军力量投射 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Army power projection ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    naval_power_projection(node, ctx) {
      return pdxCmpPair(node, pdxZ(`海军力量投射 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Naval power projection ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    is_secessionist(node) {
      return pdxBool(node, pdxZ("为分离主义起义政权", "Is a secessionist country"), pdxZ("不是分离主义政权", "Is not a secessionist country"));
    },
    can_form_nation(node, ctx) {
      const cPill = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`可成立国家 ${cPill}`, `Can form nation ${cPill}`), pdxZ(`不可成立国家 ${cPill}`, `Cannot form nation ${cPill}`));
    },
    has_potential_resource(node, ctx) {
      const bPill = pdxPill("building", node.value, ctx);
      return pdxPair2(node, pdxZ(`具备开发 ${bPill} 的潜在自然资源`, `Has potential resource for ${bPill}`), pdxZ(`不具备开发 ${bPill} 的潜在自然资源`, `Lacks potential resource for ${bPill}`));
    },
    standard_of_living(node, ctx) {
      return pdxCmpPair(node, pdxZ(`生活水平 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Standard of living ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    government_legitimacy(node, ctx) {
      return pdxCmpPair(node, pdxZ(`政府合法性 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Government legitimacy ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    is_strongest_ig_in_government(node) {
      return pdxBool(node, pdxZ("是执政政府中势力最强的利益集团", "Is the strongest interest group in government"), pdxZ("不是执政政府中势力最强的利益集团", "Is not the strongest interest group in government"));
    },
    is_tradeable(node) {
      return pdxBool(node, pdxZ("该商品可进行市场贸易", "Good is tradeable"), pdxZ("该商品不可进行市场贸易", "Good is not tradeable"));
    },
    market_goods_sell_orders(node, ctx) {
      return pdxCmpPair(node, pdxZ(`市场卖单量 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Market sell orders ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    market_goods_buy_orders(node, ctx) {
      return pdxCmpPair(node, pdxZ(`市场买单量 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Market buy orders ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    import_tariff_level(node) {
      const lv = pdxLoc(node.value) || pdxPrettyKey(node.value);
      return pdxPair2(node, pdxZ(`进口关税档位为 <strong>${pdxEsc(lv)}</strong>`, `Import tariff level is <strong>${pdxEsc(lv)}</strong>`), pdxZ(`进口关税档位不是 <strong>${pdxEsc(lv)}</strong>`, `Import tariff level is not <strong>${pdxEsc(lv)}</strong>`));
    },
    export_tariff_level(node) {
      const lv = pdxLoc(node.value) || pdxPrettyKey(node.value);
      return pdxPair2(node, pdxZ(`出口关税档位为 <strong>${pdxEsc(lv)}</strong>`, `Export tariff level is <strong>${pdxEsc(lv)}</strong>`), pdxZ(`出口关税档位不是 <strong>${pdxEsc(lv)}</strong>`, `Export tariff level is not <strong>${pdxEsc(lv)}</strong>`));
    },
    approaching_bureaucracy_shortage(node) {
      return pdxBool(node, pdxZ("临近行政力短缺", "Approaching bureaucracy shortage"), pdxZ("未临近行政力短缺", "Not approaching bureaucracy shortage"));
    },
    is_at_war_with_overlord(node) {
      return pdxBool(node, pdxZ("正与宗主国处于战争状态", "At war with overlord"), pdxZ("未与宗主国处于战争状态", "Not at war with overlord"));
    },
    is_power_bloc_leader(node) {
      return pdxBool(node, pdxZ("是国家集团领袖国", "Is a Power Bloc leader"), pdxZ("不是国家集团领袖国", "Is not a Power Bloc leader"));
    },
    root_owns_state_in_region(node) {
      return pdxBool(node, pdxZ("本国在该战略区域内拥有地区", "This country owns a state in the strategic region"), pdxZ("本国在该战略区域内未拥有地区", "This country owns no state in the strategic region"));
    },
    is_independent_and_not_being_subjugated(node) {
      return pdxBool(node, pdxZ("保持独立且未处于被臣属化外交博弈中", "Is independent and not facing subjugation"), pdxZ("并非独立政权或正面临臣属化博弈", "Is not independent or faces subjugation"));
    },
    is_afghan_nation(node) {
      return pdxBool(node, pdxZ("为阿富汗系政权", "Is an Afghan nation"), pdxZ("不是阿富汗系政权", "Is not an Afghan nation"));
    },
    state_is_homeland_of_indian_cultures(node) {
      return pdxBool(node, pdxZ("该地区属于印度诸文化的本土", "State is a homeland of Indian cultures"), pdxZ("该地区不属于印度诸文化的本土", "State is not a homeland of Indian cultures"));
    },
    is_promise_abandoned(node) {
      return pdxBool(node, pdxZ("利益集团执政承诺已被放弃", "Government promise to interest group was abandoned"), pdxZ("利益集团执政承诺未被放弃", "Government promise was not abandoned"));
    },
    tutorial_lesson(node) {
      const lName = pdxLoc(node.value) || node.value;
      return pdxPair2(node, pdxZ(`当前教学课程为 <strong>${pdxEsc(lName)}</strong>`, `Active tutorial lesson is <strong>${pdxEsc(lName)}</strong>`), pdxZ(`当前教学课程不是 <strong>${pdxEsc(lName)}</strong>`, `Active tutorial lesson is not <strong>${pdxEsc(lName)}</strong>`));
    },
    strategic_region(node, ctx) {
      const p = pdxPill("strategicRegion", node.value, ctx);
      return pdxPair2(node, pdxZ(`所在战略区域为 ${p}`, `Strategic region is ${p}`), pdxZ(`所在战略区域不是 ${p}`, `Strategic region is not ${p}`));
    },
    highest_secession_progress(node, ctx) {
      return pdxCmpPair(node, pdxZ(`最高分离运动进度 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`, `Highest secession progress ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`));
    },
    civil_war_progress(node, ctx) {
      return pdxCmpPair(node, pdxZ(`内战酝酿进度 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`, `Civil war progress ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`));
    },
    has_consumption_tax(node, ctx) {
      const g = pdxPill("good", node.value, ctx);
      return pdxPair2(node, pdxZ(`对 ${g} 征收消费税`, `Levies consumption tax on ${g}`), pdxZ(`未对 ${g} 征收消费税`, `Does not levy consumption tax on ${g}`));
    },
    movement_is_causing_obstinance(node) {
      return pdxBool(node, pdxZ("该政治运动正在引发地区抵制", "Political movement is causing obstinance"), pdxZ("该政治运动未引发地区抵制", "Political movement is not causing obstinance"));
    },
    is_balkan_league_candidate(node) {
      return pdxBool(node, pdxZ("符合巴尔干同盟成员国资格", "Is an eligible Balkan League candidate"), pdxZ("不符合巴尔干同盟成员国资格", "Is not an eligible Balkan League candidate"));
    },
    are_all_balkan_league_countries_independent(node) {
      return pdxBool(node, pdxZ("巴尔干同盟各候选国均已独立", "All Balkan League countries are independent"), pdxZ("并非所有巴尔干同盟候选国均已独立", "Not all Balkan League countries are independent"));
    },
    aggressive_diplomatic_plays_permitted(node) {
      return pdxBool(node, pdxZ("当前游戏规则允许发动侵略性外交博弈", "Game rules permit aggressive diplomatic plays"), pdxZ("当前游戏规则禁止侵略性外交博弈", "Game rules forbid aggressive diplomatic plays"));
    },
    has_distillery(node) {
      return pdxBool(node, pdxZ("本国拥有生产烈酒的食品厂", "Country produces liquor"), pdxZ("本国未拥有生产烈酒的食品厂", "Country does not produce liquor"));
    },
    is_distillery(node) {
      return pdxBool(node, pdxZ("该建筑启用了烈酒蒸馏生产方式", "Building uses distillery production method"), pdxZ("该建筑未启用烈酒蒸馏生产方式", "Building does not use distillery production method"));
    },
    is_junior_in_customs_union(node) {
      return pdxBool(node, pdxZ("在关税同盟中处于从属成员地位", "Is a junior member in a customs union"), pdxZ("未在关税同盟中处于从属地位", "Is not a junior member in a customs union"));
    },
    has_healthy_economy(node) {
      return pdxBool(node, pdxZ("国家财政经济处于健康状态", "Country has a healthy economy"), pdxZ("国家财政经济未处于健康状态", "Country does not have a healthy economy"));
    },
    save_temporary_scope_as(node) {
      return pdxLeaf(node, pdxZ(`临时保存当前作用域为 ${pdxCode(node.value)}`, `Save temporary scope as ${pdxCode(node.value)}`), "", { tone: "muted" });
    },

    // ── Additional Deep Journal Numeric & Relational Triggers ──
    gdp(node, ctx) {
      return pdxCmpPair(node, pdxZ(`国内生产总值（GDP） ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `GDP ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    gold_reserves(node, ctx) {
      return pdxCmpPair(node, pdxZ(`黄金储备 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Gold reserves ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    state_population(node, ctx) {
      return pdxCmpPair(node, pdxZ(`地区人口 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `State population ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    infrastructure(node, ctx) {
      return pdxCmpPair(node, pdxZ(`基础设施 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Infrastructure ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    liberty_desire_weekly_progress(node, ctx) {
      return pdxCmpPair(node, pdxZ(`每周独立倾向变化 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Weekly liberty desire progress ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    participants(node, ctx) {
      return pdxCmpPair(node, pdxZ(`参与方数量 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Number of participants ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    total_population_including_subjects_share(node, ctx) {
      return pdxCmpPair(node, pdxZ(`本国及附属国占世界总人口比例 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`, `Global population share (including subjects) ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`));
    },
    net_fixed_income(node, ctx) {
      return pdxCmpPair(node, pdxZ(`固定净收入 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Net fixed income ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    earnings(node, ctx) {
      return pdxCmpPair(node, pdxZ(`建筑生产率（收益） ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Building productivity (earnings) ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    country_ownership_fraction(node, ctx) {
      return pdxCmpPair(node, pdxZ(`本国国内资产持有占比 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`, `Domestic ownership share ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`));
    },
    gdp_ranking(node, ctx) {
      return pdxCmpPair(node, pdxZ(`全球 GDP 排名 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Global GDP ranking ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    market_access(node, ctx) {
      return pdxCmpPair(node, pdxZ(`市场接入度 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`, `Market access ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`));
    },
    company_prosperity(node, ctx) {
      return pdxCmpPair(node, pdxZ(`公司繁荣度 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Company prosperity ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    tax_capacity(node, ctx) {
      return pdxCmpPair(node, pdxZ(`征税能力 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Tax capacity ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    country_innovation(node, ctx) {
      return pdxCmpPair(node, pdxZ(`国家创新力 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Country innovation ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    power_projection_value(node, ctx) {
      return pdxCmpPair(node, pdxZ(`力量投射值 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Power projection value ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    commander_rank(node, ctx) {
      return pdxCmpPair(node, pdxZ(`指挥官军衔等级 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Commander rank ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    raiding_level(node, ctx) {
      return pdxCmpPair(node, pdxZ(`劫掠强度等级 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Raiding level ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    danubian_federation_remaining_cultures_to_integrate(node, ctx) {
      return pdxCmpPair(node, pdxZ(`多瑙联邦剩余待整合文化数 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Remaining cultures to integrate ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    },
    has_decree(node, ctx) {
      const p = pdxPill("decree", node.value, ctx);
      return pdxPair2(node, pdxZ(`该地区已颁布法令 ${p}`, `State has decree ${p}`), pdxZ(`该地区未颁布法令 ${p}`, `State does not have decree ${p}`));
    },
    expanding_institution(node, ctx) {
      const p = pdxPill("institution", node.value, ctx);
      return pdxPair2(node, pdxZ(`正在升级机构 ${p}`, `Is expanding institution ${p}`), pdxZ(`未在升级机构 ${p}`, `Is not expanding institution ${p}`));
    },
    has_revolution(node) {
      return pdxBool(node, pdxZ("正处于革命内战中", "Is experiencing a revolution"), pdxZ("未发生革命内战", "Is not experiencing a revolution"));
    },
    strata(node) {
      const st = PDX_STRATA_LABELS[String(node.value || "").toLowerCase()];
      const label = st ? pdxZ(st.zh, st.en) : (pdxLoc(node.value) || node.value);
      return pdxPair2(node, pdxZ(`所属阶层为 <strong>${pdxEsc(label)}</strong>`, `Strata is <strong>${pdxEsc(label)}</strong>`), pdxZ(`所属阶层不是 <strong>${pdxEsc(label)}</strong>`, `Strata is not <strong>${pdxEsc(label)}</strong>`));
    },
    pop_type(node, ctx) {
      const p = pdxPill("popType", node.value, ctx);
      return pdxPair2(node, pdxZ(`人群职业为 ${p}`, `Pop profession is ${p}`), pdxZ(`人群职业不是 ${p}`, `Pop profession is not ${p}`));
    },
    is_subsidized(node) {
      return pdxBool(node, pdxZ("已开启政府补贴", "Is subsidized"), pdxZ("未开启政府补贴", "Is not subsidized"));
    },
    is_in_same_power_bloc(node, ctx) {
      const who = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`与 ${who} 处于同一国家集团`, `Is in the same Power Bloc as ${who}`), pdxZ(`与 ${who} 不在同一国家集团`, `Is not in the same Power Bloc as ${who}`));
    },
    has_truce_with(node, ctx) {
      const who = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`与 ${who} 存在停战协议`, `Has a truce with ${who}`), pdxZ(`与 ${who} 没有停战协议`, `Has no truce with ${who}`));
    },
    has_play_goal(node, ctx) {
      const p = pdxPill("warGoal", node.value, ctx);
      return pdxPair2(node, pdxZ(`外交博弈包含战争目标 ${p}`, `Diplomatic play includes war goal ${p}`), pdxZ(`外交博弈不含战争目标 ${p}`, `Diplomatic play lacks war goal ${p}`));
    },
    has_civil_war_from_movement_type(node, ctx) {
      const p = pdxPill("politicalMovement", node.value, ctx);
      return pdxPair2(node, pdxZ(`正发生由 ${p} 引发的内战`, `Facing civil war from ${p}`), pdxZ(`未发生由 ${p} 引发的内战`, `Not facing civil war from ${p}`));
    },
    tax_level(node) {
      const lvMap = {
        very_low: ["极低", "Very Low"],
        low: ["较低", "Low"],
        medium: ["中等", "Medium"],
        high: ["较高", "High"],
        very_high: ["极高", "Very High"],
      };
      const pair = lvMap[String(node.value || "").toLowerCase()];
      const label = pair ? pdxZ(pair[0], pair[1]) : (pdxLoc(node.value) || pdxPrettyKey(node.value));
      return pdxCmpPair(node, pdxZ(`税率档位 ${pdxEsc(pdxOpSymbol(node.op))} <strong>${pdxEsc(label)}</strong>`, `Tax level ${pdxEsc(pdxOpSymbol(node.op))} <strong>${pdxEsc(label)}</strong>`));
    },
    is_interest_group_leader(node) {
      return pdxBool(node, pdxZ("担任利益集团领袖", "Is an interest group leader"), pdxZ("未担任利益集团领袖", "Is not an interest group leader"));
    },
    is_under_construction(node) {
      return pdxBool(node, pdxZ("正在建造中", "Is under construction"), pdxZ("未在建造中", "Is not under construction"));
    },
    taking_loans(node) {
      return pdxBool(node, pdxZ("正在举债贷款", "Is taking loans"), pdxZ("未在举债贷款", "Is not taking loans"));
    },
    has_state_in_state_region_uncontested(node, ctx) {
      const p = pdxPill("state", node.value, ctx);
      return pdxPair2(node, pdxZ(`无争议地拥有 ${p} 内的地区`, `Owns uncontested state in ${p}`), pdxZ(`未无争议地拥有 ${p} 内的地区`, `Does not own uncontested state in ${p}`));
    },
    has_or_is_contesting_state_in_state_region(node, ctx) {
      const p = pdxPill("state", node.value, ctx);
      return pdxPair2(node, pdxZ(`拥有或正在争夺 ${p} 内的地区`, `Owns or is contesting state in ${p}`), pdxZ(`既未拥有也未争夺 ${p} 内的地区`, `Neither owns nor contests state in ${p}`));
    },
    is_in_same_market_area(node, ctx) {
      const ch = pdxResolveScopeChainSegments(node.value, ctx);
      const tgt = ch ? ch.chainHtml : pdxCode(node.value);
      return pdxPair2(node, pdxZ(`与 ${tgt} 连通同一市场区域`, `In the same market area as ${tgt}`), pdxZ(`与 ${tgt} 不连通同一市场区域`, `Not in the same market area as ${tgt}`));
    },
    has_any_secessionists_broken_out(node) {
      return pdxBool(node, pdxZ("已爆发分离主义起义", "Secessionist uprising has broken out"), pdxZ("未爆发分离主义起义", "No secessionist uprising has broken out"));
    },
    has_any_secessionists_growing(node) {
      return pdxBool(node, pdxZ("存在正在酝酿的分离主义运动", "Has growing secessionist movement"), pdxZ("没有正在酝酿的分离主义运动", "Has no growing secessionist movement"));
    },
    is_being_suppressed(node) {
      return pdxBool(node, pdxZ("正在遭到镇压", "Is being suppressed"), pdxZ("未遭到镇压", "Is not being suppressed"));
    },
    is_diplomatic_play_type(node) {
      const lbl = pdxLoc(node.value) || pdxPrettyKey(node.value);
      return pdxPair2(node, pdxZ(`外交博弈类型为 <strong>${pdxEsc(lbl)}</strong>`, `Diplomatic play type is <strong>${pdxEsc(lbl)}</strong>`), pdxZ(`外交博弈类型不是 <strong>${pdxEsc(lbl)}</strong>`, `Diplomatic play type is not <strong>${pdxEsc(lbl)}</strong>`));
    },
    is_diplomatic_play_enemy_of(node, ctx) {
      const who = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`在外交博弈中与 ${who} 敌对`, `Is diplomatic play enemy of ${who}`), pdxZ(`在外交博弈中未与 ${who} 敌对`, `Is not diplomatic play enemy of ${who}`));
    },
    is_unification_candidate(node, ctx) {
      const who = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`是 ${who} 的统一候选国`, `Is unification candidate for ${who}`), pdxZ(`不是 ${who} 的统一候选国`, `Is not unification candidate for ${who}`));
    },
    currently_enacting_law(node, ctx) {
      const ch = pdxResolveScopeChainSegments(node.value, ctx);
      const tgt = ch ? ch.chainHtml : pdxPill("law", node.value, ctx);
      return pdxPair2(node, pdxZ(`正在颁布的法律为 ${tgt}`, `Currently enacting law is ${tgt}`), pdxZ(`正在颁布的法律不是 ${tgt}`, `Currently enacting law is not ${tgt}`));
    },
    law_type(node, ctx) {
      const ch = pdxResolveScopeChainSegments(node.value, ctx);
      const tgt = ch ? ch.chainHtml : pdxPill("law", node.value, ctx);
      return pdxPair2(node, pdxZ(`法律类型为 ${tgt}`, `Law type is ${tgt}`), pdxZ(`法律类型不是 ${tgt}`, `Law type is not ${tgt}`));
    },
    is_subject_of_and_not_being_freed(node, ctx) {
      const who = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`是 ${who} 的附属国（且未被卷入解放博弈）`, `Is subject of ${who} (and not being freed)`), pdxZ(`不是 ${who} 的稳固附属国`, `Is not an uncontested subject of ${who}`));
    },
    is_being_incorporated(node) {
      return pdxBool(node, pdxZ("该地区正在整合中", "State is being incorporated"), pdxZ("该地区未在整合中", "State is not being incorporated"));
    },
    market(node, ctx) {
      const ch = pdxResolveScopeChainSegments(node.value, ctx);
      const tgt = ch ? ch.chainHtml : pdxCode(node.value);
      return pdxPair2(node, pdxZ(`所属市场为 ${tgt}`, `Market is ${tgt}`), pdxZ(`所属市场不是 ${tgt}`, `Market is not ${tgt}`));
    },
    target(node, ctx) {
      const ch = pdxResolveScopeChainSegments(node.value, ctx);
      const tgt = ch ? ch.chainHtml : (/^c:/i.test(node.value) ? pdxCountryRefHtml(node.value, ctx) : pdxCode(node.value));
      return pdxPair2(node, pdxZ(`目标对象为 ${tgt}`, `Target is ${tgt}`), pdxZ(`目标对象不是 ${tgt}`, `Target is not ${tgt}`));
    },
    target_is(node, ctx) {
      const who = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`目标国家为 ${who}`, `Target country is ${who}`), pdxZ(`目标国家不是 ${who}`, `Target country is not ${who}`));
    },
    type(node, ctx) {
      if (node.value.startsWith("law_type:")) {
        const p = pdxPill("law", node.value, ctx);
        return pdxPair2(node, pdxZ(`法律类型为 ${p}`, `Law type is ${p}`), pdxZ(`法律类型不是 ${p}`, `Law type is not ${p}`));
      }
      const ch = pdxResolveScopeChainSegments(node.value, ctx);
      const tgt = ch ? ch.chainHtml : pdxCode(node.value);
      return pdxPair2(node, pdxZ(`类型为 ${tgt}`, `Type is ${tgt}`), pdxZ(`类型不是 ${tgt}`, `Type is not ${tgt}`));
    },
    law_is_available(node) {
      return pdxBool(node, pdxZ("该法律当前已解锁可颁布", "Law is currently available"), pdxZ("该法律当前不可颁布", "Law is not currently available"));
    },
    law_is_governance_principles_law(node) {
      return pdxBool(node, pdxZ("属于政体原则类法律", "Belongs to Governance Principles law group"), pdxZ("不属于政体原则类法律", "Does not belong to Governance Principles law group"));
    },
    is_banning_goods(node, ctx) {
      const p = pdxPill("good", node.value, ctx);
      return pdxPair2(node, pdxZ(`已立法禁售商品 ${p}`, `Is banning good ${p}`), pdxZ(`未禁售商品 ${p}`, `Is not banning good ${p}`));
    },
    building_has_goods_shortage(node) {
      return pdxBool(node, pdxZ("建筑存在投入商品短缺", "Building has input goods shortage"), pdxZ("建筑没有投入商品短缺", "Building has no input goods shortage"));
    },
    objective_subgoal(node) {
      const lbl = pdxLoc(node.value) || pdxPrettyKey(node.value);
      return pdxPair2(node, pdxZ(`当前国家目标子任务为 <strong>${pdxEsc(lbl)}</strong>`, `Active objective subgoal is <strong>${pdxEsc(lbl)}</strong>`), pdxZ(`当前国家目标子任务不是 <strong>${pdxEsc(lbl)}</strong>`, `Active objective subgoal is not <strong>${pdxEsc(lbl)}</strong>`));
    },
    has_active_building(node, ctx) {
      const p = pdxPill("building", node.value, ctx);
      return pdxPair2(node, pdxZ(`拥有正常运转的建筑 ${p}`, `Has active building ${p}`), pdxZ(`没有正常运转的建筑 ${p}`, `Has no active building ${p}`));
    },
    is_same_law_group_as(node, ctx) {
      const ch = pdxResolveScopeChainSegments(node.value, ctx);
      const tgt = ch ? ch.chainHtml : pdxPill("law", node.value, ctx);
      return pdxPair2(node, pdxZ(`与 ${tgt} 属于同一法律组`, `In the same law group as ${tgt}`), pdxZ(`与 ${tgt} 不属于同一法律组`, `Not in the same law group as ${tgt}`));
    },
    is_fully_mobilized(node) {
      return pdxBool(node, pdxZ("军事编队已全面动员", "Formation is fully mobilized"), pdxZ("军事编队未全面动员", "Formation is not fully mobilized"));
    },
    is_war(node) {
      return pdxBool(node, pdxZ("外交博弈已升级为战争", "Diplomatic play has escalated into war"), pdxZ("外交博弈尚未升级为战争", "Diplomatic play has not escalated into war"));
    },
    initiator(node, ctx) {
      const who = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`发起国为 ${who}`, `Initiator is ${who}`), pdxZ(`发起国不是 ${who}`, `Initiator is not ${who}`));
    },
    overlord(node, ctx) {
      const who = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`宗主国为 ${who}`, `Overlord is ${who}`), pdxZ(`宗主国不是 ${who}`, `Overlord is not ${who}`));
    },
    civil_war_origin_country(node, ctx) {
      const who = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`内战母国为 ${who}`, `Civil war origin country is ${who}`), pdxZ(`内战母国不是 ${who}`, `Civil war origin country is not ${who}`));
    },
    has_homeland(node, ctx) {
      const ch = pdxResolveScopeChainSegments(node.value, ctx);
      const tgt = ch ? ch.chainHtml : pdxPill("state", node.value, ctx);
      return pdxPair2(node, pdxZ(`以 ${tgt} 为文化本土`, `Has homeland in ${tgt}`), pdxZ(`不以 ${tgt} 为文化本土`, `Does not have homeland in ${tgt}`));
    },
    culture_can_have_mass_migration_to_country(node, ctx) {
      const who = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`该文化可向 ${who} 发起大规模移民`, `Culture can trigger mass migration to ${who}`), pdxZ(`该文化不可向 ${who} 发起大规模移民`, `Culture cannot trigger mass migration to ${who}`));
    },
    can_start_play_against_overlord(node) {
      return pdxBool(node, pdxZ("满足对宗主国发起外交博弈的条件", "Can start diplomatic play against overlord"), pdxZ("无法对宗主国发起外交博弈", "Cannot start diplomatic play against overlord"));
    },
    is_in_revolt(node) {
      return pdxBool(node, pdxZ("该地区处于叛乱状态", "State is in revolt"), pdxZ("该地区未处于叛乱状态", "State is not in revolt"));
    },
    list_scopes(node) {
      return pdxLeaf(node, pdxZ("按符合条件的作用域列出明细", "List matching scopes"), "", { trivial: true, tone: "muted" });
    },
    show_trigger_per_scope(node) {
      return pdxLeaf(node, pdxZ("逐个作用域展示条件判定", "Show trigger status per scope"), "", { trivial: true, tone: "muted" });
    },
    je_tsarpoints_is_prominent_character(node) {
      return pdxBool(node, pdxZ("为显要人物（利益集团领袖、陆军将领或海军上将）", "Is a prominent figure (IG leader, general, or admiral)"), pdxZ("不是显要人物", "Is not a prominent figure"));
    },
    je_tsarpoints_barracks_has_most_advanced_training_method(node) {
      return pdxBool(node, pdxZ("已启用当前已解锁科技中最高级的军事训练生产方式", "Uses the most advanced unlocked military training method"), pdxZ("未启用最高级的军事训练生产方式", "Does not use the most advanced training method"));
    },
    je_tsarpoints_ship_is_most_advanced_type(node) {
      return pdxBool(node, pdxZ("属于当前已解锁科技中最高级的舰种", "Is of the most advanced unlocked ship type"), pdxZ("不属于最高级的舰种", "Is not of the most advanced ship type"));
    },
    je_tsarpoints_bootlicker_law_is_enactable(node) {
      return pdxBool(node, pdxZ("该法律已解锁可颁布且尚未生效", "Law is available to enact and not yet active"), pdxZ("该法律当前不可颁布或已生效", "Law is unavailable or already active"));
    },
    party_counts_as_socialist_party(node) {
      return pdxBool(node, pdxZ("属于社会主义或共产主义政党", "Counts as a socialist or communist party"), pdxZ("不属于社会主义政党", "Does not count as a socialist party"));
    },
    country_has_laws_in_need_of_critical_modernization(node) {
      return pdxBool(node, pdxZ("仍保留亟需现代化的落后法律（如农奴制、传统主义等）", "Has archaic laws in critical need of modernization"), pdxZ("已废除所有亟需现代化的落后法律", "Has abolished all critically archaic laws"));
    },
    country_should_exclusively_focus_on_modernization(node) {
      return pdxBool(node, pdxZ("国家当前处于急需全面现代化的落后体制", "Country is still in a pre-modern institutional state"), pdxZ("国家已完成基础体制现代化", "Country has completed baseline modernization"));
    },
    country_opposition_is_liberal(node) {
      return pdxBool(node, pdxZ("反对派阵营以自由派为主导", "Opposition is predominantly liberal"), pdxZ("反对派阵营并非以自由派为主导", "Opposition is not predominantly liberal"));
    },
    country_opposition_is_conservative(node) {
      return pdxBool(node, pdxZ("反对派阵营以保守派为主导", "Opposition is predominantly conservative"), pdxZ("反对派阵营并非以保守派为主导", "Opposition is not predominantly conservative"));
    },
    country_opposition_is_socialist(node) {
      return pdxBool(node, pdxZ("反对派阵营以社会主义者为主导", "Opposition is predominantly socialist"), pdxZ("反对派阵营并非以社会主义者为主导", "Opposition is not predominantly socialist"));
    },
    has_all_revolutionary_laws(node) {
      return pdxBool(node, pdxZ("已颁布全套无产阶级革命核心法律", "Has enacted all core revolutionary laws"), pdxZ("尚未集齐无产阶级革命核心法律", "Has not enacted all core revolutionary laws"));
    },
    ruler_is_orleanist(node) {
      return pdxBool(node, pdxZ("统治者属于奥尔良派", "Ruler is an Orleanist"), pdxZ("统治者不属于奥尔良派", "Ruler is not an Orleanist"));
    },
    ruler_is_bonapartist(node) {
      return pdxBool(node, pdxZ("统治者属于波拿巴派", "Ruler is a Bonapartist"), pdxZ("统治者不属于波拿巴派", "Ruler is not a Bonapartist"));
    },
    ruler_is_legitimist(node) {
      return pdxBool(node, pdxZ("统治者属于正统派", "Ruler is a Legitimist"), pdxZ("统治者不属于正统派", "Ruler is not a Legitimist"));
    },
    character_counts_as_menshevik(node) {
      return pdxBool(node, pdxZ("角色属于孟什维克派系", "Character aligns with the Mensheviks"), pdxZ("角色不属于孟什维克派系", "Character does not align with the Mensheviks"));
    },
    character_counts_as_left_sr(node) {
      return pdxBool(node, pdxZ("角色属于左翼社会革命党派系", "Character aligns with the Left SRs"), pdxZ("角色不属于左翼社会革命党派系", "Character does not align with the Left SRs"));
    },
    character_counts_as_bolshevik(node) {
      return pdxBool(node, pdxZ("角色属于布尔什维克派系", "Character aligns with the Bolsheviks"), pdxZ("角色不属于布尔什维克派系", "Character does not align with the Bolsheviks"));
    },
    country_is_in_german_confederation(node) {
      return pdxBool(node, pdxZ("属于德意志邦联成员国", "Is a member of the German Confederation"), pdxZ("不属于德意志邦联成员国", "Is not a member of the German Confederation"));
    },
    country_has_interest_marker_in_great_eastern_crisis_region(node) {
      return pdxBool(node, pdxZ("在东方大危机相关战略区域（巴尔干/安纳托利亚）拥有利益", "Has an interest in the Great Eastern Crisis regions"), pdxZ("在东方大危机区域没有利益", "Has no interest in the Great Eastern Crisis regions"));
    },
    je_tsarpoints_ruler_check(node) {
      return pdxBool(node, pdxZ("当前统治者已不再是议程开启时的在位沙皇", "Current ruler is no longer the Tsar who initiated this agenda"), pdxZ("议程开启时的在位沙皇仍在位", "The Tsar who initiated this agenda is still reigning"));
    },
    je_tsarpoints_favourite_check(node) {
      return pdxBool(node, pdxZ("关联的宫廷宠臣已不在世或已失去宠臣身份", "Linked court Favourite is dead or no longer a Favourite"), pdxZ("关联的宫廷宠臣仍在世且保持宠臣身份", "Linked court Favourite is alive and active"));
    },
    five_year_plan_heavy_industry_goal_met(node) {
      return pdxBool(node, pdxZ("已达成五年计划重工业扩建目标", "Five-Year Plan heavy industry target met"), pdxZ("尚未达成五年计划重工业扩建目标", "Five-Year Plan heavy industry target not met"));
    },
    five_year_plan_light_industry_goal_met(node) {
      return pdxBool(node, pdxZ("已达成五年计划轻工业扩建目标", "Five-Year Plan light industry target met"), pdxZ("尚未达成五年计划轻工业扩建目标", "Five-Year Plan light industry target not met"));
    },
    five_year_plan_transportation_goal_met(node) {
      return pdxBool(node, pdxZ("已达成五年计划交通运输目标", "Five-Year Plan transportation target met"), pdxZ("尚未达成五年计划交通运输目标", "Five-Year Plan transportation target not met"));
    },
    five_year_plan_agriculture_goal_met(node) {
      return pdxBool(node, pdxZ("已达成五年计划农业生产目标", "Five-Year Plan agriculture target met"), pdxZ("尚未达成五年计划农业生产目标", "Five-Year Plan agriculture target not met"));
    },
    five_year_plan_electrification_goal_met(node) {
      return pdxBool(node, pdxZ("已达成五年计划电气化目标", "Five-Year Plan electrification target met"), pdxZ("尚未达成五年计划电气化目标", "Five-Year Plan electrification target not met"));
    },
    poland_whites_strong_trigger(node) {
      return pdxBool(node, pdxZ("波兰议会王国「白党」派系处于强势地位", "The Whites faction in Congress Poland is strong"), pdxZ("波兰议会王国「白党」派系未处于强势地位", "The Whites faction in Congress Poland is not strong"));
    },
    red_summer_radical_victory_trigger(node) {
      return pdxBool(
        node,
        pdxZ("达成「红色之夏」激进派胜利条件（实行共和制、合法性 > 50、非大选期、激进或无产阶级集团执政且无保皇派执政）", "Meets Red Summer radical victory conditions (republic, legitimacy > 50, not in election, radical/proletarian IG in government, no monarchists in government)"),
        pdxZ("未达成「红色之夏」激进派胜利条件", "Does not meet Red Summer radical victory conditions"),
      );
    },
    red_summer_liberal_victory_trigger(node) {
      return pdxBool(
        node,
        pdxZ("达成「红色之夏」自由派胜利条件（进度满 100% 且自由派、进步派或社会主义集团执政）", "Meets Red Summer liberal victory conditions (progress >= 100% with liberal/progressive/socialist IG in government)"),
        pdxZ("未达成「红色之夏」自由派胜利条件", "Does not meet Red Summer liberal victory conditions"),
      );
    },
  });

  // Parameterized triggers (supporting optional leading scope chains):
  // `scripted_bar_progress(bar_key) >= 100`, `ROOT.economic_dependence(top_overlord) > 2.5`, `pop_type_percent_state(pop_type:peasants) > 0.2`
  pdxRegisterPairMatcher("trigger", "parameterized_trigger_call", (node, ctx) => {
    const m = node.key.match(/^(?:([A-Za-z0-9_:.]+)\.)?([a-z0-9_]+)\(([^)]+)\)$/i);
    if (!m) return undefined;
    const [, scopePrefix, fnRaw, argRaw] = m;
    const fn = fnRaw.toLowerCase();
    const arg = argRaw.trim();
    const prefixChain = scopePrefix && !/^(?:this|root)$/i.test(scopePrefix)
      ? pdxResolveScopeChainSegments(scopePrefix, ctx)
      : null;
    const leadZh = prefixChain ? `${prefixChain.chainHtml} 的` : "";
    const leadEn = prefixChain ? `${prefixChain.chainHtml} → ` : "";

    if (fn === "scripted_bar_progress") {
      const barLabel = pdxLoc(arg) || pdxPrettyKey(arg);
      return pdxCmpPair(node, pdxZ(`${leadZh}进度条「${pdxEsc(barLabel)}」进度 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `${leadEn}Progress bar "${pdxEsc(barLabel)}" ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    }
    if (fn === "goods_production_rank") {
      const gPill = pdxPill("good", arg, ctx);
      return pdxCmpPair(node, pdxZ(`${leadZh}${gPill} 产量全球排名 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `${leadEn}${gPill} global production rank ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    }
    if (fn === "pop_type_percent_state" || fn === "pop_type_percent_country") {
      const pPill = pdxPill("popType", arg, ctx);
      const where = fn.endsWith("_state") ? pdxZ("地区内", "in state") : pdxZ("全国", "nationwide");
      return pdxCmpPair(node, pdxZ(`${leadZh}${where} ${pPill} 人口占比 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`, `${leadEn}${pPill} share ${where} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`));
    }
    if (fn === "culture_percent_state" || fn === "culture_percent_country") {
      const cPill = pdxCultureTargetHtml(arg, ctx);
      const where = fn.endsWith("_state") ? pdxZ("地区内", "in state") : pdxZ("全国", "nationwide");
      return pdxCmpPair(node, pdxZ(`${leadZh}${where} ${cPill} 文化占比 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`, `${leadEn}${cPill} culture share ${where} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`));
    }
    if (fn === "religion_percent_state" || fn === "religion_percent_country") {
      const rPill = pdxPill("religion", arg, ctx);
      const where = fn.endsWith("_state") ? pdxZ("地区内", "in state") : pdxZ("全国", "nationwide");
      return pdxCmpPair(node, pdxZ(`${leadZh}${where} ${rPill} 宗教占比 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`, `${leadEn}${rPill} religion share ${where} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`));
    }
    if (fn === "economic_dependence") {
      const targetChain = pdxResolveScopeChainSegments(arg, ctx);
      const targetHtml = targetChain ? targetChain.chainHtml : pdxCountryRefHtml(arg, ctx);
      return pdxCmpPair(node, pdxZ(`${leadZh}对 ${targetHtml} 的经济依赖度 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `${leadEn}Economic dependence on ${targetHtml} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    }
    if (fn === "leverage_advantage") {
      const targetChain = pdxResolveScopeChainSegments(arg, ctx);
      const targetHtml = targetChain ? targetChain.chainHtml : pdxCountryRefHtml(arg, ctx);
      return pdxCmpPair(node, pdxZ(`${leadZh}相对 ${targetHtml} 的国家集团影响优势 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `${leadEn}Power bloc leverage advantage over ${targetHtml} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    }
    if (fn === "market_trade_reliance") {
      const targetChain = pdxResolveScopeChainSegments(arg, ctx);
      const targetHtml = targetChain ? targetChain.chainHtml : pdxCountryRefHtml(arg, ctx);
      return pdxCmpPair(node, pdxZ(`${leadZh}对 ${targetHtml} 的市场贸易依赖度 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`, `${leadEn}Market trade reliance on ${targetHtml} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`));
    }
    if (fn === "relations") {
      const targetChain = pdxResolveScopeChainSegments(arg, ctx);
      const targetHtml = targetChain ? targetChain.chainHtml : pdxCountryRefHtml(arg, ctx);
      return pdxCmpPair(node, pdxZ(`${leadZh}与 ${targetHtml} 的外交关系 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `${leadEn}Relations with ${targetHtml} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    }
    if (fn === "lobby_join_weight") {
      const targetChain = pdxResolveScopeChainSegments(arg, ctx);
      const targetHtml = targetChain ? targetChain.chainHtml : pdxCode(arg);
      return pdxCmpPair(node, pdxZ(`${leadZh}加入游说团 ${targetHtml} 的倾向权重 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `${leadEn}Join weight for lobby ${targetHtml} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    }
    if (fn === "cultural_acceptance_delta") {
      const cPill = pdxCultureTargetHtml(arg, ctx);
      return pdxCmpPair(node, pdxZ(`${leadZh}对 ${cPill} 的文化接纳度变化量 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `${leadEn}Cultural acceptance delta for ${cPill} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
    }
    if (fn === "enactment_chance_for_law") {
      const targetChain = pdxResolveScopeChainSegments(arg, ctx);
      const lawHtml = targetChain ? targetChain.chainHtml : pdxPill("law", arg, ctx);
      return pdxCmpPair(node, pdxZ(`${leadZh}颁布 ${lawHtml} 的成功率 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`, `${leadEn}Enactment chance for ${lawHtml} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: true })}`));
    }
    return pdxCmpPair(node, `${pdxCode(node.key)} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`);
  });

  // Reversed numeric literal LHS comparison (`0.1 > enactment_chance_for_law(imposed_law.type)`)
  pdxRegisterPairMatcher("trigger", "numeric_lhs_reversed_comparison", (node, ctx) => {
    const keyNum = Number(node.key);
    if (!/^-?\d+(?:\.\d+)?$/.test(String(node.key || "").trim()) || !Number.isFinite(keyNum)) return undefined;
    const flipOp = { ">": "<", ">=": "<=", "<": ">", "<=": ">=", "=": "=", "==": "==", "!=": "!=" }[node.op];
    if (!flipOp) return undefined;
    const rhsStr = String(node.value || "").replace(/^"|"$/g, "").trim();
    const fnMatch = rhsStr.match(/^(?:([A-Za-z0-9_:.]+)\.)?([a-z0-9_]+)\(([^)]+)\)$/i);
    if (fnMatch && fnMatch[2].toLowerCase() === "enactment_chance_for_law") {
      const targetChain = pdxResolveScopeChainSegments(fnMatch[3].trim(), ctx);
      const lawHtml = targetChain ? targetChain.chainHtml : pdxPill("law", fnMatch[3].trim(), ctx);
      return pdxCmpPair(node, pdxZ(`颁布 ${lawHtml} 的成功率 ${pdxEsc(pdxOpSymbol(flipOp))} <strong>${pdxEsc(pdxPercentText(node.key))}</strong>`, `Enactment chance for ${lawHtml} ${pdxEsc(pdxOpSymbol(flipOp))} <strong>${pdxEsc(pdxPercentText(node.key))}</strong>`));
    }
    const metricSpec = PDX_EXT_NUM_TRIGGERS[rhsStr.toLowerCase()] || PDX_SCOPED_METRIC_PROPS[rhsStr.toLowerCase()];
    if (metricSpec) {
      const valText = metricSpec.pct ? pdxPercentText(node.key) : node.key;
      return pdxCmpPair(node, pdxZ(`${metricSpec.zh} ${pdxEsc(pdxOpSymbol(flipOp))} <strong>${pdxEsc(valText)}</strong>`, `${metricSpec.en} ${pdxEsc(pdxOpSymbol(flipOp))} <strong>${pdxEsc(valText)}</strong>`));
    }
    const rhsChain = pdxResolveScopeChainSegments(rhsStr, ctx);
    const rhsHtml = rhsChain ? rhsChain.chainHtml : pdxCode(rhsStr);
    return pdxCmpPair(node, `${rhsHtml} ${pdxEsc(pdxOpSymbol(flipOp))} <strong>${pdxEsc(node.key)}</strong>`);
  });

  // Category-colon triggers (`num_pending_events:enactment = 0`)
  pdxRegisterPairMatcher("trigger", "colon_category_metric_trigger", (node, ctx) => {
    const m = String(node.key || "").match(/^num_pending_events:([a-z0-9_]+)$/i);
    if (!m) return undefined;
    const catMap = { enactment: ["立法事件", "enactment"], revolution: ["革命事件", "revolution"] };
    const catPair = catMap[m[1].toLowerCase()];
    const catLabel = catPair ? pdxZ(catPair[0], catPair[1]) : m[1];
    return pdxCmpPair(node, pdxZ(`待处理「${pdxEsc(catLabel)}」数量 ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `Pending ${pdxEsc(catLabel)} events ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`));
  });

  // Self/scope identity comparison: `this = scope:foo`, `this = root`, `ROOT != prev`, `root.var:foo >= 5`, `global_var:foo = 1`
  pdxRegisterPairMatcher("shared", "self_and_dotted_var_comparison", (node, ctx) => {
    if (/^(this|THIS|root|ROOT|prev|PREV)$/.test(node.key)) {
      const lhsKind = node.key.toLowerCase();
      const lhsZh = lhsKind === "root"
        ? (ctx.rootScope === "character" ? "该角色本人" : ctx.rootScope === "ig" ? "本利益集团" : ctx.rootScope === "state" ? "该地区" : "本国")
        : lhsKind === "prev"
          ? "上一作用域对象"
          : "当前对象";
      const lhsEn = lhsKind === "root"
        ? (ctx.rootScope === "character" ? "This character" : ctx.rootScope === "ig" ? "This interest group" : ctx.rootScope === "state" ? "This state" : "This country")
        : lhsKind === "prev"
          ? "Previous scope"
          : "Current object";
      let rhs;
      if (/^c:/i.test(node.value)) {
        rhs = pdxCountryRefHtml(node.value, ctx);
      } else if (/^root$/i.test(node.value)) {
        const rootText = ctx.rootScope === "character"
          ? pdxZ("该角色本人", "this character")
          : ctx.rootScope === "ig"
            ? pdxZ("本利益集团", "this interest group")
            : ctx.rootScope === "state"
              ? pdxZ("该地区", "this state")
              : pdxZ("本国", "this country");
        rhs = `<span class="pdx-token">${rootText}</span>`;
      } else if (/^prev$/i.test(node.value)) {
        rhs = `<span class="pdx-token">${pdxZ("上一作用域对象", "the previous scope")}</span>`;
      } else if (/^this$/i.test(node.value)) {
        rhs = `<span class="pdx-token">${pdxZ("当前对象", "the current object")}</span>`;
      } else if (/^owner$/i.test(node.value)) {
        rhs = `<span class="pdx-token">${pdxZ("所属国家", "the owner country")}</span>`;
      } else {
        rhs = pdxCode(node.value);
      }
      return pdxPair2(node, pdxZ(`${lhsZh}为 ${rhs}`, `${lhsEn} is ${rhs}`), pdxZ(`${lhsZh}不是 ${rhs}`, `${lhsEn} is not ${rhs}`));
    }
    const varChain = node.key.match(/^(?:([A-Za-z0-9_:.]+)\.)?(global_var|var):([A-Za-z0-9_]+)$/i);
    if (varChain) {
      const [, prefix, kind, varName] = varChain;
      let ownerZh = "";
      let ownerEn = "";
      if (prefix) {
        if (/^root$/i.test(prefix)) { ownerZh = "本国"; ownerEn = "root "; }
        else if (/^prev$/i.test(prefix)) { ownerZh = "上一对象"; ownerEn = "prev "; }
        else if (/^this$/i.test(prefix)) { ownerZh = "当前对象"; ownerEn = "current "; }
        else {
          const ch = pdxResolveScopeChainSegments(prefix, ctx);
          ownerZh = ch ? `${ch.chainHtml} 的` : `${pdxCode(prefix)} 的`;
          ownerEn = ch ? `${ch.chainHtml} ` : `${pdxCode(prefix)} `;
        }
      }
      const kindZh = kind.toLowerCase() === "global_var" ? "全局变量" : "脚本变量";
      const kindEn = kind.toLowerCase() === "global_var" ? "global variable" : "variable";
      return pdxCmpPair(
        node,
        pdxZ(`${ownerZh}${kindZh} ${pdxCode(varName)} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`, `${ownerEn}${kindEn} ${pdxCode(varName)} ${pdxCompareDynamicRhsHtml(node.op, node.value, ctx)}`),
      );
    }
    // Dotted scope property/metric comparison: `c:CHI.naval_power_projection > c:JAP.naval_power_projection`, `root.average_sol < 10`, `root.country_definition.religion = rel:catholic`
    const dotIdx = node.key.lastIndexOf(".");
    if (dotIdx > 0) {
      const leftPrefix = node.key.slice(0, dotIdx);
      const prop = node.key.slice(dotIdx + 1);
      const chain = pdxResolveScopeChainSegments(leftPrefix, ctx);
      if (chain) {
        if (prop === "religion") {
          const rPill = pdxPill("religion", node.value, ctx);
          return pdxPair2(node, pdxZ(`${chain.chainHtml} 的宗教为 ${rPill}`, `${chain.chainHtml}'s religion is ${rPill}`), pdxZ(`${chain.chainHtml} 的宗教不是 ${rPill}`, `${chain.chainHtml}'s religion is not ${rPill}`));
        }
        if (prop === "culture") {
          const cPill = pdxCultureTargetHtml(node.value, ctx);
          return pdxPair2(node, pdxZ(`${chain.chainHtml} 的文化为 ${cPill}`, `${chain.chainHtml}'s culture is ${cPill}`), pdxZ(`${chain.chainHtml} 的文化不是 ${cPill}`, `${chain.chainHtml}'s culture is not ${cPill}`));
        }
        if (prop === "region") {
          const srPill = pdxPill("strategicRegion", node.value, ctx);
          return pdxPair2(node, pdxZ(`${chain.chainHtml} 所在战略区域为 ${srPill}`, `${chain.chainHtml}'s strategic region is ${srPill}`), pdxZ(`${chain.chainHtml} 所在战略区域不是 ${srPill}`, `${chain.chainHtml}'s strategic region is not ${srPill}`));
        }
        if (prop === "state_region") {
          const sPill = pdxPill("state", node.value, ctx);
          return pdxPair2(node, pdxZ(`${chain.chainHtml} 所属地域为 ${sPill}`, `${chain.chainHtml}'s state region is ${sPill}`), pdxZ(`${chain.chainHtml} 所属地域不是 ${sPill}`, `${chain.chainHtml}'s state region is not ${sPill}`));
        }
        if (prop.startsWith("relations:")) {
          const whoRaw = prop.slice("relations:".length);
          const whoHtml = pdxCountryRefHtml(whoRaw, ctx);
          const rhsHtml = /^relations_threshold:/i.test(node.value)
            ? pdxFormatRelationsThreshold(node.op, node.value)
            : pdxCompareDynamicRhsHtml(node.op, node.value, ctx);
          return pdxCmpPair(
            node,
            pdxZ(`${chain.chainHtml} 与 ${whoHtml} 的外交关系 ${rhsHtml}`, `${chain.chainHtml}'s relations with ${whoHtml} ${rhsHtml}`),
          );
        }
        const metric = PDX_SCOPED_METRIC_PROPS[prop];
        if (metric) {
          const rhsHtml = pdxCompareDynamicRhsHtml(node.op, node.value, ctx, { pct: Boolean(metric.pct) });
          return pdxCmpPair(
            node,
            pdxZ(`${chain.chainHtml} 的${metric.zh} ${rhsHtml}`, `${chain.chainHtml}'s ${metric.en} ${rhsHtml}`),
          );
        }
        const freeCrop = prop.match(/^free_([a-z0-9_]+)_producing_arable_land$/i);
        if (freeCrop) {
          const gPill = pdxPill("good", freeCrop[1], ctx);
          const rhsHtml = pdxCompareDynamicRhsHtml(node.op, node.value, ctx);
          return pdxCmpPair(
            node,
            pdxZ(`${chain.chainHtml} 可产出 ${gPill} 的空闲耕地 ${rhsHtml}`, `${chain.chainHtml}'s free arable land for ${gPill} ${rhsHtml}`),
          );
        }
      }
    }
    // Scope-chain identity comparison (`c:BRZ.heir ?= ROOT.ruler`, `root.market = top_overlord.market`, `c:TUR ?= owner.civil_war_origin_country`, `c:PRU = target`)
    if ((node.op === "=" || node.op === "?=" || node.op === "==" || node.op === "!=") && (node.key.includes(".") || node.key.includes(":"))) {
      const lhsChain = pdxResolveScopeChainSegments(node.key, ctx);
      const rhsChain = pdxResolveScopeChainSegments(node.value, ctx);
      if (lhsChain && rhsChain) {
        return pdxPair2(
          node,
          pdxZ(`${lhsChain.chainHtml} 为 ${rhsChain.chainHtml}`, `${lhsChain.chainHtml} is ${rhsChain.chainHtml}`),
          pdxZ(`${lhsChain.chainHtml} 不是 ${rhsChain.chainHtml}`, `${lhsChain.chainHtml} is not ${rhsChain.chainHtml}`),
        );
      }
    }
    return undefined;
  });

  // Fallback meta-rule: boolean `scripted_triggers` (`foo_trigger = yes/no`) backed by official static `<key>_tt` localization
  pdxRegisterPairMatcher("trigger", "localized_boolean_scripted_trigger", (node) => {
    if (node.op !== "=" || (node.value !== "yes" && node.value !== "no")) return undefined;
    const ttKey = `${node.key}_tt`;
    if (pdxIsDynamicLoc(ttKey)) return undefined;
    const ttText = pdxLoc(ttKey);
    if (!ttText) return undefined;
    return pdxBool(node, pdxEsc(ttText), pdxZ(`不满足：${pdxEsc(ttText)}`, `Not: ${pdxEsc(ttText)}`));
  });

  function pdxNegateCoaZh(pos) {
    const rules = [
      [/^实行/, "未实行"],
      [/^拥有/, "未拥有"],
      [/^已/, "未"],
      [/^处于/, "未处于"],
      [/^正在/, "未在"],
      [/^使用/, "未使用"],
      [/^采用/, "未采用"],
      [/^控制/, "未控制"],
      [/^属于/, "不属于"],
      [/^包含/, "不包含"],
      [/^(?:为|是)/, "不是"],
    ];
    for (const [re, rep] of rules) {
      if (re.test(pos)) return pos.replace(re, rep);
    }
    return `不满足：${pos}`;
  }

  function pdxNegateCoaEn(pos) {
    const rules = [
      [/^Is\s+/i, "Is not "],
      [/^Has\s+/i, "Does not have "],
      [/^Uses\s+/i, "Does not use "],
      [/^Controls\s+/i, "Does not control "],
    ];
    for (const [re, rep] of rules) {
      if (re.test(pos)) return pos.replace(re, rep);
    }
    return `Does not meet: ${pos}`;
  }

  // Secondary authoritative meta-rule: zero-arg `scripted_triggers` verified in vanilla / VC `common/scripted_triggers/*.txt`
  pdxRegisterPairMatcher("trigger", "coa_and_ideology_scripted_triggers", (node, ctx) => {
    const k = String(node.key || "");
    const coaPair = PDX_COA_TRIGGER_LABELS[k];
    if (coaPair) {
      return pdxBool(
        node,
        pdxZ(coaPair[0], coaPair[1]),
        pdxZ(pdxNegateCoaZh(coaPair[0]), pdxNegateCoaEn(coaPair[1])),
      );
    }
    const ensignTags = PDX_COA_ENSIGN_OVERLORDS[k];
    if (ensignTags) {
      const pills = ensignTags.map((tag) => pdxPill("country", tag, ctx)).join(pdxZ(" 或 ", " or "));
      return pdxBool(
        node,
        pdxZ(`为 ${pills} 辖下附属国并启用宗主旗徽（且未禁用附属国旗帜）`, `Subject of ${pills} with ensign flags enabled`),
        pdxZ(`非 ${pills} 辖下适用宗主旗徽的附属国`, `Not a subject of ${pills} using ensign flag`),
      );
    }
    const ideoMatch = k.match(/^(ideology_[a-z0-9_]+)_valid_trigger$/);
    if (ideoMatch) {
      const aliases = {
        ideology_shojoi_leader: "ideology_shojoi",
        ideology_regenerator_leader: "ideology_regenerator",
      };
      const rawCand = aliases[ideoMatch[1]] || ideoMatch[1];
      const pill = pdxPill("ideology", rawCand, ctx);
      return pdxBool(
        node,
        pdxZ(`满足 ${pill} 意识形态有效条件`, `Meets validity requirements for ${pill}`),
        pdxZ(`不满足 ${pill} 意识形态有效条件`, `Does not meet validity requirements for ${pill}`),
      );
    }
    return undefined;
  });

  pdxRegisterPairMatcher("trigger", "verified_boolean_scripted_trigger", (node) => {
    if (node.op !== "=" || (node.value !== "yes" && node.value !== "no")) return undefined;
    const reg = globalThis.PDX_SCRIPT_LOC?.scriptedTriggers;
    if (!reg || !reg[node.key]) return undefined;
    return pdxBool(
      node,
      pdxZ(`满足脚本条件 ${pdxCode(node.key)}`, `Meets scripted trigger ${pdxCode(node.key)}`),
      pdxZ(`不满足脚本条件 ${pdxCode(node.key)}`, `Does not meet scripted trigger ${pdxCode(node.key)}`),
    );
  });

  // ── Structured Trigger Blocks ──
  const translateAcceptanceBlock = (isState) => (node, ctx) => {
    const zh = pdxIsZh();
    const culPair = pdxFindChildPair(node.children, "culture") || pdxFindChildPair(node.children, "target");
    const valPair = pdxFindChildPair(node.children, "value");
    const rest = node.children.filter((c) => !c.used);
    if (culPair && valPair) {
      const culHtml = pdxCultureTargetHtml(culPair.value, ctx);
      const statusText = pdxAcceptanceTierText(valPair.value);
      const whereZh = isState ? "该地区" : "全国";
      const whereEn = isState ? "State" : "Country";
      const head = zh
        ? `${whereZh}对 ${culHtml} 人群的平均接纳度 ${pdxEsc(pdxOpSymbol(valPair.op))} <strong>${pdxEsc(statusText)}</strong>`
        : `${whereEn} average acceptance of ${culHtml} pops ${pdxEsc(pdxOpSymbol(valPair.op))} <strong>${pdxEsc(statusText)}</strong>`;
      return pdxLeafOrExtraGroup(node, ctx, zh ? "接纳度" : "Acceptance", head, rest);
    }
    return pdxFallbackRawBlock(node, ctx);
  };

  const translateDemoPercentBlock = (entityKind, labelZh, labelEn, inState) => (node, ctx) => {
    const zh = pdxIsZh();
    const tgt = pdxFindChildPair(node.children, "target");
    const val = pdxFindChildPair(node.children, "value");
    const rest = node.children.filter((c) => !c.used);
    if (tgt && val) {
      const pill = entityKind === "culture" ? pdxCultureTargetHtml(tgt.value, ctx) : pdxPill(entityKind, tgt.value, ctx);
      const pct = pdxPercentText(val.value);
      const whereZh = inState ? "该地区" : "全国";
      const whereEn = inState ? "in state" : "in country";
      const head = zh
        ? `${whereZh} ${pill} ${labelZh}占比 ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(pct)}</strong>`
        : `${pill} ${labelEn} share ${whereEn} ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(pct)}</strong>`;
      return pdxLeafOrExtraGroup(node, ctx, zh ? labelZh : labelEn, head, rest);
    }
    return pdxFallbackRawBlock(node, ctx);
  };

  const translatePopFractionBlock = (zhKind, enKind) => (node, ctx) => {
    const zh = pdxIsZh();
    const val = pdxFindChildPair(node.children, "value");
    const cul = pdxFindChildPair(node.children, "culture");
    const rel = pdxFindChildPair(node.children, "religion");
    const pop = pdxFindChildPair(node.children, "pop_type");
    const strata = pdxFindChildPair(node.children, "strata");
    const rest = node.children.filter((c) => !c.used);
    if (val) {
      const filters = [];
      if (cul) filters.push(pdxCultureTargetHtml(cul.value, ctx));
      if (rel) filters.push(pdxPill("religion", rel.value, ctx));
      if (pop) filters.push(pdxPill("popType", pop.value, ctx));
      if (strata) filters.push(pdxCode(strata.value));
      const scopeNote = filters.length ? (zh ? `（限定：${filters.join(" / ")}）` : ` (${filters.join(" / ")})`) : "";
      const pct = pdxPercentText(val.value);
      const head = zh
        ? `${zhKind}占人口比例${scopeNote} ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(pct)}</strong>`
        : `${enKind} fraction${scopeNote} ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(pct)}</strong>`;
      return pdxLeafOrExtraGroup(node, ctx, zh ? zhKind : enKind, head, rest);
    }
    return pdxFallbackRawBlock(node, ctx);
  };

  const translateBuildingGroupLevelsBlock = (isState) => (node, ctx) => {
    const zh = pdxIsZh();
    const typePair = pdxFindChildPair(node.children, "type") || pdxFindChildPair(node.children, "target");
    const valPair = pdxFindChildPair(node.children, "value");
    const rest = node.children.filter((c) => !c.used);
    if (typePair && valPair) {
      const bgPill = pdxPill("buildingGroup", typePair.value, ctx);
      const whereZh = isState ? "该地区" : "全国";
      const whereEn = isState ? "State" : "Country";
      const head = zh
        ? `${whereZh} ${bgPill} 建筑组合计等级 ${pdxCompareText(valPair.op, valPair.value)}`
        : `${whereEn} ${bgPill} building group levels ${pdxCompareText(valPair.op, valPair.value)}`;
      return pdxLeafOrExtraGroup(node, ctx, zh ? "建筑组" : "Building group", head, rest);
    }
    return pdxFallbackRawBlock(node, ctx);
  };

  pdxRegisterBlockRules("trigger", {
    // Transparent wrapper blocks present in raw decision / journal / event sections
    is_shown(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    is_shown_when_inactive(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    possible(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    complete(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    fail(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    invalid(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    trigger(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },

    formation_army_unit_type_fraction(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const unitPill = pdxPill("military", tgt.value, ctx);
        const pct = pdxPercentText(val.value);
        const head = zh
          ? `编队中 ${unitPill} 兵种占比 ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(pct)}</strong>`
          : `Formation ${unitPill} unit share ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(pct)}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "编队兵种" : "Unit share", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    country_army_unit_type_fraction(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const unitPill = pdxPill("military", tgt.value, ctx);
        const pct = pdxPercentText(val.value);
        const head = zh
          ? `全国陆军中 ${unitPill} 兵种占比 ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(pct)}</strong>`
          : `National army ${unitPill} unit share ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(pct)}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "陆军兵种" : "Army share", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    country_navy_unit_type_fraction(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const unitPill = pdxPill("military", tgt.value, ctx);
        const pct = pdxPercentText(val.value);
        const head = zh
          ? `全国海军中 ${unitPill} 舰种占比 ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(pct)}</strong>`
          : `National navy ${unitPill} unit share ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(pct)}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "海军舰种" : "Navy share", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    country_average_culture_pop_acceptance: translateAcceptanceBlock(false),
    state_average_culture_pop_acceptance: translateAcceptanceBlock(true),
    culture_percent_state: translateDemoPercentBlock("culture", "文化", "culture", true),
    culture_percent_country: translateDemoPercentBlock("culture", "文化", "culture", false),
    religion_percent_state: translateDemoPercentBlock("religion", "宗教", "religion", true),
    religion_percent_country: translateDemoPercentBlock("religion", "宗教", "religion", false),
    pop_type_percent_state: translateDemoPercentBlock("popType", "职业人群", "pop type", true),
    pop_type_percent_country: translateDemoPercentBlock("popType", "职业人群", "pop type", false),
    radical_fraction: translatePopFractionBlock("激进派", "Radical"),
    loyalist_fraction: translatePopFractionBlock("效忠派", "Loyalist"),
    country_has_building_group_levels: translateBuildingGroupLevelsBlock(false),
    state_has_building_group_levels: translateBuildingGroupLevelsBlock(true),
    market_trade_reliance(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (val) {
        const targetHtml = tgt ? (pdxResolveScopeChainSegments(tgt.value, ctx)?.chainHtml || pdxCountryRefHtml(tgt.value, ctx)) : "";
        const head = targetHtml
          ? (zh
            ? `对 ${targetHtml} 的市场贸易依赖度 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`
            : `Market trade reliance on ${targetHtml} ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`)
          : (zh
            ? `对外市场贸易依赖度 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`
            : `Market external trade reliance ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`);
        return pdxLeafOrExtraGroup(node, ctx, zh ? "贸易依赖" : "Trade reliance", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    num_country_casualties(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (val) {
        const whoHtml = tgt ? pdxCountryRefHtml(tgt.value, ctx) : pdxZ("参战国", "country");
        const head = zh
          ? `该战争中 ${whoHtml} 的伤亡人数 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`
          : `War casualties of ${whoHtml} ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "战争伤亡" : "Casualties", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    leverage_advantage(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const targetHtml = pdxResolveScopeChainSegments(tgt.value, ctx)?.chainHtml || pdxCountryRefHtml(tgt.value, ctx);
        const head = zh
          ? `相对 ${targetHtml} 的国家集团影响优势 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`
          : `Power bloc leverage advantage over ${targetHtml} ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "集团影响" : "Leverage", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    has_strategic_region_interest_tier(node, ctx) {
      const zh = pdxIsZh();
      const reg = pdxFindChildPair(node.children, "strategic_region") || pdxFindChildPair(node.children, "region") || pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value") || pdxFindChildPair(node.children, "tier");
      const rest = node.children.filter((c) => !c.used);
      if (reg) {
        const regPill = pdxPill("strategicRegion", reg.value, ctx);
        const tierNote = val ? ` ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}` : "";
        const head = zh
          ? `在 ${regPill} 拥有战略利益层级${tierNote}`
          : `Strategic region interest tier in ${regPill}${tierNote}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "战略利益" : "Interest", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    political_strength_share(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const popPair = pdxFindChildPair(node.children, "pop_type");
      const strataPair = pdxFindChildPair(node.children, "strata");
      const val = pdxFindChildPair(node.children, "value");
      const valBlock = val ? null : pdxFindChildBlock(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (val || valBlock) {
        const whoParts = [];
        if (tgt) whoParts.push(pdxPill("interestGroup", tgt.value, ctx));
        if (popPair) whoParts.push(pdxPill("popType", popPair.value, ctx));
        if (strataPair) {
          const st = PDX_STRATA_LABELS[String(strataPair.value || "").toLowerCase()];
          whoParts.push(`<strong>${pdxEsc(st ? pdxZ(st.zh, st.en) : strataPair.value)}</strong>`);
        }
        const who = whoParts.length ? `${whoParts.join(" / ")} ` : "";
        let rhsHtml = "";
        if (val) {
          rhsHtml = pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true });
        } else if (valBlock) {
          const formulaHtml = pdxSummarizeValueBlock(valBlock, ctx);
          rhsHtml = `${pdxEsc(pdxOpSymbol(valBlock.op))} <strong>(${formulaHtml})</strong>`;
        }
        const head = zh
          ? `${who}政治力量占比 ${rhsHtml}`
          : `${who}political strength share ${rhsHtml}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "政治力量" : "Strength", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    gdp_ownership_ratio(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (val) {
        const who = tgt ? pdxCountryRefHtml(tgt.value, ctx) : pdxZ("该国", "target");
        const head = zh
          ? `${who} 持有的本国 GDP 产权占比 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`
          : `Share of GDP owned by ${who} ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "外资占比" : "GDP ownership", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    army_mobilization_option_fraction(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const optPill = pdxPill("military", tgt.value, ctx);
        const head = zh
          ? `启用动员选项 ${optPill} 的陆军比例 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`
          : `Fraction of army with mobilization option ${optPill} ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "动员选项" : "Mobilization", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    state_religious_acceptance(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target") || pdxFindChildPair(node.children, "religion");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const relPill = pdxPill("religion", tgt.value, ctx);
        const relTier = PDX_RELIGIOUS_ACCEPTANCE_MAP[String(val.value || "").toLowerCase()];
        const tierLabel = relTier ? pdxZ(relTier.zh, relTier.en) : (pdxLoc(val.value) || pdxAcceptanceTierText(val.value));
        const head = zh
          ? `该地区对 ${relPill} 的宗教接纳度 ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(tierLabel)}</strong>`
          : `State religious acceptance of ${relPill} ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(tierLabel)}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "宗教接纳" : "Acceptance", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    country_average_religious_acceptance(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target") || pdxFindChildPair(node.children, "religion");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const relPill = pdxPill("religion", tgt.value, ctx);
        const relTier = PDX_RELIGIOUS_ACCEPTANCE_MAP[String(val.value || "").toLowerCase()];
        const tierLabel = relTier ? pdxZ(relTier.zh, relTier.en) : (pdxLoc(val.value) || pdxAcceptanceTierText(val.value));
        const head = zh
          ? `全国对 ${relPill} 的平均宗教接纳度 ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(tierLabel)}</strong>`
          : `Country average religious acceptance of ${relPill} ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(tierLabel)}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "宗教接纳" : "Acceptance", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    market_production_share(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const who = pdxCountryRefHtml(tgt.value, ctx);
        const head = zh
          ? `${who} 在该市场中的商品生产占比 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`
          : `Market production share of ${who} ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "市场产量" : "Market share", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    market_imports_reliance(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const ch = pdxResolveScopeChainSegments(tgt.value, ctx);
        const who = ch ? ch.chainHtml : pdxCountryRefHtml(tgt.value, ctx);
        const head = zh
          ? `对 ${who} 的市场进口依赖度 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`
          : `Market import reliance on ${who} ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "进口依赖" : "Import reliance", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    state_has_building_type_levels(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target") || pdxFindChildPair(node.children, "type");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const bPill = pdxPill("building", tgt.value, ctx);
        const head = zh
          ? `该地区 ${bPill} 等级 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`
          : `State ${bPill} levels ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "建筑等级" : "Building levels", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    should_set_wargoal(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (val) {
        const ch = tgt ? pdxResolveScopeChainSegments(tgt.value, ctx) : null;
        const tgtHtml = ch ? ch.chainHtml : (tgt ? pdxCode(tgt.value) : pdxZ("该外交博弈", "the diplomatic play"));
        const isYes = val.value !== "no";
        const head = isYes
          ? pdxZ(`仍需在 ${tgtHtml} 中设定主要战争目标`, `Still needs to set a primary war goal in ${tgtHtml}`)
          : pdxZ(`已在 ${tgtHtml} 中设定好战争目标`, `Has set war goal in ${tgtHtml}`);
        return pdxLeafOrExtraGroup(node, ctx, zh ? "战争目标" : "War goal", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    current_career_length(node, ctx) {
      const zh = pdxIsZh();
      const rolePair = pdxFindChildPair(node.children, "role");
      const yearsPair = pdxFindChildPair(node.children, "years");
      const monthsPair = pdxFindChildPair(node.children, "months");
      const daysPair = pdxFindChildPair(node.children, "days");
      const rest = node.children.filter((c) => !c.used);
      const roleKey = (rolePair?.value || "").replace(/^character_role_/, "");
      const roleText = rolePair ? (pdxLoc(rolePair.value) || pdxLoc(`concept_${roleKey}`) || pdxPrettyKey(roleKey)) : "";
      const durPair = yearsPair || monthsPair || daysPair;
      const unitZh = yearsPair ? "年" : monthsPair ? "个月" : "天";
      const unitEn = yearsPair ? "years" : monthsPair ? "months" : "days";
      if (durPair) {
        const opSym = durPair.op === "=" ? "≥" : pdxOpSymbol(durPair.op);
        const head = zh
          ? `担任${roleText ? `「<strong>${pdxEsc(roleText)}</strong>」` : "当前职务"}时长 ${pdxEsc(opSym)} <strong>${pdxEsc(durPair.value)} ${unitZh}</strong>`
          : `Current tenure${roleText ? ` as <strong>${pdxEsc(roleText)}</strong>` : ""} ${pdxEsc(opSym)} <strong>${pdxEsc(durPair.value)} ${unitEn}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "任职时长" : "Tenure", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    gdp(node, ctx) {
      const zh = pdxIsZh();
      if (/^(?:<|<=|>|>=|!=|==)$/.test(node.op || "")) {
        const formulaHtml = pdxSummarizeValueBlock(node, ctx);
        return pdxLeaf(
          node,
          zh
            ? `国内生产总值（GDP） ${pdxEsc(pdxOpSymbol(node.op))} <strong>(${formulaHtml})</strong>`
            : `GDP ${pdxEsc(pdxOpSymbol(node.op))} <strong>(${formulaHtml})</strong>`,
        );
      }
      const val = pdxFindChildPair(node.children, "value");
      const valBlock = val ? null : pdxFindChildBlock(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (val || valBlock) {
        const rhsHtml = val
          ? pdxCompareDynamicRhsHtml(val.op, val.value, ctx)
          : `${pdxEsc(pdxOpSymbol(valBlock.op))} <strong>(${pdxSummarizeValueBlock(valBlock, ctx)})</strong>`;
        const head = zh
          ? `国内生产总值（GDP） ${rhsHtml}`
          : `GDP ${rhsHtml}`;
        return pdxLeafOrExtraGroup(node, ctx, "GDP", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    country_has_springtime_revolution(node, ctx) {
      const zh = pdxIsZh();
      const thPair = pdxFindChildPair(node.children, "THRESHOLD");
      const rest = node.children.filter((c) => !c.used);
      const pctNote = thPair ? ` ≥ <strong>${pdxEsc(pdxPercentText(thPair.value))}</strong>` : "";
      const head = zh
        ? `爆发「民族之春」革命内战（进度${pctNote}）`
        : `Experiencing a Springtime of the Peoples revolution (progress${pctNote})`;
      return pdxLeafOrExtraGroup(node, ctx, zh ? "革命" : "Revolution", head, rest);
    },
    levels_owned_by_country(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const who = pdxCountryRefHtml(tgt.value, ctx);
        const head = zh
          ? `由 ${who} 持有的建筑等级 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`
          : `Building levels owned by ${who} ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "持股等级" : "Owned levels", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    has_treaty_foreign_investment_rights_with(node, ctx) {
      const zh = pdxIsZh();
      const tgt = pdxFindChildPair(node.children, "TARGET") || pdxFindChildPair(node.children, "target");
      const rest = node.children.filter((c) => !c.used);
      if (tgt) {
        const who = pdxCountryRefHtml(tgt.value, ctx);
        return pdxLeafOrExtraGroup(
          node,
          ctx,
          zh ? "投资权" : "Investment",
          zh ? `与 ${who} 签有外国投资权条约` : `Has a Foreign Investment Rights treaty with ${who}`,
          rest,
          zh ? `未与 ${who} 签有外国投资权条约` : `Does not have a Foreign Investment Rights treaty with ${who}`,
        );
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    institution_investment_level(node, ctx) {
      const zh = pdxIsZh();
      const inst = pdxFindChildPair(node.children, "institution");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (inst && val) {
        const instPill = pdxPill("institution", inst.value, ctx);
        const head = zh
          ? `机构 ${instPill} 投资等级 ${pdxCompareText(val.op, val.value)}`
          : `Institution ${instPill} investment level ${pdxCompareText(val.op, val.value)}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "机构" : "Institution", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    has_diplomatic_pact(node, ctx) {
      const zh = pdxIsZh();
      const who = pdxFindChildPair(node.children, "who");
      const type = pdxFindChildPair(node.children, "type");
      const isInit = pdxFindChildPair(node.children, "is_initiator");
      const rest = node.children.filter((c) => !c.used);
      if (who && type) {
        const whoHtml = pdxCountryRefHtml(who.value, ctx);
        const pactPill = pdxPill("diplomaticAction", type.value, ctx);
        const roleNote = isInit
          ? (isInit.value === "yes" ? pdxZ("（作为发起方）", " (as initiator)") : pdxZ("（作为目标方）", " (as target)"))
          : "";
        return pdxLeafOrExtraGroup(
          node,
          ctx,
          zh ? "外交条约" : "Diplomatic pact",
          zh ? `与 ${whoHtml} 存在外交条约 ${pactPill}${roleNote}` : `Has diplomatic pact ${pactPill} with ${whoHtml}${roleNote}`,
          rest,
          zh ? `与 ${whoHtml} 不存在外交条约 ${pactPill}${roleNote}` : `Does not have diplomatic pact ${pactPill} with ${whoHtml}${roleNote}`,
        );
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    state_has_decree_variant(node, ctx) {
      const zh = pdxIsZh();
      const type = pdxFindChildPair(node.children, "type") || pdxFindChildPair(node.children, "decree") || pdxFindChildPair(node.children, "DECREE");
      const rest = node.children.filter((c) => !c.used);
      if (type) {
        const decPill = pdxPill("decree", type.value, ctx);
        return pdxLeafOrExtraGroup(
          node,
          ctx,
          zh ? "法令" : "Decree",
          zh ? `该地区已颁布法令 ${decPill}` : `State has decree ${decPill}`,
          rest,
          zh ? `该地区未颁布法令 ${decPill}` : `State lacks decree ${decPill}`,
        );
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    is_production_method_active(node, ctx) {
      const zh = pdxIsZh();
      const bType = pdxFindChildPair(node.children, "building_type");
      const pm = pdxFindChildPair(node.children, "production_method");
      const rest = node.children.filter((c) => !c.used);
      if (bType && pm) {
        const bPill = pdxPill("building", bType.value, ctx);
        const pmPill = pdxPill("productionMethod", pm.value, ctx);
        return pdxLeafOrExtraGroup(
          node,
          ctx,
          zh ? "生产方式" : "Production method",
          zh ? `${bPill} 已启用生产方式 ${pmPill}` : `${bPill} uses production method ${pmPill}`,
          rest,
          zh ? `${bPill} 未启用生产方式 ${pmPill}` : `${bPill} does not use production method ${pmPill}`,
        );
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    has_attitude(node, ctx) {
      const zh = pdxIsZh();
      const who = pdxFindChildPair(node.children, "who");
      const att = pdxFindChildPair(node.children, "attitude");
      const rest = node.children.filter((c) => !c.used);
      if (who && att) {
        const whoHtml = pdxCountryRefHtml(who.value, ctx);
        const attPair = PDX_AI_ATTITUDE_LABELS[String(att.value || "").toLowerCase()];
        const attLabel = attPair ? pdxZ(attPair.zh, attPair.en) : (pdxLoc(att.value) || pdxPrettyKey(att.value));
        return pdxLeafOrExtraGroup(
          node,
          ctx,
          zh ? "外交态度" : "Attitude",
          zh ? `对 ${whoHtml} 的态度为 <strong>${pdxEsc(attLabel)}</strong>` : `Attitude toward ${whoHtml} is <strong>${pdxEsc(attLabel)}</strong>`,
          rest,
          zh ? `对 ${whoHtml} 的态度不是 <strong>${pdxEsc(attLabel)}</strong>` : `Attitude toward ${whoHtml} is not <strong>${pdxEsc(attLabel)}</strong>`,
        );
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    scripted_bar_progress(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const valPair = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (namePair && valPair) {
        const barLabel = pdxLoc(namePair.value) || pdxPrettyKey(namePair.value);
        const head = zh
          ? `进度条「${pdxEsc(barLabel)}」进度 ${pdxCompareText(valPair.op, valPair.value)}`
          : `Progress bar "${pdxEsc(barLabel)}" ${pdxCompareText(valPair.op, valPair.value)}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "进度条" : "Progress bar", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    calc_true_if(node, ctx) {
      const zh = pdxIsZh();
      const amt = pdxFindChildPair(node.children, "amount");
      const items = pdxRunStatements(node.children, ctx, "tally");
      const head = amt
        ? pdxZ(`以下条件成立数量 ${pdxCompareText(amt.op, amt.value)}：`, `Number of matching conditions ${pdxCompareText(amt.op, amt.value)}:`)
        : pdxZ("统计满足的条件数：", "Matching conditions:");
      return pdxGroup(zh ? "满足数" : "Count", head, items, { tone: "or", line: node.line, endLine: node.endLine });
    },

    can_create_treaty(node, ctx) {
      const zh = pdxIsZh();
      const firstPair = pdxFindChildPair(node.children, "first_country");
      const secondPair = pdxFindChildPair(node.children, "second_country");
      pdxFindChildPair(node.children, "is_draft");
      const bindBlock = pdxFindChildBlock(node.children, "binding_period");
      const articlesBlock = pdxFindChildBlock(node.children, "articles_to_create");
      let bindNote = "";
      if (bindBlock) {
        const dP = pdxFindChildPair(bindBlock.children, "days");
        const mP = pdxFindChildPair(bindBlock.children, "months");
        const yP = pdxFindChildPair(bindBlock.children, "years");
        bindNote = pdxFormatDurationNote([
          dP ? pdxFormatDurationUnit(dP.value, "days") : "",
          mP ? pdxFormatDurationUnit(mP.value, "months") : "",
          yP ? pdxFormatDurationUnit(yP.value, "years") : "",
        ]);
        bindBlock.children.forEach(pdxMarkAll);
      }
      const artItems = [];
      if (articlesBlock) {
        for (const ab of articlesBlock.children || []) {
          if (ab.kind === "block") {
            ab.used = true;
            const artPair = pdxFindChildPair(ab.children, "article") || pdxFindChildPair(ab.children, "type");
            const srcPair = pdxFindChildPair(ab.children, "source_country");
            const tgtPair = pdxFindChildPair(ab.children, "target_country");
            const inputsBlock = pdxFindChildBlock(ab.children, "inputs");
            const inputParts = [];
            if (inputsBlock) {
              for (const inp of inputsBlock.children || []) {
                const subNodes = inp.kind === "block" ? (inp.children || []) : [inp];
                inp.used = true;
                for (const sub of subNodes) {
                  sub.used = true;
                  if (sub.kind === "pair") {
                    if (sub.key === "goods") inputParts.push(pdxPill("good", sub.value, ctx));
                    else if (sub.key === "state_region" || sub.key === "state") inputParts.push(pdxPill("state", sub.value, ctx));
                    else if (sub.key === "strategic_region") inputParts.push(pdxPill("strategicRegion", sub.value, ctx));
                    else if (sub.key === "company") inputParts.push(pdxPill("company", sub.value, ctx));
                    else if (sub.key === "building_type") inputParts.push(pdxPill("building", sub.value, ctx));
                    else if (sub.key === "law") inputParts.push(pdxPill("law", sub.value, ctx));
                    else if (sub.key === "quantity") inputParts.push(pdxZ(`数量 <strong>${pdxEsc(sub.value)}</strong>`, `qty <strong>${pdxEsc(sub.value)}</strong>`));
                  }
                }
                if (inp.kind === "block") inp.children.forEach(pdxMarkAll);
              }
            }
            ab.children.forEach(pdxMarkAll);
            if (artPair) {
              const p = pdxPill("article", artPair.value, ctx);
              const meta = [];
              if (srcPair && tgtPair) meta.push(`${pdxCountryRefHtml(srcPair.value, ctx)} → ${pdxCountryRefHtml(tgtPair.value, ctx)}`);
              if (inputParts.length) meta.push(inputParts.join(" · "));
              const metaNote = meta.length ? (zh ? `（${meta.join("，")}）` : ` (${meta.join(", ")})`) : "";
              artItems.push(pdxLeaf(ab, `${p}${metaNote}`));
            }
          } else {
            pdxMarkAll(ab);
          }
        }
      }
      const rest = pdxRunStatements(node.children.filter((c) => !c.used), ctx, "and");
      const parties = firstPair && secondPair ? `${pdxCountryRefHtml(firstPair.value, ctx)} ${zh ? "与" : "&"} ${pdxCountryRefHtml(secondPair.value, ctx)}` : "";
      const head = zh ? `满足缔结条约条件${parties ? `（${parties}）` : ""}${bindNote}` : `Can create treaty${parties ? ` (${parties})` : ""}${bindNote}`;
      const sub = [...artItems, ...rest];
      if (!sub.length) return pdxLeaf(node, head);
      return pdxGroup(zh ? "条约可行性" : "Treaty", `${head}${zh ? "：" : ":"}`, sub, { line: node.line, endLine: node.endLine });
    },

    can_create_diplomatic_pact(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target") || pdxFindChildPair(node.children, "who") || pdxFindChildPair(node.children, "country");
      const type = pdxFindChildPair(node.children, "type");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && type) {
        const who = pdxCountryRefHtml(tgt.value, ctx);
        const pactPill = pdxPill("diplomaticAction", type.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("外交条约", "Diplomatic pact"), pdxZ(`可与 ${who} 建立外交条约 ${pactPill}`, `Can create diplomatic pact ${pactPill} with ${who}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    can_take_on_scaled_debt(node, ctx) {
      const who = pdxFindChildPair(node.children, "who");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (who && val) {
        const whoHtml = pdxCountryRefHtml(who.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("承担债务", "Debt"), pdxZ(`有能力承担 ${whoHtml} 的债务（比例 ${pdxEsc(pdxPercentText(val.value))}）`, `Can take on ${whoHtml}'s scaled debt (${pdxEsc(pdxPercentText(val.value))})`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    formation_ship_type_fraction(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const shipPill = pdxPill("military", tgt.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("舰队编制", "Fleet"), pdxZ(`编队中 ${shipPill} 占比 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`, `Formation ${shipPill} share ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    country_ship_type_fraction(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const shipPill = pdxPill("military", tgt.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("海军构成", "Navy"), pdxZ(`全国海军中 ${shipPill} 占比 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`, `National ${shipPill} share ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    has_war_support(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const who = pdxCountryRefHtml(tgt.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("战争支持", "War support"), pdxZ(`${who} 的战争支持度 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`, `${who} war support ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    has_war_support_change(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const who = pdxCountryRefHtml(tgt.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("战争支持", "War support"), pdxZ(`${who} 的战争支持度变化 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`, `${who} war support change ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    num_country_dead(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const who = pdxCountryRefHtml(tgt.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("战争阵亡", "Casualties"), pdxZ(`${who} 在战争中的阵亡人数 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`, `${who} war dead ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    character_acceptance(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const who = pdxCountryRefHtml(tgt.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("角色接纳度", "Acceptance"), pdxZ(`角色在 ${who} 的文化接纳度 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`, `Character's acceptance in ${who} ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    state_cultural_acceptance(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const cul = pdxCultureTargetHtml(tgt.value, ctx);
        const tier = PDX_ACCEPTANCE_STATUS[val.value];
        const rhs = tier ? `${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(pdxZ(`${tier.zh}（${tier.score}）`, `${tier.en} (${tier.score})`))}</strong>` : pdxCompareDynamicRhsHtml(val.op, val.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("文化接纳", "Acceptance"), pdxZ(`该地区对 ${cul} 的文化接纳度 ${rhs}`, `State cultural acceptance of ${cul} ${rhs}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    state_average_religion_pop_acceptance(node, ctx) {
      const rel = pdxFindChildPair(node.children, "religion");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (rel && val) {
        const rHtml = pdxFormatExtEntity("religion", rel.value, ctx);
        const rhs = pdxCompareDynamicRhsHtml(val.op, val.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("宗教接纳", "Acceptance"), pdxZ(`该地区信仰 ${rHtml} 人群的平均接纳度 ${rhs}`, `State average acceptance of ${rHtml} pops ${rhs}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    remaining_undepleted(node, ctx) {
      const type = pdxFindChildPair(node.children, "type");
      const amt = pdxFindChildPair(node.children, "amount");
      const rest = node.children.filter((c) => !c.used);
      if (type && amt) {
        const bPill = pdxPill("building", type.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("剩余资源", "Resources"), pdxZ(`${bPill} 剩余未开采资源槽位 ${pdxCompareDynamicRhsHtml(amt.op, amt.value, ctx)}`, `Remaining undepleted ${bPill} slots ${pdxCompareDynamicRhsHtml(amt.op, amt.value, ctx)}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    market_trade(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const tgtHtml = pdxFormatExtEntity("market", tgt.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("市场贸易", "Market trade"), pdxZ(`与 ${tgtHtml} 的市场贸易额 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`, `Market trade with ${tgtHtml} ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    market_imports(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const goods = pdxFindChildPair(node.children, "goods");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (val) {
        const gHtml = goods ? pdxPill("good", goods.value, ctx) : pdxZ("商品", "goods");
        const fromHtml = tgt ? pdxZ(`从 ${pdxFormatExtEntity("market", tgt.value, ctx)} `, `from ${pdxFormatExtEntity("market", tgt.value, ctx)} `) : "";
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("市场进口", "Imports"), pdxZ(`${fromHtml}进口 ${gHtml} 数量 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`, `Imports of ${gHtml} ${fromHtml}${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    market_exports(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const goods = pdxFindChildPair(node.children, "goods");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (val) {
        const gHtml = goods ? pdxPill("good", goods.value, ctx) : pdxZ("商品", "goods");
        const toHtml = tgt ? pdxZ(`向 ${pdxFormatExtEntity("market", tgt.value, ctx)} `, `to ${pdxFormatExtEntity("market", tgt.value, ctx)} `) : "";
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("市场出口", "Exports"), pdxZ(`${toHtml}出口 ${gHtml} 数量 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`, `Exports of ${gHtml} ${toHtml}${pdxCompareDynamicRhsHtml(val.op, val.value, ctx)}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    market_imports_reliance(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const goods = pdxFindChildPair(node.children, "goods");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (val) {
        const gHtml = goods ? pdxPill("good", goods.value, ctx) : pdxZ("商品", "goods");
        const fromHtml = tgt ? pdxZ(`对 ${pdxFormatExtEntity("market", tgt.value, ctx)} 的`, `on ${pdxFormatExtEntity("market", tgt.value, ctx)} for `) : "";
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("进口依赖", "Import reliance"), pdxZ(`${fromHtml}${gHtml} 进口依赖度 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`, `Import reliance ${fromHtml}${gHtml} ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    ig_state_pol_strength_share(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgt && val) {
        const igHtml = pdxFormatExtEntity("interestGroup", tgt.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("地区政治力量", "State clout"), pdxZ(`${igHtml} 在该地区的政治力量占比 ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`, `${igHtml} political strength share in state ${pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true })}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    is_target_in_variable_list(node, ctx) {
      const nameP = pdxFindChildPair(node.children, "name");
      const tgtP = pdxFindChildPair(node.children, "target");
      const rest = node.children.filter((c) => !c.used);
      if (nameP && tgtP) {
        const tgtHtml = pdxFormatExtEntity("interestGroup", tgtP.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("变量列表", "List"), pdxZ(`${tgtHtml} 在变量列表 ${pdxCode(nameP.value)} 中`, `${tgtHtml} is in variable list ${pdxCode(nameP.value)}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    is_supporting_unification_candidate(node, ctx) {
      const who = pdxFindChildPair(node.children, "who");
      const frm = pdxFindChildPair(node.children, "country_formation");
      const rest = node.children.filter((c) => !c.used);
      if (who && frm) {
        const whoHtml = pdxCountryRefHtml(who.value, ctx);
        const frmHtml = pdxCountryRefHtml(frm.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("统一支持", "Unification"), pdxZ(`支持 ${whoHtml} 成为 ${frmHtml} 的统一候选国`, `Supports ${whoHtml} as unification candidate for ${frmHtml}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    cultural_renaissance_fervor_is_high(node, ctx) {
      const cul = pdxFindChildPair(node.children, "CULTURE") || pdxFindChildPair(node.children, "culture");
      const rest = node.children.filter((c) => !c.used);
      if (cul) {
        const cPill = pdxCultureTargetHtml(cul.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("文化复兴", "Renaissance"), pdxZ(`${cPill} 文化热情处于高位`, `${cPill} cultural fervor is high`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    je_tsarpoints_can_suppress_culture(node, ctx) {
      const cul = pdxFindChildPair(node.children, "CULTURE") || pdxFindChildPair(node.children, "culture");
      pdxFindChildPair(node.children, "CULTURE_KEY");
      const rest = node.children.filter((c) => !c.used);
      if (cul) {
        const cPill = pdxCultureTargetHtml(cul.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("皇帝谕令", "Tsar's Agenda"), pdxZ(`当前可通过「皇帝谕令」打压 ${cPill} 文化`, `Can suppress ${cPill} culture via Tsar's Agenda`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    has_treaty_trade_privilege_with(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "TARGET") || pdxFindChildPair(node.children, "target");
      const rest = node.children.filter((c) => !c.used);
      if (tgt) {
        const who = pdxCountryRefHtml(tgt.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("贸易特权", "Trade privilege"), pdxZ(`与 ${who} 签有贸易特权条约`, `Has Trade Privilege treaty with ${who}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    harvest_condition_intensity(node, ctx) {
      const tgt = pdxFindChildPair(node.children, "target");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (val) {
        const tgtHtml = tgt ? pdxFormatExtEntity("country", tgt.value, ctx) : "";
        const leadZh = tgtHtml ? `对 ${tgtHtml} 的收成影响强度` : "收成影响强度";
        const leadEn = tgtHtml ? `Harvest condition intensity in ${tgtHtml}` : "Harvest condition intensity";
        const cmp = pdxCompareDynamicRhsHtml(val.op, val.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("收成强度", "Harvest intensity"), pdxZ(`${leadZh} ${cmp}`, `${leadEn} ${cmp}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    num_investments_of_type(node, ctx) {
      const typeP = pdxFindChildPair(node.children, "type");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (typeP && val) {
        const bPill = pdxPill("building", typeP.value, ctx);
        const cmp = pdxCompareDynamicRhsHtml(val.op, val.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("对外投资", "Foreign investment"), pdxZ(`在外国投资的 ${bPill} 总等级 ${cmp}`, `Foreign-invested ${bPill} levels ${cmp}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    market_prestige_goods_export_share(node, ctx) {
      const typeP = pdxFindChildPair(node.children, "type");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (typeP && val) {
        const pgPill = pdxPill("good", typeP.value, ctx);
        const cmp = pdxCompareDynamicRhsHtml(val.op, val.value, ctx, { pct: true });
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("名贵出口占比", "Prestige export share"), pdxZ(`名贵商品 ${pgPill} 市场出口占比 ${cmp}`, `Market export share of ${pgPill} ${cmp}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    market_prestige_goods_exports(node, ctx) {
      const typeP = pdxFindChildPair(node.children, "type");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (typeP && val) {
        const pgPill = pdxPill("good", typeP.value, ctx);
        const cmp = pdxCompareDynamicRhsHtml(val.op, val.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("名贵出口量", "Prestige exports"), pdxZ(`名贵商品 ${pgPill} 市场出口量 ${cmp}`, `Market exports of ${pgPill} ${cmp}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
  });

  // Dynamic `any_*` quantified trigger iterator matcher (runs only if not handled by specialized exact rules like `any_scope_state`)
  pdxRegisterBlockMatcher("trigger", "quantified_any_iterator", (node, ctx) => {
    const spec = PDX_ANY_ITERATOR_SPECS[node.key];
    if (spec) return pdxTranslateQuantifiedAnyBlock(node, ctx, spec);
    const geoCountryMatch = node.key.match(/^any_country_in_([a-z0-9_]+)$/);
    if (geoCountryMatch) {
      const geoPill = pdxPill("geographicRegion", `geographic_region_${geoCountryMatch[1]}`, ctx);
      return pdxTranslateQuantifiedAnyBlock(node, ctx, {
        scope: "foreignCountry",
        badge: ["区域国家", "Region country"],
        zh: `位于 ${geoPill} 内的国家`,
        en: `country in ${geoPill}`,
      });
    }
    const geoRegionMatch = node.key.match(/^any_state_region_in_([a-z0-9_]+)$/);
    if (geoRegionMatch) {
      const geoPill = pdxPill("geographicRegion", `geographic_region_${geoRegionMatch[1]}`, ctx);
      return pdxTranslateQuantifiedAnyBlock(node, ctx, {
        scope: "stateRegion",
        badge: ["区域地域", "State region"],
        zh: `位于 ${geoPill} 内的地域`,
        en: `state region in ${geoPill}`,
      });
    }
    return undefined;
  });
}

pdxRegisterExtendedTriggerRules();

export {
  pdxPercentText,
  pdxAcceptanceTierText,
  pdxCultureTargetHtml,
};
