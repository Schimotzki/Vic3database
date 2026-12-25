/*
 * Pdx Interpreter v3 — Module 05: Trigger Leaf Rules, Pill Flow Merging & Scope Shells
 *
 * Registers core Trigger pair rules & dynamic pair matchers, merges runs of repeated keys inside
 * OR / NOR blocks into compact pill flows, and flattens scope shells into single sentences where possible.
 */
import {
  pdxResetUsed,
} from "./01-parser.mjs";
import {
  PDX_COUNTRY_RANK_LABELS,
  PDX_COUNTRY_TYPE_LABELS,
  PDX_IDEOLOGY_TENDENCY,
  PDX_MERGE_RULES,
  PDX_SCOPE_LABELS,
  pdxBareLevelSentence,
  pdxBool,
  pdxCmpPair,
  pdxCode,
  pdxCompareText,
  pdxDeduplicateIncorporatedItems,
  pdxEsc,
  pdxFormatRelationsThreshold,
  pdxGroup,
  pdxIsRootRef,
  pdxIsZh,
  pdxLeaf,
  pdxLoc,
  pdxNegateItem,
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
  pdxExtendKnownFacts,
  pdxLookupVarSources,
  pdxPill,
  pdxPrettyKey,
  pdxRelatedPillsNoteHtml,
} from "./03-context-and-pills.mjs";
import {
  PDX_DEFAULT_REGISTRY,
  pdxBindStatementTranslator,
  pdxRegisterPairMatcher,
  pdxRegisterPairRules,
  pdxRunStatements,
} from "./04-rule-registry.mjs";

