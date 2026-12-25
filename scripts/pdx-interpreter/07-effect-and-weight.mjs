/*
 * Pdx Interpreter v3 — Module 07: Effect State-Mutation Rules & Weight / Formula Model
 *
 * Dedicated modality home for:
 *  - Effect pair & block rules (variables, modifiers, radicals, events, career lengths, random_list, effect iterators)
 *  - Weight / script_value structured AST extraction (`pdxWeightCards`, `pdxReadEffect`, `pdxSignedValue`)
 *    ready for Stage 2 expansion to journal entries, decisions, and full event effect chains.
 */
import {
  pdxFindChildBlock,
  pdxFindChildPair,
  pdxMarkAll,
} from "./01-parser.mjs";
import {
  PDX_MODIFIER_TIME_DAYS,
  PDX_RADICALS_SCRIPT_VALUES,
  pdxBool,
  pdxCode,
  pdxEsc,
  pdxFormatDays,
  pdxFormatDefineRef,
  pdxFormatDurationNote,
  pdxFormatDurationUnit,
  pdxFormatRadicalsValue,
  pdxGroup,
  pdxIsZh,
  pdxLeaf,
  pdxLoc,
  pdxNumberText,
  pdxOpSymbol,
  pdxRoleLabel,
  pdxZ,
} from "./02-tables-and-i18n.mjs";
import {
  pdxCountryRefHtml,
  pdxOptionModifierEffectsNoteHtml,
  pdxPill,
  pdxPrettyKey,
} from "./03-context-and-pills.mjs";
import {
  pdxBindValueBlockSummarizer,
  pdxRegisterBlockRules,
  pdxRegisterPairRules,
  pdxRunStatements,
} from "./04-rule-registry.mjs";
import {
  pdxFallbackRawBlock,
} from "./05-trigger-leaf-and-flow.mjs";
import {
  pdxResolveScopeChainSegments,
} from "./06-domain-flattening.mjs";

function pdxTranslateSetVariableBlock(node, ctx) {
  const zh = pdxIsZh();
  const { key, children } = node;
  const isGlobal = key === "set_global_variable";
  const namePair = pdxFindChildPair(children, "name");
  const valPair = pdxFindChildPair(children, "value");
  const valBlock = valPair ? null : pdxFindChildBlock(children, "value");
  const daysPair = pdxFindChildPair(children, "days");
  const weeksPair = pdxFindChildPair(children, "weeks");
  const monthsPair = pdxFindChildPair(children, "months");
  const yearsPair = pdxFindChildPair(children, "years");
  const rest = children.filter((c) => !c.used);
  if (namePair) {
    const formatVarVal = (rawVal) => {
      if (/^s:/i.test(rawVal)) return pdxPill("state", rawVal, ctx);
      if (/^c:/i.test(rawVal)) return pdxCountryRefHtml(rawVal, ctx);
      return pdxCode(rawVal);
    };
    const durNote = pdxFormatDurationNote([
      daysPair ? pdxFormatDurationUnit(daysPair.value, "days") : "",
      weeksPair ? pdxZ(`持续 ${pdxEsc(weeksPair.value)} 周`, `for ${pdxEsc(weeksPair.value)} week(s)`) : "",
      monthsPair ? pdxFormatDurationUnit(monthsPair.value, "months") : "",
      yearsPair ? pdxFormatDurationUnit(yearsPair.value, "years") : "",
    ]);
    let valText = "";
    if (valPair) {
      valText = ` = ${formatVarVal(valPair.value)}`;
    } else if (valBlock) {
      const formulaHtml = pdxSummarizeInlineValueBlock(valBlock, ctx);
      valText = formulaHtml ? ` = (${formulaHtml})` : "";
    }
    const label = isGlobal
      ? pdxZ(`设置全局变量 ${pdxCode(namePair.value)}${valText}${durNote}`, `Set global variable ${pdxCode(namePair.value)}${valText}${durNote}`)
      : pdxZ(`设置脚本变量 ${pdxCode(namePair.value)}${valText}${durNote}`, `Set script variable ${pdxCode(namePair.value)}${valText}${durNote}`);
    if (!rest.length) return pdxLeaf(node, label);
    return pdxGroup(zh ? "变量" : "Variable", label, pdxRunStatements(rest, ctx, "and"), { line: node.line, endLine: node.endLine });
  }
  return pdxFallbackRawBlock(node, ctx);
}

function pdxTranslateCareerLengthBlock(node, ctx) {
  const zh = pdxIsZh();
  const { key, children } = node;
  const rolePair = pdxFindChildPair(children, "role");
  const yearsPair = pdxFindChildPair(children, "years");
  const monthsPair = pdxFindChildPair(children, "months");
  const daysPair = pdxFindChildPair(children, "days");
  const rangeBlock = pdxFindChildBlock(children, "random_range");
  const rest = children.filter((c) => !c.used);
  const durParts = [
    yearsPair ? pdxZ(`${pdxEsc(yearsPair.value)} 年`, `${pdxEsc(yearsPair.value)} years`) : "",
    monthsPair ? pdxZ(`${pdxEsc(monthsPair.value)} 个月`, `${pdxEsc(monthsPair.value)} months`) : "",
    daysPair ? pdxZ(`${pdxEsc(daysPair.value)} 天`, `${pdxEsc(daysPair.value)} days`) : "",
  ].filter(Boolean);
  let rangeNote = "";
  if (rangeBlock) {
    const vals = (rangeBlock.children || []).filter((c) => c.kind === "value").map((c) => {
      c.used = true;
      return pdxEsc(c.value);
    });
    rangeBlock.children.forEach(pdxMarkAll);
    if (vals.length) {
      rangeNote = pdxZ(`（随机倍率 ${vals.join("–")}）`, ` (random multiplier ${vals.join("–")})`);
    }
  }
  const roleLabel = rolePair ? pdxRoleLabel(rolePair.value) : "";
  const roleNote = roleLabel ? pdxZ(`（身份：${pdxEsc(roleLabel)}）`, ` (role: ${pdxEsc(roleLabel)})`) : "";
  const actionLabel = key === "add_career_length"
    ? pdxZ("延长任职时长", "Extend career length")
    : pdxZ("设定任职时长", "Set career length");
  const label = `${actionLabel}${roleNote}${durParts.length ? `${pdxZ("：", ": ")}${durParts.join(" ")}` : ""}${rangeNote}`;
  if (!rest.length && (durParts.length || rangeNote || roleNote)) return pdxLeaf(node, label);
  return pdxGroup(zh ? "任期" : "Career", label, pdxRunStatements(rest, ctx, "and"), { line: node.line, endLine: node.endLine });
}

