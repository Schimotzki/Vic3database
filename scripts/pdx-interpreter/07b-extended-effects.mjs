/*
 * Pdx Interpreter v3 — Module 07b: Extended Cross-Board Effect Rules & Effect Iterators
 *
 * Expands Effect modality coverage across Decisions (`when_taken`), Journal Entries (`on_complete` /
 * `on_fail` / `on_timeout` / outcomes), Events (`immediate` / `option`), Law Amendments, and Characters:
 *  - Scope saving, tooltips, notifications, variables (`change_variable` / `clamp_variable` with inline formulas)
 *  - Diplomacy (`change_relations`, `create_diplomatic_catalyst`, `change_appeasement`, claims, state ownership)
 *  - Laws & politics (`activate_law`, `add_enactment_modifier`, `add_amendment`, `add_momentum`)
 *  - Pops, journals & characters (`add_loyalists`, `add_radicals_in_state`, `add_journal_entry`, `add_progress`,
 *    `create_character`, `kill_character`, `set_temporary_event_immortality`)
 *  - Event `option` blocks (cleanly separating option premise `trigger`, `ai_chance` weight summary & effects)
 *  - Universal `every_*` / `random_*` / `ordered_*` effect iterators (preserving `limit`, `order_by`, `position`, `max`)
 */
import {
  pdxFindChildBlock,
  pdxFindChildPair,
  pdxMarkAll,
} from "./01-parser.mjs";
import {
  PDX_AI_SECRET_GOAL_LABELS,
  pdxAllTrivial,
  pdxBool,
  pdxCode,
  pdxEsc,
  pdxFormatDurationNote,
  pdxFormatDurationUnit,
  pdxFormatRadicalsValue,
  pdxGroup,
  pdxIsDynamicLoc,
  pdxIsZh,
  pdxLeaf,
  pdxLoc,
  pdxLowerEnClause,
  pdxNumberText,
  pdxOpSymbol,
  pdxRoleLabel,
  pdxZ,
} from "./02-tables-and-i18n.mjs";
import {
  PDX_MODES,
  pdxChildCtx,
  pdxCountryRefHtml,
  pdxDynamicEntityRefHtml,
  pdxLinkifyTextWithEntitiesHtml,
  pdxLookupLocEntities,
  pdxOptionModifierEffectsNoteHtml,
  pdxPill,
  pdxPrettyKey,
} from "./03-context-and-pills.mjs";
import {
  pdxRegisterBlockMatcher,
  pdxRegisterBlockRules,
  pdxRegisterPairMatcher,
  pdxRegisterPairRules,
  pdxRunStatements,
} from "./04-rule-registry.mjs";
import {
  pdxFallbackRawBlock,
  pdxLeafOrExtraGroup,
} from "./05-trigger-leaf-and-flow.mjs";
import {
  pdxResolveScopeChainSegments,
} from "./06-domain-flattening.mjs";
import {
  PDX_WEIGHT_OP_KEYS,
  pdxFormatFormulaOperand,
  pdxSignedValue,
  pdxSummarizeInlineValueBlock,
} from "./07-effect-and-weight.mjs";

const PDX_EFFECT_ITERATOR_TARGETS = {
  interest_group: { scope: "ig", badge: ["集团", "IG"], zh: "利益集团", en: "interest group" },
  scope_state: { scope: "state", badge: ["地区", "State"], zh: "本国地区", en: "state in scope" },
  state: { scope: "state", badge: ["地区", "State"], zh: "地区", en: "state" },
  neighbouring_state: { scope: "state", badge: ["邻近地区", "Neighbour"], zh: "相邻地区", en: "neighbouring state" },
  scope_character: { scope: "character", badge: ["角色", "Character"], zh: "本国角色", en: "character in scope" },
  character: { scope: "character", badge: ["角色", "Character"], zh: "角色", en: "character" },
  character_in_exile_pool: { scope: "character", badge: ["流放池", "Exiles"], zh: "流放池角色", en: "character in exile pool" },
  character_in_void: { scope: "character", badge: ["角色", "Character"], zh: "虚空角色", en: "character in void" },
  scope_general: { scope: "character", badge: ["陆军将领", "General"], zh: "陆军将领", en: "general" },
  scope_admiral: { scope: "character", badge: ["海军将领", "Admiral"], zh: "海军将领", en: "admiral" },
  scope_politician: { scope: "character", badge: ["政治家", "Politician"], zh: "政治家", en: "politician" },
  scope_agitator: { scope: "character", badge: ["鼓动者", "Agitator"], zh: "鼓动者", en: "agitator" },
  political_movement: { scope: "politicalMovement", badge: ["政治运动", "Movement"], zh: "政治运动", en: "political movement" },
  civil_war: { scope: "civilWar", badge: ["内战", "Civil war"], zh: "内战", en: "civil war" },
  active_party: { scope: "party", badge: ["政党", "Party"], zh: "现存政党", en: "active party" },
  country: { scope: "foreignCountry", badge: ["国家", "Country"], zh: "国家", en: "country" },
  subject_or_below: { scope: "subjectCountry", badge: ["附属国", "Subject"], zh: "附属国（含下级）", en: "subject (or below)" },
  scope_ally: { scope: "allyCountry", badge: ["盟友", "Ally"], zh: "同盟国", en: "allied country" },
  rival_country: { scope: "foreignCountry", badge: ["宿敌", "Rival"], zh: "宿敌国", en: "rival country" },
  scope_pop: { scope: "pop", badge: ["人群", "Pop"], zh: "所属人群", en: "pop in scope" },
  scope_building: { scope: "building", badge: ["建筑", "Building"], zh: "所属建筑", en: "building in scope" },
  military_formation: { scope: "militaryFormation", badge: ["编队", "Formation"], zh: "军事编队", en: "military formation" },
  scope_culture: { scope: "culture", badge: ["文化", "Culture"], zh: "境内文化", en: "culture in scope" },
  primary_culture: { scope: "culture", badge: ["主流文化", "Primary culture"], zh: "主流文化", en: "primary culture" },
  company: { scope: "company", badge: ["公司", "Company"], zh: "公司", en: "company" },
  political_lobby: { scope: "politicalLobby", badge: ["政治游说团", "Lobby"], zh: "政治游说团", en: "political lobby" },
  lobby_member: { scope: "ig", badge: ["游说团成员", "Lobby member"], zh: "游说团成员集团", en: "lobby member" },
  diplomatic_play: { scope: "diplomaticPlay", badge: ["外交博弈", "Play"], zh: "外交博弈", en: "diplomatic play" },
  scope_play_involved: { scope: "foreignCountry", badge: ["博弈参与国", "Play participant"], zh: "外交博弈参与国", en: "play participant" },
  trade_route: { scope: "tradeRoute", badge: ["贸易路线", "Trade"], zh: "贸易路线", en: "trade route" },
  diplomatically_relevant_country: { scope: "foreignCountry", badge: ["外交关联国", "Relevant country"], zh: "具有外交关联性的国家", en: "diplomatically relevant country" },
  influenced_interest_group: { scope: "ig", badge: ["受影响集团", "Influenced IG"], zh: "受影响的利益集团", en: "influenced interest group" },
  scope_war: { scope: "war", badge: ["战争", "War"], zh: "当前参与的战争", en: "war in scope" },
  scope_ship: { scope: "military", badge: ["舰船", "Ship"], zh: "所属舰船", en: "ship in scope" },
  scope_front: { scope: "front", badge: ["战线", "Front"], zh: "所属战线", en: "front in scope" },
  scope_je_involved: { scope: "foreignCountry", badge: ["卷入国", "Involved"], zh: "日志卷入国", en: "involved country" },
  power_bloc_member: { scope: "foreignCountry", badge: ["集团成员", "Bloc member"], zh: "国家集团成员国", en: "power bloc member" },
  market_goods: { scope: "marketGood", badge: ["市场商品", "Market good"], zh: "市场商品", en: "market good" },
  state_region: { scope: "stateRegion", badge: ["地域", "State region"], zh: "地域", en: "state region" },
  law: { scope: "law", badge: ["法律", "Law"], zh: "法律", en: "law" },
  preferred_law: { scope: "law", badge: ["偏好法律", "Preferred law"], zh: "偏好法律", en: "preferred law" },
  scope_treaty: { scope: "treaty", badge: ["条约", "Treaty"], zh: "生效外交条约", en: "active treaty" },
  overlord_or_above: { scope: "foreignCountry", badge: ["宗主国", "Overlord"], zh: "宗主国（含上级）", en: "overlord (or above)" },
  scope_homeland_state: { scope: "state", badge: ["本土地区", "Homeland state"], zh: "本土地区", en: "homeland state" },
  scope_amendment: { scope: "lawAmendment", badge: ["修正案", "Amendment"], zh: "现行修正案", en: "amendment in scope" },
  in_list: { scope: "listItem", badge: ["列表", "List"], zh: "列表项", en: "list item" },
  in_global_list: { scope: "listItem", badge: ["全局列表", "Global list"], zh: "全局列表项", en: "global list item" },
  member: { scope: "ig", badge: ["成员", "Member"], zh: "成员（利益集团/国家）", en: "member" },
  scope_fleet: { scope: "militaryFormation", badge: ["舰队", "Fleet"], zh: "所属舰队", en: "fleet in scope" },
  supporting_character: { scope: "character", badge: ["支持角色", "Supporter"], zh: "支持该运动的角色", en: "supporting character" },
  market: { scope: "market", badge: ["市场", "Market"], zh: "市场", en: "market" },
  character_in_siberia: { scope: "character", badge: ["西伯利亚流放池", "Siberian exiles"], zh: "西伯利亚流放池角色", en: "character in Siberian exile pool" },
  direct_subject: { scope: "subjectCountry", badge: ["直属附属国", "Direct subject"], zh: "直属附属国", en: "direct subject" },
  princely_state: { scope: "foreignCountry", badge: ["土邦", "Princely state"], zh: "印度土邦", en: "Indian princely state" },
  enemy_in_war: { scope: "foreignCountry", badge: ["交战敌国", "War enemy"], zh: "交战敌国", en: "enemy in war" },
  possible_amendment_type: { scope: "lawAmendment", badge: ["可选修正案", "Amendment type"], zh: "可选法律修正案类型", en: "possible amendment type" },
  scope_initiator_ally: { scope: "foreignCountry", badge: ["发起方盟友", "Initiator ally"], zh: "博弈发起方盟友", en: "initiator ally" },
  scope_target_ally: { scope: "foreignCountry", badge: ["防守方盟友", "Target ally"], zh: "博弈防守方盟友", en: "target ally" },
  active_law: { scope: "law", badge: ["现行法律", "Active law"], zh: "现行法律", en: "active law" },
  scope_country: { scope: "foreignCountry", badge: ["国家", "Country"], zh: "区域内的国家", en: "country in scope" },
  treaty: { scope: "treaty", badge: ["条约", "Treaty"], zh: "外交条约", en: "treaty" },
  key_in_global_variable_map: { scope: "listItem", badge: ["全局变量表", "Global map"], zh: "全局变量映射表键", en: "key in global variable map" },
};

function pdxExtractDurationNote(children) {
  const daysPair = pdxFindChildPair(children, "days");
  const weeksPair = pdxFindChildPair(children, "weeks");
  const monthsPair = pdxFindChildPair(children, "months");
  const yearsPair = pdxFindChildPair(children, "years");
  return pdxFormatDurationNote([
    daysPair ? pdxFormatDurationUnit(daysPair.value, "days") : "",
    weeksPair ? pdxZ(`${pdxEsc(weeksPair.value)} 周`, `${pdxEsc(weeksPair.value)} week(s)`) : "",
    monthsPair ? pdxFormatDurationUnit(monthsPair.value, "months") : "",
    yearsPair ? pdxFormatDurationUnit(yearsPair.value, "years") : "",
  ]);
}

function pdxExtractPulseDelayMeta(delayPair, delayBlock, ctx) {
  if (delayPair) {
    return {
      text: pdxZ(`延迟 ${pdxEsc(delayPair.value)} 天`, `delay ${pdxEsc(delayPair.value)}d`),
      extraItems: [],
    };
  }
  if (!delayBlock) return { text: "", extraItems: [] };
  delayBlock.used = true;
  const parts = [];
  const daysPair = pdxFindChildPair(delayBlock.children, "days");
  const daysRange = daysPair ? null : pdxFindChildBlock(delayBlock.children, "days");
  const weeksPair = pdxFindChildPair(delayBlock.children, "weeks");
  const monthsPair = pdxFindChildPair(delayBlock.children, "months");
  const yearsPair = pdxFindChildPair(delayBlock.children, "years");
  if (daysPair) {
    parts.push(pdxFormatDurationUnit(daysPair.value, "days"));
  } else if (daysRange) {
    const scalarVals = (daysRange.children || [])
      .filter((v) => v.kind === "value")
      .map((v) => { v.used = true; return v.value; });
    if (scalarVals.length >= 2 && scalarVals.length === daysRange.children.length) {
      daysRange.used = true;
      parts.push(pdxZ(`${pdxEsc(scalarVals[0])}~${pdxEsc(scalarVals[1])} 天`, `${pdxEsc(scalarVals[0])}–${pdxEsc(scalarVals[1])} days`));
    } else {
      const sum = pdxSummarizeInlineValueBlock(daysRange, ctx);
      if (sum) parts.push(pdxZ(`${sum} 天`, `${sum} days`));
    }
  }
  if (weeksPair) parts.push(pdxZ(`${pdxEsc(weeksPair.value)} 周`, `${pdxEsc(weeksPair.value)} week(s)`));
  if (monthsPair) parts.push(pdxFormatDurationUnit(monthsPair.value, "months"));
  if (yearsPair) parts.push(pdxFormatDurationUnit(yearsPair.value, "years"));
  const leftover = (delayBlock.children || []).filter((c) => !c.used);
  const extraItems = leftover.length ? pdxRunStatements(leftover, ctx, "and") : [];
  return {
    text: parts.length ? pdxZ(`延迟 ${parts.join(" ")}`, `delay ${parts.join(" ")}`) : "",
    extraItems,
  };
}

function pdxTranslatePopSentimentBlock(node, ctx, isLoyalist, inStateOnly) {
  const zh = pdxIsZh();
  const { children } = node;
  const culturePair = pdxFindChildPair(children, "culture");
  const religionPair = pdxFindChildPair(children, "religion");
  const popTypePair = pdxFindChildPair(children, "pop_type");
  const strataPair = pdxFindChildPair(children, "strata");
  const igPair = pdxFindChildPair(children, "interest_group");
  const valuePair = pdxFindChildPair(children, "value");
  const valueBlock = valuePair ? null : pdxFindChildBlock(children, "value");
  const rest = children.filter((c) => !c.used);

  const qualifiers = [];
  if (culturePair) qualifiers.push(pdxPill("culture", culturePair.value, ctx));
  if (religionPair) qualifiers.push(pdxPill("religion", religionPair.value, ctx));
  if (popTypePair) qualifiers.push(pdxPill("popType", popTypePair.value, ctx));
  if (igPair) qualifiers.push(pdxPill("interestGroup", igPair.value, ctx));
  if (strataPair) qualifiers.push(pdxCode(strataPair.value));

  let valText = "";
  if (valuePair) {
    valText = pdxFormatRadicalsValue(valuePair.value);
  } else if (valueBlock) {
    valText = pdxSummarizeInlineValueBlock(valueBlock, ctx, { radicalPercent: true });
  }
  const whereZh = inStateOnly ? "该地区" : "";
  const whereEn = inStateOnly ? " in state" : "";
  const whoZh = isLoyalist ? "效忠派" : "激进派";
  const whoEn = isLoyalist ? "loyalists" : "radicals";
  const qualZh = qualifiers.length ? `${qualifiers.join(" / ")} ` : "";
  const qualEn = qualifiers.length ? `${qualifiers.join(" / ")} ` : "";
  const label = zh
    ? `增加${whereZh} ${qualZh}${whoZh}${valText ? `（${valText}）` : ""}`
    : `Add ${qualEn}${whoEn}${whereEn}${valText ? ` (${valText})` : ""}`;

  if (!rest.length) return pdxLeaf(node, label);
  return pdxGroup(zh ? whoZh : whoEn, label, pdxRunStatements(rest, ctx, "and"), { line: node.line, endLine: node.endLine });
}

function pdxTranslateEffectIterator(node, ctx, iterKind, targetSpec) {
  const zh = pdxIsZh();
  const childCtx = pdxChildCtx(ctx, targetSpec.scope === "listItem" ? ctx.scope : targetSpec.scope, { mode: PDX_MODES.EFFECT });
  const listVarPair = pdxFindChildPair(node.children, "variable") || pdxFindChildPair(node.children, "list");
  const customPair = pdxFindChildPair(node.children, "custom");
  const limitBlock = pdxFindChildBlock(node.children, "limit");
  const altLimitBlocks = [];
  for (const ch of node.children || []) {
    if (ch.kind === "block" && String(ch.key || "").toLowerCase() === "alternative_limit" && !ch.used) {
      ch.used = true;
      altLimitBlocks.push(ch);
    }
  }
  const weightBlock = iterKind === "random" ? pdxFindChildBlock(node.children, "weight") : null;
  const orderByPair = iterKind === "ordered" ? pdxFindChildPair(node.children, "order_by") : null;
  const orderByBlock = (iterKind === "ordered" && !orderByPair) ? pdxFindChildBlock(node.children, "order_by") : null;
  const posPair = iterKind === "ordered" ? pdxFindChildPair(node.children, "position") : null;
  const maxPair = iterKind === "ordered" ? pdxFindChildPair(node.children, "max") : null;
  const minPair = iterKind === "ordered" ? pdxFindChildPair(node.children, "min") : null;
  if (iterKind === "ordered") pdxFindChildPair(node.children, "check_range_bounds");

  const limitItems = limitBlock ? pdxRunStatements(limitBlock.children, { ...childCtx, mode: PDX_MODES.TRIGGER }, "and") : [];
  const altLimitGroups = altLimitBlocks
    .map((b) => pdxRunStatements(b.children, { ...childCtx, mode: PDX_MODES.TRIGGER }, "and"))
    .filter((items) => items.length > 0);
  let weightSummary = "";
  if (weightBlock) {
    weightSummary = pdxSummarizeInlineValueBlock(weightBlock, { ...childCtx, mode: PDX_MODES.WEIGHT });
  }
  const effectItems = pdxRunStatements(node.children, childCtx, "and");

  const customLabel = customPair ? (pdxLoc(customPair.value) || pdxPrettyKey(customPair.value)) : "";
  const targetNameZh = listVarPair
    ? `列表 ${pdxCode(listVarPair.value)} 中的项`
    : (customLabel ? `${targetSpec.zh}（${pdxEsc(customLabel)}）` : targetSpec.zh);
  const targetNameEn = listVarPair
    ? `item in list ${pdxCode(listVarPair.value)}`
    : (customLabel ? `${targetSpec.en} (${pdxEsc(customLabel)})` : targetSpec.en);

  let leadZh;
  let leadEn;
  if (iterKind === "every") {
    leadZh = limitItems.length ? `对所有满足条件的${targetNameZh}执行：` : `对所有${targetNameZh}执行：`;
    leadEn = limitItems.length ? `For every matching ${targetNameEn}:` : `For every ${targetNameEn}:`;
  } else if (iterKind === "random") {
    const wNoteZh = weightSummary ? `（按权重 ${weightSummary}）` : "";
    const wNoteEn = weightSummary ? ` (weighted by ${weightSummary})` : "";
    leadZh = limitItems.length ? `随机选取 1 个满足条件的${targetNameZh}${wNoteZh}执行：` : `随机选取 1 个${targetNameZh}${wNoteZh}执行：`;
    leadEn = limitItems.length ? `For a random matching ${targetNameEn}${wNoteEn}:` : `For a random ${targetNameEn}${wNoteEn}:`;
  } else {
    const orderNotes = [];
    if (orderByPair) orderNotes.push(pdxZ(`按 ${pdxCode(orderByPair.value)} 排序`, `ordered by ${pdxCode(orderByPair.value)}`));
    else if (orderByBlock) {
      const ordSum = pdxSummarizeInlineValueBlock(orderByBlock, childCtx);
      if (ordSum) orderNotes.push(pdxZ(`按 (${ordSum}) 排序`, `ordered by (${ordSum})`));
    }
    if (posPair) orderNotes.push(pdxZ(`第 ${Number(posPair.value) + 1} 项`, `rank #${Number(posPair.value) + 1}`));
    if (minPair || maxPair) orderNotes.push(pdxZ(`前 ${pdxEsc(maxPair?.value || minPair?.value)} 项`, `top ${pdxEsc(maxPair?.value || minPair?.value)}`));
    const note = orderNotes.length ? (zh ? `（${orderNotes.join("，")}）` : ` (${orderNotes.join(", ")})`) : "";
    leadZh = `按序选取${ limitItems.length ? "满足条件的" : "" }${targetNameZh}${note}执行：`;
    leadEn = `For ordered ${limitItems.length ? "matching " : ""}${targetNameEn}${note}:`;
  }

  let children = effectItems;
  if (limitItems.length === 1 && limitItems[0].kind === "leaf" && !altLimitGroups.length && !weightSummary && !orderByPair && iterKind !== "ordered") {
    const inlineHead = iterKind === "every"
      ? pdxZ(`对所有满足「${limitItems[0].html}」的${targetNameZh}：`, `For every ${targetNameEn} where ${limitItems[0].html}:`)
      : pdxZ(`随机选取满足「${limitItems[0].html}」的${targetNameZh}：`, `Random ${targetNameEn} where ${limitItems[0].html}:`);
    return pdxGroup(zh ? targetSpec.badge[0] : targetSpec.badge[1], inlineHead, effectItems, { line: node.line, endLine: node.endLine });
  }
  const filterGroups = [];
  if (limitItems.length) {
    filterGroups.push(pdxGroup(zh ? "筛选条件" : "Where", zh ? "首选筛选条件：" : "Matching:", limitItems));
  }
  altLimitGroups.forEach((items, idx) => {
    const numNote = altLimitGroups.length > 1 ? ` ${idx + 1}` : "";
    filterGroups.push(pdxGroup(
      zh ? `备选筛选${numNote}` : `Fallback${numNote}`,
      zh ? `若无满足项则改按备选条件${numNote}：` : `Fallback matching${numNote}:`,
      items,
    ));
  });
  if (filterGroups.length) {
    children = [...filterGroups, ...effectItems];
  }
  return pdxGroup(zh ? targetSpec.badge[0] : targetSpec.badge[1], zh ? leadZh : leadEn, children, { line: node.line, endLine: node.endLine });
}