function pdxRegisterCoreTriggerPairRules() {
  pdxRegisterPairRules("trigger", {
    has_dlc_feature(node, ctx) {
      const dlcPill = pdxPill("dlc", node.value, ctx);
      return pdxLeaf(node, pdxZ(`需要资料片 ${dlcPill}`, `Requires DLC ${dlcPill}`), "", { tone: "dlc" });
    },
    has_technology_researched(node, ctx) {
      const p = pdxPill("technology", node.value, ctx);
      return pdxPair2(node, pdxZ(`已研究科技 ${p}`, `Has researched ${p}`), pdxZ(`未研究科技 ${p}`, `Has not researched ${p}`));
    },
    country_has_primary_culture(node, ctx) {
      const p = pdxPill("culture", node.value, ctx);
      return pdxPair2(node, pdxZ(`主流文化包含 ${p}`, `Has ${p} as a primary culture`), pdxZ(`主流文化不含 ${p}`, `Does not have ${p} as a primary culture`));
    },
    is_incorporated(node) {
      return pdxBool(node, pdxZ("该地区为<strong>已整合地区</strong>", "State is <strong>incorporated</strong>"), pdxZ("该地区为<strong>未整合地区</strong>", "State is <strong>unincorporated</strong>"));
    },
    is_coastal(node) {
      return pdxBool(node, pdxZ("为沿海地区", "Is a coastal state"), pdxZ("为内陆地区", "Is not coastal"));
    },
    state_region(node, ctx) {
      const p = pdxPill("state", node.value, ctx);
      return pdxPair2(node, pdxZ(`所属地域为 ${p}`, `State region is ${p}`), pdxZ(`所属地域不是 ${p}`, `State region is not ${p}`));
    },
    region(node, ctx) {
      const p = pdxPill("strategicRegion", node.value, ctx);
      return pdxPair2(node, pdxZ(`位于战略区域 ${p}`, `In strategic region ${p}`), pdxZ(`不位于战略区域 ${p}`, `Not in strategic region ${p}`));
    },
    is_in_geographic_region(node, ctx) {
      const p = pdxPill("geographicRegion", node.value, ctx);
      return pdxPair2(node, pdxZ(`位于地理区域 ${p}`, `In geographic region ${p}`), pdxZ(`不位于地理区域 ${p}`, `Not in geographic region ${p}`));
    },
    has_interest_marker_in_region(node, ctx) {
      // official term is “利益” (concept_interest); any tier above 0 counts as having one
      const p = pdxPill("strategicRegion", node.value, ctx);
      return pdxPair2(node, pdxZ(`在 ${p} 拥有利益`, `Has an interest in ${p}`), pdxZ(`在 ${p} 没有利益`, `Has no interest in ${p}`));
    },
    has_state_in_state_region(node, ctx) {
      const p = pdxPill("state", node.value, ctx);
      return pdxPair2(node, pdxZ(`在 ${p} 拥有地区`, `Owns territory in ${p}`), pdxZ(`在 ${p} 没有地区`, `Owns no territory in ${p}`));
    },
    owns_entire_state_region(node, ctx) {
      const p = pdxPill("state", node.value, ctx);
      return pdxPair2(node, pdxZ(`完全拥有 ${p} 整个地域`, `Owns the entire ${p} state region`), pdxZ(`并未完全拥有 ${p}`, `Does not own the entire ${p}`));
    },
    country_or_subject_owns_entire_state_region(node, ctx) {
      const p = pdxPill("state", node.value, ctx);
      return pdxPair2(node, pdxZ(`本国或其附属国完全拥有 ${p} 整个地域`, `Country or a subject owns the entire ${p} state region`), pdxZ(`本国及其附属国并未完全拥有 ${p}`, `Neither the country nor a subject owns the entire ${p}`));
    },
    is_building_type(node, ctx) {
      const p = pdxPill("building", node.value, ctx);
      return pdxPair2(node, pdxZ(`建筑为 ${p}`, `Building is ${p}`), pdxZ(`建筑不是 ${p}`, `Building is not ${p}`));
    },
    has_building(node, ctx) {
      const p = pdxPill("building", node.value, ctx);
      return pdxPair2(node, pdxZ(`建有 ${p}`, `Has ${p}`), pdxZ(`未建有 ${p}`, `Does not have ${p}`));
    },
    level(node) {
      // a bare level test outside a building block: "等级至少 5 级"
      return pdxCmpPair(node, pdxBareLevelSentence(node.op, node.value));
    },
    levels(node) {
      return pdxCmpPair(node, pdxBareLevelSentence(node.op, node.value));
    },
    count(node) {
      return pdxCmpPair(node, pdxZ(`满足数量 ${pdxCompareText(node.op, node.value)}`, `Matching count ${pdxCompareText(node.op, node.value)}`));
    },
    owner(node, ctx) {
      if (ctx.scope === "state" || ctx.scope === "building") {
        if (pdxIsRootRef(node.value)) return pdxPair2(node, pdxZ("由本国拥有", "Owned by this country"), pdxZ("不由本国拥有", "Not owned by this country"));
        const ref = pdxCountryRefHtml(node.value, ctx);
        return pdxPair2(node, pdxZ(`拥有国为 ${ref}`, `Owned by ${ref}`), pdxZ(`拥有国不是 ${ref}`, `Not owned by ${ref}`));
      }
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`所属国家为 ${ref}`, `Owner is ${ref}`), pdxZ(`所属国家不是 ${ref}`, `Owner is not ${ref}`));
    },
    culture(node, ctx) {
      const p = pdxPill("culture", node.value, ctx);
      return pdxPair2(node, pdxZ(`文化为 ${p}`, `Culture is ${p}`), pdxZ(`文化不是 ${p}`, `Culture is not ${p}`));
    },
    is_homeland(node, ctx) {
      const p = pdxPill("culture", node.value, ctx);
      return pdxPair2(node, pdxZ(`为 ${p} 的本土地区`, `Is a homeland of ${p}`), pdxZ(`不是 ${p} 的本土地区`, `Is not a homeland of ${p}`));
    },
    has_state_trait(node, ctx) {
      const p = pdxPill("stateTrait", node.value, ctx);
      return pdxPair2(node, pdxZ(`拥有地区特质 ${p}`, `Has state trait ${p}`), pdxZ(`不拥有地区特质 ${p}`, `Does not have state trait ${p}`));
    },
    has_law(node, ctx) {
      if (/^scope:law$/i.test(String(node.value || "").trim())) {
        return pdxPair2(node, pdxZ("已颁布当前法律", "Has enacted this law"), pdxZ("未颁布当前法律", "Has not enacted this law"));
      }
      const p = pdxPill("law", node.value, ctx);
      return pdxPair2(node, pdxZ(`已颁布法律 ${p}`, `Has enacted ${p}`), pdxZ(`未颁布法律 ${p}`, `Has not enacted ${p}`));
    },
    has_law_or_variant(node, ctx) {
      if (/^scope:law$/i.test(String(node.value || "").trim())) {
        return pdxPair2(node, pdxZ("已颁布当前法律（或其变体）", "Has enacted this law (or variant)"), pdxZ("未颁布当前法律（或其变体）", "Has not enacted this law (or variant)"));
      }
      const p = pdxPill("law", node.value, ctx);
      const variant = pdxZ("（或其变体）", " (or a variant)");
      return pdxPair2(node, pdxZ(`已颁布法律 ${p}${variant}`, `Has enacted ${p}${variant}`), pdxZ(`未颁布法律 ${p}${variant}`, `Has not enacted ${p}${variant}`));
    },
    has_amendment(node, ctx) {
      const p = pdxPill("lawAmendment", node.value, ctx);
      return pdxPair2(node, pdxZ(`包含修正案 ${p}`, `Has amendment ${p}`), pdxZ(`不含修正案 ${p}`, `Does not have amendment ${p}`));
    },
    has_social_hierarchy(node) {
      const hLabel = pdxLoc(node.value);
      const valHtml = hLabel ? `<strong>${pdxEsc(hLabel)}</strong>` : pdxCode(node.value);
      return pdxPair2(node, pdxZ(`具有社会阶层 ${valHtml}`, `Has social hierarchy ${valHtml}`), pdxZ(`不具有社会阶层 ${valHtml}`, `Does not have social hierarchy ${valHtml}`));
    },
    country_rank(node) {
      const rankKey = pdxStripPrefix(node.value).toLowerCase();
      const rankObj = PDX_COUNTRY_RANK_LABELS[rankKey];
      const rankLabel = rankObj ? pdxZ(rankObj.zh, rankObj.en) : (pdxLoc(rankKey) || node.value);
      return pdxCmpPair(node, pdxZ(`国家位阶 ${pdxEsc(pdxOpSymbol(node.op))} <strong>${pdxEsc(rankLabel)}</strong>`, `Country rank ${pdxEsc(pdxOpSymbol(node.op))} <strong>${pdxEsc(rankLabel)}</strong>`));
    },
    legitimacy(node) {
      if (node.value === "legitimacy_to_repeal_amendment") {
        return pdxCmpPair(node, pdxZ(`政府合法性 ${pdxEsc(pdxOpSymbol(node.op))} <strong>50</strong>（废除修正案门槛）`, `Government Legitimacy ${pdxEsc(pdxOpSymbol(node.op))} <strong>50</strong> (repeal threshold)`));
      }
      return pdxCmpPair(node, pdxZ(`政府合法性 ${pdxCompareText(node.op, node.value)}`, `Government Legitimacy ${pdxCompareText(node.op, node.value)}`));
    },
    "scope:approval"(node) {
      return pdxCmpPair(node, pdxZ(`该利益集团对关联法律的审批态度 ${pdxCompareText(node.op, node.value)}`, `Interest group approval toward the law ${pdxCompareText(node.op, node.value)}`));
    },
    "scope:actor"(node, ctx) {
      const refHtml = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(
        node,
        pdxZ(`当前对象与目标国家关系：为 ${refHtml}`, `Target country matches ${refHtml}`),
        pdxZ(`当前对象并非目标国家（不是 ${refHtml}）`, `Target country is not ${refHtml}`),
      );
    },
    has_company(node, ctx) {
      const p = pdxPill("company", node.value, ctx);
      return pdxPair2(node, pdxZ(`已拥有公司 ${p}`, `Has company ${p}`), pdxZ(`未拥有公司 ${p}`, `Does not have company ${p}`));
    },
    is_country_type(node) {
      const ct = PDX_COUNTRY_TYPE_LABELS[node.value];
      const label = ct ? pdxZ(ct.zh, ct.en) : node.value;
      return pdxPair2(node, pdxZ(`国家类型为【${pdxEsc(label)}】`, `Country type is ${pdxEsc(label)}`), pdxZ(`国家类型不是【${pdxEsc(label)}】`, `Country type is not ${pdxEsc(label)}`));
    },
    is_in_power_bloc(node) {
      return pdxBool(node, pdxZ("已加入某个国家集团", "Is in a power bloc"), pdxZ("未加入国家集团", "Is not in a power bloc"));
    },
    was_formed_from(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`由 ${ref} 成立而来`, `Was formed from ${ref}`), pdxZ(`并非由 ${ref} 成立而来`, `Was not formed from ${ref}`));
    },
    exists(node, ctx) {
      const value = String(node.value || "").trim();
      const regStateMatch = value.match(/^region_state:([A-Z0-9]{3})$/i);
      let target = "";
      if (/^c:/i.test(value)) {
        target = pdxCountryRefHtml(value, ctx);
      } else if (/^ig:/i.test(value)) {
        target = pdxPill("interestGroup", value, ctx);
      } else if (/^s:/i.test(value)) {
        target = pdxPill("state", value, ctx);
      } else if (/py:/.test(value)) {
        target = pdxPill("party", value.replace(/^.*py:/, ""), ctx);
      } else if (/^(?:scope:)?actor$/i.test(value)) {
        target = `<strong>${pdxZ("目标国家", "Target country")}</strong>`;
      } else if (regStateMatch) {
        const cRef = pdxCountryRefHtml(regStateMatch[1].toUpperCase(), ctx);
        target = pdxZ(`${cRef} 在该地域的分州`, `${cRef}'s state in this region`);
      } else if (PDX_SCOPE_LABELS[value]) {
        const hop = PDX_SCOPE_LABELS[value];
        target = `<strong>${pdxEsc(pdxZ(hop.zh, hop.en))}</strong>`;
      } else {
        target = pdxCode(value);
      }
      return pdxPair2(node, pdxZ(`${target} 存在`, `${target} exists`), pdxZ(`${target} 不存在`, `${target} does not exist`));
    },
    has_war_with(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`正与 ${ref} 处于战争状态`, `Is at war with ${ref}`), pdxZ(`未与 ${ref} 处于战争状态`, `Is not at war with ${ref}`));
    },
    any_state_in_latin_america(node, ctx) {
      const laPill = pdxPill("geographicRegion", "geographic_region_latin_america", ctx);
      return pdxBool(
        node,
        pdxZ(`在 ${laPill} 地理区域内拥有任意地区`, `Owns any state in the ${laPill} geographic region`),
        pdxZ(`在 ${laPill} 地理区域内没有地区`, `Owns no state in the ${laPill} geographic region`),
      );
    },
    has_discrimination_trait(node, ctx) {
      const p = pdxPill("cultureTrait", node.value, ctx);
      return pdxPair2(node, pdxZ(`具有文化特质 ${p}`, `Has cultural trait ${p}`), pdxZ(`不具有文化特质 ${p}`, `Has no cultural trait ${p}`));
    },
    has_variable(node, ctx) {
      const note = ctx?.richTooltipLinks ? pdxRelatedPillsNoteHtml(pdxLookupVarSources(node.value, ctx.selfEntityKey), ctx) : "";
      return pdxPair2(node, pdxZ(`已设置脚本变量 ${pdxCode(node.value)}${note}`, `Has script variable ${pdxCode(node.value)}${note}`), pdxZ(`未设置脚本变量 ${pdxCode(node.value)}${note}`, `Does not have script variable ${pdxCode(node.value)}${note}`));
    },
    has_global_variable(node, ctx) {
      const note = ctx?.richTooltipLinks ? pdxRelatedPillsNoteHtml(pdxLookupVarSources(node.value, ctx.selfEntityKey), ctx) : "";
      return pdxPair2(node, pdxZ(`已设置脚本变量 ${pdxCode(node.value)}${note}`, `Has script variable ${pdxCode(node.value)}${note}`), pdxZ(`未设置脚本变量 ${pdxCode(node.value)}${note}`, `Does not have script variable ${pdxCode(node.value)}${note}`));
    },
    has_variable_list(node) {
      return pdxPair2(node, pdxZ(`已定义变量列表 ${pdxCode(node.value)}`, `Has variable list ${pdxCode(node.value)}`), pdxZ(`未定义变量列表 ${pdxCode(node.value)}`, `Does not have variable list ${pdxCode(node.value)}`));
    },
    has_modifier(node, ctx) {
      const p = pdxPill("modifier", node.value, ctx);
      return pdxPair2(node, pdxZ(`拥有修正 ${p}`, `Has modifier ${p}`), pdxZ(`没有修正 ${p}`, `Has no modifier ${p}`));
    },
    has_journal_entry(node, ctx) {
      const p = pdxPill("journal", node.value, ctx);
      return pdxPair2(node, pdxZ(`进行中的日志条目：${p}`, `Has active journal entry ${p}`), pdxZ(`没有进行中的日志条目 ${p}`, `Has no active journal entry ${p}`));
    },
    "relations:root"(node) {
      return pdxCmpPair(node, pdxZ(`与本国关系${pdxFormatRelationsThreshold(node.op, node.value)}`, `Relations with this country are ${pdxFormatRelationsThreshold(node.op, node.value)}`));
    },
    always(node) {
      if (node.value === "yes") return pdxLeaf(node, pdxZ("无额外限制", "No further restriction"), "", { trivial: true, tone: "muted" });
      return pdxLeaf(node, pdxZ("常规途径不可达成", "Never fulfilled directly"), "", { tone: "neg" });
    },

    // ── political / party / character scripts ──
    has_ideology(node, ctx) {
      const p = pdxPill("ideology", node.value, ctx);
      return pdxPair2(
        node,
        ctx.scope === "character" ? pdxZ(`意识形态为 ${p}`, `Ideology is ${p}`) : pdxZ(`意识形态包含 ${p}`, `Ideology includes ${p}`),
        ctx.scope === "character" ? pdxZ(`意识形态不是 ${p}`, `Ideology is not ${p}`) : pdxZ(`意识形态不含 ${p}`, `Ideology does not include ${p}`),
      );
    },
    is_interest_group_type(node, ctx) {
      const p = pdxPill("interestGroup", node.value, ctx);
      return pdxPair2(node, pdxZ(`利益集团为 ${p}`, `Interest group is ${p}`), pdxZ(`利益集团不是 ${p}`, `Interest group is not ${p}`));
    },
    is_powerful(node) {
      return pdxBool(node, pdxZ("为<strong>举足轻重</strong>的集团", "Is <strong>powerful</strong>"), pdxZ("<strong>并非</strong>举足轻重", "Is <strong>not</strong> powerful"));
    },
    is_in_government(node) {
      return pdxBool(node, pdxZ("在政府中", "Is in government"), pdxZ("不在政府中", "Is not in government"));
    },
    ig_counts_as_marginal(node) {
      return pdxBool(node, pdxZ("属于「边缘」利益集团", "Counts as a marginal interest group"), pdxZ("不属于「边缘」利益集团", "Does not count as marginal"));
    },
    is_marginal(node) {
      return pdxBool(node, pdxZ("属于「边缘」利益集团", "Counts as a marginal interest group"), pdxZ("不属于「边缘」利益集团", "Does not count as marginal"));
    },
    is_revolutionary(node) {
      return pdxBool(node, pdxZ("为革命性集团", "Is revolutionary"), pdxZ("不是革命性集团", "Is not revolutionary"));
    },
    has_party(node) {
      return pdxBool(node, pdxZ("已加入政党", "Belongs to a party"), pdxZ("未加入任何政党", "Does not belong to a party"));
    },
    party_has_members(node) {
      return pdxBool(node, pdxZ("政党拥有成员", "Party has members"), pdxZ("政党没有成员", "Party has no members"));
    },
    is_party_type(node, ctx) {
      const p = pdxPill("party", node.value, ctx);
      return pdxPair2(node, pdxZ(`政党类型为 ${p}`, `Party type is ${p}`), pdxZ(`政党类型不是 ${p}`, `Party type is not ${p}`));
    },
    is_member_of_party(node, ctx) {
      const party = pdxPill("party", node.value.replace(/^.*py:/, ""), ctx);
      return pdxPair2(node, pdxZ(`是 ${party} 的成员`, `Is a member of ${party}`), pdxZ(`不是 ${party} 的成员`, `Is not a member of ${party}`));
    },
    is_subject(node) {
      return pdxBool(node, pdxZ("为附属国", "Is a subject"), pdxZ("不是附属国", "Is not a subject"));
    },
    has_gov_regency(node) {
      return pdxBool(node, pdxZ("政府处于摄政状态", "Government is in regency"), pdxZ("政府不处于摄政状态", "Government is not in regency"));
    },
    researched_mass_politics(node) {
      return pdxBool(node, pdxZ("已掌握大众政治相关科技", "Has researched mass politics"), pdxZ("尚未掌握大众政治相关科技", "Has not researched mass politics"));
    },
    country_has_voting_franchise(node) {
      return pdxBool(node, pdxZ("国家设有选举权（投票权）", "Country has a voting franchise"), pdxZ("国家没有选举权（投票权）", "Country has no voting franchise"));
    },
    country_has_monarchy_law(node) {
      return pdxBool(node, pdxZ("实行君主制", "Country has a monarchy law"), pdxZ("不实行君主制", "Country has no monarchy law"));
    },
    country_is_taikunate(node) {
      return pdxBool(node, pdxZ("为幕府（大君）政权", "Is a Taikunate"), pdxZ("不是幕府（大君）政权", "Is not a Taikunate"));
    },
    had_reformist_socialism_victory(node) {
      return pdxBool(node, pdxZ("改良社会主义已取得胜利", "Reformist Socialism has won"), pdxZ("改良社会主义尚未取得胜利", "Reformist Socialism has not won"));
    },
    had_revolutionary_socialism_victory(node) {
      return pdxBool(node, pdxZ("革命社会主义已取得胜利", "Revolutionary Socialism has won"), pdxZ("革命社会主义尚未取得胜利", "Revolutionary Socialism has not won"));
    },
    character_has_carlist_ideology(node) {
      return pdxBool(node, pdxZ("角色持卡洛斯派意识形态", "Character is a Carlist"), pdxZ("角色不持卡洛斯派意识形态", "Character is not a Carlist"));
    },
    character_has_miguelist_ideology(node) {
      return pdxBool(node, pdxZ("角色持米格尔派意识形态", "Character is a Miguelist"), pdxZ("角色不持米格尔派意识形态", "Character is not a Miguelist"));
    },
    country_has_state_religion(node, ctx) {
      const p = pdxPill("religion", node.value, ctx);
      return pdxPair2(node, pdxZ(`国教为 ${p}`, `State religion is ${p}`), pdxZ(`国教不是 ${p}`, `State religion is not ${p}`));
    },
    has_template(node, ctx) {
      const p = pdxPill("character", node.value, ctx);
      return pdxPair2(node, pdxZ(`角色为 ${p}`, `Character is ${p}`), pdxZ(`角色不是 ${p}`, `Character is not ${p}`));
    },
    has_trait(node, ctx) {
      const p = pdxPill("characterTrait", node.value, ctx);
      return pdxPair2(node, pdxZ(`拥有角色特质 ${p}`, `Has character trait ${p}`), pdxZ(`没有角色特质 ${p}`, `Has no character trait ${p}`));
    },
    has_role_of_type(node, ctx) {
      const roleKey = node.value.replace(/^character_role_/, "");
      const roleLabel = ctx?.richTooltipLinks ? pdxRoleLabel(node.value) : (typeof characterRoleLabel === "function" ? characterRoleLabel(roleKey) : pdxPrettyKey(roleKey));
      return pdxPair2(node, pdxZ(`角色身份为 <strong>${pdxEsc(roleLabel)}</strong>`, `Character role is <strong>${pdxEsc(roleLabel)}</strong>`), pdxZ(`角色身份不是 <strong>${pdxEsc(roleLabel)}</strong>`, `Character role is not <strong>${pdxEsc(roleLabel)}</strong>`));
    },
    has_character_role(node, ctx) {
      const roleKey = node.value.replace(/^character_role_/, "");
      const roleLabel = ctx?.richTooltipLinks ? pdxRoleLabel(node.value) : (typeof characterRoleLabel === "function" ? characterRoleLabel(roleKey) : pdxPrettyKey(roleKey));
      return pdxPair2(node, pdxZ(`角色身份为 <strong>${pdxEsc(roleLabel)}</strong>`, `Character role is <strong>${pdxEsc(roleLabel)}</strong>`), pdxZ(`角色身份不是 <strong>${pdxEsc(roleLabel)}</strong>`, `Character role is not <strong>${pdxEsc(roleLabel)}</strong>`));
    },
    is_company_type(node, ctx) {
      const compKey = node.value.replace(/^company_type:/, "");
      const p = pdxPill("company", compKey, ctx);
      return pdxPair2(node, pdxZ(`公司类型为 ${p}`, `Company type is ${p}`), pdxZ(`公司类型不是 ${p}`, `Company type is not ${p}`));
    },
    is_adult(node) {
      return pdxBool(node, pdxZ("角色已成年", "Character is an adult"), pdxZ("角色未成年", "Character is not an adult"));
    },
    age(node) {
      return pdxCmpPair(node, pdxZ(`年龄 ${pdxCompareText(node.op, node.value)}`, `Age ${pdxCompareText(node.op, node.value)}`));
    },
    ig_clout(node) {
      const pct = Number.isFinite(Number(node.value)) ? `${pdxNumberText(Number(node.value) * 100)}%` : node.value;
      return pdxCmpPair(node, pdxZ(`集团影响力 ${pdxCompareText(node.op, pct)}`, `Interest group clout ${pdxCompareText(node.op, pct)}`));
    },
    game_date(node) {
      return pdxCmpPair(node, pdxZ(`游戏日期 ${pdxCompareText(node.op, node.value)}`, `Game date ${pdxCompareText(node.op, node.value)}`));
    },
    year(node) {
      return pdxCmpPair(node, pdxZ(`年份 ${pdxCompareText(node.op, node.value)}`, `Year ${pdxCompareText(node.op, node.value)}`));
    },
    "scope:number"(node) {
      return pdxCmpPair(node, pdxZ(`排在本集团之前准备入党的集团数 ${pdxCompareText(node.op, node.value)}`, `Number of groups joining before this one ${pdxCompareText(node.op, node.value)}`));
    },
    "scope:founding_party"(node) {
      return pdxBool(node, pdxZ("本集团是创党集团", "This group is founding the party"), pdxZ("本集团不是创党集团", "This group is joining an existing party"));
    },
    PARTY(node, ctx) {
      const p = pdxPill("party", node.value, ctx);
      return pdxPair2(node, pdxZ(`政党为 ${p}`, `Party is ${p}`), pdxZ(`政党不是 ${p}`, `Party is not ${p}`));
    },
    law(node, ctx) {
      const p = pdxPill("law", node.value, ctx);
      return pdxPair2(node, pdxZ(`法律 ${p}`, `Law ${p}`), pdxZ(`法律不是 ${p}`, `Law is not ${p}`));
    },
    is_in_exile_pool(node) {
      return pdxBool(node, pdxZ("位于流放池中", "Is in exile pool"), pdxZ("不在流放池中", "Is not in exile pool"));
    },
    "modifier:country_forbid_electoral_fraud_bool"(node) {
      return pdxBool(node, pdxZ("已启用「禁止操纵选举」", 'Has "Forbid Electoral Manipulation"'), pdxZ("未启用「禁止操纵选举」", 'Does not have "Forbid Electoral Manipulation"'));
    },
    this(node, ctx) {
      const val = String(node.value || "").trim();
      if (/^s:/i.test(val)) {
        const sPill = pdxPill("state", val, ctx);
        return pdxPair2(node, pdxZ(`当前地域为 ${sPill}`, `State region is ${sPill}`), pdxZ(`当前地域不是 ${sPill}`, `State region is not ${sPill}`));
      }
      if (/^c:/i.test(val)) {
        const cPill = pdxPill("country", val, ctx);
        return pdxPair2(node, pdxZ(`当前国家为 ${cPill}`, `Country is ${cPill}`), pdxZ(`当前国家不是 ${cPill}`, `Country is not ${cPill}`));
      }
      const refHtml = pdxCountryRefHtml(val, ctx);
      return pdxPair2(node, pdxZ(`当前对象为 ${refHtml}`, `Current scope is ${refHtml}`), pdxZ(`当前对象不是 ${refHtml}`, `Current scope is not ${refHtml}`));
    },
    top_overlord(node, ctx) {
      const ref = pdxCountryRefHtml(node.value, ctx);
      return pdxPair2(node, pdxZ(`最高宗主国为 ${ref}`, `Top overlord is ${ref}`), pdxZ(`最高宗主国不是 ${ref}`, `Top overlord is not ${ref}`));
    },
  });

  pdxRegisterPairMatcher("trigger", "dynamic_modifier_bool", (node) => {
    if (!node.key.startsWith("modifier:")) return undefined;
    const modKey = node.key.slice("modifier:".length);
    const known = {
      country_disallow_law_no_colonial_affairs_bool: ["禁止施行无殖民事务", 'Has "Disallow No Colonial Affairs"'],
      country_disallow_law_no_schools_bool: ["禁止施行无教育机构", 'Has "Disallow No Schools"'],
      country_disallow_law_no_police_bool: ["禁止施行无警察机构", 'Has "Disallow No Police"'],
    }[modKey];
    if (known) {
      return pdxBool(node, pdxZ(`已启用「${known[0]}」修正`, known[1]), pdxZ(`未启用「${known[0]}」修正`, `Does not match ${known[1]}`));
    }
    const label = pdxLoc(modKey) || pdxLoc(`modifier_${modKey}`);
    if (label) {
      return pdxBool(
        node,
        pdxZ(`已启用「${pdxEsc(label)}」修正`, `Has "${pdxEsc(label)}" modifier`),
        pdxZ(`未启用「${pdxEsc(label)}」修正`, `Does not have "${pdxEsc(label)}" modifier`),
      );
    }
    return undefined;
  });

  pdxRegisterPairMatcher("trigger", "ideology_tendency", (node) => {
    const tendency = node.key.match(/^(?:interest_group_)?has_([a-z]+)_ideology$/);
    if (!tendency || !PDX_IDEOLOGY_TENDENCY[tendency[1]]) return undefined;
    const label = PDX_IDEOLOGY_TENDENCY[tendency[1]];
    const subject = node.key.startsWith("interest_group_") ? pdxZ("利益集团", "Interest group") : pdxZ("角色或集团", "Character or group");
    return pdxBool(
      node,
      pdxZ(`${subject}持<strong>${label.zh}</strong>倾向意识形态`, `${subject} has a <strong>${label.en}</strong>-leaning ideology`),
      pdxZ(`${subject}不持${label.zh}倾向意识形态`, `${subject} has no ${label.en}-leaning ideology`),
    );
  });

  pdxRegisterPairMatcher("trigger", "country_identity_ref", (node, ctx) => {
    if (!node.key.startsWith("c:") || !/^(this|root|owner|prev|from)$/i.test(node.value)) return undefined;
    const ownerRef = /^owner$/i.test(node.value);
    const who = ownerRef || ctx.ownerLabel ? (ctx.ownerLabel || pdxZ("所属国家", "Owner")) : pdxZ("当前国家", "Current country");
    const pill = pdxPill("country", node.key, ctx);
    return pdxPair2(node, pdxZ(`${who}为 ${pill}`, `${who} is ${pill}`), pdxZ(`${who}不是 ${pill}`, `${who} is not ${pill}`));
  });

  pdxRegisterPairMatcher("trigger", "culture_identity_ref", (node, ctx) => {
    if (!node.key.startsWith("cu:") || !/^(this|root|owner|prev|from)$/i.test(node.value)) return undefined;
    const pill = pdxPill("culture", node.key, ctx);
    return pdxPair2(node, pdxZ(`为文化 ${pill}`, `Is culture ${pill}`), pdxZ(`不是文化 ${pill}`, `Is not culture ${pill}`));
  });

  pdxRegisterPairMatcher("trigger", "chained_region_state_gdp", (node, ctx) => {
    if (!/^s:[A-Z_0-9]+\.region_state:[A-Z]{3}\.gdp$/.test(node.key) || !/^s:[A-Z_0-9]+\.region_state:[A-Z]{3}\.gdp$/.test(node.value)) {
      return undefined;
    }
    const left = node.key.match(/^(s:[A-Z_0-9]+)\.region_state:([A-Z]{3})/);
    const right = node.value.match(/^(s:[A-Z_0-9]+)\.region_state:([A-Z]{3})/);
    return pdxCmpPair(
      node,
      pdxZ(
        `${pdxPill("state", left[1], ctx)} 的 GDP ${pdxEsc(pdxOpSymbol(node.op))} ${pdxPill("state", right[1], ctx)} 的 GDP（${pdxPill("country", left[2], ctx)} 的地区）`,
        `GDP of ${pdxPill("state", left[1], ctx)} ${pdxEsc(pdxOpSymbol(node.op))} GDP of ${pdxPill("state", right[1], ctx)} (${pdxPill("country", left[2], ctx)} states)`,
      ),
    );
  });

  pdxRegisterPairMatcher("shared", "scope_or_var_fallback", (node) => {
    if (!node.key.startsWith("scope:") && !node.key.startsWith("var:")) return undefined;
    return pdxCmpPair(node, `${pdxCode(node.key)} ${pdxEsc(pdxOpSymbol(node.op))} <strong>${pdxEsc(node.value)}</strong>`);
  });
}