function pdxRegisterCoreEffectRules() {
  pdxRegisterPairRules("effect", {
    set_variable(node) {
      return pdxLeaf(node, pdxZ(`设置脚本变量 ${pdxCode(node.value)}`, `Set script variable ${pdxCode(node.value)}`));
    },
    set_global_variable(node) {
      return pdxLeaf(node, pdxZ(`设置全局变量 ${pdxCode(node.value)}`, `Set global variable ${pdxCode(node.value)}`));
    },
    set_ideology(node, ctx) {
      return pdxLeaf(node, pdxZ(`设置意识形态为 ${pdxPill("ideology", node.value, ctx)}`, `Set ideology to ${pdxPill("ideology", node.value, ctx)}`));
    },
    add_trait(node, ctx) {
      return pdxLeaf(node, pdxZ(`获得角色特质 ${pdxPill("characterTrait", node.value, ctx)}`, `Gain character trait ${pdxPill("characterTrait", node.value, ctx)}`));
    },
    add_modifier(node, ctx) {
      const statsNote = pdxOptionModifierEffectsNoteHtml(node.value, ctx);
      return pdxLeaf(node, pdxZ(`添加修正 ${pdxPill("modifier", node.value, ctx)}${statsNote}`, `Add modifier ${pdxPill("modifier", node.value, ctx)}${statsNote}`));
    },
    remove_modifier(node, ctx) {
      return pdxLeaf(node, pdxZ(`移除修正 ${pdxPill("modifier", node.value, ctx)}`, `Remove modifier ${pdxPill("modifier", node.value, ctx)}`));
    },
    add_primary_culture(node, ctx) {
      return pdxLeaf(node, pdxZ(`添加主流文化 ${pdxPill("culture", node.value, ctx)}`, `Add primary culture ${pdxPill("culture", node.value, ctx)}`));
    },
    remove_primary_culture(node, ctx) {
      return pdxLeaf(node, pdxZ(`移除主流文化 ${pdxPill("culture", node.value, ctx)}`, `Remove primary culture ${pdxPill("culture", node.value, ctx)}`));
    },
    add_ideology(node, ctx) {
      return pdxLeaf(node, pdxZ(`添加意识形态 ${pdxPill("ideology", node.value, ctx)}`, `Add ideology ${pdxPill("ideology", node.value, ctx)}`));
    },
    remove_ideology(node, ctx) {
      return pdxLeaf(node, pdxZ(`移除意识形态 ${pdxPill("ideology", node.value, ctx)}`, `Remove ideology ${pdxPill("ideology", node.value, ctx)}`));
    },
    remove_variable(node) {
      return pdxLeaf(node, pdxZ(`清除脚本变量 ${pdxCode(node.value)}`, `Remove script variable ${pdxCode(node.value)}`));
    },
    country_assess_daimyo_alignments(node) {
      return pdxLeaf(node, pdxZ("重新评估幕府各大名派系站队", "Reassess Daimyo alignments"));
    },
    second_amendment_add_obsessions_effect(node, ctx) {
      const g = pdxPill("good", "small_arms", ctx);
      return pdxLeaf(node, pdxZ(`为扬基与迪克西文化添加 ${g} 痴迷`, `Add ${g} obsession for Yankee and Dixie cultures`));
    },
    second_amendment_remove_obsessions_effect(node, ctx) {
      const g = pdxPill("good", "small_arms", ctx);
      return pdxLeaf(node, pdxZ(`移除扬基与迪克西文化的 ${g} 痴迷`, `Remove ${g} obsession for Yankee and Dixie cultures`));
    },
    set_character_immortal(node) {
      return pdxBool(node, pdxZ("设为不朽角色", "Make character immortal"), pdxZ("取消不朽状态", "Remove character immortality"));
    },
    add_character_role(node) {
      const roleKey = node.value.replace(/^character_role_/, "");
      const roleLabel = typeof characterRoleLabel === "function" ? characterRoleLabel(roleKey) : pdxPrettyKey(roleKey);
      return pdxLeaf(node, pdxZ(`赋予角色身份 <strong>${pdxEsc(roleLabel)}</strong>`, `Add character role <strong>${pdxEsc(roleLabel)}</strong>`));
    },
    change_character_religion(node, ctx) {
      return pdxLeaf(node, pdxZ(`更改宗教为 ${pdxPill("religion", node.value, ctx)}`, `Change religion to ${pdxPill("religion", node.value, ctx)}`));
    },
    set_as_interest_group_leader(node) {
      return pdxBool(node, pdxZ("设为所属利益集团领袖", "Set as interest group leader"), pdxZ("取消利益集团领袖身份", "Unset as interest group leader"));
    },
    designate_as_tozama_daimyo(node) {
      return pdxBool(node, pdxZ("指定为外样大名", "Designate as Tozama Daimyo"), pdxZ("取消外样大名身份", "Remove Tozama Daimyo designation"));
    },
    designate_as_shinpan_daimyo(node) {
      return pdxBool(node, pdxZ("指定为亲藩大名", "Designate as Shinpan Daimyo"), pdxZ("取消亲藩大名身份", "Remove Shinpan Daimyo designation"));
    },
    designate_as_fudai_daimyo(node) {
      return pdxBool(node, pdxZ("指定为谱代大名", "Designate as Fudai Daimyo"), pdxZ("取消谱代大名身份", "Remove Fudai Daimyo designation"));
    },
    place_character_in_void(node) {
      return pdxLeaf(node, pdxZ(`将角色移入虚空（${pdxEsc(node.value)} 个月）`, `Place character in void (${pdxEsc(node.value)} months)`));
    },
    set_character_as_ruler(node) {
      return pdxBool(node, pdxZ("设为国家统治者", "Set as ruler"), pdxZ("取消统治者身份", "Unset as ruler"));
    },
    remove_trait(node, ctx) {
      return pdxLeaf(node, pdxZ(`移除角色特质 ${pdxPill("characterTrait", node.value, ctx)}`, `Remove character trait ${pdxPill("characterTrait", node.value, ctx)}`));
    },
    add_random_trait(node) {
      return pdxLeaf(node, pdxZ(`随机获得 1 项 <strong>${pdxEsc(node.value)}</strong> 类特质`, `Gain a random <strong>${pdxEsc(node.value)}</strong> trait`));
    },
    exile_character(node) {
      return pdxBool(node, pdxZ("流放该角色", "Exile character"), pdxZ("不流放该角色", "Do not exile character"));
    },
  });

  pdxRegisterBlockRules("effect", {
    hidden_effect(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    random_list(node, ctx) {
      const zh = pdxIsZh();
      const { children } = node;
      const weightChildren = [];
      for (const child of children) {
        if (child.used) continue;
        if (child.kind === "block" && /^-?\d+(?:\.\d+)?$/.test(String(child.key || "").trim())) {
          child.used = true;
          const branchItems = [];
          const trigBlock = pdxFindChildBlock(child.children, "trigger");
          if (trigBlock) {
            const trigItems = pdxRunStatements(trigBlock.children, { ...ctx, mode: "trigger", inOrBranch: false }, "and");
            if (trigItems.length) {
              branchItems.push(pdxGroup(zh ? "分支前提" : "Trigger", zh ? "可用前提：" : "Eligible when:", trigItems, { line: trigBlock.line, endLine: trigBlock.endLine }));
            }
          }
          const modNodes = [];
          for (const sub of child.children) {
            if (!sub.used && sub.kind === "block" && (sub.key === "modifier" || sub.key === "compare_modifier")) {
              modNodes.push(sub);
            }
          }
          if (modNodes.length) {
            const modCards = [];
            pdxWeightCards(modNodes, [], { ...ctx, mode: "weight", inOrBranch: false }, modCards);
            for (const mc of modCards) {
              if (mc.kind === "raw") {
                branchItems.push(...(mc.items || []));
                continue;
              }
              const signed = pdxEsc(pdxSignedValue(mc.kind === "set_value" ? "add" : mc.kind, mc.value));
              const condText = pdxFlattenItemsInlineHtml(pdxWeightCondItems(mc.chain || []));
              const modHtml = condText
                ? pdxZ(`动态权重 <strong>${signed}</strong>（当 ${condText}）`, `Weight <strong>${signed}</strong> (when ${condText})`)
                : pdxZ(`动态权重 <strong>${signed}</strong>`, `Weight <strong>${signed}</strong>`);
              branchItems.push(pdxLeaf(mc.node, modHtml, "", { tone: "muted" }));
            }
          }
          const subItems = pdxRunStatements(child.children, { ...ctx, inOrBranch: false }, "and");
          const combined = [...branchItems, ...subItems];
          const effectiveSub = combined.length ? combined : [pdxLeaf(child, zh ? "无效果" : "No effect")];
          weightChildren.push(
            pdxGroup(
              zh ? `权重 ${child.key}` : `Weight ${child.key}`,
              zh ? `权重 ${pdxEsc(child.key)}：` : `Weight ${pdxEsc(child.key)}:`,
              effectiveSub,
              { line: child.line, endLine: child.endLine },
            ),
          );
        }
      }
      const restItems = pdxRunStatements(children, ctx, "and");
      return pdxGroup(
        zh ? "随机" : "Random",
        zh ? "按权重随机执行以下一项：" : "Randomly execute one weighted outcome:",
        [...weightChildren, ...restItems],
        { line: node.line, endLine: node.endLine },
      );
    },
    set_variable: pdxTranslateSetVariableBlock,
    set_global_variable: pdxTranslateSetVariableBlock,
    add_modifier(node, ctx) {
      const zh = pdxIsZh();
      const { key, children } = node;
      const namePair = pdxFindChildPair(children, "name");
      const multPair = pdxFindChildPair(children, "multiplier");
      const multBlock = multPair ? null : pdxFindChildBlock(children, "multiplier");
      const decayPair = pdxFindChildPair(children, "is_decaying");
      const daysPair = pdxFindChildPair(children, "days");
      const monthsPair = pdxFindChildPair(children, "months");
      const yearsPair = pdxFindChildPair(children, "years");
      const rest = children.filter((c) => !c.used);
      if (namePair) {
        const modPill = pdxPill("modifier", namePair.value, ctx);
        const extras = [];
        if (multPair) extras.push(pdxZ(`倍率 ×${pdxEsc(multPair.value)}`, `multiplier ×${pdxEsc(multPair.value)}`));
        else if (multBlock) {
          const multSummary = pdxSummarizeInlineValueBlock(multBlock, ctx);
          extras.push(pdxZ(`倍率 ×(${multSummary})`, `multiplier ×(${multSummary})`));
        }
        if (daysPair) extras.push(pdxFormatDurationUnit(daysPair.value, "days"));
        if (monthsPair) extras.push(pdxFormatDurationUnit(monthsPair.value, "months"));
        if (yearsPair) extras.push(pdxFormatDurationUnit(yearsPair.value, "years"));
        if (decayPair && decayPair.value === "yes") extras.push(pdxZ("随时间衰减", "decaying"));
        const extraNote = extras.length ? pdxZ(`（${extras.join("，")}）`, ` (${extras.join(", ")})`) : "";
        const statsNote = pdxOptionModifierEffectsNoteHtml(namePair.value, ctx);
        const label = pdxZ(`添加修正 ${modPill}${extraNote}${statsNote}`, `Add modifier ${modPill}${extraNote}${statsNote}`);
        if (!rest.length) return pdxLeaf(node, label);
        return pdxGroup(zh ? "修正" : "Modifier", label, pdxRunStatements(rest, ctx, "and"), { line: node.line, endLine: node.endLine });
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    add_radicals(node, ctx) {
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
      const quals = [];
      if (culturePair) quals.push(pdxPill("culture", culturePair.value, ctx));
      if (religionPair) quals.push(pdxPill("religion", religionPair.value, ctx));
      if (popTypePair) quals.push(pdxPill("popType", popTypePair.value, ctx));
      if (igPair) quals.push(pdxPill("interestGroup", igPair.value, ctx));
      if (strataPair) quals.push(pdxCode(strataPair.value));
      const qualText = quals.length ? `${quals.join(" / ")} ` : "";
      let valText = "";
      if (valuePair) {
        valText = pdxFormatRadicalsValue(valuePair.value);
      } else if (valueBlock) {
        const onlyAdd = valueBlock.children.length === 1 && valueBlock.children[0].kind === "pair" && valueBlock.children[0].key === "add"
          ? valueBlock.children[0]
          : null;
        if (onlyAdd) {
          onlyAdd.used = true;
          valText = pdxFormatRadicalsValue(onlyAdd.value);
        } else {
          valText = pdxSummarizeInlineValueBlock(valueBlock, ctx, { radicalPercent: true });
        }
      }
      const label = zh
        ? `增加 ${qualText}激进派${valText ? `（${valText}）` : ""}`
        : `Add ${qualText}radicals${valText ? ` (${valText})` : ""}`;
      if (!rest.length) return pdxLeaf(node, label);
      return pdxGroup(zh ? "激进" : "Radicals", label, pdxRunStatements(rest, ctx, "and"), { line: node.line, endLine: node.endLine });
    },
    trigger_event(node, ctx) {
      const zh = pdxIsZh();
      const { children } = node;
      const idPair = pdxFindChildPair(children, "id") || pdxFindChildPair(children, "on_action");
      const daysPair = pdxFindChildPair(children, "days");
      const daysBlock = daysPair ? null : pdxFindChildBlock(children, "days");
      const weeksPair = pdxFindChildPair(children, "weeks");
      const monthsPair = pdxFindChildPair(children, "months");
      const yearsPair = pdxFindChildPair(children, "years");
      const popupPair = pdxFindChildPair(children, "popup");
      const rest = children.filter((c) => !c.used);
      if (idPair) {
        const isOnAction = String(idPair.key).toLowerCase() === "on_action";
        const evPill = isOnAction ? pdxCode(idPair.value) : pdxPill("event", idPair.value, ctx);
        const extras = [];
        if (daysPair) {
          extras.push(PDX_MODIFIER_TIME_DAYS[daysPair.value]
            ? pdxZ(`${pdxFormatDays(daysPair.value)}后`, `in ${pdxFormatDays(daysPair.value)}`)
            : pdxZ(`${pdxEsc(daysPair.value)} 天后`, `in ${pdxEsc(daysPair.value)} days`));
        } else if (daysBlock) {
          const rangeVals = daysBlock.children.map((v) => { v.used = true; return v.value || v.key; }).filter(Boolean);
          if (rangeVals.length >= 2) {
            extras.push(pdxZ(`${pdxEsc(rangeVals[0])}~${pdxEsc(rangeVals[1])} 天后`, `in ${pdxEsc(rangeVals[0])}–${pdxEsc(rangeVals[1])} days`));
          } else {
            const sum = pdxSummarizeInlineValueBlock(daysBlock, ctx);
            if (sum) extras.push(pdxZ(`${sum} 天后`, `in ${sum} days`));
          }
        }
        if (weeksPair) extras.push(pdxZ(`${pdxEsc(weeksPair.value)} 周后`, `in ${pdxEsc(weeksPair.value)} week(s)`));
        if (monthsPair) extras.push(pdxZ(`${pdxEsc(monthsPair.value)} 个月后`, `in ${pdxEsc(monthsPair.value)} months`));
        if (yearsPair) extras.push(pdxZ(`${pdxEsc(yearsPair.value)} 年后`, `in ${pdxEsc(yearsPair.value)} years`));
        if (popupPair && popupPair.value === "yes") extras.push(pdxZ("弹窗提示", "popup"));
        const extraNote = extras.length ? (zh ? `（${extras.join("，")}）` : ` (${extras.join(", ")})`) : "";
        const label = isOnAction
          ? pdxZ(`触发事件池 ${evPill}${extraNote}`, `Trigger on_action ${evPill}${extraNote}`)
          : pdxZ(`触发事件 ${evPill}${extraNote}`, `Trigger event ${evPill}${extraNote}`);
        if (!rest.length) return pdxLeaf(node, label);
        return pdxGroup(zh ? "事件" : "Event", label, pdxRunStatements(rest, ctx, "and"), { line: node.line, endLine: node.endLine });
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    set_career_length: pdxTranslateCareerLengthBlock,
    add_career_length: pdxTranslateCareerLengthBlock,
  });
}

pdxRegisterCoreEffectRules();

/* ───────────────────────── Weight / Formula Model (W2 & script_value) ───────────────────────── */

const PDX_FORMULA_SYMBOL_LABELS = {
  age: { zh: "角色年龄", en: "character age" },
  literacy_rate: { zh: "识字率", en: "literacy rate" },
  wealth: { zh: "人群财富水平", en: "pop wealth" },
  infamy: { zh: "恶名", en: "infamy" },
  prestige: { zh: "威望", en: "prestige" },
  legitimacy: { zh: "政府合法性", en: "government legitimacy" },
  government_legitimacy: { zh: "政府合法性", en: "government legitimacy" },
  bureaucracy: { zh: "行政力", en: "bureaucracy" },
  authority: { zh: "权威力", en: "authority" },
  influence: { zh: "影响力", en: "influence" },
  ig_clout: { zh: "集团势力", en: "interest group clout" },
  turmoil: { zh: "动乱度", en: "turmoil" },
  devastation: { zh: "荒废度", en: "devastation" },
  gdp: { zh: "国内生产总值（GDP）", en: "GDP" },
  level: { zh: "建筑等级", en: "building level" },
  state_population: { zh: "地区人口", en: "state population" },
  average_sol: { zh: "平均生活水平", en: "average standard of living" },
  standard_of_living: { zh: "生活水平", en: "standard of living" },
  army_size: { zh: "陆军规模", en: "army size" },
  navy_size: { zh: "海军规模", en: "navy size" },
  army_power_projection: { zh: "陆军力量投射", en: "army power projection" },
  naval_power_projection: { zh: "海军力量投射", en: "naval power projection" },
  political_movement_radicalism: { zh: "政治运动活跃度", en: "movement activism" },
  political_movement_support: { zh: "政治运动支持度", en: "movement support" },
  investment_pool_gross_income: { zh: "投资池总收入", en: "investment pool gross income" },
  goal_value: { zh: "日志目标值", en: "journal goal value" },
  journal_entry_age: { zh: "日志持续天数", en: "journal entry age" },
  tsarpoints_value_low: { zh: "5（低档皇帝谕令）", en: "5 (low Tsarpoints)" },
  tsarpoints_value_med: { zh: "10（中档皇帝谕令）", en: "10 (medium Tsarpoints)" },
  tsarpoints_value_high: { zh: "15（高档皇帝谕令）", en: "15 (high Tsarpoints)" },
  tsarpoints_value_very_high: { zh: "20（极高档皇帝谕令）", en: "20 (very high Tsarpoints)" },
};

const PDX_FORMULA_ITERATOR_LABELS = {
  scope_state: { scope: "state", zh: "每个本国地区", en: "each country state" },
  state: { scope: "state", zh: "每个地区", en: "each state" },
  interest_group: { scope: "ig", zh: "每个利益集团", en: "each interest group" },
  scope_pop: { scope: "pop", zh: "每个所属人群", en: "each pop in scope" },
  scope_building: { scope: "building", zh: "每座所属建筑", en: "each building in scope" },
  scope_character: { scope: "character", zh: "每位本国角色", en: "each character in scope" },
  subject_or_below: { scope: "subjectCountry", zh: "每个附属国", en: "each subject" },
  country: { scope: "foreignCountry", zh: "每个国家", en: "each country" },
  political_movement: { scope: "politicalMovement", zh: "每个政治运动", en: "each political movement" },
  active_party: { scope: "party", zh: "每个现存政党", en: "each active party" },
  power_bloc_member: { scope: "foreignCountry", zh: "每个国家集团成员", en: "each power bloc member" },
  scope_je_involved: { scope: "foreignCountry", zh: "每个日志卷入国", en: "each involved country" },
};

const PDX_WEIGHT_OP_KEYS = new Set([
  "add",
  "subtract",
  "multiply",
  "factor",
  "divide",
  "min",
  "max",
  "floor",
  "ceiling",
  "round",
  "round_to",
]);

function pdxFormatScopePrefixPlain(prefix) {
  const p = String(prefix || "").trim();
  if (!p || /^(?:this)$/i.test(p)) return "";
  if (/^root$/i.test(p)) return pdxZ("本国", "this country");
  if (/^prev$/i.test(p)) return pdxZ("上一对象", "previous scope");
  if (/^owner$/i.test(p)) return pdxZ("所属国家", "owner");
  if (/^top_overlord$/i.test(p)) return pdxZ("最高宗主国", "top overlord");
  if (/^overlord$/i.test(p)) return pdxZ("宗主国", "overlord");
  if (/^scope:journal_entry$/i.test(p)) return pdxZ("当前日志", "current journal");
  if (/^scope:target$/i.test(p)) return pdxZ("目标对象", "target");
  if (/^scope:([A-Za-z0-9_]+)$/i.test(p)) return `scope:${p.slice(6)}`;
  if (/^c:([A-Za-z0-9_]+)$/i.test(p)) {
    const tag = p.slice(2).toUpperCase();
    return pdxLoc(tag) || tag;
  }
  return p;
}

function pdxFormatFormulaOperand(rawVal) {
  const s = String(rawVal ?? "").trim().replace(/^"|"$/g, "");
  if (!s) return "";
  if (Number.isFinite(Number(s))) return pdxNumberText(s);
  const defRef = pdxFormatDefineRef(s);
  if (defRef) return defRef;
  const sym = PDX_FORMULA_SYMBOL_LABELS[s];
  if (sym) return pdxZ(sym.zh, sym.en);
  // `[<scope>.]scripted_bar_progress(<barKey>)`
  const barMatch = s.match(/^(?:([A-Za-z0-9_:.]+)\.)?scripted_bar_progress\(\s*([A-Za-z0-9_]+)\s*\)$/i);
  if (barMatch) {
    const barName = pdxLoc(barMatch[2]) || barMatch[2];
    return pdxZ(`进度条「${barName}」进度`, `progress bar "${barName}"`);
  }
  // `[<scope>.]relations:<who>`
  const relMatch = s.match(/^(?:([A-Za-z0-9_:.]+)\.)?relations:([A-Za-z0-9_:]+)$/i);
  if (relMatch) {
    const subj = pdxFormatScopePrefixPlain(relMatch[1]);
    const obj = pdxFormatScopePrefixPlain(relMatch[2]) || relMatch[2];
    return subj
      ? pdxZ(`${subj}与${obj}的关系`, `${subj} relations with ${obj}`)
      : pdxZ(`与${obj}的关系`, `relations with ${obj}`);
  }
  // `[<scope>.](global_var|var):<varName>`
  const varMatch = s.match(/^(?:([A-Za-z0-9_:.]+)\.)?(global_var|var):([A-Za-z0-9_]+)$/i);
  if (varMatch) {
    const subj = pdxFormatScopePrefixPlain(varMatch[1]);
    const isGlobal = varMatch[2].toLowerCase() === "global_var";
    const leadZh = subj && !/^本国$/.test(subj) ? `${subj}的` : "";
    const leadEn = subj && subj !== "this country" ? `${subj} ` : "";
    const kindEn = leadEn
      ? (isGlobal ? "global variable" : "variable")
      : (isGlobal ? "Global variable" : "Variable");
    return pdxZ(
      `${leadZh}${isGlobal ? "全局变量" : "变量"} ${varMatch[3]}`,
      `${leadEn}${kindEn} ${varMatch[3]}`,
    );
  }
  // `<scope>.<metric>` (e.g. `scope:target.level`, `this.turmoil`, `c:CHI.naval_power_projection`)
  const dotIdx = s.lastIndexOf(".");
  if (dotIdx > 0) {
    const left = s.slice(0, dotIdx);
    const right = s.slice(dotIdx + 1);
    const rightSym = PDX_FORMULA_SYMBOL_LABELS[right];
    if (rightSym) {
      const subj = pdxFormatScopePrefixPlain(left);
      return subj
        ? pdxZ(`${subj}的${rightSym.zh}`, `${subj}'s ${rightSym.en}`)
        : pdxZ(rightSym.zh, rightSym.en);
    }
  }
  if (s.startsWith("scope:")) return s;
  return pdxLoc(s) || s;
}

function pdxSignedValue(kind, rawValue) {
  const opKind = kind === "factor" ? "multiply" : kind;
  const num = Number(rawValue);
  const isNumeric = String(rawValue ?? "").trim() !== "" && Number.isFinite(num);
  const text = isNumeric ? pdxNumberText(num) : pdxFormatFormulaOperand(rawValue);
  switch (opKind) {
    case "multiply":
      return `×${text}`;
    case "divide":
      return `÷${text}`;
    case "subtract":
      if (isNumeric) return num >= 0 ? `-${text}` : `+${pdxNumberText(Math.abs(num))}`;
      return `-${text}`;
    case "min":
      return `≥${text}`;
    case "max":
      return `≤${text}`;
    case "floor":
      return String(rawValue).toLowerCase() === "yes" ? "⌊x⌋" : `⌊${text}⌋`;
    case "ceiling":
      return String(rawValue).toLowerCase() === "yes" ? "⌈x⌉" : `⌈${text}⌉`;
    case "round":
      return "≈";
    case "round_to":
      return `≈${text}`;
    default:
      if (isNumeric) return num > 0 ? `+${text}` : text;
      return `+ ${text}`;
  }
}

function pdxValueTone(kind, rawValue, isBase) {
  if (isBase) return "neutral";
  const opKind = kind === "factor" ? "multiply" : kind;
  const n = Number(rawValue);
  if (!Number.isFinite(n)) return "neutral";
  if (opKind === "multiply") return n < 1 ? "neg" : "neutral";
  if (opKind === "divide") return n > 1 ? "neg" : (n > 0 && n < 1 ? "pos" : "neutral");
  if (opKind === "subtract") return n > 0 ? "neg" : (n < 0 ? "pos" : "neutral");
  if (opKind === "min" || opKind === "max" || opKind === "floor" || opKind === "ceiling" || opKind === "round" || opKind === "round_to") {
    return "neutral";
  }
  if (n > 0) return "pos";
  if (n < 0) return "neg";
  return "neutral";
}

function pdxDefaultWeightOpLabel(kind, rawValue) {
  const opKind = kind === "factor" ? "multiply" : kind;
  switch (opKind) {
    case "min":
      return pdxZ("下限（最低值）", "Minimum bound");
    case "max":
      return pdxZ("上限（最高值）", "Maximum bound");
    case "floor":
      return String(rawValue).toLowerCase() === "yes"
        ? pdxZ("向下取整", "Floor to integer")
        : pdxZ(`向下取整（floor = ${pdxNumberText(rawValue)}）`, `Floor (${pdxNumberText(rawValue)})`);
    case "ceiling":
      return pdxZ("向上取整", "Ceiling to integer");
    case "round":
      return pdxZ("四舍五入取整", "Round to integer");
    case "round_to":
      return pdxZ(`取整至 ${pdxNumberText(rawValue)} 的倍数`, `Round to multiple of ${pdxNumberText(rawValue)}`);
    default:
      return "";
  }
}

function pdxDescName(descValue) {
  const key = String(descValue || "").replace(/^"|"$/g, "");
  if (!key) return "";
  const text = pdxLoc(key);
  return text ? pdxEsc(text) : pdxCode(key);
}

/** Read an arithmetic/formula node into { kind, value, desc, subs, node }. */
function pdxReadEffect(node, kind) {
  node.used = true;
  if (node.kind === "pair") return { kind, value: node.value, desc: "", subs: [], node };
  const valuePair = pdxFindChildPair(node.children, "value");
  const descPair = pdxFindChildPair(node.children, "desc");
  const subs = node.children.filter((c) => !c.used);
  return { kind, value: valuePair ? valuePair.value : "", desc: descPair ? descPair.value : "", subs, node };
}

function pdxBlockContainsWeightOps(blockNode) {
  for (const ch of blockNode?.children || []) {
    if (PDX_WEIGHT_OP_KEYS.has(ch.key) || ch.key === "value" || ch.key === "base" || ch.key === "progress_condition" || ch.key === "modifier" || ch.key === "compare_modifier") {
      return true;
    }
    if (ch.kind === "block" && pdxBlockContainsWeightOps(ch)) return true;
  }
  return false;
}

function pdxWeightCards(nodes, chain, ctx, out) {
  for (const node of nodes) {
    if (node.used) continue;
    if (node.kind === "block" && (node.key === "if" || node.key === "else_if" || node.key === "else" || node.key === "progress_condition")) {
      node.used = true;
      const limit = pdxFindChildBlock(node.children, "limit")
        || pdxFindChildBlock(node.children, "trigger")
        || pdxFindChildBlock(node.children, "is_switched_on");
      const condItems = limit ? pdxRunStatements(limit.children, { ...ctx, mode: "trigger" }, "and") : [];
      const descPair = pdxFindChildPair(node.children, "desc");
      const branchLabel = (node.key === "if" || node.key === "progress_condition")
        ? ""
        : node.key === "else_if"
          ? pdxZ("上一分支不成立，且：", "Previous branch failed, and:")
          : pdxZ("以上分支均不成立", "None of the previous branches");
      const next = (condItems.length || branchLabel) ? [...chain, { items: condItems, branchLabel, line: node.line }] : chain;
      const before = out.length;
      pdxWeightCards(node.children.filter((c) => !c.used), next, ctx, out);
      if (descPair) {
        for (let i = before; i < out.length; i += 1) if (!out[i].desc) out[i].desc = descPair.value;
      }
      continue;
    }
    // Clausewitz `ai_chance` / `ai_weight` `modifier = { trigger = { ... } add = 10 / factor = 2 }` (or inline triggers without `trigger` wrapper)
    if (node.kind === "block" && (node.key === "modifier" || node.key === "compare_modifier")) {
      node.used = true;
      const trigBlock = pdxFindChildBlock(node.children, "trigger") || pdxFindChildBlock(node.children, "limit");
      const descPair = pdxFindChildPair(node.children, "desc");
      const opNodes = [];
      const inlineTrigNodes = [];
      for (const ch of node.children) {
        if (ch.used) continue;
        if (PDX_WEIGHT_OP_KEYS.has(ch.key) || (ch.kind === "block" && (ch.key === "if" || ch.key === "else_if" || ch.key === "else" || ch.key === "progress_condition"))) {
          opNodes.push(ch);
        } else {
          inlineTrigNodes.push(ch);
        }
      }
      const condItems = [
        ...(trigBlock ? pdxRunStatements(trigBlock.children, { ...ctx, mode: "trigger" }, "and") : []),
        ...(inlineTrigNodes.length ? pdxRunStatements(inlineTrigNodes, { ...ctx, mode: "trigger" }, "and") : []),
      ];
      const next = condItems.length ? [...chain, { items: condItems, branchLabel: "", line: node.line }] : chain;
      const before = out.length;
      pdxWeightCards(opNodes, next, ctx, out);
      if (descPair) {
        for (let i = before; i < out.length; i += 1) if (!out[i].desc) out[i].desc = descPair.value;
      }
      continue;
    }
    // Iterative accumulator inside `script_value` / `monthly_progress` (`every_scope_state = { limit = { ... } add = this.turmoil }`)
    const iterMatch = node.kind === "block" ? node.key.match(/^(every|ordered)_([a-z0-9_]+)$/) : null;
    if (iterMatch && pdxBlockContainsWeightOps(node)) {
      node.used = true;
      const [, iterKind, targetKey] = iterMatch;
      const spec = PDX_FORMULA_ITERATOR_LABELS[targetKey] || { scope: ctx.scope, zh: `每个 ${targetKey}`, en: `each ${targetKey}` };
      const iterCtx = { ...ctx, scope: spec.scope };
      const limitBlock = pdxFindChildBlock(node.children, "limit");
      if (iterKind === "ordered") {
        pdxFindChildPair(node.children, "order_by") || pdxFindChildBlock(node.children, "order_by");
        pdxFindChildPair(node.children, "position");
        pdxFindChildPair(node.children, "max");
        pdxFindChildPair(node.children, "min");
        pdxFindChildPair(node.children, "check_range_bounds");
      }
      const limItems = limitBlock ? pdxRunStatements(limitBlock.children, { ...iterCtx, mode: "trigger" }, "and") : [];
      const iterLabel = limItems.length
        ? pdxZ(`对满足以下条件的${spec.zh}逐个累计：`, `Accumulated over ${spec.en} matching:`)
        : pdxZ(`对${spec.zh}逐个累计`, `Accumulated over ${spec.en}`);
      const next = [...chain, { items: limItems, branchLabel: iterLabel, line: node.line }];
      pdxWeightCards(node.children.filter((c) => !c.used), next, iterCtx, out);
      continue;
    }
    // Scope-switching block wrapping arithmetic operators (`scope:target = { if = ... subtract = ... }`, `c:CHI ?= { ... }`)
    if (node.kind === "block" && node.key && !PDX_WEIGHT_OP_KEYS.has(node.key) && node.key !== "value" && node.key !== "limit" && node.key !== "trigger" && pdxBlockContainsWeightOps(node)) {
      const chainInfo = pdxResolveScopeChainSegments(node.key, ctx);
      if (chainInfo) {
        node.used = true;
        const scopeLead = node.op === "?="
          ? pdxZ(`若存在 ${chainInfo.chainHtml}（在该作用域下）：`, `If ${chainInfo.chainHtml} exists (in scope):`)
          : pdxZ(`在 ${chainInfo.chainHtml} 作用域下：`, `In ${chainInfo.chainHtml}:`);
        const next = [...chain, { items: [], branchLabel: scopeLead, line: node.line }];
        pdxWeightCards(node.children.filter((c) => !c.used), next, { ...chainInfo.nextCtx, mode: ctx.mode }, out);
        continue;
      }
    }
    if (node.kind === "block" && (node.key === "limit" || node.key === "trigger")) continue;
    if (PDX_WEIGHT_OP_KEYS.has(node.key)) {
      const effect = pdxReadEffect(node, node.key);
      // Wrapper operator block without scalar value (e.g. `add = { desc = "..." every_scope_state = { ... } }`): unwrap into main card list and inherit `desc`
      if (!effect.value && effect.subs.length) {
        const before = out.length;
        pdxWeightCards(effect.subs, chain, ctx, out);
        if (effect.desc) {
          for (let i = before; i < out.length; i += 1) if (!out[i].desc) out[i].desc = effect.desc;
        }
        continue;
      }
      const subCards = [];
      if (effect.subs.length) pdxWeightCards(effect.subs, [], ctx, subCards);
      out.push({ kind: effect.kind, value: effect.value, desc: effect.desc, chain, subCards, node, line: node.line });
      continue;
    }
    // Secondary `value = X` re-assignment inside conditional branch
    if (node.key === "value") {
      const effect = pdxReadEffect(node, "value");
      const subCards = [];
      if (effect.subs.length) pdxWeightCards(effect.subs, [], ctx, subCards);
      out.push({ kind: "set_value", value: effect.value, desc: effect.desc, chain, subCards, node, line: node.line });
      continue;
    }
    // unrecognised statement inside a weight block: keep it visible
    const items = pdxRunStatements([node], ctx, "and");
    out.push({ kind: "raw", chain, items, node, line: node.line });
  }
}

function pdxWeightCondItems(chain) {
  const items = [];
  chain.forEach((link) => {
    if (link.branchLabel) items.push({ kind: "leaf", html: link.branchLabel, tone: "muted" });
    items.push(...link.items);
  });
  return items;
}

function pdxFlattenItemsInlineHtml(items) {
  return (items || [])
    .map((it) => {
      if (!it) return "";
      if (it.kind === "leaf") return it.html;
      const sub = pdxFlattenItemsInlineHtml(it.children);
      return sub ? `${it.html} ${sub}` : it.html;
    })
    .filter(Boolean)
    .join(pdxZ(" 且 ", " & "));
}

/**
 * Compact inline HTML summary for dynamic `value = { ... }` / `multiplier = { ... }` script_value blocks inside Effects.
 * Contract: ALWAYS returns an already HTML-escaped / HTML-safe fragment (never double-escape at call sites).
 * Percentage conversion is restricted to `{ radicalPercent: true }` (radicals/loyalists) or named `PDX_RADICALS_SCRIPT_VALUES`.
 */
function pdxSummarizeInlineValueBlock(blockNode, ctx, options = {}) {
  if (!blockNode || blockNode.kind !== "block") return "";
  blockNode.used = true;
  const radicalPercent = Boolean(options.radicalPercent);
  const parts = [];
  for (const ch of blockNode.children || []) {
    if (ch.used) continue;
    if (ch.kind === "pair" && (ch.key === "value" || ch.key === "base")) {
      ch.used = true;
      const rawKey = String(ch.value ?? "").trim();
      const useRad = radicalPercent || Object.hasOwn(PDX_RADICALS_SCRIPT_VALUES, rawKey);
      if (useRad) {
        const rad = pdxFormatRadicalsValue(rawKey);
        parts.push(rad !== pdxEsc(rawKey) ? rad : pdxEsc(pdxFormatFormulaOperand(rawKey)));
      } else {
        parts.push(pdxEsc(pdxFormatFormulaOperand(rawKey)));
      }
    } else if (ch.kind === "pair" && PDX_WEIGHT_OP_KEYS.has(ch.key)) {
      ch.used = true;
      const rawKey = String(ch.value ?? "").trim();
      const useRad = ch.key === "add" && (radicalPercent || Object.hasOwn(PDX_RADICALS_SCRIPT_VALUES, rawKey));
      const rad = useRad ? pdxFormatRadicalsValue(rawKey) : "";
      if (useRad && rad && rad.endsWith("%")) parts.push(`+${rad}`);
      else parts.push(pdxEsc(pdxSignedValue(ch.key, rawKey)));
    } else if (ch.kind === "pair" && ch.key === "desc") {
      ch.used = true;
    } else if (ch.kind === "block" && (ch.key === "if" || ch.key === "else_if" || ch.key === "else")) {
      ch.used = true;
      const lim = pdxFindChildBlock(ch.children, "limit");
      const condItems = lim ? pdxRunStatements(lim.children, { ...ctx, mode: "trigger" }, "and") : [];
      const condHtml = pdxFlattenItemsInlineHtml(condItems);
      const branchSummary = pdxSummarizeInlineValueBlock(ch, ctx, options);
      if (branchSummary) {
        if (ch.key === "else") {
          parts.push(pdxZ(`[否则：${branchSummary}]`, `[else: ${branchSummary}]`));
        } else if (condHtml) {
          parts.push(pdxZ(`[若 ${condHtml}：${branchSummary}]`, `[if ${condHtml}: ${branchSummary}]`));
        } else {
          parts.push(pdxZ(`[条件时：${branchSummary}]`, `[if: ${branchSummary}]`));
        }
      } else if (condHtml) {
        parts.push(pdxZ(`[若 ${condHtml}]`, `[if ${condHtml}]`));
      }
    } else if (ch.kind === "block" && PDX_WEIGHT_OP_KEYS.has(ch.key)) {
      const descPair = pdxFindChildPair(ch.children, "desc");
      const inner = pdxSummarizeInlineValueBlock(ch, ctx, options);
      const fallbackDesc = !inner && descPair ? pdxDescName(descPair.value) : "";
      parts.push(`${pdxEsc(ch.key)}(${inner || fallbackDesc})`);
    } else if (ch.kind === "block") {
      const sub = pdxSummarizeInlineValueBlock(ch, ctx, options);
      parts.push(`${pdxCode(ch.key || "{}")}${sub ? `(${sub})` : ""}`);
    } else if (ch.kind === "pair") {
      ch.used = true;
      parts.push(`${pdxCode(ch.key)} ${pdxEsc(pdxOpSymbol(ch.op))} ${pdxEsc(ch.value)}`);
    } else if (ch.kind === "value") {
      ch.used = true;
      parts.push(pdxEsc(ch.value));
    }
  }
  return parts.join(" ");
}

pdxBindValueBlockSummarizer(pdxSummarizeInlineValueBlock);

export {
  PDX_WEIGHT_OP_KEYS,
  pdxFormatFormulaOperand,
  pdxSignedValue,
  pdxValueTone,
  pdxDefaultWeightOpLabel,
  pdxDescName,
  pdxReadEffect,
  pdxWeightCards,
  pdxWeightCondItems,
  pdxSummarizeInlineValueBlock,
};