const PDX_EXT_SIMPLE_EFFECTS = {
  // Signed / numeric effects
  change_infamy: { mode: "signed", zh: "恶名", en: "Infamy" },
  add_treasury: { mode: "signed", zh: "国库资金", en: "Treasury" },
  add_enactment_setback: { mode: "signed", zh: "立法受挫次数", en: "Enactment setbacks" },
  add_electoral_confidence: { mode: "signedPct", zh: "选举信心", en: "Electoral confidence" },
  add_commander_rank: { mode: "signed", zh: "指挥官军衔", en: "Commander rank" },
  add_fervor: { mode: "signed", zh: "文化热情", en: "Cultural fervor" },
  add_escalation: { mode: "signed", zh: "外交博弈升级度", en: "Diplomatic play escalation" },
  add_arable_land: { mode: "signed", zh: "可耕地总量", en: "Arable land" },
  // Entity / value effects
  add_enactment_modifier: { kind: "modifier", zh: "添加法律颁布修正", en: "Add enactment modifier" },
  transfer_character: { kind: "country", zh: "将该角色移交至", en: "Transfer character to" },
  set_ig_trait: { kind: "igTrait", zh: "赋予利益集团特质", en: "Grant interest group trait" },
  set_state_religion: { kind: "religion", zh: "将国教变更为", en: "Change state religion to" },
  add_state_trait: { kind: "stateTrait", zh: "添加地区特质", en: "Add state trait" },
  remove_state_trait: { kind: "stateTrait", zh: "移除地区特质", en: "Remove state trait" },
  annex_with_incorporation: { kind: "country", zh: "吞并并开始整合", en: "Annex with incorporation" },
  set_interest_group_name: { kind: "loc", zh: "将利益集团重命名为", en: "Rename interest group to" },
  remove_character_role: { kind: "role", zh: "移除角色身份", en: "Remove character role" },
  set_heir: { kind: "character", zh: "指定王位继承人为", en: "Designate heir as" },
  finish_negotiation: { kind: "loc", zh: "结束立法协商并触发选项", en: "Finish negotiation with" },
  set_interest_group: { kind: "interestGroup", zh: "切换所属利益集团为", en: "Set interest group to" },
  enact_law: { kind: "law", zh: "颁布法律", en: "Enact law" },
  start_enactment: { kind: "law", zh: "开始颁布法律", en: "Start enacting law" },
  transfer_subject: { kind: "country", zh: "移交附属国", en: "Transfer subject" },
  change_poptype: { kind: "popType", zh: "将人群职业转为", en: "Convert pop profession to" },
  clear_saved_scope: { kind: "code", zh: "清除已保存作用域", en: "Clear saved scope", tone: "muted" },
  remove_banned_goods: { kind: "good", zh: "解除商品禁令", en: "Lift ban on good" },
  add_banned_goods: { kind: "good", zh: "颁布商品禁令", en: "Ban good" },
  remove_owned_country: { kind: "country", zh: "移除并释放附属属国", en: "Release owned country" },
  add_character_ideology: { kind: "ideology", zh: "为角色添加意识形态", en: "Add character ideology" },
  remove_character_ideology: { kind: "ideology", zh: "移除角色意识形态", en: "Remove character ideology" },
  start_harvest_condition: { kind: "loc", zh: "在该地区触发气候/收成事件", en: "Start harvest condition" },
  set_social_hierarchy: { kind: "loc", zh: "设定社会阶层制度为", en: "Set social hierarchy to" },
  set_core_ideology: { kind: "ideology", zh: "设定核心意识形态为", en: "Set core ideology to" },
  set_ship_owner_multiple: { kind: "country", zh: "将舰船移交归属国", en: "Transfer ship ownership to" },
  remove_building: { kind: "building", zh: "拆除建筑", en: "Remove building" },
  set_tax_level: { kind: "tax", zh: "将税率档位设为", en: "Set tax level to" },
  transfer_to_formation: { kind: "code", zh: "调任至军事编队", en: "Transfer to formation" },
  copy_laws: { kind: "country", zh: "复制以下国家的法律体系：", en: "Copy laws from" },
  force_resource_discovery: { kind: "building", zh: "强制发现资源", en: "Force resource discovery of" },
  start_building_construction: { kind: "building", zh: "开始建造建筑", en: "Start building construction of" },
  add_taxed_goods: { kind: "good", zh: "对商品开征消费税", en: "Add consumption tax on" },
  add_resource_potential: { kind: "building", zh: "增加可开发资源潜力", en: "Add resource potential for" },
  remove_resource_potential: { kind: "building", zh: "移除可开发资源潜力", en: "Remove resource potential for" },
  set_first_name: { kind: "loc", zh: "修改名字为", en: "Set first name to" },
  set_state_name: { kind: "loc", zh: "将地区重命名为", en: "Rename state to" },
  renege_treaty_ports_with: { kind: "country", zh: "废除与以下国家的条约港协议：", en: "Renege treaty ports with" },
  join_power_bloc: { kind: "country", zh: "加入以下国家领导的国家集团：", en: "Join power bloc of" },
  add_principle: { kind: "loc", zh: "为国家集团添加原则", en: "Add power bloc principle" },
  // Boolean no-arg effects
  update_party_support: { bool: ["立即刷新政党与选民支持度", "Update party support"] },
  join_revolution: { bool: ["加入革命阵营", "Join revolution"] },
  recalculate_pop_ig_support: { bool: ["重新计算人群对利益集团的支持度", "Recalculate pop IG support"], tone: "muted" },
  end_play: { bool: ["立即结束当前外交博弈", "End diplomatic play"] },
  disinherit_character: { bool: ["剥夺该角色的继承权", "Disinherit character"] },
  clear_debt: { bool: ["清零国家现有债务", "Clear all national debt"] },
  establish_cossack_host: { bool: ["建立哥萨克军团（Cossack Host）", "Establish Cossack Host"] },
  unassign_from_formation: { bool: ["将指挥官从当前编队解任", "Unassign from formation"] },
  disband_party: { bool: ["解散该政党", "Disband party"] },
  remove_as_interest_group_leader: { bool: ["卸任利益集团领袖职务", "Remove as interest group leader"] },
  set_as_adult: { bool: ["将角色设定为成年状态", "Mark character as adult"] },
  decrease_autonomy: { bool: ["降低该附属国的自治等级", "Decrease subject autonomy"] },
  clear_enactment_modifier: { bool: ["清除当前法律颁布修正", "Clear law enactment modifier"] },
};

function pdxFormatEffectEntity(kind, rawVal, ctx) {
  const val = String(rawVal || "").trim();
  if (/^(prev|this|root|owner|top_overlord)$/i.test(val) || val.includes(".") || /^(scope|var|global_var):/i.test(val)) {
    const ch = pdxResolveScopeChainSegments(val, ctx);
    if (ch) return ch.chainHtml;
    return pdxDynamicEntityRefHtml(val, ctx) || pdxCode(val);
  }
  if (kind === "country") return pdxCountryRefHtml(val, ctx);
  if (kind === "tax") {
    const lvMap = { very_low: ["极低", "Very Low"], low: ["较低", "Low"], medium: ["中等", "Medium"], high: ["较高", "High"], very_high: ["极高", "Very High"] };
    const pair = lvMap[val.toLowerCase()];
    return `<strong>${pdxEsc(pair ? pdxZ(pair[0], pair[1]) : val)}</strong>`;
  }
  if (kind === "role") return `<strong>${pdxEsc(pdxRoleLabel(val))}</strong>`;
  if (kind === "loc") {
    const lbl = pdxLoc(val) || pdxPrettyKey(val);
    return `<strong>${pdxEsc(lbl)}</strong>`;
  }
  if (kind === "code") return pdxCode(val);
  return pdxPill(kind, val, ctx);
}