pdxRegisterCoreTriggerPairRules();

function pdxPairRule(node, ctx) {
  return PDX_DEFAULT_REGISTRY.dispatchPair(node, ctx).value;
}

function pdxFlowItem(rule, nodes, ctx) {
  const zh = pdxIsZh();
  const lead = (kind) => (zh ? rule[kind][0] : rule[kind][1]);
  let leadAny = lead("any");
  let leadNone = lead("none");
  if (rule.kind === "ideology" && ctx.scope === "ig") {
    leadAny = zh ? "意识形态包含下列任一：" : "Ideology includes one of";
    leadNone = zh ? "意识形态不含下列任何一个：" : "Ideology includes none of";
  }
  const sep = zh ? (rule.sepZh || (rule.kind === "building" ? " / " : " ")) : (rule.sepEn || (rule.kind === "building" ? " / " : " "));
  const pills = nodes.map((node) => {
    node.used = true;
    return pdxPill(rule.kind, node.value, ctx);
  }).join(sep);
  let anyHtml;
  let noneHtml;
  if (zh) {
    if (rule.zhAnyTail) {
      anyHtml = `${leadAny} ${pills} ${rule.zhAnyTail}`;
      noneHtml = `${leadNone} ${pills} ${rule.zhNoneTail || rule.zhAnyTail}`;
    } else if (rule.kind === "building") {
      anyHtml = `${leadAny} ${pills}`;
      noneHtml = `${leadNone} ${pills}`;
    } else {
      anyHtml = `${leadAny} ${pills} 之一`;
      noneHtml = `${leadNone} ${pills} 中的任何一个`;
    }
  } else {
    anyHtml = `${leadAny} ${pills}`;
    noneHtml = `${leadNone} ${pills}`;
  }
  return {
    kind: "leaf",
    html: anyHtml,
    negHtml: noneHtml,
    flow: true,
    line: nodes[0].line,
    endLine: nodes[nodes.length - 1].endLine,
  };
}

/** Pre-pass for a child list: collapse runs of identical mergeable keys into one flow item (OR / NOR only; skipped in "and" and "tally"). */
function pdxCollapseRuns(children, ctx, mode) {
  const out = [];
  if (mode === "and" || mode === "tally") return children.map((child) => ({ node: child }));
  let i = 0;
  while (i < children.length) {
    const child = children[i];
    // Merge runs of `c:TAG ?= this/root/owner` inside OR / NOR into a single country pill flow
    if (child.kind === "pair" && !child.used && child.key.startsWith("c:") && /^(this|root|owner|prev|from)$/i.test(child.value) && (child.op === "=" || child.op === "?=")) {
      const refKind = child.value.toLowerCase();
      let j = i;
      while (j < children.length && children[j].kind === "pair" && !children[j].used && children[j].key.startsWith("c:") && children[j].value.toLowerCase() === refKind && (children[j].op === "=" || children[j].op === "?=")) j += 1;
      if (j - i >= 2) {
        const run = children.slice(i, j);
        const ownerRef = refKind === "owner";
        const whoZh = ownerRef || ctx.ownerLabel ? (ctx.ownerLabel || "所属国家") : "当前国家";
        const whoEn = ownerRef || ctx.ownerLabel ? (ctx.ownerLabel || "Owner") : "Current country";
        const pills = run.map((n) => { n.used = true; return pdxPill("country", n.key, ctx); }).join(" ");
        out.push({
          flow: {
            kind: "leaf",
            html: pdxZ(`${whoZh}为 ${pills} 之一`, `${whoEn} is one of ${pills}`),
            negHtml: pdxZ(`${whoZh}不是 ${pills} 中的任何一个`, `${whoEn} is none of ${pills}`),
            flow: true,
            line: run[0].line,
            endLine: run[run.length - 1].endLine,
          },
        });
        i = j;
        continue;
      }
    }
    const rule = child.kind === "pair" && !child.used && PDX_MERGE_RULES[child.key];
    if ((rule && child.op === "=") || (rule && child.op === "?=")) {
      let j = i;
      while (j < children.length && children[j].kind === "pair" && children[j].key === child.key && !children[j].used) j += 1;
      if (j - i >= 2) {
        const run = children.slice(i, j);
        out.push({ flow: pdxFlowItem(rule, run, ctx) });
        i = j;
        continue;
      }
    }
    out.push({ node: child });
    i += 1;
  }
  return out;
}