function pdxRegisterExtendedEffectRules() {
  const simplePairRules = {};
  for (const [k, spec] of Object.entries(PDX_EXT_SIMPLE_EFFECTS)) {
    if (spec.bool) {
      simplePairRules[k] = (node) => pdxBool(node, pdxZ(spec.bool[0], spec.bool[1]), pdxZ(`不执行：${spec.bool[0]}`, `Do not: ${spec.bool[1]}`), spec.tone ? { tone: spec.tone } : {});
    } else if (spec.mode === "signed" || spec.mode === "signedPct") {
      simplePairRules[k] = (node) => {
        const num = Number(node.value);
        const isNum = String(node.value ?? "").trim() !== "" && Number.isFinite(num);
        const val = !isNum
          ? pdxFormatFormulaOperand(node.value)
          : spec.mode === "signedPct"
            ? `${num >= 0 ? "+" : ""}${pdxNumberText(num * 100)}%`
            : pdxSignedValue("add", node.value);
        return pdxLeaf(node, pdxZ(`${spec.zh} <strong>${pdxEsc(val)}</strong>`, `${spec.en} <strong>${pdxEsc(val)}</strong>`), "", { tone: isNum && num < 0 ? "neg" : "pos" });
      };
    } else {
      simplePairRules[k] = (node, ctx) => {
        const tgt = pdxFormatEffectEntity(spec.kind, node.value, ctx);
        const statsNote = k === "add_enactment_modifier" ? pdxOptionModifierEffectsNoteHtml(node.value, ctx) : "";
        return pdxLeaf(node, pdxZ(`${spec.zh} ${tgt}${statsNote}`, `${spec.en} ${tgt}${statsNote}`), "", spec.tone ? { tone: spec.tone } : {});
      };
    }
  }
  pdxRegisterPairRules("effect", simplePairRules);
  const translatePairTooltip = (node, ctx) => {
    const cleanKey = String(node.value || "").replace(/^"|"$/g, "").trim();
    const text = pdxLoc(cleanKey);
    if (!text) return pdxLeaf(node, pdxCode(cleanKey), "", { tooltip: true });
    if (ctx?.richTooltipLinks) {
      const linked = pdxLinkifyTextWithEntitiesHtml(text, pdxLookupLocEntities(cleanKey), ctx);
      return pdxLeaf(node, linked.html, "", { tooltip: true });
    }
    return pdxLeaf(node, pdxEsc(text), "", { tooltip: true });
  };
  pdxRegisterPairRules("shared", {
    custom_tooltip: translatePairTooltip,
    custom_tooltip_no_bullet: translatePairTooltip,
    custom_label: translatePairTooltip,
  });

  pdxRegisterPairRules("effect", {
    save_scope_as(node) {
      return pdxLeaf(node, pdxZ(`保存当前对象为作用域 ${pdxCode(node.value)}`, `Save current scope as ${pdxCode(node.value)}`), "", { tone: "muted" });
    },
    save_temporary_scope_as(node) {
      return pdxLeaf(node, pdxZ(`临时保存当前作用域为 ${pdxCode(node.value)}`, `Save temporary scope as ${pdxCode(node.value)}`), "", { tone: "muted" });
    },
    post_notification(node) {
      const text = pdxLoc(node.value);
      return pdxLeaf(node, pdxZ(`发送通知：${text ? `<strong>${pdxEsc(text)}</strong>` : pdxCode(node.value)}`, `Post notification: ${text ? `<strong>${pdxEsc(text)}</strong>` : pdxCode(node.value)}`));
    },
    post_proposal(node) {
      const text = pdxLoc(node.value);
      return pdxLeaf(node, pdxZ(`发起外交提议：${text ? `<strong>${pdxEsc(text)}</strong>` : pdxCode(node.value)}`, `Post proposal: ${text ? `<strong>${pdxEsc(text)}</strong>` : pdxCode(node.value)}`));
    },
    trigger_event(node, ctx) {
      return pdxLeaf(node, pdxZ(`触发事件 ${pdxPill("event", node.value, ctx)}`, `Trigger event ${pdxPill("event", node.value, ctx)}`));
    },
    activate_law(node, ctx) {
      return pdxLeaf(node, pdxZ(`直接颁布并生效法律 ${pdxPill("law", node.value, ctx)}`, `Activate law ${pdxPill("law", node.value, ctx)}`));
    },
    deactivate_law(node, ctx) {
      return pdxLeaf(node, pdxZ(`废除法律 ${pdxPill("law", node.value, ctx)}`, `Deactivate law ${pdxPill("law", node.value, ctx)}`));
    },
    cancel_enactment(node) {
      return pdxBool(
        node,
        pdxZ("中止当前法律颁布进程", "Cancel current law enactment"),
        pdxZ("不中止当前法律颁布进程", "Do not cancel current law enactment"),
      );
    },
    clear_variable_list(node) {
      return pdxLeaf(node, pdxZ(`清空变量列表 ${pdxCode(node.value)}`, `Clear variable list ${pdxCode(node.value)}`), "", { tone: "muted" });
    },
    clear_global_variable_list(node) {
      return pdxLeaf(node, pdxZ(`清空全局变量列表 ${pdxCode(node.value)}`, `Clear global variable list ${pdxCode(node.value)}`), "", { tone: "muted" });
    },
    remove_active_objective_subgoal(node) {
      const subName = pdxLoc(node.value) || node.value;
      return pdxLeaf(node, pdxZ(`移除当前国家目标子任务：<strong>${pdxEsc(subName)}</strong>`, `Remove active objective subgoal: <strong>${pdxEsc(subName)}</strong>`));
    },
    je_tsarpoints_mark_je_completed(node) {
      return pdxBool(node, pdxZ("标记当前「皇帝谕令」议程日志为已完成", "Mark current Tsarpoints agenda journal as completed"), "");
    },
    promise_quest_completed(node) {
      return pdxBool(node, pdxZ("达成对利益集团的执政承诺（提升好感并增加效忠派）", "Fulfill government promise to interest group"), "");
    },
    promise_quest_failed(node) {
      return pdxBool(node, pdxZ("未能兑现对利益集团的执政承诺（引发不满修正）", "Fail government promise to interest group"), "");
    },
    add_enactment_phase(node) {
      return pdxLeaf(node, pdxZ(`推进法律颁布阶段 +${pdxEsc(node.value)}`, `Advance law enactment phase by +${pdxEsc(node.value)}`));
    },
    add_claim(node, ctx) {
      const target = /^s:/i.test(node.value) ? pdxPill("state", node.value, ctx) : pdxCode(node.value);
      return pdxLeaf(node, pdxZ(`获得对 ${target} 的宣称`, `Gain claim on ${target}`));
    },
    remove_claim(node, ctx) {
      const target = /^s:/i.test(node.value) ? pdxPill("state", node.value, ctx) : pdxCode(node.value);
      return pdxLeaf(node, pdxZ(`移除对 ${target} 的宣称`, `Remove claim on ${target}`));
    },
    set_state_owner(node, ctx) {
      return pdxLeaf(node, pdxZ(`将该地区移交给 ${pdxCountryRefHtml(node.value, ctx)}`, `Transfer state ownership to ${pdxCountryRefHtml(node.value, ctx)}`));
    },
    add_homeland(node, ctx) {
      return pdxLeaf(node, pdxZ(`添加 ${pdxPill("culture", node.value, ctx)} 本土`, `Add ${pdxPill("culture", node.value, ctx)} homeland`));
    },
    remove_homeland(node, ctx) {
      return pdxLeaf(node, pdxZ(`移除 ${pdxPill("culture", node.value, ctx)} 本土`, `Remove ${pdxPill("culture", node.value, ctx)} homeland`));
    },
    annex(node, ctx) {
      return pdxLeaf(node, pdxZ(`吞并 ${pdxCountryRefHtml(node.value, ctx)}`, `Annex ${pdxCountryRefHtml(node.value, ctx)}`));
    },
    kill_character(node) {
      return pdxBool(node, pdxZ("使该角色死亡", "Character dies"), pdxZ("不使该角色死亡", "Do not kill character"));
    },
    retire_character(node) {
      return pdxBool(node, pdxZ("使该角色隐退", "Retire character"), pdxZ("不使该角色隐退", "Do not retire character"));
    },
    free_character_from_void(node) {
      return pdxBool(
        node,
        pdxZ("从虚空中释放该角色", "Release character from void"),
        pdxZ("不从虚空中释放该角色", "Do not release character from void"),
      );
    },
    add_devastation(node) {
      const signed = Number(node.value) > 0 ? `+${pdxNumberText(node.value)}` : pdxNumberText(node.value);
      return pdxLeaf(node, pdxZ(`地区荒废度 ${pdxEsc(signed)}`, `State Devastation ${pdxEsc(signed)}`));
    },
    add_liberty_desire(node) {
      const signed = Number(node.value) > 0 ? `+${pdxNumberText(node.value)}` : pdxNumberText(node.value);
      return pdxLeaf(node, pdxZ(`独立倾向 ${pdxEsc(signed)}`, `Liberty Desire ${pdxEsc(signed)}`));
    },
    add_momentum(node) {
      const num = Number(node.value);
      const disp = Number.isFinite(num) && Math.abs(num) <= 2 ? `${num > 0 ? "+" : ""}${pdxNumberText(num * 100)}%` : pdxFormatFormulaOperand(node.value);
      return pdxLeaf(node, pdxZ(`竞选声势 ${pdxEsc(disp)}`, `Election Momentum ${pdxEsc(disp)}`));
    },
    remove_global_variable(node) {
      return pdxLeaf(node, pdxZ(`清除全局变量 ${pdxCode(node.value)}`, `Remove global variable ${pdxCode(node.value)}`));
    },
    add_civil_war_progress(node) {
      const num = Number(node.value);
      const disp = Number.isFinite(num) && Math.abs(num) <= 2 ? `${num > 0 ? "+" : ""}${pdxNumberText(num * 100)}%` : pdxSignedValue("add", node.value);
      return pdxLeaf(node, pdxZ(`内战进度 <strong>${pdxEsc(disp)}</strong>`, `Civil war progress <strong>${pdxEsc(disp)}</strong>`));
    },
    play_as(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxLeaf(node, pdxZ(`切换操控国家至 ${ref}`, `Switch played country to ${ref}`));
    },
    add_lobby_member(node, ctx) {
      const p = pdxPill("interestGroup", node.value, ctx);
      return pdxLeaf(node, pdxZ(`将 ${p} 加入该政治游说团`, `Add ${p} to this political lobby`));
    },
    remove_lobby_member(node, ctx) {
      const p = pdxPill("interestGroup", node.value, ctx);
      return pdxLeaf(node, pdxZ(`将 ${p} 移出该政治游说团`, `Remove ${p} from this political lobby`));
    },
    add_technology_researched(node, ctx) {
      const p = pdxPill("technology", node.value, ctx);
      return pdxLeaf(node, pdxZ(`立即获得科技 ${p}`, `Gain researched technology ${p}`));
    },
    civil_war_save_scopes(node) {
      return pdxBool(node, pdxZ("记录内战事件关联作用域", "Initialize civil war event scopes"), pdxZ("不记录内战作用域", "Do not initialize civil war scopes"), { tone: "muted" });
    },
    save_agitator_law_scopes(node) {
      return pdxBool(node, pdxZ("记录鼓动者与法案关联作用域", "Initialize agitator and law scopes"), pdxZ("不记录鼓动者作用域", "Do not initialize agitator scopes"), { tone: "muted" });
    },
    joi_assign_chief_justice_effect(node) {
      return pdxBool(
        node,
        pdxZ("任命为<strong>首席大法官</strong>", "Appoint as <strong>Chief Justice</strong>"),
        pdxZ("不任命为首席大法官", "Do not appoint as Chief Justice"),
      );
    },
    set_state_type(node) {
      const val = String(node.value || "").toLowerCase();
      const label = val === "incorporated"
        ? pdxZ("已整合地区", "incorporated state")
        : val === "unincorporated"
          ? pdxZ("未整合地区", "unincorporated state")
          : val;
      return pdxLeaf(node, pdxZ(`将该地区设为 <strong>${pdxEsc(label)}</strong>`, `Set state status to <strong>${pdxEsc(label)}</strong>`));
    },
    set_capital(node, ctx) {
      const p = pdxPill("state", node.value, ctx);
      return pdxLeaf(node, pdxZ(`迁都至 ${p}`, `Move capital to ${p}`));
    },
    clear_generated_names(node) {
      return pdxBool(node, pdxZ("重置自动生成的自定义名称", "Reset generated custom names"), pdxZ("保留已生成名称", "Keep generated names"), { tone: "muted" });
    },
    expedition_minor_progress_effect(node) {
      return pdxBool(node, pdxZ("探险进度小幅推进", "Advance expedition progress slightly"), pdxZ("不推进探险进度", "Do not advance expedition progress"));
    },
    // Event option metadata pairs (already surfaced in option card header; suppress noisy code fallback)
    default_option(node) {
      if (node.value === "yes") return pdxLeaf(node, pdxZ("默认选项", "Default option"), "", { trivial: true, tone: "muted" });
      return null;
    },
    highlighted_option(node) {
      if (node.value === "yes") return pdxLeaf(node, pdxZ("高亮特殊选项", "Highlighted option"), "", { tone: "pos" });
      return null;
    },

    // ── Additional Deep Journal Effect Pairs ──
    set_strategy(node) {
      const lbl = pdxLoc(node.value) || pdxPrettyKey(node.value);
      return pdxLeaf(node, pdxZ(`切换 AI 国家战略为「<strong>${pdxEsc(lbl)}</strong>」`, `Set AI strategy to "<strong>${pdxEsc(lbl)}</strong>"`));
    },
    move_pop(node, ctx) {
      const ch = pdxResolveScopeChainSegments(node.value, ctx);
      const dst = ch ? ch.chainHtml : pdxCode(node.value);
      return pdxLeaf(node, pdxZ(`将该人群迁移至 ${dst}`, `Move pop to ${dst}`));
    },
    add_cultural_obsession(node, ctx) {
      const g = pdxPill("good", node.value, ctx);
      return pdxLeaf(node, pdxZ(`使该文化产生对 ${g} 的文化迷恋`, `Add cultural obsession with ${g}`));
    },
    remove_cultural_obsession(node, ctx) {
      const g = pdxPill("good", node.value, ctx);
      return pdxLeaf(node, pdxZ(`移除该文化对 ${g} 的文化迷恋`, `Remove cultural obsession with ${g}`));
    },
    set_country_type(node) {
      const ctMap = {
        recognized: ["已认可国家", "Recognized Country"],
        unrecognized: ["未认可国家", "Unrecognized Country"],
        colonial: ["殖民地政权", "Colonial Country"],
        company: ["特许公司政权", "Company Country"],
        decentralized: ["松散部族", "Decentralized Nation"],
      };
      const pair = ctMap[String(node.value || "").toLowerCase()];
      const lbl = pair ? pdxZ(pair[0], pair[1]) : node.value;
      return pdxLeaf(node, pdxZ(`将国家类型变更为 <strong>${pdxEsc(lbl)}</strong>`, `Change country type to <strong>${pdxEsc(lbl)}</strong>`));
    },
    change_tag(node, ctx) {
      const cPill = pdxCountryRefHtml(node.value, ctx);
      return pdxLeaf(node, pdxZ(`变更为国家 ${cPill}`, `Change country tag to ${cPill}`));
    },
    change_subject_type(node, ctx) {
      const sPill = pdxPill("subjectType", node.value, ctx);
      return pdxLeaf(node, pdxZ(`将臣属关系类型变更为 ${sPill}`, `Change subject type to ${sPill}`));
    },
    add_contextless_journal_entry(node, ctx) {
      const jePill = pdxPill("journal", node.value, ctx);
      return pdxLeaf(node, pdxZ(`激活全局局势日志条目 ${jePill}`, `Activate global situation Journal Entry ${jePill}`));
    },
    set_character_busy_and_immortal(node) {
      return pdxBool(
        node,
        pdxZ("将角色标记为忙碌且临时不死（任务进行中）", "Mark character busy and temporarily immortal"),
        pdxZ("解除角色的忙碌与临时不死状态", "Clear character busy and temporary immortality"),
      );
    },
    remove_amendment(node) {
      return pdxBool(node, pdxZ("废除并移除该法律修正案", "Remove law amendment"), pdxZ("保留该法律修正案", "Keep law amendment"));
    },
    set_market_capital(node, ctx) {
      const sPill = pdxPill("state", node.value, ctx);
      return pdxLeaf(node, pdxZ(`将本国市场中心迁至 ${sPill}`, `Move market capital to ${sPill}`));
    },
    set_immune_to_revolutions(node) {
      return pdxBool(node, pdxZ("设为免疫国内革命", "Grant immunity to revolutions"), pdxZ("解除革命免疫状态", "Remove revolution immunity"));
    },
    make_independent(node) {
      return pdxBool(node, pdxZ("脱离宗主国获得独立", "Become independent"), pdxZ("保持臣属状态", "Remain subject"));
    },
    end_truce(node, ctx) {
      const who = pdxCountryRefHtml(node.value, ctx);
      return pdxLeaf(node, pdxZ(`提前终止与 ${who} 的停战协议`, `End truce with ${who}`));
    },
    abandon_revolution(node) {
      return pdxBool(node, pdxZ("放弃酝酿中的革命起义", "Abandon ongoing revolution"), pdxZ("继续革命进程", "Continue revolution"));
    },
    set_berilin_conference_player_scope_effect(node) {
      return pdxLeaf(node, pdxZ("设定柏林会议起始参会国作用域", "Set Berlin Conference participating country scopes"), "", { tone: "muted" });
    },
    set_berilin_conference_proposal_scope_effect(node) {
      return pdxLeaf(node, pdxZ("初始化柏林会议各参会国提案票数变量", "Initialize Berlin Conference proposal vote variables"), "", { tone: "muted" });
    },
    remove_berilin_conference_proposal_scope_effect(node) {
      return pdxLeaf(node, pdxZ("清除各国本轮柏林会议选票", "Clear Berlin Conference votes for the current round"), "", { tone: "muted" });
    },
    consider_if_equal_vote_exists_in_berilin_conference(node) {
      return pdxLeaf(node, pdxZ("柏林会议平票时判给国际地位更高的国家", "Resolve Berlin Conference tie in favor of the higher-ranked power"));
    },
    remove_ruling_interest_group(node) {
      return pdxBool(node, pdxZ("将该利益集团移出执政政府", "Remove interest group from government"), pdxZ("保留该利益集团在政府中", "Keep interest group in government"));
    },
    add_ruling_interest_group(node) {
      return pdxBool(node, pdxZ("将该利益集团纳入执政政府", "Add interest group to government"), pdxZ("不将该利益集团纳入政府", "Do not add interest group to government"));
    },
    set_last_name(node) {
      const sName = pdxLoc(node.value) || node.value;
      return pdxLeaf(node, pdxZ(`将角色姓氏改为「<strong>${pdxEsc(sName)}</strong>」`, `Change character surname to "<strong>${pdxEsc(sName)}</strong>"`));
    },
    disband_political_lobby(node) {
      return pdxBool(node, pdxZ("解散该政治游说集团", "Disband political lobby"), pdxZ("不解散政治游说集团", "Do not disband political lobby"));
    },
    add_company(node, ctx) {
      const cPill = pdxPill("company", node.value.replace(/^company_type:/, ""), ctx);
      return pdxLeaf(node, pdxZ(`成立公司 ${cPill}`, `Establish company ${cPill}`));
    },
    remove_company(node, ctx) {
      const cPill = pdxPill("company", node.value.replace(/^company_type:/, ""), ctx);
      return pdxLeaf(node, pdxZ(`解散公司 ${cPill}`, `Disband company ${cPill}`));
    },
    set_company_establishment_date(node) {
      return pdxLeaf(node, pdxZ(`设定公司创立日期为 <strong>${pdxEsc(node.value)}</strong>`, `Set company establishment date to <strong>${pdxEsc(node.value)}</strong>`), "", { tone: "muted" });
    },
    set_company_state_region(node, ctx) {
      const sPill = pdxPill("state", node.value, ctx);
      return pdxLeaf(node, pdxZ(`设定公司总部所在地为 ${sPill}`, `Set company headquarters to ${sPill}`));
    },
    je_tsarpoints_define_as_agenda_tsar(node) {
      return pdxLeaf(node, pdxZ("登记为「沙皇议程」任务", "Register as a Tsar's Agenda mission"), "", { tone: "muted" });
    },
    je_tsarpoints_define_as_agenda_favourite(node) {
      return pdxLeaf(node, pdxZ("登记为「宠臣议程」任务", "Register as a Favourite's Agenda mission"), "", { tone: "muted" });
    },
    je_tsarpoints_goal_fail_var(node) {
      return pdxLeaf(node, pdxZ("绑定当前在位沙皇（若沙皇退位或驾崩则议程终止）", "Bind to current reigning Tsar (fails if Tsar changes)"), "", { tone: "muted" });
    },
    je_tsarpoints_link_favourite_character(node) {
      return pdxLeaf(node, pdxZ("锁定并关联当前宫廷宠臣角色", "Link current court Favourite character"), "", { tone: "muted" });
    },
    je_tsarpoints_upgrade_favourite(node) {
      return pdxLeaf(node, pdxZ("晋升宠臣威望并赋予额外正面特质", "Upgrade Favourite character traits"));
    },
    je_tsarpoints_war_mark_je_completed(node) {
      return pdxLeaf(node, pdxZ("标记宠臣战争议程已达成", "Mark Favourite war agenda completed"), "", { tone: "pos" });
    },
    destroy_barracks(node) {
      return pdxLeaf(node, pdxZ("焚毁黑山部分兵营建筑，其余陷入混乱", "Destroy part of Montenegro's barracks and disrupt the rest"), "", { tone: "neg" });
    },
  });

  const translateChangeVariableBlock = (isGlobal) => (node, ctx) => {
    const zh = pdxIsZh();
    const namePair = pdxFindChildPair(node.children, "name");
    const ops = [];
    for (const ch of node.children) {
      if (ch.used) continue;
      if (ch.kind === "pair" && PDX_WEIGHT_OP_KEYS.has(ch.key)) {
        ch.used = true;
        ops.push(pdxEsc(pdxSignedValue(ch.key, ch.value)));
      } else if (ch.kind === "block" && PDX_WEIGHT_OP_KEYS.has(ch.key)) {
        ops.push(`${pdxEsc(ch.key)}(${pdxSummarizeInlineValueBlock(ch, ctx)})`);
      }
    }
    const rest = node.children.filter((c) => !c.used);
    if (namePair) {
      const kindZh = isGlobal ? "全局变量" : "脚本变量";
      const kindEn = isGlobal ? "global variable" : "script variable";
      const opText = ops.length ? ` ${ops.join(" ")}` : "";
      const label = pdxZ(`变更${kindZh} ${pdxCode(namePair.value)}${opText}`, `Modify ${kindEn} ${pdxCode(namePair.value)}${opText}`);
      return pdxLeafOrExtraGroup(node, ctx, zh ? "变量" : "Variable", label, rest);
    }
    return pdxFallbackRawBlock(node, ctx);
  };

  pdxRegisterBlockRules("effect", {
    // Transparent section wrappers in Decisions / Journals / Events
    when_taken(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    immediate(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    effect(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    on_created(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    on_complete(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    on_fail(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    on_timeout(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    show_as_tooltip(node, ctx) {
      const zh = pdxIsZh();
      const inner = pdxRunStatements(node.children, ctx, "and");
      if (inner.length === 1 && inner[0].kind === "leaf") {
        return pdxLeaf(node, zh ? `（提示预览）${inner[0].html}` : `(Tooltip preview) ${inner[0].html}`);
      }
      return pdxGroup(zh ? "效果预览" : "Tooltip", zh ? "仅作提示展示的效果：" : "Shown as tooltip:", inner, { line: node.line, endLine: node.endLine });
    },

    option(node, ctx) {
      const zh = pdxIsZh();
      // Consume all option display `name` nodes (both scalar pairs and conditional `name = { trigger text }` blocks) & `default_option`
      for (const ch of node.children) {
        if (ch.key === "name") pdxMarkAll(ch);
      }
      pdxFindChildPair(node.children, "default_option");
      const trigBlock = pdxFindChildBlock(node.children, "trigger");
      const aiBlock = pdxFindChildBlock(node.children, "ai_chance");
      const out = [];
      if (trigBlock) {
        const trigItems = pdxRunStatements(trigBlock.children, { ...ctx, mode: PDX_MODES.TRIGGER }, "and");
        if (trigItems.length) {
          out.push(pdxGroup(zh ? "可见前提" : "Trigger", zh ? "该选项可用条件：" : "Option available when:", trigItems, { line: trigBlock.line, endLine: trigBlock.endLine }));
        }
      }
      out.push(...pdxRunStatements(node.children, ctx, "and"));
      if (aiBlock) {
        pdxMarkAll(aiBlock);
      }
      return out;
    },

    show_as_unavailable(node, ctx) {
      const zh = pdxIsZh();
      const inner = pdxRunStatements(node.children, { ...ctx, mode: PDX_MODES.TRIGGER }, "and");
      if (!inner.length || pdxAllTrivial(inner)) {
        return pdxLeaf(node, zh ? "不满足可用前提时作为灰显选项展示" : "Shown as disabled option when unavailable", "", { tone: "muted" });
      }
      return pdxGroup(zh ? "灰显展示" : "Unavailable preview", zh ? "不满足可用条件时，满足以下条件仍灰显可见：" : "Shown disabled when:", inner, { line: node.line, endLine: node.endLine });
    },

    ai_chance(node) {
      // Consumed cleanly when encountered inside raw effect streams; full W2 card rendered via weight renderer
      pdxMarkAll(node);
      return null;
    },

    change_variable: translateChangeVariableBlock(false),
    change_global_variable: translateChangeVariableBlock(true),
    clamp_variable: translateChangeVariableBlock(false),
    clamp_global_variable: translateChangeVariableBlock(true),

    change_relations(node, ctx) {
      const zh = pdxIsZh();
      const countryPair = pdxFindChildPair(node.children, "country") || pdxFindChildPair(node.children, "target");
      const valPair = pdxFindChildPair(node.children, "value");
      const valBlock = valPair ? null : pdxFindChildBlock(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (countryPair && (valPair || valBlock)) {
        const who = pdxCountryRefHtml(countryPair.value, ctx);
        const valHtml = valPair ? pdxEsc(pdxSignedValue("add", valPair.value)) : pdxSummarizeInlineValueBlock(valBlock, ctx);
        const tone = valPair && Number(valPair.value) < 0 ? "neg" : (valPair && Number(valPair.value) > 0 ? "pos" : "");
        const head = zh ? `与 ${who} 的外交关系 <strong>${valHtml}</strong>` : `Relations with ${who}: <strong>${valHtml}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "关系" : "Relations", head, rest, "", tone ? { tone } : {});
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_diplomatic_catalyst(node, ctx) {
      const zh = pdxIsZh();
      const typePair = pdxFindChildPair(node.children, "type");
      const tgtPair = pdxFindChildPair(node.children, "target");
      const rest = node.children.filter((c) => !c.used);
      if (typePair && tgtPair) {
        const catLabel = pdxLoc(typePair.value) || pdxPrettyKey(typePair.value);
        const tgtHtml = pdxCountryRefHtml(tgtPair.value, ctx);
        const head = zh ? `对 ${tgtHtml} 产生外交诱因「<strong>${pdxEsc(catLabel)}</strong>」` : `Create Diplomatic Catalyst "<strong>${pdxEsc(catLabel)}</strong>" toward ${tgtHtml}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "外交诱因" : "Catalyst", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    change_appeasement(node, ctx) {
      const zh = pdxIsZh();
      const amtPair = pdxFindChildPair(node.children, "amount");
      const facPair = pdxFindChildPair(node.children, "factor");
      const rest = node.children.filter((c) => !c.used);
      if (amtPair) {
        const signed = pdxSignedValue("add", amtPair.value);
        const reason = facPair ? (pdxLoc(facPair.value) || pdxPrettyKey(facPair.value)) : "";
        const note = reason ? (zh ? `（${pdxEsc(reason)}）` : ` (${pdxEsc(reason)})`) : "";
        const head = zh ? `游说安抚度 <strong>${pdxEsc(signed)}</strong>${note}` : `Lobby appeasement <strong>${pdxEsc(signed)}</strong>${note}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "安抚度" : "Appeasement", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_radicals_in_state(node, ctx) {
      return pdxTranslatePopSentimentBlock(node, ctx, false, true);
    },
    add_loyalists(node, ctx) {
      return pdxTranslatePopSentimentBlock(node, ctx, true, false);
    },
    add_loyalists_in_state(node, ctx) {
      return pdxTranslatePopSentimentBlock(node, ctx, true, true);
    },

    add_enactment_modifier(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const multPair = pdxFindChildPair(node.children, "multiplier");
      const multBlock = multPair ? null : pdxFindChildBlock(node.children, "multiplier");
      const durNote = pdxExtractDurationNote(node.children);
      const rest = node.children.filter((c) => !c.used);
      if (namePair) {
        const modPill = pdxPill("modifier", namePair.value, ctx);
        let multNote = "";
        if (multPair) {
          multNote = pdxZ(`（倍率 ×${pdxEsc(multPair.value)}）`, ` (×${pdxEsc(multPair.value)})`);
        } else if (multBlock) {
          const multSummary = pdxSummarizeInlineValueBlock(multBlock, ctx);
          multNote = pdxZ(`（倍率 ×(${multSummary})）`, ` (×(${multSummary}))`);
        }
        const statsNote = pdxOptionModifierEffectsNoteHtml(namePair.value, ctx);
        const head = pdxZ(`添加法律颁布修正 ${modPill}${multNote}${durNote}${statsNote}`, `Add law enactment modifier ${modPill}${multNote}${durNote}${statsNote}`);
        return pdxLeafOrExtraGroup(node, ctx, zh ? "颁布修正" : "Enactment", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_amendment(node, ctx) {
      const zh = pdxIsZh();
      const typePair = pdxFindChildPair(node.children, "type");
      const sponsorPair = pdxFindChildPair(node.children, "sponsor");
      const cooldownPair = pdxFindChildPair(node.children, "cooldown");
      const timeoutPair = pdxFindChildPair(node.children, "timeout");
      const rest = node.children.filter((c) => !c.used);
      if (typePair) {
        const amPill = pdxPill("lawAmendment", typePair.value, ctx);
        const extras = [];
        if (sponsorPair) {
          const spHtml = sponsorPair.value.startsWith("ig:") ? pdxPill("interestGroup", sponsorPair.value, ctx) : pdxCode(sponsorPair.value);
          extras.push(pdxZ(`发起方：${spHtml}`, `sponsor: ${spHtml}`));
        }
        if (cooldownPair) extras.push(pdxZ(`冷却 ${pdxEsc(cooldownPair.value)} 个月`, `cooldown ${pdxEsc(cooldownPair.value)} months`));
        if (timeoutPair) extras.push(pdxZ(`限时 ${pdxEsc(timeoutPair.value)} 个月`, `timeout ${pdxEsc(timeoutPair.value)} months`));
        const note = extras.length ? (zh ? `（${extras.join("，")}）` : ` (${extras.join(", ")})`) : "";
        const head = pdxZ(`为该法律添加修正案 ${amPill}${note}`, `Add amendment ${amPill}${note}`);
        return pdxLeafOrExtraGroup(node, ctx, zh ? "修正案" : "Amendment", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_journal_entry(node, ctx) {
      const zh = pdxIsZh();
      const typePair = pdxFindChildPair(node.children, "type");
      const tgtPair = pdxFindChildPair(node.children, "target");
      const rest = node.children.filter((c) => !c.used);
      if (typePair) {
        const jePill = pdxPill("journal", typePair.value, ctx);
        const tgtNote = tgtPair ? pdxZ(`（目标：${pdxCode(tgtPair.value)}）`, ` (target: ${pdxCode(tgtPair.value)})`) : "";
        const head = pdxZ(`激活日志条目 ${jePill}${tgtNote}`, `Activate Journal Entry ${jePill}${tgtNote}`);
        return pdxLeafOrExtraGroup(node, ctx, zh ? "日志" : "Journal", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_progress(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const valPair = pdxFindChildPair(node.children, "value");
      const valBlock = valPair ? null : pdxFindChildBlock(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (namePair && (valPair || valBlock)) {
        const barLabel = pdxLoc(namePair.value) || pdxPrettyKey(namePair.value);
        const valHtml = valPair ? pdxEsc(pdxSignedValue("add", valPair.value)) : pdxSummarizeInlineValueBlock(valBlock, ctx);
        const head = pdxZ(`进度条「${pdxEsc(barLabel)}」进度 <strong>${valHtml}</strong>`, `Progress bar "${pdxEsc(barLabel)}" <strong>${valHtml}</strong>`);
        return pdxLeafOrExtraGroup(node, ctx, zh ? "进度" : "Progress", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    free_character_from_void(node, ctx) {
      const zh = pdxIsZh();
      const rest = node.children.filter((c) => !c.used);
      const label = pdxZ("从虚空中释放该角色", "Release character from void");
      if (!rest.length) return pdxLeaf(node, label);
      return pdxGroup(zh ? "角色" : "Character", `${label}${zh ? "：" : ":"}`, pdxRunStatements(rest, ctx, "and"), { line: node.line, endLine: node.endLine });
    },

    set_temporary_event_immortality(node, ctx) {
      const zh = pdxIsZh();
      const charPair = pdxFindChildPair(node.children, "CHARACTER") || pdxFindChildPair(node.children, "character");
      const durPair = pdxFindChildPair(node.children, "DURATION") || pdxFindChildPair(node.children, "days") || pdxFindChildPair(node.children, "months");
      const rest = node.children.filter((c) => !c.used);
      const whoNote = charPair ? pdxZ(` ${pdxCode(charPair.value)}`, ` for ${pdxCode(charPair.value)}`) : "";
      const durNote = durPair ? pdxZ(`（持续参数 ${pdxEsc(durPair.value)}）`, ` (duration ${pdxEsc(durPair.value)})`) : "";
      const label = pdxZ(`赋予${whoNote}事件期间临时不朽状态${durNote}`, `Grant temporary event immortality${whoNote}${durNote}`);
      if (!rest.length) {
        return pdxLeaf(node, label, "", { tone: "muted" });
      }
      return pdxGroup(zh ? "不朽" : "Immortality", `${label}${zh ? "：" : ":"}`, pdxRunStatements(rest, ctx, "and"), { line: node.line, endLine: node.endLine });
    },

    revoke_temporary_event_immortality(node, ctx) {
      const zh = pdxIsZh();
      const charPairs = (node.children || []).filter((c) => !c.used && c.kind === "pair" && String(c.key || "").toLowerCase() === "character");
      charPairs.forEach((p) => { p.used = true; });
      const rest = node.children.filter((c) => !c.used);
      const whoText = charPairs.map((p) => pdxCode(p.value)).join(zh ? "、" : ", ");
      const label = whoText
        ? pdxZ(`解除 ${whoText} 的事件临时不朽状态`, `Revoke temporary event immortality for ${whoText}`)
        : pdxZ("解除事件临时不朽状态", "Revoke temporary event immortality");
      if (!rest.length) {
        return pdxLeaf(node, label, "", { tone: "muted" });
      }
      return pdxGroup(zh ? "不朽" : "Immortality", `${label}${zh ? "：" : ":"}`, pdxRunStatements(rest, ctx, "and"), { line: node.line, endLine: node.endLine });
    },

    create_diplomatic_pact(node, ctx) {
      const zh = pdxIsZh();
      const countryPair = pdxFindChildPair(node.children, "country") || pdxFindChildPair(node.children, "target");
      const typePair = pdxFindChildPair(node.children, "type");
      const rest = node.children.filter((c) => !c.used);
      if (countryPair && typePair) {
        const who = pdxCountryRefHtml(countryPair.value, ctx);
        const pactPill = pdxPill("diplomaticAction", typePair.value, ctx);
        const head = zh ? `与 ${who} 建立外交条约 ${pactPill}` : `Create diplomatic pact ${pactPill} with ${who}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "外交条约" : "Diplomatic pact", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_treaty(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const firstPair = pdxFindChildPair(node.children, "first_country");
      const secondPair = pdxFindChildPair(node.children, "second_country");
      pdxFindChildPair(node.children, "is_draft");
      pdxFindChildPair(node.children, "entered_into_force_on");
      const bindBlock = pdxFindChildBlock(node.children, "binding_period");
      const articlesBlock = pdxFindChildBlock(node.children, "articles_to_create");
      const bindNote = bindBlock ? pdxExtractDurationNote(bindBlock.children) : "";
      if (bindBlock) bindBlock.children.forEach(pdxMarkAll);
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
                if (inp.kind === "pair") {
                  inp.used = true;
                  if (inp.key === "goods") inputParts.push(pdxPill("good", inp.value, ctx));
                  else if (inp.key === "state_region" || inp.key === "state") inputParts.push(pdxPill("state", inp.value, ctx));
                  else if (inp.key === "strategic_region") inputParts.push(pdxPill("strategicRegion", inp.value, ctx));
                  else if (inp.key === "company") inputParts.push(pdxPill("company", inp.value, ctx));
                  else if (inp.key === "building_type") inputParts.push(pdxPill("building", inp.value, ctx));
                  else if (inp.key === "law") inputParts.push(pdxPill("law", inp.value, ctx));
                  else if (inp.key === "quantity") inputParts.push(pdxZ(`数量 <strong>${pdxEsc(inp.value)}</strong>`, `qty <strong>${pdxEsc(inp.value)}</strong>`));
                  else inputParts.push(`${pdxCode(inp.key)}=${pdxEsc(inp.value)}`);
                } else if (inp.kind === "block") {
                  inp.used = true;
                  for (const sub of inp.children || []) {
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
                  inp.children.forEach(pdxMarkAll);
                } else {
                  pdxMarkAll(inp);
                }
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
      const titleName = namePair ? (pdxLoc(namePair.value) || pdxPrettyKey(namePair.value)) : "";
      const parties = firstPair && secondPair
        ? `${pdxCountryRefHtml(firstPair.value, ctx)} ${zh ? "与" : "&"} ${pdxCountryRefHtml(secondPair.value, ctx)}`
        : "";
      const head = zh
        ? `缔结条约${titleName ? `「<strong>${pdxEsc(titleName)}</strong>」` : ""}${parties ? `（${parties}）` : ""}${bindNote}`
        : `Create treaty${titleName ? ` "<strong>${pdxEsc(titleName)}</strong>"` : ""}${parties ? ` (${parties})` : ""}${bindNote}`;
      const sub = [...artItems, ...rest];
      if (!sub.length) return pdxLeaf(node, head);
      return pdxGroup(zh ? "缔结条约" : "Treaty", `${head}${zh ? "，包含条款：" : " with articles:"}`, sub, { line: node.line, endLine: node.endLine });
    },

    create_incident(node, ctx) {
      const zh = pdxIsZh();
      const countryPair = pdxFindChildPair(node.children, "country") || pdxFindChildPair(node.children, "target");
      const valPair = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (countryPair && valPair) {
        const who = pdxCountryRefHtml(countryPair.value, ctx);
        const signed = pdxSignedValue("add", valPair.value);
        const head = zh ? `对 ${who} 制造外交事件（恶名 <strong>${pdxEsc(signed)}</strong>）` : `Create Diplomatic Incident against ${who} (Infamy <strong>${pdxEsc(signed)}</strong>)`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "外交事件" : "Incident", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    set_owes_obligation_to(node, ctx) {
      const zh = pdxIsZh();
      const countryPair = pdxFindChildPair(node.children, "country");
      const setPair = pdxFindChildPair(node.children, "setting");
      const rest = node.children.filter((c) => !c.used);
      if (countryPair && setPair) {
        const who = pdxCountryRefHtml(countryPair.value, ctx);
        const isYes = setPair.value !== "no";
        const head = isYes
          ? (zh ? `设定对 ${who} 负有义务` : `Set owing an Obligation to ${who}`)
          : (zh ? `清除对 ${who} 所负的义务` : `Clear Obligation owed to ${who}`);
        return pdxLeafOrExtraGroup(node, ctx, zh ? "义务" : "Obligation", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    set_secret_goal(node, ctx) {
      const zh = pdxIsZh();
      const countryPair = pdxFindChildPair(node.children, "country");
      const goalPair = pdxFindChildPair(node.children, "secret_goal");
      const rest = node.children.filter((c) => !c.used);
      if (countryPair && goalPair) {
        const who = pdxCountryRefHtml(countryPair.value, ctx);
        const gObj = PDX_AI_SECRET_GOAL_LABELS[String(goalPair.value || "").toLowerCase()];
        const goalLabel = gObj ? pdxZ(gObj.zh, gObj.en) : (pdxLoc(goalPair.value) || pdxPrettyKey(goalPair.value));
        const head = zh ? `设定对 ${who} 的秘密外交目标为 <strong>${pdxEsc(goalLabel)}</strong>` : `Set secret diplomatic goal toward ${who} to <strong>${pdxEsc(goalLabel)}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "秘密目标" : "Secret goal", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_war_goal(node, ctx) {
      const zh = pdxIsZh();
      const holderPair = pdxFindChildPair(node.children, "holder");
      const typePair = pdxFindChildPair(node.children, "type");
      const tgtCountry = pdxFindChildPair(node.children, "target_country");
      const tgtState = pdxFindChildPair(node.children, "target_state");
      const primaryPair = pdxFindChildPair(node.children, "primary_demand");
      const rest = node.children.filter((c) => !c.used);
      if (typePair) {
        const wgPill = pdxPill("warGoal", typePair.value, ctx);
        const holderNote = holderPair ? pdxZ(`为 ${pdxCountryRefHtml(holderPair.value, ctx)} `, `For ${pdxCountryRefHtml(holderPair.value, ctx)}: `) : "";
        const targets = [];
        if (tgtCountry) targets.push(pdxCountryRefHtml(tgtCountry.value, ctx));
        if (tgtState) targets.push(tgtState.value.startsWith("s:") ? pdxPill("state", tgtState.value, ctx) : pdxCode(tgtState.value));
        if (primaryPair && primaryPair.value === "yes") targets.push(pdxZ("主要诉求", "primary demand"));
        const tgtNote = targets.length ? (zh ? `（针对 ${targets.join(" · ")}）` : ` (target: ${targets.join(" · ")})`) : "";
        const head = zh ? `${holderNote}添加战争目标 ${wgPill}${tgtNote}` : `${holderNote}Add War Goal ${wgPill}${tgtNote}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "战争目标" : "War goal", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_country(node, ctx) {
      const zh = pdxIsZh();
      const tagPair = pdxFindChildPair(node.children, "tag");
      const originPair = pdxFindChildPair(node.children, "origin");
      const statePairs = [];
      for (const ch of node.children) {
        if (!ch.used && ch.kind === "pair" && (ch.key === "state" || ch.key === "province")) {
          ch.used = true;
          statePairs.push(ch);
        }
      }
      const onCreated = pdxFindChildBlock(node.children, "on_created");
      const onCreatedItems = onCreated ? pdxRunStatements(onCreated.children, pdxChildCtx(ctx, "country", { mode: PDX_MODES.EFFECT }), "and") : [];
      const rest = pdxRunStatements(node.children.filter((c) => !c.used), pdxChildCtx(ctx, "country", { mode: PDX_MODES.EFFECT }), "and");
      const tagHtml = tagPair ? pdxCountryRefHtml(tagPair.value, ctx) : "";
      const extras = [];
      if (originPair) extras.push(pdxZ(`源自 ${pdxCountryRefHtml(originPair.value, ctx)}`, `origin ${pdxCountryRefHtml(originPair.value, ctx)}`));
      if (statePairs.length) {
        const locs = statePairs.map((sp) => (sp.value.startsWith("s:") ? pdxPill("state", sp.value, ctx) : pdxCode(sp.value)));
        extras.push(locs.join(" / "));
      }
      const note = extras.length ? (zh ? `（${extras.join("，")}）` : ` (${extras.join(", ")})`) : "";
      const head = zh ? `建立新国家 ${tagHtml}${note}` : `Create country ${tagHtml}${note}`;
      const sub = [...onCreatedItems, ...rest];
      if (!sub.length) return pdxLeaf(node, head);
      return pdxGroup(zh ? "建国" : "Create country", `${head}${zh ? "，并执行：" : ", then:"}`, sub, { line: node.line, endLine: node.endLine });
    },

    set_owner_of_provinces(node, ctx) {
      const zh = pdxIsZh();
      const countryPair = pdxFindChildPair(node.children, "country");
      const provBlock = pdxFindChildBlock(node.children, "provinces");
      const rest = node.children.filter((c) => !c.used);
      if (countryPair && provBlock) {
        const who = pdxCountryRefHtml(countryPair.value, ctx);
        const provs = (provBlock.children || []).map((c) => {
          c.used = true;
          return pdxCode(c.value || c.key);
        });
        provBlock.children.forEach(pdxMarkAll);
        const provSummary = provs.length <= 4 ? provs.join(" ") : `${provs.slice(0, 3).join(" ")} ${pdxZ(`等 ${provs.length} 个地块`, `(+${provs.length - 3} more)`)}`;
        const head = zh ? `将地块 ${provSummary} 移交给 ${who}` : `Transfer provinces ${provSummary} to ${who}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "地块移交" : "Provinces", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_technology_progress(node, ctx) {
      const zh = pdxIsZh();
      const techPair = pdxFindChildPair(node.children, "technology");
      const progPair = pdxFindChildPair(node.children, "progress");
      const rest = node.children.filter((c) => !c.used);
      if (techPair && progPair) {
        const techPill = pdxPill("technology", techPair.value, ctx);
        const signed = pdxSignedValue("add", progPair.value);
        const head = zh ? `科技 ${techPill} 研究进度 <strong>${pdxEsc(signed)}</strong>` : `Technology ${techPill} research progress <strong>${pdxEsc(signed)}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "科技进度" : "Tech progress", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_political_lobby(node, ctx) {
      const zh = pdxIsZh();
      const typePair = pdxFindChildPair(node.children, "type");
      const tgtPair = pdxFindChildPair(node.children, "target");
      const reasonPair = pdxFindChildPair(node.children, "lobby_formation_reason");
      const igs = [];
      for (const ch of node.children) {
        if (!ch.used && ch.kind === "pair" && ch.key === "add_interest_group") {
          ch.used = true;
          igs.push(pdxPill("interestGroup", ch.value, ctx));
        }
      }
      const rest = node.children.filter((c) => !c.used);
      if (typePair) {
        const lobbyPill = pdxPill("politicalLobby", typePair.value, ctx);
        const REASON_LABELS = {
          diplomacy: ["外交", "diplomacy"],
          ideology: ["意识形态", "ideology"],
          religion: ["宗教", "religion"],
          technology: ["科技", "technology"],
          economy: ["经济", "economy"],
          aggression: ["侵略", "aggression"],
          defense: ["防卫", "defense"],
        };
        const rKey = String(reasonPair?.value || "").toLowerCase();
        const rText = reasonPair
          ? (REASON_LABELS[rKey] ? pdxZ(REASON_LABELS[rKey][0], REASON_LABELS[rKey][1]) : (pdxLoc(reasonPair.value) || reasonPair.value))
          : "";
        const meta = [];
        if (tgtPair) meta.push(pdxZ(`针对 ${pdxCountryRefHtml(tgtPair.value, ctx)}`, `targeting ${pdxCountryRefHtml(tgtPair.value, ctx)}`));
        if (rText) meta.push(pdxZ(`成因：${pdxEsc(rText)}`, `reason: ${pdxEsc(rText)}`));
        const metaNote = meta.length ? (zh ? `（${meta.join("，")}）` : ` (${meta.join(", ")})`) : "";
        const igNote = igs.length ? pdxZ(`，初始成员：${igs.join(" ")}`, `, members: ${igs.join(" ")}`) : "";
        const head = zh ? `成立政治游说团 ${lobbyPill}${metaNote}${igNote}` : `Create Political Lobby ${lobbyPill}${metaNote}${igNote}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "政治游说团" : "Political lobby", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_political_movement(node, ctx) {
      const zh = pdxIsZh();
      const typePair = pdxFindChildPair(node.children, "type");
      const culPair = pdxFindChildPair(node.children, "culture");
      const relPair = pdxFindChildPair(node.children, "religion");
      const rest = node.children.filter((c) => !c.used);
      if (typePair) {
        const movPill = pdxPill("politicalMovement", typePair.value, ctx);
        const quals = [];
        if (culPair) quals.push(pdxPill("culture", culPair.value, ctx));
        if (relPair) quals.push(pdxPill("religion", relPair.value, ctx));
        const note = quals.length ? (zh ? `（${quals.join(" · ")}）` : ` (${quals.join(" · ")})`) : "";
        const head = zh ? `发起政治运动 ${movPill}${note}` : `Create Political Movement ${movPill}${note}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "政治运动" : "Movement", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    start_national_awakening(node, ctx) {
      const zh = pdxIsZh();
      const culPair = pdxFindChildPair(node.children, "culture");
      const srPair = pdxFindChildPair(node.children, "state_region");
      const durNote = pdxExtractDurationNote(node.children);
      const rest = node.children.filter((c) => !c.used);
      if (culPair) {
        const culPill = pdxPill("culture", culPair.value, ctx);
        const where = srPair ? pdxZ(`在 ${pdxPill("state", srPair.value, ctx)} `, `in ${pdxPill("state", srPair.value, ctx)} `) : "";
        const head = zh ? `${where}开启 ${culPill} 民族觉醒${durNote}` : `Start ${culPill} National Awakening ${where}${durNote}`.trim();
        return pdxLeafOrExtraGroup(node, ctx, zh ? "民族觉醒" : "National awakening", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    replace_character_roles(node, ctx) {
      const zh = pdxIsZh();
      const addBlock = pdxFindChildBlock(node.children, "add");
      const remBlock = pdxFindChildBlock(node.children, "remove");
      const remAll = pdxFindChildPair(node.children, "remove_all");
      const rest = node.children.filter((c) => !c.used);
      if (addBlock || remBlock || remAll) {
        const mapRoles = (blk) => (blk?.children || []).map((c) => {
          c.used = true;
          const raw = c.value || c.key;
          const rk = raw.replace(/^character_role_/, "");
          const lbl = (typeof characterRoleLabel === "function" ? characterRoleLabel(rk) : "") || pdxLoc(raw) || pdxPrettyKey(rk);
          return `<strong>${pdxEsc(lbl)}</strong>`;
        });
        const added = mapRoles(addBlock);
        const removed = mapRoles(remBlock);
        if (addBlock) addBlock.children.forEach(pdxMarkAll);
        if (remBlock) remBlock.children.forEach(pdxMarkAll);
        const parts = [];
        if (remAll && remAll.value === "yes") parts.push(pdxZ("清除原有全部身份", "clear existing roles"));
        if (removed.length) parts.push(pdxZ(`移除 ${removed.join(" / ")}`, `remove ${removed.join(" / ")}`));
        if (added.length) parts.push(pdxZ(`赋予 ${added.join(" / ")}`, `grant ${added.join(" / ")}`));
        const head = zh ? `调整角色身份：${parts.join("，")}` : `Update character roles: ${parts.join(", ")}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "角色身份" : "Character roles", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    convert_population(node, ctx) {
      const zh = pdxIsZh();
      const tgtPair = pdxFindChildPair(node.children, "target");
      const valPair = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgtPair && valPair) {
        const tgtPill = tgtPair.value.startsWith("cu:") ? pdxPill("culture", tgtPair.value, ctx) : pdxPill("religion", tgtPair.value, ctx);
        const num = Number(valPair.value);
        const pct = Number.isFinite(num) ? `${pdxNumberText(num * 100)}%` : valPair.value;
        const head = zh ? `使该地区 <strong>${pdxEsc(pct)}</strong> 的人口转变为 ${tgtPill}` : `Convert <strong>${pdxEsc(pct)}</strong> of state population to ${tgtPill}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "人口转变" : "Convert pops", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    kill_population_percent_in_state(node, ctx) {
      const zh = pdxIsZh();
      const pctPair = pdxFindChildPair(node.children, "percent") || pdxFindChildPair(node.children, "value");
      const culPair = pdxFindChildPair(node.children, "culture");
      const relPair = pdxFindChildPair(node.children, "religion");
      const popPair = pdxFindChildPair(node.children, "pop_type");
      const strataPair = pdxFindChildPair(node.children, "strata");
      const rest = node.children.filter((c) => !c.used);
      if (pctPair) {
        const quals = [];
        if (culPair) quals.push(pdxPill("culture", culPair.value, ctx));
        if (relPair) quals.push(pdxPill("religion", relPair.value, ctx));
        if (popPair) quals.push(pdxPill("popType", popPair.value, ctx));
        if (strataPair) quals.push(pdxCode(strataPair.value));
        const num = Number(pctPair.value);
        const pct = Number.isFinite(num) ? `${pdxNumberText(num * 100)}%` : pctPair.value;
        const qualNote = quals.length ? `${quals.join(" / ")} ` : "";
        const head = zh ? `该地区 ${qualNote}人口伤亡 <strong>${pdxEsc(pct)}</strong>` : `State ${qualNote}population losses: <strong>${pdxEsc(pct)}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "人口伤亡" : "Population loss", head, rest, "", { tone: "neg" });
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_culture_standard_of_living_modifier(node, ctx) {
      const zh = pdxIsZh();
      const culPair = pdxFindChildPair(node.children, "culture");
      const multPair = pdxFindChildPair(node.children, "multiplier");
      const durNote = pdxExtractDurationNote(node.children);
      const rest = node.children.filter((c) => !c.used);
      if (culPair) {
        const culPill = pdxPill("culture", culPair.value, ctx);
        const signed = multPair ? ` <strong>${pdxEsc(pdxSignedValue("add", multPair.value))}</strong>` : "";
        const head = zh ? `${culPill} 人群生活水平修正${signed}${durNote}` : `${culPill} Standard of Living modifier${signed}${durNote}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "生活水平" : "SoL modifier", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_religion_standard_of_living_modifier(node, ctx) {
      const zh = pdxIsZh();
      const relPair = pdxFindChildPair(node.children, "religion");
      const multPair = pdxFindChildPair(node.children, "multiplier");
      const durNote = pdxExtractDurationNote(node.children);
      const rest = node.children.filter((c) => !c.used);
      if (relPair) {
        const relPill = pdxPill("religion", relPair.value, ctx);
        const signed = multPair ? ` <strong>${pdxEsc(pdxSignedValue("add", multPair.value))}</strong>` : "";
        const head = zh ? `${relPill} 人群生活水平修正${signed}${durNote}` : `${relPill} Standard of Living modifier${signed}${durNote}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "生活水平" : "SoL modifier", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_cultural_acceptance_modifier(node, ctx) {
      const zh = pdxIsZh();
      const culPair = pdxFindChildPair(node.children, "culture");
      const multPair = pdxFindChildPair(node.children, "multiplier");
      const durNote = pdxExtractDurationNote(node.children);
      const rest = node.children.filter((c) => !c.used);
      if (culPair) {
        const culPill = pdxPill("culture", culPair.value, ctx);
        const signed = multPair ? ` <strong>${pdxEsc(pdxSignedValue("add", multPair.value))}</strong>` : "";
        const head = zh ? `${culPill} 接纳度修正${signed}${durNote}` : `${culPill} Acceptance modifier${signed}${durNote}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "接纳度修正" : "Acceptance", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_fervor_target_modifier(node, ctx) {
      const zh = pdxIsZh();
      const culPair = pdxFindChildPair(node.children, "culture");
      const multPair = pdxFindChildPair(node.children, "multiplier");
      const durNote = pdxExtractDurationNote(node.children);
      const rest = node.children.filter((c) => !c.used);
      if (culPair) {
        const culPill = pdxPill("culture", culPair.value, ctx);
        const signed = multPair ? ` <strong>${pdxEsc(pdxSignedValue("add", multPair.value))}</strong>` : "";
        const head = zh ? `${culPill} 文化热情目标修正${signed}${durNote}` : `${culPill} Fervor target modifier${signed}${durNote}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "热情修正" : "Fervor", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_leverage(node, ctx) {
      const zh = pdxIsZh();
      const tgtPair = pdxFindChildPair(node.children, "target");
      const valPair = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgtPair && valPair) {
        const who = pdxCountryRefHtml(tgtPair.value, ctx);
        const signed = pdxSignedValue("add", valPair.value);
        const head = zh ? `对 ${who} 的国家集团影响 <strong>${pdxEsc(signed)}</strong>` : `Power Bloc Leverage over ${who}: <strong>${pdxEsc(signed)}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "集团影响" : "Leverage", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    set_hub_name(node, ctx) {
      const zh = pdxIsZh();
      const typePair = pdxFindChildPair(node.children, "type");
      const namePair = pdxFindChildPair(node.children, "name");
      const rest = node.children.filter((c) => !c.used);
      if (namePair) {
        const hubLabel = pdxLoc(namePair.value) || pdxPrettyKey(namePair.value);
        const typeNote = typePair ? pdxZ(`（${pdxEsc(typePair.value)}）`, ` (${pdxEsc(typePair.value)})`) : "";
        const head = zh ? `更名地图城市枢纽${typeNote}为「<strong>${pdxEsc(hubLabel)}</strong>」` : `Rename hub${typeNote} to "<strong>${pdxEsc(hubLabel)}</strong>"`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "城市更名" : "Hub name", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_building(node, ctx) {
      const zh = pdxIsZh();
      const bPair = pdxFindChildPair(node.children, "building");
      const lvlPair = pdxFindChildPair(node.children, "level");
      const resPair = pdxFindChildPair(node.children, "reserves");
      const subPair = pdxFindChildPair(node.children, "subsidized");
      const pmBlock = pdxFindChildBlock(node.children, "activate_production_methods");
      const ownBlock = pdxFindChildBlock(node.children, "add_ownership");
      const pms = pmBlock
        ? (pmBlock.children || []).map((c) => { c.used = true; return pdxPill("productionMethod", c.value || c.key, ctx); })
        : [];
      if (pmBlock) pmBlock.children.forEach(pdxMarkAll);
      const ownItems = [];
      if (ownBlock) {
        for (const holder of ownBlock.children || []) {
          if (holder.kind === "block") {
            holder.used = true;
            const hbType = pdxFindChildPair(holder.children, "type");
            const hCountry = pdxFindChildPair(holder.children, "country");
            const hLevels = pdxFindChildPair(holder.children, "levels");
            const hRegion = pdxFindChildPair(holder.children, "region");
            const hRest = holder.children.filter((c) => !c.used);
            const parts = [];
            if (holder.key === "country" || (!hbType && hCountry)) {
              parts.push(pdxZ("国有持股", "Country-owned"));
            } else if (hbType) {
              parts.push(pdxPill("building", hbType.value, ctx));
            }
            if (hCountry) parts.push(pdxCountryRefHtml(hCountry.value, ctx));
            if (hRegion) parts.push(pdxPill("state", hRegion.value, ctx));
            if (hLevels) parts.push(pdxZ(`${pdxEsc(hLevels.value)} 级`, `${pdxEsc(hLevels.value)} level(s)`));
            const ownHead = pdxZ(`产权归属：${parts.join(" · ")}`, `Ownership: ${parts.join(" · ")}`);
            ownItems.push(pdxLeafOrExtraGroup(holder, ctx, zh ? "产权" : "Ownership", ownHead, hRest));
          } else {
            ownItems.push(...pdxRunStatements([holder], ctx, "and"));
          }
        }
      }
      const rest = node.children.filter((c) => !c.used);
      if (bPair) {
        const bPill = pdxPill("building", bPair.value, ctx);
        const notes = [];
        if (lvlPair) notes.push(pdxZ(`等级 ${pdxEsc(lvlPair.value)}`, `level ${pdxEsc(lvlPair.value)}`));
        if (subPair && subPair.value === "yes") notes.push(pdxZ("开启补贴", "subsidized"));
        const metaNote = notes.length ? (zh ? `（${notes.join("，")}）` : ` (${notes.join(", ")})`) : "";
        const pmNote = pms.length ? pdxZ(`，启用 ${pms.join(" ")}`, `, PM: ${pms.join(" ")}`) : "";
        if (resPair) resPair.used = true;
        const head = zh ? `建造 ${bPill}${metaNote}${pmNote}` : `Create ${bPill}${metaNote}${pmNote}`;
        const extraItems = [...ownItems, ...pdxRunStatements(rest, ctx, "and")];
        if (!extraItems.length) return pdxLeaf(node, head);
        return pdxGroup(zh ? "建造建筑" : "Create building", `${head}${zh ? "：" : ":"}`, extraItems, { line: node.line, endLine: node.endLine });
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_diplomatic_play(node, ctx) {
      const zh = pdxIsZh();
      const typePair = pdxFindChildPair(node.children, "type");
      const tgtCountry = pdxFindChildPair(node.children, "target_country");
      const tgtState = pdxFindChildPair(node.children, "target_state");
      const warPair = pdxFindChildPair(node.children, "war");
      const escPair = pdxFindChildPair(node.children, "escalation");
      pdxFindChildPair(node.children, "name");
      const rest = pdxRunStatements(node.children.filter((c) => !c.used), ctx, "and");
      const wgPill = typePair ? pdxPill("warGoal", typePair.value, ctx) : "";
      const targets = [];
      if (tgtCountry) targets.push(pdxCountryRefHtml(tgtCountry.value, ctx));
      if (tgtState) targets.push(tgtState.value.startsWith("s:") ? pdxPill("state", tgtState.value, ctx) : pdxCode(tgtState.value));
      if (escPair) targets.push(pdxZ(`初始升级度 ${pdxEsc(escPair.value)}`, `escalation ${pdxEsc(escPair.value)}`));
      if (warPair && warPair.value === "yes") targets.push(pdxZ("直接爆发战争", "starts war immediately"));
      const tgtNote = targets.length ? (zh ? `（${targets.join(" · ")}）` : ` (${targets.join(" · ")})`) : "";
      const head = zh ? `发起外交博弈 ${wgPill}${tgtNote}` : `Start Diplomatic Play ${wgPill}${tgtNote}`;
      if (!rest.length) return pdxLeaf(node, head);
      return pdxGroup(zh ? "外交博弈" : "Diplomatic play", `${head}${zh ? "：" : ":"}`, rest, { line: node.line, endLine: node.endLine });
    },

    add_target_backers(node, ctx) {
      const countries = (node.children || []).map((c) => {
        c.used = true;
        return pdxCountryRefHtml(c.value || c.key, ctx);
      });
      node.children.forEach(pdxMarkAll);
      return pdxLeaf(node, pdxZ(`将 ${countries.join(" ")} 加入防守方阵营`, `Add ${countries.join(" ")} as target backers`));
    },

    danubian_federation_anger_culture(node, ctx) {
      const cul = pdxFindChildPair(node.children, "CULTURE");
      const deg = pdxFindChildPair(node.children, "DEGREE");
      const rest = node.children.filter((c) => !c.used);
      if (cul) {
        const cPill = pdxPill("culture", cul.value, ctx);
        const rad = deg ? pdxFormatRadicalsValue(deg.value) : "";
        const head = pdxZ(`引发多瑙联邦境内 ${cPill} 不满${rad ? `（激进派 +${rad}）` : ""}`, `Anger ${cPill} pops across Federation${rad ? ` (+${rad} radicals)` : ""}`);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("联邦文化", "Federation"), head, rest, "", { tone: "neg" });
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    danubian_federation_please_culture(node, ctx) {
      const cul = pdxFindChildPair(node.children, "CULTURE");
      const deg = pdxFindChildPair(node.children, "DEGREE");
      const rest = node.children.filter((c) => !c.used);
      if (cul) {
        const cPill = pdxPill("culture", cul.value, ctx);
        const loy = deg ? pdxFormatRadicalsValue(deg.value) : "";
        const head = pdxZ(`安抚多瑙联邦境内 ${cPill} 人群${loy ? `（效忠派 +${loy}）` : ""}`, `Please ${cPill} pops across Federation${loy ? ` (+${loy} loyalists)` : ""}`);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("联邦文化", "Federation"), head, rest, "", { tone: "pos" });
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    danubian_federation_integrate_culture(node, ctx) {
      const cul = pdxFindChildPair(node.children, "CULTURE");
      const rest = node.children.filter((c) => !c.used);
      if (cul) {
        const cPill = pdxPill("culture", cul.value, ctx);
        const head = pdxZ(`将 ${cPill} 整合纳入多瑙联邦主流文化`, `Integrate ${cPill} into Danubian Federation primary cultures`);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("联邦文化", "Federation"), head, rest, "", { tone: "pos" });
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    danubian_federation_disqualify_culture(node, ctx) {
      const cul = pdxFindChildPair(node.children, "CULTURE");
      const rest = node.children.filter((c) => !c.used);
      if (cul) {
        const cPill = pdxPill("culture", cul.value, ctx);
        const head = pdxZ(`将 ${cPill} 排除出多瑙联邦整合范围`, `Exclude ${cPill} from Danubian Federation integration`);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("联邦文化", "Federation"), head, rest, "", { tone: "neg" });
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_character(node, ctx) {
      const zh = pdxIsZh();
      const tplPair = pdxFindChildPair(node.children, "template");
      const firstNamePair = pdxFindChildPair(node.children, "first_name");
      const lastNamePair = pdxFindChildPair(node.children, "last_name");
      const birthDatePair = pdxFindChildPair(node.children, "birth_date");
      pdxFindChildPair(node.children, "dna");
      const igPair = pdxFindChildPair(node.children, "interest_group");
      const culPair = pdxFindChildPair(node.children, "culture");
      const relPair = pdxFindChildPair(node.children, "religion");
      const ideoPair = pdxFindChildPair(node.children, "ideology");
      const rolePair = pdxFindChildPair(node.children, "role");
      const holdPair = pdxFindChildPair(node.children, "holding_type");
      const hqPair = pdxFindChildPair(node.children, "hq");
      const homeRegPair = pdxFindChildPair(node.children, "home_region");
      const rankPair = pdxFindChildPair(node.children, "commander_rank");
      const savePair = pdxFindChildPair(node.children, "save_scope_as");
      const roles = [];
      for (const [rk, rZh, rEn] of [
        ["ruler", "统治者", "ruler"],
        ["heir", "继承人", "heir"],
        ["ig_leader", "集团领袖", "IG leader"],
        ["is_general", "陆军将领", "general"],
        ["is_admiral", "海军将领", "admiral"],
        ["is_agitator", "鼓动者", "agitator"],
      ]) {
        const rp = pdxFindChildPair(node.children, rk);
        if (rp && rp.value === "yes") roles.push(zh ? rZh : rEn);
      }
      if (rolePair) roles.push(pdxRoleLabel(rolePair.value));
      const femalePair = pdxFindChildPair(node.children, "female");
      const noblePair = pdxFindChildPair(node.children, "noble");
      const histPair = pdxFindChildPair(node.children, "historical");
      const agePair = pdxFindChildPair(node.children, "age");
      const traitsBlock = pdxFindChildBlock(node.children, "traits");
      const traitPills = traitsBlock
        ? traitsBlock.children.map((t) => { t.used = true; return pdxPill("characterTrait", t.value || t.key, ctx); }).filter(Boolean)
        : [];
      const traitGenBlock = pdxFindChildBlock(node.children, "trait_generation");
      const traitGenItems = traitGenBlock
        ? pdxRunStatements(traitGenBlock.children, pdxChildCtx(ctx, "character", { mode: PDX_MODES.EFFECT }), "and")
        : [];
      const onCreatedBlock = pdxFindChildBlock(node.children, "on_created");
      const onCreatedItems = onCreatedBlock ? pdxRunStatements(onCreatedBlock.children, pdxChildCtx(ctx, "character", { mode: PDX_MODES.EFFECT }), "and") : [];
      const rest = pdxRunStatements(node.children.filter((c) => !c.used), pdxChildCtx(ctx, "character", { mode: PDX_MODES.EFFECT }), "and");

      const parts = [];
      if (tplPair) parts.push(pdxPill("character", tplPair.value, ctx));
      if (firstNamePair || lastNamePair) {
        const fn = firstNamePair ? (pdxLoc(firstNamePair.value) || firstNamePair.value) : "";
        const ln = lastNamePair ? (pdxLoc(lastNamePair.value) || lastNamePair.value) : "";
        const fullName = [fn, ln].filter(Boolean).join(" ");
        if (fullName) parts.push(`<strong>${pdxEsc(fullName)}</strong>`);
      }
      if (roles.length) parts.push(`<strong>${pdxEsc(roles.join(" / "))}</strong>`);
      if (rankPair) parts.push(pdxEsc(pdxLoc(rankPair.value) || pdxPrettyKey(rankPair.value)));
      if (femalePair && (femalePair.value === "yes" || femalePair.value === "no")) {
        parts.push(femalePair.value === "yes" ? pdxZ("女性", "female") : pdxZ("男性", "male"));
      }
      if (noblePair && noblePair.value === "yes") parts.push(pdxZ("贵族", "noble"));
      if (histPair && histPair.value === "yes") parts.push(pdxZ("历史角色", "historical"));
      if (agePair) parts.push(pdxZ(`年龄 ${pdxEsc(agePair.value)}`, `age ${pdxEsc(agePair.value)}`));
      else if (birthDatePair) parts.push(pdxZ(`生于 ${pdxEsc(birthDatePair.value)}`, `born ${pdxEsc(birthDatePair.value)}`));
      if (igPair) parts.push(igPair.value.startsWith("scope:") ? pdxCode(igPair.value) : pdxPill("interestGroup", igPair.value, ctx));
      if (ideoPair) parts.push(ideoPair.value.startsWith("scope:") ? pdxCode(ideoPair.value) : pdxPill("ideology", ideoPair.value, ctx));
      if (culPair) parts.push(culPair.value.startsWith("scope:") ? pdxCode(culPair.value) : pdxPill("culture", culPair.value, ctx));
      if (relPair) parts.push(relPair.value.startsWith("scope:") ? pdxCode(relPair.value) : pdxPill("religion", relPair.value, ctx));
      if (holdPair) parts.push(pdxPill("building", holdPair.value, ctx));
      if (hqPair) parts.push(pdxPill("strategicRegion", hqPair.value, ctx));
      if (homeRegPair) parts.push(pdxPill("state", homeRegPair.value, ctx));
      if (traitPills.length) parts.push(traitPills.join(" "));
      if (savePair) parts.push(pdxZ(`存为 ${pdxCode(savePair.value)}`, `as ${pdxCode(savePair.value)}`));

      const head = zh
        ? `创建新角色${parts.length ? `（${parts.join(" · ")}）` : ""}`
        : `Create character${parts.length ? ` (${parts.join(" · ")})` : ""}`;
      const subItems = [...traitGenItems, ...onCreatedItems, ...rest];
      if (!subItems.length) return pdxLeaf(node, head);
      return pdxGroup(zh ? "创建角色" : "Character", `${head}${zh ? "，并执行：" : ", then:"}`, subItems, { line: node.line, endLine: node.endLine });
    },

    // Single-roll probabilistic effect block: `random = { chance = 25 [modifier = { ... }] <effects...> }`
    random(node, ctx) {
      const zh = pdxIsZh();
      const chancePair = pdxFindChildPair(node.children, "chance");
      const chanceBlock = chancePair ? null : pdxFindChildBlock(node.children, "chance");
      const modBlocks = node.children.filter((c) => !c.used && c.kind === "block" && (c.key === "modifier" || c.key === "compare_modifier"));
      const modNotes = modBlocks.map((mb) => pdxSummarizeInlineValueBlock(mb, ctx)).filter(Boolean);
      const effItems = pdxRunStatements(node.children.filter((c) => !c.used), ctx, "and");
      const chanceText = chancePair
        ? `${pdxEsc(pdxNumberText(chancePair.value))}%`
        : chanceBlock
          ? `${pdxSummarizeInlineValueBlock(chanceBlock, ctx)}%`
          : "";
      const modNote = modNotes.length ? (zh ? `（修正：${modNotes.join("，")}）` : ` (modifiers: ${modNotes.join(", ")})`) : "";
      const head = chanceText
        ? pdxZ(`以 <strong>${chanceText}</strong> 概率${modNote}执行：`, `With <strong>${chanceText}</strong> chance${modNote}:`)
        : pdxZ("按概率随机执行：", "Randomly execute:");
      return pdxGroup(zh ? "概率" : "Chance", head, effItems, { line: node.line, endLine: node.endLine });
    },

    add_to_variable_list(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const tgtPair = pdxFindChildPair(node.children, "target");
      const rest = node.children.filter((c) => !c.used);
      if (namePair && tgtPair) {
        const head = zh
          ? `向变量列表 ${pdxCode(namePair.value)} 加入 ${pdxCode(tgtPair.value)}`
          : `Add ${pdxCode(tgtPair.value)} to variable list ${pdxCode(namePair.value)}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "列表" : "List", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    add_to_global_variable_list(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const tgtPair = pdxFindChildPair(node.children, "target");
      const rest = node.children.filter((c) => !c.used);
      if (namePair && tgtPair) {
        const head = zh
          ? `向全局变量列表 ${pdxCode(namePair.value)} 加入 ${pdxCode(tgtPair.value)}`
          : `Add ${pdxCode(tgtPair.value)} to global variable list ${pdxCode(namePair.value)}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "全局列表" : "Global list", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    remove_list_variable(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const tgtPair = pdxFindChildPair(node.children, "target");
      const rest = node.children.filter((c) => !c.used);
      if (namePair && tgtPair) {
        const head = zh
          ? `从变量列表 ${pdxCode(namePair.value)} 移除 ${pdxCode(tgtPair.value)}`
          : `Remove ${pdxCode(tgtPair.value)} from variable list ${pdxCode(namePair.value)}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "列表" : "List", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    remove_global_list_variable(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const tgtPair = pdxFindChildPair(node.children, "target");
      const rest = node.children.filter((c) => !c.used);
      if (namePair && tgtPair) {
        const head = zh
          ? `从全局变量列表 ${pdxCode(namePair.value)} 移除 ${pdxCode(tgtPair.value)}`
          : `Remove ${pdxCode(tgtPair.value)} from global variable list ${pdxCode(namePair.value)}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "全局列表" : "Global list", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    add_to_global_variable_map(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const keyPair = pdxFindChildPair(node.children, "key");
      const tgtPair = pdxFindChildPair(node.children, "target") || pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (namePair && keyPair && tgtPair) {
        const head = zh
          ? `在全局映射表 ${pdxCode(namePair.value)} 中记录 ${pdxCode(keyPair.value)} → ${pdxCode(tgtPair.value)}`
          : `Set ${pdxCode(keyPair.value)} → ${pdxCode(tgtPair.value)} in global map ${pdxCode(namePair.value)}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "映射表" : "Global map", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    set_bar_progress(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const valPair = pdxFindChildPair(node.children, "value");
      const valBlock = valPair ? null : pdxFindChildBlock(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (namePair && (valPair || valBlock)) {
        const barName = pdxLoc(namePair.value) || pdxPrettyKey(namePair.value);
        const valText = valPair ? pdxEsc(pdxFormatFormulaOperand(valPair.value)) : pdxSummarizeInlineValueBlock(valBlock, ctx);
        const head = zh
          ? `将进度条「<strong>${pdxEsc(barName)}</strong>」设为 <strong>${valText}</strong>`
          : `Set progress bar "<strong>${pdxEsc(barName)}</strong>" to <strong>${valText}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "进度条" : "Progress bar", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    rebind_prestige_good_company(node, ctx) {
      const zh = pdxIsZh();
      const goodPair = pdxFindChildPair(node.children, "prestige_good")
        || pdxFindChildPair(node.children, "goods")
        || pdxFindChildPair(node.children, "good")
        || pdxFindChildPair(node.children, "GOODS");
      const compPair = pdxFindChildPair(node.children, "company")
        || pdxFindChildPair(node.children, "company_type")
        || pdxFindChildPair(node.children, "COMPANY");
      pdxFindChildPair(node.children, "UNLOCK_VAR");
      pdxFindChildPair(node.children, "TIMER_VAR");
      const rest = node.children.filter((c) => !c.used);
      if (goodPair || compPair) {
        const gHtml = goodPair ? pdxPill("good", goodPair.value, ctx) : "";
        const cHtml = compPair ? pdxPill("company", compPair.value, ctx) : "";
        const head = zh
          ? `重新绑定威望商品 ${gHtml}${cHtml ? ` 至公司 ${cHtml}` : " 的关联公司"}`
          : `Rebind prestige good ${gHtml}${cHtml ? ` to company ${cHtml}` : " company"}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "威望商品" : "Prestige good", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    start_tutorial_lesson(node, ctx) {
      const zh = pdxIsZh();
      const lesPair = pdxFindChildPair(node.children, "tutorial_lesson");
      const jePair = pdxFindChildPair(node.children, "journal_entry");
      const rest = node.children.filter((c) => !c.used);
      if (lesPair) {
        const lesLabel = pdxLoc(lesPair.value) || lesPair.value;
        const jeNote = jePair ? (zh ? `（关联 ${pdxCode(jePair.value)}）` : ` (${pdxCode(jePair.value)})`) : "";
        const head = zh
          ? `启动教学引导课程：<strong>${pdxEsc(lesLabel)}</strong>${jeNote}`
          : `Start tutorial lesson: <strong>${pdxEsc(lesLabel)}</strong>${jeNote}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "教学" : "Tutorial", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    kill_character(node, ctx) {
      const zh = pdxIsZh();
      const hidPair = pdxFindChildPair(node.children, "hidden");
      const valPair = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (valPair && valPair.value === "no") {
        return pdxLeafOrExtraGroup(node, ctx, zh ? "角色" : "Character", pdxZ("使该角色免于死亡", "Spare character"), rest);
      }
      const hidNote = hidPair && hidPair.value === "yes" ? pdxZ("（静默处决，不触发讣告通知）", " (silently, no notification)") : "";
      const head = pdxZ(`使该角色死亡${hidNote}`, `Kill character${hidNote}`);
      return pdxLeafOrExtraGroup(node, ctx, zh ? "角色" : "Character", head, rest);
    },

    add_involvement(node, ctx) {
      const zh = pdxIsZh();
      const srPair = pdxFindChildPair(node.children, "strategic_region") || pdxFindChildPair(node.children, "region");
      const valPair = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (srPair) {
        const srPill = pdxPill("strategicRegion", srPair.value, ctx);
        const signed = valPair ? ` <strong>${pdxEsc(pdxSignedValue("add", valPair.value))}</strong>` : "";
        const head = zh
          ? `增加在 ${srPill} 的战略介入度${signed}`
          : `Add strategic involvement in ${srPill}${signed}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "战略介入" : "Involvement", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    call_election(node, ctx) {
      const zh = pdxIsZh();
      const durNote = pdxExtractDurationNote(node.children);
      const rest = node.children.filter((c) => !c.used);
      const head = zh
        ? `提前举行全国大选${durNote ? `（于${durNote.replace(/^[（(]|[）)]$/g, "")}后投票）` : ""}`
        : `Call national election${durNote}`;
      return pdxLeafOrExtraGroup(node, ctx, zh ? "大选" : "Election", head, rest);
    },

    cultural_renaissance_ai_approach_roll(node, ctx) {
      const zh = pdxIsZh();
      const culPair = pdxFindChildPair(node.children, "CULTURE");
      pdxFindChildPair(node.children, "NAME");
      const rest = node.children.filter((c) => !c.used);
      const culHtml = culPair ? pdxPill("culture", culPair.value, ctx) : pdxZ("该民族", "the culture");
      const head = zh
        ? `为 AI 国家掷骰决定应对 ${culHtml} 文化复兴的态度路线（镇压 / 温和 / 加速）`
        : `Roll AI policy stance toward ${culHtml} cultural renaissance (repress / moderate / accelerate)`;
      return pdxLeafOrExtraGroup(node, ctx, zh ? "AI 路线" : "AI stance", head, rest, "", { tone: "muted" });
    },

    // ── Journal Entry Pulse Containers, Probabilistic Event Pools & Multi-Involved Outcomes ──
    effect_all_involved(node, ctx) {
      const zh = pdxIsZh();
      const items = pdxRunStatements(node.children, ctx, "and");
      return pdxGroup(zh ? "全体卷入国" : "All involved", zh ? "对所有日志卷入国执行：" : "For all involved countries:", items, { line: node.line, endLine: node.endLine });
    },
    immediate_all_involved(node, ctx) {
      const zh = pdxIsZh();
      const items = pdxRunStatements(node.children, ctx, "and");
      return pdxGroup(zh ? "全体卷入国" : "All involved", zh ? "激活时对所有日志卷入国执行：" : "On activation, for all involved countries:", items, { line: node.line, endLine: node.endLine });
    },
    events(node, ctx) {
      const zh = pdxIsZh();
      const delayPair = pdxFindChildPair(node.children, "delay");
      const delayBlock = delayPair ? null : pdxFindChildBlock(node.children, "delay");
      const delayMeta = pdxExtractPulseDelayMeta(delayPair, delayBlock, ctx);
      const delayNote = delayMeta.text ? (zh ? `（${delayMeta.text}）` : ` (${delayMeta.text})`) : "";
      const evItems = [];
      for (const ch of node.children) {
        if (ch.used) continue;
        if (ch.kind === "value") {
          ch.used = true;
          evItems.push(pdxLeaf(ch, pdxZ(`触发事件 ${pdxPill("event", ch.value, ctx)}${delayNote}`, `Trigger event ${pdxPill("event", ch.value, ctx)}${delayNote}`)));
        }
      }
      const restItems = [...delayMeta.extraItems, ...pdxRunStatements(node.children.filter((c) => !c.used), ctx, "and")];
      const all = [...evItems, ...restItems];
      if (all.length === 1) return all[0];
      return pdxGroup(zh ? "脉冲事件" : "Pulse events", zh ? "必定尝试触发以下事件：" : "Pulse events:", all, { line: node.line, endLine: node.endLine });
    },
    random_events(node, ctx) {
      const zh = pdxIsZh();
      const chancePair = pdxFindChildPair(node.children, "chance_to_happen");
      const noEvPair = pdxFindChildPair(node.children, "chance_of_no_event");
      const noEvBlock = noEvPair ? null : pdxFindChildBlock(node.children, "chance_of_no_event");
      const delayPair = pdxFindChildPair(node.children, "delay");
      const delayBlock = delayPair ? null : pdxFindChildBlock(node.children, "delay");
      const delayMeta = pdxExtractPulseDelayMeta(delayPair, delayBlock, ctx);

      const entries = [];
      let totalStaticWeight = 0;
      let allNumericWeights = true;
      for (const ch of node.children) {
        if (ch.used) continue;
        if (ch.kind === "pair" && /^-?\d+(?:\.\d+)?$/.test(ch.key)) {
          ch.used = true;
          const w = Number(ch.key);
          if (Number.isFinite(w) && w >= 0) totalStaticWeight += w;
          else allNumericWeights = false;
          entries.push({ node: ch, weight: w, target: ch.value });
        }
      }
      if (noEvPair && /^-?\d+(?:\.\d+)?$/.test(noEvPair.value)) {
        const nw = Number(noEvPair.value);
        if (Number.isFinite(nw) && nw > 0) {
          totalStaticWeight += nw;
          entries.unshift({ node: noEvPair, weight: nw, target: "0" });
        }
      }

      const dynamicRestNodes = node.children.filter((c) => !c.used);
      const canShowExactPct = allNumericWeights && !noEvBlock && dynamicRestNodes.length === 0 && totalStaticWeight > 0;
      const outItems = [];
      if (noEvBlock) {
        const noEvSum = pdxSummarizeInlineValueBlock(noEvBlock, ctx);
        outItems.push(pdxLeaf(noEvBlock, pdxZ(`无事件发生动态权重：${noEvSum}`, `Dynamic no-event weight: ${noEvSum}`), "", { tone: "muted" }));
      }
      for (const ent of entries) {
        const pctStr = canShowExactPct ? `${Math.round((ent.weight / totalStaticWeight) * 1000) / 10}%` : "";
        const weightNote = pctStr
          ? pdxZ(`权重 <strong>${pdxEsc(pdxNumberText(ent.weight))}</strong>，概率 <strong>${pctStr}</strong>`, `weight <strong>${pdxEsc(pdxNumberText(ent.weight))}</strong>, <strong>${pctStr}</strong>`)
          : pdxZ(`权重 <strong>${pdxEsc(pdxNumberText(ent.weight))}</strong>`, `weight <strong>${pdxEsc(pdxNumberText(ent.weight))}</strong>`);
        if (ent.target === "0" || ent.target === "none") {
          outItems.push(pdxLeaf(ent.node, pdxZ(`无事件发生（${weightNote}）`, `No event (${weightNote})`), "", { tone: "muted" }));
        } else {
          const evPill = pdxPill("event", ent.target, ctx);
          outItems.push(pdxLeaf(ent.node, pdxZ(`触发事件 ${evPill}（${weightNote}）`, `Trigger event ${evPill} (${weightNote})`)));
        }
      }
      const restItems = [...delayMeta.extraItems, ...pdxRunStatements(dynamicRestNodes, ctx, "and")];
      const metaNotes = [];
      if (chancePair) metaNotes.push(pdxZ(`检定触发率 ${pdxEsc(chancePair.value)}%`, `roll chance ${pdxEsc(chancePair.value)}%`));
      if (delayMeta.text) metaNotes.push(delayMeta.text);
      const metaSuffix = metaNotes.length ? (zh ? `（${metaNotes.join("，")}）` : ` (${metaNotes.join(", ")})`) : "";
      return pdxGroup(
        zh ? "随机事件池" : "Random pool",
        zh ? `按权重随机抽取脉冲事件${metaSuffix}：` : `Weighted random event pool${metaSuffix}:`,
        [...outItems, ...restItems],
        { line: node.line, endLine: node.endLine },
      );
    },
    on_monthly_pulse(node, ctx) {
      const zh = pdxIsZh();
      const trigBlock = pdxFindChildBlock(node.children, "trigger");
      const trigItems = trigBlock ? [pdxGroup(zh ? "脉冲前提" : "When", zh ? "脉冲生效前提：" : "Pulse condition:", pdxRunStatements(trigBlock.children, { ...ctx, mode: PDX_MODES.TRIGGER }, "and"))] : [];
      const bodyItems = pdxRunStatements(node.children.filter((c) => !c.used), ctx, "and");
      return pdxGroup(zh ? "每月脉冲" : "Monthly", zh ? "每月结算脉冲：" : "On monthly pulse:", [...trigItems, ...bodyItems], { line: node.line, endLine: node.endLine });
    },
    on_weekly_pulse(node, ctx) {
      const zh = pdxIsZh();
      const trigBlock = pdxFindChildBlock(node.children, "trigger");
      const trigItems = trigBlock ? [pdxGroup(zh ? "脉冲前提" : "When", zh ? "脉冲生效前提：" : "Pulse condition:", pdxRunStatements(trigBlock.children, { ...ctx, mode: PDX_MODES.TRIGGER }, "and"))] : [];
      const bodyItems = pdxRunStatements(node.children.filter((c) => !c.used), ctx, "and");
      return pdxGroup(zh ? "每周脉冲" : "Weekly", zh ? "每周结算脉冲：" : "On weekly pulse:", [...trigItems, ...bodyItems], { line: node.line, endLine: node.endLine });
    },
    on_yearly_pulse(node, ctx) {
      const zh = pdxIsZh();
      const trigBlock = pdxFindChildBlock(node.children, "trigger");
      const trigItems = trigBlock ? [pdxGroup(zh ? "脉冲前提" : "When", zh ? "脉冲生效前提：" : "Pulse condition:", pdxRunStatements(trigBlock.children, { ...ctx, mode: PDX_MODES.TRIGGER }, "and"))] : [];
      const bodyItems = pdxRunStatements(node.children.filter((c) => !c.used), ctx, "and");
      return pdxGroup(zh ? "每年脉冲" : "Yearly", zh ? "每年结算脉冲：" : "On yearly pulse:", [...trigItems, ...bodyItems], { line: node.line, endLine: node.endLine });
    },
  });

  // ── Shared Journal State-Machine (`status_desc` / `first_valid` / `triggered_desc`) & Active Modifiers ──
  const translateStatusContainer = (node, ctx) => {
    const zh = pdxIsZh();
    const descPair = pdxFindChildPair(node.children, "desc");
    const rest = node.children.filter((c) => !c.used);
    if (descPair && !rest.length) {
      const txt = pdxLoc(descPair.value);
      return pdxLeaf(node, zh
        ? `状态显示：「${txt ? `<strong>${pdxEsc(txt)}</strong>` : pdxCode(descPair.value)}」`
        : `Status text: "${txt ? `<strong>${pdxEsc(txt)}</strong>` : pdxCode(descPair.value)}"`);
    }
    const items = pdxRunStatements(node.children.filter((c) => !c.used), ctx, "and");
    if (descPair) {
      const txt = pdxLoc(descPair.value);
      items.unshift(pdxLeaf(descPair, zh
        ? `默认显示：「${txt ? `<strong>${pdxEsc(txt)}</strong>` : pdxCode(descPair.value)}」`
        : `Default text: "${txt ? `<strong>${pdxEsc(txt)}</strong>` : pdxCode(descPair.value)}"`));
    }
    if (items.length === 1) return items[0];
    return pdxGroup(zh ? "状态文本" : "Status", zh ? "动态状态文本逻辑：" : "Dynamic status description:", items, { line: node.line, endLine: node.endLine });
  };

  pdxRegisterBlockRules("shared", {
    status_desc: translateStatusContainer,
    event_outcome_desc: translateStatusContainer,
    event_outcome_effect_desc: translateStatusContainer,
    first_valid(node, ctx) {
      const zh = pdxIsZh();
      const items = [];
      for (const ch of node.children || []) {
        if (ch.used) continue;
        if (ch.kind === "pair" && String(ch.key).toLowerCase() === "desc") {
          ch.used = true;
          const locDesc = pdxLoc(ch.value);
          const descHtml = locDesc ? (zh ? `「<strong>${pdxEsc(locDesc)}</strong>」` : `"<strong>${pdxEsc(locDesc)}</strong>"`) : pdxCode(ch.value);
          items.push(pdxLeaf(ch, zh ? `默认兜底显示 ${descHtml}` : `Fallback default: show ${descHtml}`));
        } else {
          items.push(...pdxRunStatements([ch], ctx, "and"));
        }
      }
      return pdxGroup(zh ? "首个匹配" : "First valid", zh ? "按先后顺序采用首个满足条件的文本：" : "Use the first matching entry in order:", items, { line: node.line, endLine: node.endLine });
    },
    random_valid(node, ctx) {
      const zh = pdxIsZh();
      const items = [];
      for (const ch of node.children || []) {
        if (ch.used) continue;
        if (ch.kind === "pair" && String(ch.key).toLowerCase() === "desc") {
          ch.used = true;
          const locDesc = pdxLoc(ch.value);
          const descHtml = locDesc ? (zh ? `「<strong>${pdxEsc(locDesc)}</strong>」` : `"<strong>${pdxEsc(locDesc)}</strong>"`) : pdxCode(ch.value);
          items.push(pdxLeaf(ch, zh ? `可选文本 ${descHtml}` : `Candidate: ${descHtml}`));
        } else {
          items.push(...pdxRunStatements([ch], ctx, "and"));
        }
      }
      return pdxGroup(zh ? "随机匹配" : "Random valid", zh ? "从满足条件的文本中随机采用其一：" : "Pick randomly among matching entries:", items, { line: node.line, endLine: node.endLine });
    },
    save_temporary_scope_value_as(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const valPair = pdxFindChildPair(node.children, "value");
      const valBlock = valPair ? null : pdxFindChildBlock(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (namePair && (valPair || valBlock)) {
        const valHtml = valPair ? pdxEsc(pdxFormatFormulaOperand(valPair.value)) : `(${pdxSummarizeInlineValueBlock(valBlock, ctx)})`;
        const head = zh
          ? `计算并临时保存数值作用域 ${pdxCode(namePair.value)} = <strong>${valHtml}</strong>`
          : `Compute temporary value scope ${pdxCode(namePair.value)} = <strong>${valHtml}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "数值变量" : "Scope value", head, rest, "", { tone: "muted" });
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    save_scope_value_as(node, ctx) {
      const zh = pdxIsZh();
      const namePair = pdxFindChildPair(node.children, "name");
      const valPair = pdxFindChildPair(node.children, "value");
      const valBlock = valPair ? null : pdxFindChildBlock(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (namePair && (valPair || valBlock)) {
        const valHtml = valPair ? pdxEsc(pdxFormatFormulaOperand(valPair.value)) : `(${pdxSummarizeInlineValueBlock(valBlock, ctx)})`;
        const head = zh
          ? `计算并保存数值作用域 ${pdxCode(namePair.value)} = <strong>${valHtml}</strong>`
          : `Compute value scope ${pdxCode(namePair.value)} = <strong>${valHtml}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "数值变量" : "Scope value", head, rest, "", { tone: "muted" });
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    triggered_desc(node, ctx) {
      const zh = pdxIsZh();
      const descPair = pdxFindChildPair(node.children, "desc");
      const trigBlock = pdxFindChildBlock(node.children, "trigger");
      const rest = node.children.filter((c) => !c.used);
      const rawDesc = descPair?.value || "";
      const locDesc = rawDesc ? pdxLoc(rawDesc) : "";
      const descHtml = locDesc ? (zh ? `「<strong>${pdxEsc(locDesc)}</strong>」` : `"<strong>${pdxEsc(locDesc)}</strong>"`) : (rawDesc ? pdxCode(rawDesc) : pdxZ("（空文本）", "(blank)"));
      const trigItems = trigBlock ? pdxRunStatements(trigBlock.children, { ...ctx, mode: PDX_MODES.TRIGGER }, "and") : [];
      const restItems = pdxRunStatements(rest, { ...ctx, mode: PDX_MODES.TRIGGER }, "and");
      const allConds = [...trigItems, ...restItems].filter((it) => !it.trivial);
      if (!allConds.length) {
        return pdxLeaf(node, zh ? `默认显示 ${descHtml}` : `Default: show ${descHtml}`);
      }
      if (allConds.length === 1 && allConds[0].kind === "leaf") {
        return pdxLeaf(node, zh ? `若 ${allConds[0].html} → 显示 ${descHtml}` : `If ${pdxLowerEnClause(allConds[0].html)} → show ${descHtml}`);
      }
      return pdxGroup(zh ? "条件文本" : "Case", zh ? `显示 ${descHtml}，需满足：` : `Show ${descHtml} when:`, allConds, { line: node.line, endLine: node.endLine });
    },
    modifiers_while_active(node, ctx) {
      const zh = pdxIsZh();
      const pills = [];
      for (const ch of node.children) {
        if (ch.used) continue;
        if (ch.kind === "value") {
          ch.used = true;
          pills.push(pdxPill("modifier", ch.value, ctx));
        }
      }
      const rest = node.children.filter((c) => !c.used);
      if (!pills.length && !rest.length) {
        return pdxLeaf(node, pdxZ("无生效期持续修正", "No active modifiers"), "", { tone: "muted", trivial: true });
      }
      const head = zh
        ? `日志生效期间持续提供修正：${pills.join(" ")}`
        : `Active while journal is running: ${pills.join(" ")}`;
      return pdxLeafOrExtraGroup(node, ctx, zh ? "持续修正" : "Active mod", head, rest);
    },
    scaling_modifiers_while_active(node, ctx) {
      const zh = pdxIsZh();
      const modPair = pdxFindChildPair(node.children, "modifier");
      const valPair = pdxFindChildPair(node.children, "value") || pdxFindChildPair(node.children, "multiplier");
      const valBlock = valPair ? null : (pdxFindChildBlock(node.children, "value") || pdxFindChildBlock(node.children, "multiplier"));
      const rest = node.children.filter((c) => !c.used);
      if (modPair) {
        const modPill = pdxPill("modifier", modPair.value, ctx);
        const scaleText = valPair
          ? pdxEsc(pdxFormatFormulaOperand(valPair.value))
          : valBlock
            ? pdxSummarizeInlineValueBlock(valBlock, ctx)
            : "";
        const scaleNote = scaleText ? (zh ? `（按 ${scaleText} 动态缩放倍率）` : ` (scaled by ${scaleText})`) : "";
        const head = zh
          ? `日志生效期间提供缩放修正 ${modPill}${scaleNote}`
          : `Scaling modifier while active: ${modPill}${scaleNote}`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "缩放修正" : "Scaling mod", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_bidirectional_truce(node, ctx) {
      const cPair = pdxFindChildPair(node.children, "country");
      const durNote = pdxExtractDurationNote(node.children);
      const rest = node.children.filter((c) => !c.used);
      if (cPair) {
        const who = pdxCountryRefHtml(cPair.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("双向停战", "Truce"), pdxZ(`与 ${who} 签署双向停战协议${durNote}`, `Establish bidirectional truce with ${who}${durNote}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    remove_diplomatic_pact(node, ctx) {
      const cPair = pdxFindChildPair(node.children, "country") || pdxFindChildPair(node.children, "target");
      const tPair = pdxFindChildPair(node.children, "type");
      const rest = node.children.filter((c) => !c.used);
      if (cPair && tPair) {
        const who = pdxCountryRefHtml(cPair.value, ctx);
        const pactPill = pdxPill("diplomaticAction", tPair.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("解除条约", "Break pact"), pdxZ(`解除与 ${who} 的外交条约 ${pactPill}`, `Remove diplomatic pact ${pactPill} with ${who}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    set_mutual_secret_goal(node, ctx) {
      const cPair = pdxFindChildPair(node.children, "country");
      const gPair = pdxFindChildPair(node.children, "secret_goal");
      const rest = node.children.filter((c) => !c.used);
      if (cPair && gPair) {
        const who = pdxCountryRefHtml(cPair.value, ctx);
        const gObj = PDX_AI_SECRET_GOAL_LABELS[String(gPair.value || "").toLowerCase()];
        const goalLbl = gObj ? pdxZ(gObj.zh, gObj.en) : (pdxLoc(gPair.value) || pdxPrettyKey(gPair.value));
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("秘密目标", "Secret goal"), pdxZ(`与 ${who} 互设秘密外交目标为 <strong>${pdxEsc(goalLbl)}</strong>`, `Set mutual secret goal with ${who} to <strong>${pdxEsc(goalLbl)}</strong>`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    change_tension(node, ctx) {
      const cPair = pdxFindChildPair(node.children, "country");
      const vPair = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (cPair && vPair) {
        const who = pdxCountryRefHtml(cPair.value, ctx);
        const val = pdxSignedValue("add", vPair.value);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("紧张度", "Tension"), pdxZ(`与 ${who} 的边境紧张度变化 <strong>${pdxEsc(val)}</strong>`, `Change tension with ${who} by <strong>${pdxEsc(val)}</strong>`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_war_war_support(node, ctx) {
      const tPair = pdxFindChildPair(node.children, "target");
      const vPair = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tPair && vPair) {
        const who = pdxCountryRefHtml(tPair.value, ctx);
        const val = pdxSignedValue("add", vPair.value);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("战争支持", "War support"), pdxZ(`使 ${who} 在本场战争中的战争支持度 <strong>${pdxEsc(val)}</strong>`, `Change ${who}'s war support by <strong>${pdxEsc(val)}</strong>`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_war_support_change(node, ctx) {
      const tPair = pdxFindChildPair(node.children, "target");
      const vPair = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tPair && vPair) {
        const who = pdxCountryRefHtml(tPair.value, ctx);
        const val = pdxSignedValue("add", vPair.value);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("战争支持", "War support"), pdxZ(`使 ${who} 的每周战争支持度变化 <strong>${pdxEsc(val)}</strong>`, `Adjust ${who}'s war support decay by <strong>${pdxEsc(val)}</strong>`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_diplomatic_play_war_support(node, ctx) {
      const tPair = pdxFindChildPair(node.children, "target");
      const vPair = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tPair && vPair) {
        const who = pdxCountryRefHtml(tPair.value, ctx);
        const val = pdxSignedValue("add", vPair.value);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("战争支持", "War support"), pdxZ(`使 ${who} 在外交博弈中的战争支持度 <strong>${pdxEsc(val)}</strong>`, `Add ${who}'s diplomatic play war support <strong>${pdxEsc(val)}</strong>`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_maneuvers(node, ctx) {
      const tPair = pdxFindChildPair(node.children, "target");
      const vPair = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tPair && vPair) {
        const who = pdxCountryRefHtml(tPair.value, ctx);
        const val = pdxSignedValue("add", vPair.value);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("博弈手腕", "Maneuvers"), pdxZ(`为 ${who} 增加外交博弈手腕点 <strong>${pdxEsc(val)}</strong>`, `Add <strong>${pdxEsc(val)}</strong> maneuvers for ${who}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_initiator_backers(node, ctx) {
      const countries = (node.children || []).map((c) => {
        c.used = true;
        return pdxCountryRefHtml(c.value || c.key, ctx);
      });
      node.children.forEach(pdxMarkAll);
      return pdxLeaf(node, pdxZ(`将 ${countries.join(" ")} 加入博弈发起方阵营`, `Add ${countries.join(" ")} as initiator backers`));
    },

    remove_initiator_backers(node, ctx) {
      const countries = (node.children || []).map((c) => {
        c.used = true;
        return pdxCountryRefHtml(c.value || c.key, ctx);
      });
      node.children.forEach(pdxMarkAll);
      return pdxLeaf(node, pdxZ(`将 ${countries.join(" ")} 移出博弈发起方阵营`, `Remove ${countries.join(" ")} from initiator backers`));
    },

    withdraw(node, ctx) {
      const cPair = pdxFindChildPair(node.children, "country");
      const penPair = pdxFindChildPair(node.children, "apply_break_penalties");
      const rest = node.children.filter((c) => !c.used);
      if (cPair) {
        const who = pdxCountryRefHtml(cPair.value, ctx);
        const penNote = penPair ? (penPair.value === "yes" ? pdxZ("（承受违约惩罚）", " (with break penalties)") : pdxZ("（无违约惩罚）", " (no break penalties)")) : "";
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("退出条约", "Withdraw"), pdxZ(`${who} 退出该条约${penNote}`, `${who} withdraws from treaty${penNote}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    violate_sovereignty_join(node, ctx) {
      const vPair = pdxFindChildPair(node.children, "violator");
      const tPair = pdxFindChildPair(node.children, "target");
      const jPair = pdxFindChildPair(node.children, "join_violator");
      const rest = node.children.filter((c) => !c.used);
      if (vPair && tPair) {
        const vHtml = pdxCountryRefHtml(vPair.value, ctx);
        const tHtml = pdxCountryRefHtml(tPair.value, ctx);
        const sideNote = jPair ? (jPair.value === "yes" ? pdxZ("（并加入侵犯方阵营）", " (joining violator)") : pdxZ("（加入被侵犯方阵营）", " (joining defender)")) : "";
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("主权侵犯", "Violate sovereignty"), pdxZ(`因 ${vHtml} 侵犯 ${tHtml} 主权而卷入外交博弈${sideNote}`, `Join play as ${vHtml} violates ${tHtml}'s sovereignty${sideNote}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    take_on_scaled_debt(node, ctx) {
      const who = pdxFindChildPair(node.children, "who");
      const val = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (who && val) {
        const whoHtml = pdxCountryRefHtml(who.value, ctx);
        const valText = pdxFormatEffectEntity("code", val.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("承担债务", "Assume debt"), pdxZ(`替 ${whoHtml} 承担债务（金额 ${valText}）`, `Take on ${whoHtml}'s scaled debt (${valText})`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_power_bloc(node, ctx) {
      const namePair = pdxFindChildPair(node.children, "name");
      const idPair = pdxFindChildPair(node.children, "identity");
      const prinPair = pdxFindChildPair(node.children, "principle");
      pdxFindChildPair(node.children, "founding_date");
      for (const c of node.children || []) {
        if ((c.key === "map_color" || !c.key) && c.kind === "block") pdxMarkAll(c);
        else if (c.key === "map_color") c.used = true;
      }
      const rest = node.children.filter((c) => !c.used);
      const nameLbl = namePair ? (pdxLoc(namePair.value) || pdxPrettyKey(namePair.value)) : "";
      const meta = [];
      if (idPair) meta.push(pdxLoc(idPair.value) || pdxPrettyKey(idPair.value));
      if (prinPair) meta.push(pdxLoc(prinPair.value) || pdxPrettyKey(prinPair.value));
      const note = meta.length ? (pdxIsZh() ? `（${meta.join(" · ")}）` : ` (${meta.join(" · ")})`) : "";
      const head = pdxZ(`成立国家集团${nameLbl ? `「<strong>${pdxEsc(nameLbl)}</strong>」` : ""}${note}`, `Create Power Bloc${nameLbl ? ` "<strong>${pdxEsc(nameLbl)}</strong>"` : ""}${note}`);
      return pdxLeafOrExtraGroup(node, ctx, pdxZ("国家集团", "Power bloc"), head, rest);
    },

    create_dynamic_country(node, ctx) {
      const orig = pdxFindChildPair(node.children, "origin");
      const cType = pdxFindChildPair(node.children, "country_type");
      const cul = pdxFindChildPair(node.children, "culture");
      const rel = pdxFindChildPair(node.children, "religion");
      const tier = pdxFindChildPair(node.children, "tier");
      const cap = pdxFindChildPair(node.children, "capital");
      const cedeTrig = pdxFindChildBlock(node.children, "cede_state_trigger");
      const onCreated = pdxFindChildBlock(node.children, "on_created");
      const parts = [];
      if (orig) parts.push(pdxZ(`源自 ${pdxCountryRefHtml(orig.value, ctx)}`, `from ${pdxCountryRefHtml(orig.value, ctx)}`));
      if (tier) parts.push(pdxLoc(tier.value) || pdxPrettyKey(tier.value));
      if (cType) parts.push(pdxLoc(cType.value) || pdxPrettyKey(cType.value));
      if (cul) parts.push(pdxPill("culture", cul.value, ctx));
      if (rel) parts.push(pdxPill("religion", rel.value, ctx));
      if (cap) parts.push(pdxZ(`首都 ${pdxFormatEffectEntity("state", cap.value, ctx)}`, `capital ${pdxFormatEffectEntity("state", cap.value, ctx)}`));
      const cedeItems = cedeTrig ? pdxRunStatements(cedeTrig.children, { ...ctx, scope: "state", mode: PDX_MODES.TRIGGER }, "and") : [];
      const onItems = onCreated ? pdxRunStatements(onCreated.children, { ...ctx, scope: "foreignCountry", mode: PDX_MODES.EFFECT }, "and") : [];
      const restItems = pdxRunStatements(node.children.filter((c) => !c.used), ctx, "and");
      const sub = [];
      if (cedeItems.length) sub.push(pdxGroup(pdxZ("割让地区", "Cede states"), pdxZ("满足以下条件的地区将归属新国家：", "States matching:"), cedeItems));
      if (onItems.length) sub.push(pdxGroup(pdxZ("建国效果", "On created"), pdxZ("建国后执行：", "On created:"), onItems));
      sub.push(...restItems);
      const head = pdxZ(`创建动态国家${parts.length ? `（${parts.join(" · ")}）` : ""}`, `Create dynamic country${parts.length ? ` (${parts.join(" · ")})` : ""}`);
      if (!sub.length) return pdxLeaf(node, head);
      return pdxGroup(pdxZ("建国", "Create country"), `${head}${pdxZ("：", ":")}`, sub, { line: node.line, endLine: node.endLine });
    },

    create_state(node, ctx) {
      const cPair = pdxFindChildPair(node.children, "country");
      const stPair = pdxFindChildPair(node.children, "state_type");
      const provBlock = pdxFindChildBlock(node.children, "owned_provinces");
      let provCount = 0;
      if (provBlock) {
        provCount = (provBlock.children || []).length;
        provBlock.children.forEach(pdxMarkAll);
      }
      const rest = node.children.filter((c) => !c.used);
      if (cPair) {
        const who = pdxCountryRefHtml(cPair.value, ctx);
        const meta = [];
        if (stPair) meta.push(pdxLoc(stPair.value) || pdxPrettyKey(stPair.value));
        if (provCount) meta.push(pdxZ(`${provCount} 个地块`, `${provCount} provinces`));
        const note = meta.length ? (pdxIsZh() ? `（${meta.join("，")}）` : ` (${meta.join(", ")})`) : "";
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("创建地区", "Create state"), pdxZ(`为 ${who} 在此创建地区${note}`, `Create state for ${who}${note}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_military_formation(node, ctx) {
      const typeP = pdxFindChildPair(node.children, "type");
      const hqP = pdxFindChildPair(node.children, "hq_region");
      const nameP = pdxFindChildPair(node.children, "name");
      const unitItems = [];
      for (const ch of node.children || []) {
        if (ch.kind === "block" && ch.key === "combat_unit") {
          ch.used = true;
          const ut = pdxFindChildPair(ch.children, "type");
          const sr = pdxFindChildPair(ch.children, "state_region");
          const cnt = pdxFindChildPair(ch.children, "count");
          ch.children.forEach(pdxMarkAll);
          const uPill = ut ? pdxPill("military", ut.value, ctx) : pdxZ("部队", "unit");
          const cntText = cnt ? ` ×<strong>${pdxEsc(cnt.value)}</strong>` : "";
          const srText = sr ? pdxZ(`（来自 ${pdxFormatEffectEntity("state", sr.value, ctx)}）`, ` (from ${pdxFormatEffectEntity("state", sr.value, ctx)})`) : "";
          unitItems.push(pdxLeaf(ch, `${uPill}${cntText}${srText}`));
        }
      }
      const rest = pdxRunStatements(node.children.filter((c) => !c.used), ctx, "and");
      const kindText = typeP?.value === "fleet" ? pdxZ("海军舰队", "fleet") : pdxZ("陆军编队", "army");
      const nameText = nameP ? `「<strong>${pdxEsc(pdxLoc(nameP.value) || pdxPrettyKey(nameP.value))}</strong>」` : "";
      const hqText = hqP ? pdxZ(`（驻地：${pdxFormatEffectEntity("strategicRegion", hqP.value, ctx)}）`, ` (HQ: ${pdxFormatEffectEntity("strategicRegion", hqP.value, ctx)})`) : "";
      const head = pdxZ(`组建${kindText}${nameText}${hqText}`, `Create ${kindText}${nameText}${hqText}`);
      const sub = [...unitItems, ...rest];
      if (!sub.length) return pdxLeaf(node, head);
      return pdxGroup(pdxZ("组建编队", "Formation"), `${head}${pdxZ("：", ":")}`, sub, { line: node.line, endLine: node.endLine });
    },

    create_ship(node, ctx) {
      const typeP = pdxFindChildPair(node.children, "type");
      const fleetP = pdxFindChildPair(node.children, "fleet");
      const nameP = pdxFindChildPair(node.children, "name");
      const saveP = pdxFindChildPair(node.children, "save_scope_as");
      pdxFindChildPair(node.children, "graphics");
      const rest = node.children.filter((c) => !c.used);
      const sPill = typeP ? pdxPill("military", typeP.value, ctx) : pdxZ("舰船", "ship");
      const meta = [];
      if (nameP) meta.push(pdxLoc(nameP.value) || pdxPrettyKey(nameP.value));
      if (fleetP) meta.push(pdxZ(`编入 ${pdxCode(fleetP.value)}`, `in ${pdxCode(fleetP.value)}`));
      if (saveP) meta.push(pdxZ(`存为 ${pdxCode(saveP.value)}`, `as ${pdxCode(saveP.value)}`));
      const note = meta.length ? (pdxIsZh() ? `（${meta.join("，")}）` : ` (${meta.join(", ")})`) : "";
      return pdxLeafOrExtraGroup(node, ctx, pdxZ("建造舰船", "Create ship"), pdxZ(`建造特殊舰船 ${sPill}${note}`, `Create ship ${sPill}${note}`), rest);
    },

    add_supply_ships(node, ctx) {
      const summary = pdxSummarizeInlineValueBlock(node, ctx);
      return pdxLeaf(node, pdxZ(`增加补给船运力（${summary}）`, `Add supply ships (${summary})`));
    },

    add_treasury(node, ctx) {
      const summary = pdxSummarizeInlineValueBlock(node, ctx);
      return pdxLeaf(node, pdxZ(`调整国库资金（${summary}）`, `Adjust treasury (${summary})`));
    },

    create_pop(node, ctx) {
      const sizeP = pdxFindChildPair(node.children, "size");
      const culP = pdxFindChildPair(node.children, "culture");
      const relP = pdxFindChildPair(node.children, "religion");
      const ptP = pdxFindChildPair(node.children, "pop_type");
      const rest = node.children.filter((c) => !c.used);
      const parts = [];
      if (sizeP) parts.push(`<strong>${pdxEsc(sizeP.value)}</strong>`);
      if (culP) parts.push(pdxPill("culture", culP.value, ctx));
      if (relP) parts.push(pdxPill("religion", relP.value, ctx));
      if (ptP) parts.push(pdxPill("popType", ptP.value, ctx));
      return pdxLeafOrExtraGroup(node, ctx, pdxZ("生成人口", "Create pop"), pdxZ(`在该地区生成人口（${parts.join(" · ")}）`, `Create pop (${parts.join(" · ")})`), rest);
    },

    set_pop_literacy(node, ctx) {
      const lrBlock = pdxFindChildBlock(node.children, "literacy_rate");
      const lrPair = lrBlock ? null : pdxFindChildPair(node.children, "literacy_rate");
      const rest = node.children.filter((c) => !c.used);
      let valHtml = "";
      if (lrPair) valHtml = `<strong>${pdxEsc(pdxNumberText(Number(lrPair.value) * 100))}%</strong>`;
      else if (lrBlock) valHtml = `(${pdxSummarizeInlineValueBlock(lrBlock, ctx)})`;
      if (valHtml) {
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("识字率", "Literacy"), pdxZ(`将该人群识字率设为 ${valHtml}`, `Set pop literacy rate to ${valHtml}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    kill_population_in_state(node, ctx) {
      const valP = pdxFindChildPair(node.children, "value");
      const ptP = pdxFindChildPair(node.children, "pop_type");
      const culP = pdxFindChildPair(node.children, "culture");
      const relP = pdxFindChildPair(node.children, "religion");
      const rest = node.children.filter((c) => !c.used);
      const who = [culP ? pdxPill("culture", culP.value, ctx) : "", relP ? pdxPill("religion", relP.value, ctx) : "", ptP ? pdxPill("popType", ptP.value, ctx) : ""].filter(Boolean).join(" ");
      const numText = valP ? `<strong>${pdxEsc(valP.value)}</strong>` : "";
      return pdxLeafOrExtraGroup(node, ctx, pdxZ("人口减少", "Population loss"), pdxZ(`该地区损失${who ? ` ${who}` : ""}人口 ${numText}`, `Kill ${numText}${who ? ` ${who}` : ""} pops in state`), rest, "", { tone: "neg" });
    },

    kill_population_percent(node, ctx) {
      const pctP = pdxFindChildPair(node.children, "percent");
      const ptP = pdxFindChildPair(node.children, "pop_type");
      const culP = pdxFindChildPair(node.children, "culture");
      const relP = pdxFindChildPair(node.children, "religion");
      const rest = node.children.filter((c) => !c.used);
      const who = [culP ? pdxPill("culture", culP.value, ctx) : "", relP ? pdxPill("religion", relP.value, ctx) : "", ptP ? pdxPill("popType", ptP.value, ctx) : ""].filter(Boolean).join(" ");
      const pctText = pctP ? `<strong>${pdxEsc(pdxNumberText(Number(pctP.value) * 100))}%</strong>` : "";
      return pdxLeafOrExtraGroup(node, ctx, pdxZ("人口损失", "Population loss"), pdxZ(`损失 ${pctText} 的${who ? ` ${who}` : ""}人口`, `Kill ${pctText} of${who ? ` ${who}` : ""} population`), rest, "", { tone: "neg" });
    },

    move_partial_pop(node, ctx) {
      const stP = pdxFindChildPair(node.children, "state");
      const popBlock = pdxFindChildBlock(node.children, "population");
      const popPair = popBlock ? null : pdxFindChildPair(node.children, "population");
      const ratioPair = pdxFindChildPair(node.children, "population_ratio");
      const rest = node.children.filter((c) => !c.used);
      if (stP) {
        const dst = pdxFormatEffectEntity("state", stP.value, ctx);
        let amtNote = "";
        if (ratioPair) amtNote = pdxZ(`（迁移比例 ${pdxEsc(pdxNumberText(Number(ratioPair.value) * 100))}%）`, ` (${pdxEsc(pdxNumberText(Number(ratioPair.value) * 100))}% of pop)`);
        else if (popPair) amtNote = pdxZ(`（迁移人数 ${pdxEsc(popPair.value)}）`, ` (${pdxEsc(popPair.value)} pops)`);
        else if (popBlock) amtNote = pdxZ(`（迁移人数公式：${pdxSummarizeInlineValueBlock(popBlock, ctx)}）`, ` (amount: ${pdxSummarizeInlineValueBlock(popBlock, ctx)})`);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("人口迁移", "Move pop"), pdxZ(`将部分人群迁往 ${dst}${amtNote}`, `Move partial pop to ${dst}${amtNote}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_acceptance(node, ctx) {
      const tgtP = pdxFindChildPair(node.children, "target");
      const valP = pdxFindChildPair(node.children, "value");
      const valBlock = valP ? null : pdxFindChildBlock(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgtP && (valP || valBlock)) {
        const cul = pdxFormatEffectEntity("culture", tgtP.value, ctx);
        const valText = valP ? `<strong>${pdxEsc(pdxSignedValue("add", valP.value))}</strong>` : `(${pdxSummarizeInlineValueBlock(valBlock, ctx)})`;
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("文化接纳", "Acceptance"), pdxZ(`调整对 ${cul} 的文化接纳度 ${valText}`, `Adjust cultural acceptance of ${cul} by ${valText}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    add_culture_acceptance_modifier(node, ctx) {
      const culP = pdxFindChildPair(node.children, "culture");
      const multP = pdxFindChildPair(node.children, "multiplier");
      const durNote = pdxExtractDurationNote(node.children);
      const rest = node.children.filter((c) => !c.used);
      if (culP) {
        const cul = pdxFormatEffectEntity("culture", culP.value, ctx);
        const multNote = multP ? pdxZ(`（数值 ${pdxEsc(pdxSignedValue("add", multP.value))}）`, ` (${pdxEsc(pdxSignedValue("add", multP.value))})`) : "";
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("接纳修正", "Acceptance mod"), pdxZ(`为 ${cul} 添加文化接纳度修正${multNote}${durNote}`, `Add cultural acceptance modifier for ${cul}${multNote}${durNote}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    change_pop_culture(node, ctx) {
      const tgtP = pdxFindChildPair(node.children, "target");
      const valP = pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      if (tgtP && valP) {
        const cul = pdxFormatEffectEntity("culture", tgtP.value, ctx);
        const pct = pdxNumberText(Number(valP.value) * 100);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("文化同化", "Assimilate"), pdxZ(`将该人群中 <strong>${pdxEsc(pct)}%</strong> 转化为 ${cul}`, `Convert <strong>${pdxEsc(pct)}%</strong> of pop to ${cul}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    create_mass_migration(node, ctx) {
      const origP = pdxFindChildPair(node.children, "origin");
      const culP = pdxFindChildPair(node.children, "culture");
      const rest = node.children.filter((c) => !c.used);
      if (origP && culP) {
        const origHtml = pdxCountryRefHtml(origP.value, ctx);
        const culHtml = pdxFormatEffectEntity("culture", culP.value, ctx);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("大规模移民", "Mass migration"), pdxZ(`触发来自 ${origHtml} 的 ${culHtml} 大规模移民潮`, `Create mass migration of ${culHtml} from ${origHtml}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    retire_character(node, ctx) {
      pdxFindChildPair(node.children, "hidden");
      const rest = node.children.filter((c) => !c.used);
      return pdxLeafOrExtraGroup(node, ctx, pdxZ("角色退休", "Retire"), pdxZ("使该角色退休离职", "Retire character"), rest);
    },

    retire_character_if_should_be_culled(node, ctx) {
      pdxFindChildPair(node.children, "hidden");
      const rest = node.children.filter((c) => !c.used);
      return pdxLeafOrExtraGroup(node, ctx, pdxZ("角色清理", "Retire"), pdxZ("若满足清理条件则使该角色退休", "Retire character if eligible for culling"), rest, "", { tone: "muted" });
    },

    exile_character(node, ctx) {
      const poolP = pdxFindChildPair(node.children, "EXILE_POOL") || pdxFindChildPair(node.children, "exile_pool");
      const durNote = pdxExtractDurationNote(node.children) || (() => {
        const yp = pdxFindChildPair(node.children, "YEARS");
        return yp ? pdxZ(`（${pdxEsc(yp.value)} 年）`, ` (${pdxEsc(yp.value)} years)`) : "";
      })();
      pdxFindChildPair(node.children, "value");
      const rest = node.children.filter((c) => !c.used);
      const poolNote = poolP ? pdxZ(`至 ${pdxEsc(pdxLoc(poolP.value) || pdxPrettyKey(poolP.value))}`, ` to ${pdxEsc(pdxLoc(poolP.value) || pdxPrettyKey(poolP.value))}`) : "";
      return pdxLeafOrExtraGroup(node, ctx, pdxZ("流放角色", "Exile"), pdxZ(`流放该角色${poolNote}${durNote}`, `Exile character${poolNote}${durNote}`), rest);
    },

    trait_generation(node, ctx) {
      const items = pdxRunStatements(node.children, pdxChildCtx(ctx, "character", { mode: PDX_MODES.EFFECT }), "and");
      if (!items.length) return pdxLeaf(node, pdxZ("生成角色特质", "Generate character traits"));
      return pdxGroup(pdxZ("特质生成", "Traits"), pdxZ("按以下规则生成角色特质：", "Generate traits:"), items, { line: node.line, endLine: node.endLine });
    },

    change_institution_investment_level(node, ctx) {
      const instP = pdxFindChildPair(node.children, "institution");
      const invP = pdxFindChildPair(node.children, "investment");
      const rest = node.children.filter((c) => !c.used);
      if (instP && invP) {
        const iPill = pdxPill("institution", instP.value, ctx);
        const val = pdxSignedValue("add", invP.value);
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("机构投资", "Institution"), pdxZ(`调整机构 ${iPill} 投资等级 <strong>${pdxEsc(val)}</strong>`, `Change ${iPill} investment level by <strong>${pdxEsc(val)}</strong>`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    set_ruling_interest_groups(node, ctx) {
      const igs = (node.children || []).map((c) => {
        c.used = true;
        return pdxPill("interestGroup", c.value || c.key, ctx);
      });
      node.children.forEach(pdxMarkAll);
      return pdxLeaf(node, pdxZ(`将执政利益集团设为：${igs.join(" ")}`, `Set ruling interest groups to ${igs.join(", ")}`));
    },

    start_harvest_condition_with_params(node, ctx) {
      const typeP = pdxFindChildPair(node.children, "type");
      const intP = pdxFindChildPair(node.children, "intensity");
      const durP = pdxFindChildPair(node.children, "duration");
      const rest = node.children.filter((c) => !c.used);
      if (typeP) {
        const lbl = pdxLoc(typeP.value) || pdxPrettyKey(typeP.value);
        const meta = [];
        if (intP) meta.push(pdxZ(`强度 ${pdxEsc(intP.value)}`, `intensity ${pdxEsc(intP.value)}`));
        if (durP) meta.push(pdxZ(`持续 ${pdxEsc(durP.value)} 周`, `${pdxEsc(durP.value)} weeks`));
        const note = meta.length ? (pdxIsZh() ? `（${meta.join("，")}）` : ` (${meta.join(", ")})`) : "";
        return pdxLeafOrExtraGroup(node, ctx, pdxZ("气候事件", "Harvest"), pdxZ(`触发气候/收成事件「<strong>${pdxEsc(lbl)}</strong>」${note}`, `Start harvest condition "<strong>${pdxEsc(lbl)}</strong>"${note}`), rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },

    while(node, ctx) {
      const limitBlock = pdxFindChildBlock(node.children, "limit");
      const countPair = pdxFindChildPair(node.children, "count");
      const limitItems = limitBlock ? pdxRunStatements(limitBlock.children, { ...ctx, mode: PDX_MODES.TRIGGER }, "and") : [];
      const bodyItems = pdxRunStatements(node.children, ctx, "and");
      const sub = limitItems.length
        ? [pdxGroup(pdxZ("循环条件", "While"), pdxZ("当满足以下条件时：", "While:"), limitItems), ...bodyItems]
        : bodyItems;
      const head = countPair
        ? pdxZ(`循环执行最多 ${pdxEsc(countPair.value)} 次：`, `Repeat up to ${pdxEsc(countPair.value)} times:`)
        : pdxZ("当条件成立时循环执行：", "While condition holds, repeat:");
      return pdxGroup(pdxZ("循环", "While"), head, sub, { line: node.line, endLine: node.endLine });
    },
  });

  // Dynamic `every_*` / `random_*` / `ordered_*` effect iterator matcher (including `*_in_<geographic_region>`)
  pdxRegisterBlockMatcher("effect", "effect_collection_iterator", (node, ctx) => {
    const m = String(node.key || "").match(/^(every|random|ordered)_([a-z0-9_]+)$/i);
    if (!m) return undefined;
    const iterKind = m[1].toLowerCase();
    const targetKey = m[2].toLowerCase();
    const spec = PDX_EFFECT_ITERATOR_TARGETS[targetKey];
    if (spec) return pdxTranslateEffectIterator(node, ctx, iterKind, spec);
    const geoMatch = targetKey.match(/^(country|state|state_region)_in_([a-z0-9_]+)$/);
    if (geoMatch) {
      const [, entityKind, geoStem] = geoMatch;
      const geoPill = pdxPill("geographicRegion", `geographic_region_${geoStem}`, ctx);
      const kindMap = {
        country: { scope: "foreignCountry", badge: ["区域国家", "Region country"], zh: `位于 ${geoPill} 内的国家`, en: `country in ${geoPill}` },
        state: { scope: "state", badge: ["区域地区", "Region state"], zh: `位于 ${geoPill} 内的地区`, en: `state in ${geoPill}` },
        state_region: { scope: "stateRegion", badge: ["区域地域", "State region"], zh: `位于 ${geoPill} 内的地域`, en: `state region in ${geoPill}` },
      };
      return pdxTranslateEffectIterator(node, ctx, iterKind, kindMap[entityKind]);
    }
    return undefined;
  });

  // Trigger inline `script_value` RHS comparison blocks (e.g. `ig_clout <= { value = scope:journal_entry.var:target subtract = 0.10 }`)
  pdxRegisterBlockMatcher("trigger", "inline_formula_comparison_trigger", (node, ctx) => {
    if (!/^(?:<|<=|>|>=|!=|==)$/.test(node.op || "")) return undefined;
    if (!node.children?.length) return undefined;
    const lhsLabelMap = {
      ig_clout: ["集团影响力", "Interest group clout"],
      gdp: ["国内生产总值（GDP）", "GDP"],
      prestige: ["威望", "Prestige"],
      infamy: ["恶名", "Infamy"],
      legitimacy: ["政府合法性", "Government legitimacy"],
      turmoil: ["动乱度", "Turmoil"],
      literacy_rate: ["识字率", "Literacy rate"],
      standard_of_living: ["生活水平", "Standard of living"],
      average_sol: ["平均生活水平", "Average standard of living"],
      army_power_projection: ["陆军力量投射", "Army power projection"],
      naval_power_projection: ["海军力量投射", "Naval power projection"],
    };
    const keyLower = String(node.key || "").toLowerCase();
    const pair = lhsLabelMap[keyLower];
    const lhsHtml = pair ? pdxZ(pair[0], pair[1]) : pdxEsc(pdxFormatFormulaOperand(node.key));
    const formulaHtml = pdxSummarizeInlineValueBlock(node, ctx);
    return pdxLeaf(node, `${lhsHtml} ${pdxEsc(pdxOpSymbol(node.op))} <strong>(${formulaHtml})</strong>`);
  });

  // Fallback meta-rule: boolean `scripted_effects` (`foo_effect = yes`) backed by official static `<key>_tt` localization
  pdxRegisterPairMatcher("effect", "localized_boolean_scripted_effect", (node) => {
    if (node.op !== "=" || node.value !== "yes") return undefined;
    const ttKey = `${node.key}_tt`;
    if (pdxIsDynamicLoc(ttKey)) return undefined;
    const ttText = pdxLoc(ttKey);
    if (!ttText) return undefined;
    return pdxLeaf(node, pdxEsc(ttText), "", { tooltip: true });
  });

  // Journal variable cleanup macros (`je_<name>_cleanup = yes`, `clear_<name>_vars = yes`, `<name>_cleanser = yes`)
  pdxRegisterPairMatcher("effect", "journal_cleanup_scripted_effect", (node, ctx) => {
    if (node.op !== "=" || node.value !== "yes") return undefined;
    const mCleanup = node.key.match(/^([a-z0-9_]+)_(?:cleanup|cleanup_effects?|cleanser|variable_cleanser|modifier_cleanser|mod_cleanser)$/i);
    const mClear = mCleanup ? null : node.key.match(/^clear_([a-z0-9_]+)_(?:vars|variables)$/i);
    if (!mCleanup && !mClear) return undefined;
    const stem = mCleanup ? mCleanup[1] : mClear[1];
    const hasJeLoc = Boolean(pdxLoc(stem));
    const targetNote = hasJeLoc ? ` ${pdxPill("journal", stem, ctx)}` : `（${pdxCode(node.key)}）`;
    return pdxLeaf(
      node,
      pdxZ(`清理日志${targetNote}的临时变量与内部状态`, `Clean up temporary state & variables${hasJeLoc ? ` for ${pdxPill("journal", stem, ctx)}` : ` (${pdxCode(node.key)})`}`),
      "",
      { tone: "muted" },
    );
  });

  // Secondary authoritative meta-rule: zero-arg `scripted_effects` verified in vanilla / VC `common/scripted_effects/*.txt`
  pdxRegisterPairMatcher("effect", "verified_boolean_scripted_effect", (node) => {
    if (node.op !== "=" || node.value !== "yes") return undefined;
    const reg = globalThis.PDX_SCRIPT_LOC?.scriptedEffects;
    if (!reg || !reg[node.key]) return undefined;
    return pdxLeaf(
      node,
      pdxZ(`执行内部脚本宏 ${pdxCode(node.key)}`, `Run scripted effect ${pdxCode(node.key)}`),
      "",
      { tone: "muted" },
    );
  });

  // Parameterized vanilla/mod `scripted_effects` backed by official `<key>_tt` / `<key>` localization or verified macro registry
  pdxRegisterBlockMatcher("effect", "localized_parameterized_scripted_effect", (node, ctx) => {
    if (!node.key || !node.children?.length) return undefined;
    if (!node.children.every((c) => c.kind === "pair" && /^[A-Z][A-Z0-9_]*$/.test(c.key))) return undefined;
    const locText = pdxLoc(`${node.key}_tt`) || pdxLoc(node.key);
    const isVerified = Boolean(globalThis.PDX_SCRIPT_LOC?.scriptedEffects?.[node.key]);
    if (!locText && !isVerified) return undefined;
    const paramParts = node.children.map((p) => {
      p.used = true;
      if (p.key === "CULTURE") return pdxPill("culture", p.value, ctx);
      if (p.key === "RELIGION") return pdxPill("religion", p.value, ctx);
      if (p.key === "PARTY") return pdxPill("party", p.value, ctx);
      if (p.key === "LAW") return pdxPill("law", p.value, ctx);
      if (p.key === "DEGREE") return pdxFormatRadicalsValue(p.value);
      if (p.key === "VALUE" || p.key === "AMOUNT") return `<strong>${pdxEsc(pdxSignedValue("add", p.value))}</strong>`;
      if (p.key === "YEARS") return pdxFormatDurationUnit(p.value, "years");
      if (p.key === "MONTHS") return pdxFormatDurationUnit(p.value, "months");
      return `${pdxEsc(p.key)}=${pdxCode(p.value)}`;
    });
    const suffix = paramParts.length ? pdxZ(`（${paramParts.join("，")}）`, ` (${paramParts.join(", ")})`) : "";
    if (locText) return pdxLeaf(node, `${pdxEsc(locText)}${suffix}`);
    return pdxLeaf(node, pdxZ(`执行参数化脚本宏 ${pdxCode(node.key)}${suffix}`, `Run parameterized scripted effect ${pdxCode(node.key)}${suffix}`), "", { tone: "muted" });
  });
}

pdxRegisterExtendedEffectRules();

export {
  pdxExtractDurationNote,
  pdxTranslatePopSentimentBlock,
  pdxTranslateEffectIterator,
};