/** Flatten a scope shell: single leaf child (or 2 short leaves for `c:TAG`) -> one sentence; otherwise a group. */
function pdxScopeShell(node, ctx, scopeKey, labelHtml, badge, childScope, extraCtx = {}) {
  const inner = pdxRunStatements(node.children, pdxChildCtx(ctx, childScope, extraCtx), "and");
  if (!inner.length) return null;
  if (inner.length === 1 && inner[0].kind === "leaf") {
    const only = inner[0];
    const lead = scopeKey.startsWith("c:") && !scopeKey.includes(".")
      ? pdxZ(`${labelHtml} `, `${labelHtml}: `)
      : `${labelHtml}${pdxZ("：", ": ")}`;
    return {
      ...only,
      pureIncorporatedRegion: "",
      impliesIncorporatedRegion: "",
      html: `${lead}${only.html}`,
      negHtml: only.negHtml ? `${lead}${only.negHtml}` : "",
      line: node.line,
      endLine: node.endLine,
    };
  }
  if (scopeKey.startsWith("c:") && !scopeKey.includes(".") && inner.length === 2 && inner.every((it) => it.kind === "leaf")) {
    const joined = inner.map((it) => it.html).join(pdxZ("，且", " and "));
    return pdxLeaf(node, pdxZ(`${labelHtml} ${joined}`, `${labelHtml}: ${joined}`));
  }
  return pdxGroup(badge, `${labelHtml}${pdxZ("满足：", " satisfies:")}`, inner, { line: node.line, endLine: node.endLine });
}

function pdxScopeShellGroup(node, ctx, badge, headHtml, childScope) {
  const innerItems = pdxRunStatements(node.children, pdxChildCtx(ctx, childScope), "and");
  return pdxGroup(badge, headHtml, innerItems, { line: node.line, endLine: node.endLine });
}

/**
 * Safely finalize a named block rule whose required parameters were extracted via `pdxFindChild*`:
 *  - If no unconsumed children remain, returns a compact single-line `pdxLeaf`.
 *  - If extra unconsumed children remain, preserves `headHtml` as the parent group header and renders `rest` underneath (never drops consumed arguments).
 */
function pdxLeafOrExtraGroup(node, ctx, badge, headHtml, restNodes, negHtml = "", extra = {}) {
  const rest = (restNodes || []).filter((c) => !c.used);
  if (!rest.length) {
    return pdxLeaf(node, headHtml, negHtml, extra);
  }
  const subItems = pdxRunStatements(rest, ctx, "and");
  if (!subItems.length) {
    return pdxLeaf(node, headHtml, negHtml, extra);
  }
  return pdxGroup(badge, `${headHtml}${pdxZ("：", ":")}`, subItems, { line: node.line, endLine: node.endLine });
}

/**
 * Safe raw fallback when a named block rule is missing its required parameters:
 * resets `used = false` on all children first so previously probed pairs/blocks are NEVER swallowed.
 */
function pdxFallbackRawBlock(node, ctx) {
  pdxResetUsed(node.children);
  return pdxGroup(
    pdxIsZh() ? "脚本块" : "Block",
    pdxCode(node.key),
    pdxRunStatements(node.children, ctx, "and"),
    { line: node.line, endLine: node.endLine },
  );
}

function pdxTranslateNode(node, ctx) {
  if (!node || node.used) return null;
  node.used = true;
  const zh = pdxIsZh();

  if (node.kind === "pair") {
    const dispatched = PDX_DEFAULT_REGISTRY.dispatchPair(node, ctx);
    if (dispatched.handled) {
      const leaf = dispatched.value;
      if (!leaf) return null;
      if (node.op === "!=") {
        if (leaf.negHtml) return { ...leaf, html: leaf.negHtml, negHtml: leaf.html };
        if (!leaf.opHandled) return pdxNegateItem(leaf);
      }
      return leaf;
    }
    return pdxLeaf(node, `${pdxCode(node.key)} ${pdxEsc(pdxOpSymbol(node.op))} <span class="pdx-token">${pdxEsc(node.value)}</span>`);
  }
  if (node.kind === "value") {
    if (String(node.value || "").toLowerCase() === "else") {
      return pdxLeaf(node, zh ? "否则（不满足上述任一条件时生效）" : "Otherwise (when none of the above apply)");
    }
    return pdxLeaf(node, `<span class="pdx-token">${pdxEsc(node.value)}</span>`);
  }

  const dispatched = PDX_DEFAULT_REGISTRY.dispatchBlock(node, ctx);
  if (dispatched.handled) {
    return dispatched.value;
  }

  // unknown block: keep the key visible, never drop its children or duplicate the key badge
  return pdxGroup(
    zh ? "脚本块" : "Block",
    pdxCode(node.key),
    pdxTranslateStatements(node.children, ctx, "and"),
    { line: node.line, endLine: node.endLine },
  );
}

function pdxPruneRedundantExists(nodes) {
  if (!Array.isArray(nodes) || nodes.length < 2) return;
  for (const n of nodes) {
    if (!n || n.used || n.kind !== "pair" || n.key !== "exists" || n.op !== "=") continue;
    const val = String(n.value || "").trim();
    if (/^(?:scope:)?actor$/i.test(val)) {
      const hasActorBlock = nodes.some((m) => m !== n && !m.used && m.kind === "block" && /^(?:scope:)?actor$/i.test(m.key));
      if (hasActorBlock) n.used = true;
      continue;
    }
    if (/^c:[A-Z0-9]{3}$/i.test(val)) {
      const targetLower = val.toLowerCase();
      const hasSameCountryUsage = nodes.some((m) => {
        if (m === n || m.used) return false;
        if (m.kind === "block" && String(m.key || "").toLowerCase() === targetLower) return true;
        if (m.kind === "pair" && (m.op === "=" || m.op === "?=")) {
          const mk = String(m.key || "").toLowerCase();
          const mv = String(m.value || "").trim().toLowerCase();
          return (mk === targetLower && /^(?:this|root)$/.test(mv))
            || (/^(?:this|root)$/.test(mk) && mv === targetLower);
        }
        return false;
      });
      if (hasSameCountryUsage) n.used = true;
    }
  }
}

function pdxTranslateStatements(nodes, ctx, mode = "and") {
  const activeCtx = mode === "and"
    ? pdxExtendKnownFacts({ ...ctx, inOrBranch: false }, nodes)
    : { ...ctx, inOrBranch: mode === "or" };
  if (mode === "and") pdxPruneRedundantExists(nodes);
  const items = [];
  const entries = pdxCollapseRuns((nodes || []).filter((n) => !n.used), activeCtx, mode);
  for (const entry of entries) {
    if (entry.flow) {
      items.push(entry.flow);
      continue;
    }
    const node = entry.node;
    if (node.used) continue;
    const result = pdxTranslateNode(node, activeCtx);
    if (Array.isArray(result)) items.push(...result.filter(Boolean));
    else if (result) items.push(result);
  }
  return mode === "and" ? pdxDeduplicateIncorporatedItems(items) : items;
}

// Bind immediately at layer 05 so standalone direct ESM imports of 05/06/07 work without loading 08 first
pdxBindStatementTranslator(pdxTranslateStatements);

export {
  pdxPairRule,
  pdxFlowItem,
  pdxCollapseRuns,
  pdxScopeShell,
  pdxScopeShellGroup,
  pdxLeafOrExtraGroup,
  pdxFallbackRawBlock,
  pdxPruneRedundantExists,
  pdxTranslateNode,
  pdxTranslateStatements,
};
