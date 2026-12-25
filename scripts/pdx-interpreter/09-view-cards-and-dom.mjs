/*
 * Pdx Interpreter v3 — Module 09: Skeleton-C / W2 Card Renderers, Board Entry Points & DOM Events
 *
 * Exposes all public HTML renderers consumed by site boards and build/test sandboxes:
 *  - renderPdxConditionNodesHtml
 *  - interpretParadoxScriptHtml
 *  - renderParadoxConditionCardHtml
 *  - renderCompanyConditionInterpreterHtml
 *  - renderLawAmendmentConditionInterpreterHtml
 *  - renderLawAmendmentEffectsInterpreterHtml
 *  - renderParadoxWeightPlainHtml
 *  - renderParadoxWeightBlockHtml
 *  - renderParadoxNameVariantsHtml
 */
import {
  parseParadoxScript,
  pdxFindChildBlock,
  pdxFindChildPair,
  pdxUnwrapSection,
} from "./01-parser.mjs";
import {
  PDX_DLC_FEATURE_KEYS,
  pdxAllTrivial,
  pdxCode,
  pdxEsc,
  pdxFormatDays,
  pdxFormatDurationUnit,
  pdxIsZh,
  pdxLoc,
  pdxNumberText,
  pdxZ,
} from "./02-tables-and-i18n.mjs";
import {
  PDX_MODES,
  pdxCreateContext,
  pdxExtractAstEntityPairs,
  pdxLinkifyTextWithEntitiesHtml,
  pdxLookupLocEntities,
  pdxPill,
  pdxResolveEntity,
} from "./03-context-and-pills.mjs";
import {
  pdxDefaultWeightOpLabel,
  pdxDescName,
  pdxFormatFormulaOperand,
  pdxSignedValue,
  pdxValueTone,
  pdxWeightCards,
  pdxWeightCondItems,
} from "./07-effect-and-weight.mjs";
import {
  pdxAnalyzeScript,
  pdxTranslateStatements,
} from "./08-statement-dispatcher.mjs";

function renderPdxConditionNodesHtml(nodes) {
  if (!nodes || !nodes.length) return "";
  return `<ul class="pdx-condition-list">${nodes.map((item) => {
    if (!item) return "";
    const toneClass = item.tone ? ` is-${item.tone}` : "";
    if (item.kind === "group") {
      return `<li class="pdx-condition-item is-group${toneClass}"><div class="pdx-condition-line">${item.badge ? `<span class="pdx-badge${toneClass}">${pdxEsc(item.badge)}</span>` : ""}<span class="pdx-condition-text">${item.html}</span></div>${renderPdxConditionNodesHtml(item.children)}</li>`;
    }
    return `<li class="pdx-condition-item is-leaf${toneClass}"><div class="pdx-condition-line"><span class="pdx-bullet" aria-hidden="true"></span><span class="pdx-condition-text">${item.html}</span></div></li>`;
  }).join("")}</ul>`;
}

function interpretParadoxScriptHtml(raw, company, scope = "country", mode = PDX_MODES.TRIGGER) {
  const source = String(raw || "").trim();
  if (!source) return "";
  const { items } = pdxAnalyzeScript(source, { company, scope, mode, richTooltipLinks: true });
  if (!items.length || pdxAllTrivial(items)) return "";
  return renderPdxConditionNodesHtml(items);
}

/* ───────────────────────── Rendering: condition card (skeleton C) ───────────────────────── */

const PDX_TOOLBAR_SVGS = {
  "book-open-check": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21V7"/><path d="m16 12 2 2 4-4"/><path d="M22 6V4a1 1 0 0 0-1-1h-5a4 4 0 0 0-4 4 4 4 0 0 0-4-4H3a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h6a3 3 0 0 1 3 3 3 3 0 0 1 3-3h6a1 1 0 0 0 1-1v-1.3"/></svg>`,
  "columns-2": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M12 3v18"/></svg>`,
  "code-xml": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/></svg>`,
  "copy": `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`,
};

const PDX_VIEWS = [
  { id: "plain", icon: "book-open-check", zh: "纯中文解读", en: "Plain-language explanation" },
  { id: "annotated", icon: "columns-2", zh: "注释交错", en: "Interleaved annotations" },
  { id: "raw", icon: "code-xml", zh: "纯原始脚本", en: "Raw script" },
];
let pdxCurrentView = "plain";

function pdxFormattedSource(raw) {
  const trimmed = String(raw || "").trim();
  return typeof formatContentScript === "function" ? formatContentScript(trimmed) : trimmed;
}

function pdxToolbarHtml(title = "") {
  const buttons = PDX_VIEWS.map((view) => {
    const label = pdxZ(view.zh, view.en);
    return `<button type="button" class="pdx-tool pdx-view-btn${view.id === pdxCurrentView ? " is-active" : ""}" data-pdx-view="${view.id}" title="${pdxEsc(label)}" aria-label="${pdxEsc(label)}" aria-pressed="${view.id === pdxCurrentView}"><span class="pdx-ico pdx-ico-${view.icon}" aria-hidden="true">${PDX_TOOLBAR_SVGS[view.icon] || ""}</span></button>`;
  }).join("");
  const copyLabel = pdxZ("复制当前视图", "Copy current view");
  const titleHtml = title ? `<span class="pdx-toolbar-title">${pdxEsc(title)}</span>` : "";
  return `<div class="pdx-toolbar" role="group" aria-label="${pdxEsc(pdxZ("解读视图", "Interpreter view"))}">${titleHtml}${buttons}<span class="pdx-tool-sep" aria-hidden="true"></span><button type="button" class="pdx-tool pdx-copy-btn" title="${pdxEsc(copyLabel)}" aria-label="${pdxEsc(copyLabel)}"><span class="pdx-ico pdx-ico-copy" aria-hidden="true">${PDX_TOOLBAR_SVGS.copy}</span></button></div>`;
}

function pdxAnnotatedHtml(raw, ctxOptions, wholeBodyHtml = "") {
  const formatted = pdxFormattedSource(raw);
  const lines = formatted.split(/\r?\n/);
  if (wholeBodyHtml) {
    // weight / name-variant sections are structured data, not a flat condition list: pair the whole source with the rendered cards
    const src = lines.map((line, i) => `<span class="pdx-src-line"><i>${i + 1}</i><span>${pdxEsc(line)}</span></span>`).join("");
    return `<div class="pdx-annot"><div class="pdx-annot-row"><pre class="pdx-annot-src">${src}</pre><div class="pdx-annot-note">${wholeBodyHtml}</div></div></div>`;
  }
  const { statements } = pdxAnalyzeScript(formatted, ctxOptions);
  const rows = statements.map(({ node, items }) => {
    const start = Math.max(1, Math.min(lines.length, node.line || 1));
    const end = Math.max(start, Math.min(lines.length, node.endLine || start));
    const src = [];
    for (let n = start; n <= end; n += 1) src.push(`<span class="pdx-src-line"><i>${n}</i><span>${pdxEsc(lines[n - 1] ?? "")}</span></span>`);
    const body = items.length ? renderPdxConditionNodesHtml(items) : `<span class="pdx-muted">${pdxEsc(pdxZ("（仅用于脚本结构，无独立条件）", "(structure only, no standalone condition)"))}</span>`;
    return `<div class="pdx-annot-row"><pre class="pdx-annot-src">${src.join("")}</pre><div class="pdx-annot-note">${body}</div></div>`;
  });
  return `<div class="pdx-annot">${rows.join("")}</div>`;
}

function pdxRawHtml(raw) {
  const lines = pdxFormattedSource(raw).split(/\r?\n/);
  return `<pre class="pdx-raw">${lines.map((line, i) => `<span class="pdx-src-line"><i>${i + 1}</i><span>${pdxEsc(line)}</span></span>`).join("")}</pre>`;
}

const PDX_EFFECT_SECTION_KEYS = new Set([
  "on_created",
  "on_activate",
  "on_deactivate",
  "on_complete",
  "on_fail",
  "on_timeout",
  "on_pulse",
  "immediate",
  "after",
  "effect",
]);

/**
 * Shared card: left column = section name, right column = three switchable views.
 * sections: [{ key, title, raw, scope?, unwrap?, mode?, bodyHtml? }]  (bodyHtml overrides the plain view, e.g. weight cards)
 */
function renderParadoxConditionCardHtml({
  sections,
  company = null,
  scope = "country",
  unwrap = "",
  mode = "",
  extraClass = "",
  toolbarTitle = "",
  richTooltipLinks = true,
  expandLogicTooltips = false,
  selfEntityKey = "",
}) {
  const rows = (sections || []).map((sec) => {
    const raw = String(sec.raw || "").trim();
    if (!raw) return "";
    const resolvedMode = sec.mode || mode || (PDX_EFFECT_SECTION_KEYS.has(sec.key) ? PDX_MODES.EFFECT : PDX_MODES.TRIGGER);
    const options = {
      company,
      scope: sec.scope || scope,
      unwrap: sec.unwrap || unwrap,
      mode: resolvedMode,
      richTooltipLinks,
      expandLogicTooltips,
      selfEntityKey,
    };
    let plain = sec.bodyHtml;
    if (plain == null) {
      const { items } = pdxAnalyzeScript(raw, options);
      if (!items.length || pdxAllTrivial(items)) return "";
      plain = renderPdxConditionNodesHtml(items);
    }
    return `
      <div class="pdx-row" data-pdx-section="${pdxEsc(sec.key)}">
        <div class="pdx-row-label">${pdxEsc(sec.title)}</div>
        <div class="pdx-row-body">
          <div class="pdx-view pdx-view-plain">${plain}</div>
          <div class="pdx-view pdx-view-annotated">${pdxAnnotatedHtml(raw, options, sec.bodyHtml || "")}</div>
          <div class="pdx-view pdx-view-raw">${pdxRawHtml(raw)}</div>
        </div>
      </div>`;
  }).filter(Boolean);
  if (!rows.length) return "";
  return `<div class="pdx-card${extraClass ? ` ${extraClass}` : ""}" data-pdx-view="${pdxCurrentView}">${pdxToolbarHtml(toolbarTitle)}<div class="pdx-rows">${rows.join("")}</div></div>`;
}

function renderCompanyConditionInterpreterHtml(company) {
  if (!company) return "";
  const zh = pdxIsZh();
  const sections = [
    { key: "potential", title: t("board.company.potentialCondition", zh ? "潜在条件" : "Potential condition"), raw: company.potential_raw },
    { key: "attainable", title: t("board.company.attainableCondition", zh ? "可获得条件" : "Attainable condition"), raw: company.attainable_raw },
    { key: "possible", title: t("board.company.possibleCondition", zh ? "成立条件" : "Formation condition"), raw: company.possible_raw },
    // prestige_goods_trigger_raw is intentionally not shown: it only repeats "completed the prestige-good journal"
    // (152 companies) or is an empty block (13), and the kind is shown as a tag beside the prestige good instead.
  ];
  const html = renderParadoxConditionCardHtml({ sections, company, scope: "country" });
  if (!html) return `<p class="empty">${pdxEsc(zh ? "该公司无特殊条件脚本限制。" : "No special trigger script conditions.")}</p>`;
  return html;
}

function pdxAmendmentSingleAlways(raw) {
  let nodes = parseParadoxScript(raw);
  while (nodes.length === 1 && nodes[0].kind === "block" && nodes[0].key === "") {
    nodes = nodes[0].children || [];
  }
  if (nodes.length === 1 && nodes[0].kind === "pair" && nodes[0].key === "always" && nodes[0].op === "=") {
    return nodes[0].value;
  }
  return "";
}

function pdxAmendmentAlwaysBodyHtml(mode, alwaysValue) {
  const zh = pdxIsZh();
  const texts = {
    possible: {
      yes: [zh ? "无额外条件限制" : "No additional conditions", "muted"],
      no: [zh ? "不可通过常规法案谈判添加" : "Cannot be added through normal law enactment", "neg"],
    },
    would_sponsor: {
      yes: [zh ? "符合条件的利益集团均可主动发起" : "Any eligible interest group may sponsor", "pos"],
      no: [zh ? "利益集团不会主动发起（仅限历史开局或事件/日志添加）" : "Interest groups will not sponsor (historical start or event/journal only)", "muted"],
    },
    can_repeal: {
      yes: [zh ? "满足通用废除条件即可废除" : "Can be repealed normally", "muted"],
      no: [zh ? "不可通过常规方式废除" : "Cannot be repealed normally", "neg"],
    },
    ai_will_revoke: {
      yes: [zh ? "AI 在满足废除条件时会尝试废除" : "AI will try to revoke when able", "muted"],
      no: [zh ? "AI 不会主动废除" : "AI will not proactively revoke", "muted"],
    },
  };
  const entry = texts[mode]?.[alwaysValue];
  if (!entry) return "";
  return renderPdxConditionNodesHtml([{ kind: "leaf", html: pdxEsc(entry[0]), tone: entry[1] }]);
}

function renderLawAmendmentConditionInterpreterHtml(amendment) {
  if (!amendment) return "";
  const zh = pdxIsZh();
  const buildSection = (key, title, raw, scope, alwaysMode) => {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return null;
    const alwaysVal = pdxAmendmentSingleAlways(trimmed);
    const bodyHtml = alwaysVal ? pdxAmendmentAlwaysBodyHtml(alwaysMode, alwaysVal) : null;
    return { key, title, raw: trimmed, scope, mode: PDX_MODES.TRIGGER, ...(bodyHtml ? { bodyHtml } : {}) };
  };
  const sections = [
    buildSection("possible", t("board.law.amendments.condition.possible", zh ? "可用条件" : "Possible conditions"), amendment.possible?.raw, "country", "possible"),
    buildSection("would_sponsor", t("board.law.amendments.condition.wouldSponsor", zh ? "利益集团发起条件" : "Sponsor conditions"), amendment.would_sponsor?.raw, "ig", "would_sponsor"),
    buildSection("can_repeal", t("board.law.amendments.condition.canRepeal", zh ? "废除条件" : "Repeal conditions"), amendment.can_repeal?.raw, "country", "can_repeal"),
    buildSection("ai_will_revoke", t("board.law.amendments.condition.aiWillRevoke", zh ? "AI 废除意愿" : "AI revoke conditions"), amendment.ai_will_revoke?.raw, "country", "ai_will_revoke"),
  ].filter(Boolean);
  const weightRaw = String(amendment.ai_revoke_weight_modifier_raw || "").trim();
  if (weightRaw) {
    sections.push({
      key: "ai_revoke_weight_modifier",
      title: t("board.law.amendments.condition.aiRevokeWeight", zh ? "AI 废除权重修正" : "AI revoke weight"),
      raw: weightRaw,
      scope: "country",
      mode: PDX_MODES.WEIGHT,
      unwrap: "ai_revoke_weight_modifier",
      bodyHtml: renderParadoxWeightPlainHtml(weightRaw, { scope: "country", unwrap: "ai_revoke_weight_modifier" }),
    });
  }
  return renderParadoxConditionCardHtml({ sections, scope: "country", extraClass: "pdx-card-wide-label" });
}

function renderLawAmendmentEffectsInterpreterHtml(amendment) {
  if (!amendment) return "";
  const zh = pdxIsZh();
  const sections = [];
  if (String(amendment.on_activate_raw || "").trim()) {
    sections.push({
      key: "on_activate",
      title: t("board.law.amendments.onActivate", zh ? "生效时效果" : "On activate"),
      raw: amendment.on_activate_raw,
      scope: "country",
      mode: PDX_MODES.EFFECT,
    });
  }
  if (String(amendment.on_deactivate_raw || "").trim()) {
    sections.push({
      key: "on_deactivate",
      title: t("board.law.amendments.onDeactivate", zh ? "失效时效果" : "On deactivate"),
      raw: amendment.on_deactivate_raw,
      scope: "country",
      mode: PDX_MODES.EFFECT,
    });
  }
  if (!sections.length) return "";
  return renderParadoxConditionCardHtml({ sections, scope: "country", mode: PDX_MODES.EFFECT, extraClass: "pdx-card-wide-label" });
}

/* ───────────────────────── Rendering: weight cards (W2) ───────────────────────── */

function pdxRenderWeightCard(card) {
  const condItems = pdxWeightCondItems(card.chain);
  const condHtml = condItems.length ? renderPdxConditionNodesHtml(condItems) : "";
  if (card.kind === "raw") {
    const rawItemsHtml = card.items?.length ? renderPdxConditionNodesHtml(card.items) : "";
    return `<article class="pdx-weight-card">${condHtml}${rawItemsHtml}</article>`;
  }
  const isSetVal = card.kind === "set_value";
  const hasValue = card.value !== "" && card.value != null;
  const tone = hasValue ? pdxValueTone(card.kind, card.value, isSetVal) : "neutral";
  const defaultLabel = pdxDefaultWeightOpLabel(card.kind, card.value);
  const name = pdxDescName(card.desc) || (defaultLabel ? pdxEsc(defaultLabel) : (isSetVal ? pdxEsc(pdxZ("设为", "Set to")) : ""));
  const valueDisplay = isSetVal ? `=${pdxFormatFormulaOperand(card.value)}` : pdxSignedValue(card.kind, card.value);
  const valueHtml = hasValue ? `<b class="pdx-weight-value is-${tone}">${pdxEsc(valueDisplay)}</b>` : "";
  let sub = "";
  if (card.subCards.length) {
    sub = `<ul class="pdx-weight-subs">${card.subCards.map((s) => {
      const subTone = pdxValueTone(s.kind, s.value, s.kind === "set_value");
      const subConds = renderPdxConditionNodesHtml(pdxWeightCondItems(s.chain));
      const subVal = s.kind === "set_value" ? `=${pdxFormatFormulaOperand(s.value)}` : pdxSignedValue(s.kind, s.value);
      return `<li><b class="pdx-weight-value is-${subTone}">${pdxEsc(subVal)}</b>${subConds}</li>`;
    }).join("")}</ul>`;
  }
  return `<article class="pdx-weight-card"><div class="pdx-weight-head">${valueHtml}<span class="pdx-weight-name">${name || (hasValue ? "" : pdxEsc(pdxZ("修正项", "Modifier")))}</span></div>${condHtml}${sub}</article>`;
}

const PDX_WEIGHT_WRAPPER_KEYS = new Set(["join_weight", "ai_chance", "ai_weight", "weight", "current_value", "goal_add_value", "monthly_progress", "qualifications"]);

/** W2 weight block: base row + one card per modifier. Returns the plain-view HTML. */
function renderParadoxWeightPlainHtml(raw, options = {}) {
  const ctx = pdxCreateContext({
    company: options.company || null,
    scope: options.scope || "ig",
    mode: options.mode || PDX_MODES.WEIGHT,
    richTooltipLinks: options.richTooltipLinks !== false,
    expandLogicTooltips: Boolean(options.expandLogicTooltips),
    selfEntityKey: options.selfEntityKey || "",
  });
  let ast = parseParadoxScript(raw);
  if (options.unwrap) {
    ast = pdxUnwrapSection(ast, options.unwrap);
  } else if (ast.length === 1 && ast[0].kind === "block" && PDX_WEIGHT_WRAPPER_KEYS.has(ast[0].key)) {
    ast = ast[0].children || [];
  } else {
    ast = pdxUnwrapSection(ast, "join_weight");
  }
  let baseHtml = "";
  const rest = [];
  for (const node of ast) {
    if (!baseHtml && (node.key === "value" || node.key === "base")) {
      node.used = true;
      if (node.kind === "pair") {
        baseHtml = `<div class="pdx-weight-base"><b class="pdx-weight-value is-neutral">${pdxEsc(pdxFormatFormulaOperand(node.value))}</b><span class="pdx-weight-name">${pdxEsc(pdxLoc("base_value") || pdxZ("基础值", "Base value"))}</span></div>`;
      } else {
        const valuePair = pdxFindChildPair(node.children, "value") || pdxFindChildPair(node.children, "base");
        const descPair = pdxFindChildPair(node.children, "desc");
        const left = node.children.filter((c) => !c.used);
        baseHtml = `<div class="pdx-weight-base"><b class="pdx-weight-value is-neutral">${pdxEsc(pdxFormatFormulaOperand(valuePair?.value ?? ""))}</b><span class="pdx-weight-name">${descPair ? pdxDescName(descPair.value) : pdxEsc(pdxLoc("base_value") || pdxZ("基础值", "Base value"))}</span></div>`;
        if (left.length) rest.push(...left);
      }
    } else rest.push(node);
  }
  const cards = [];
  pdxWeightCards(rest, [], ctx, cards);
  if (options.onAst) options.onAst(ast);
  return `<div class="pdx-weight">${baseHtml}${cards.map(pdxRenderWeightCard).join("")}</div>`;
}

function renderParadoxWeightBlockHtml({ title, raw, company = null, scope = "ig", key = "weight", unwrap = "" }) {
  const source = String(raw || "").trim();
  if (!source) return "";
  const bodyHtml = renderParadoxWeightPlainHtml(source, { company, scope, ...(unwrap ? { unwrap } : {}) });
  return renderParadoxConditionCardHtml({
    sections: [{ key, title, raw: source, bodyHtml, scope, mode: PDX_MODES.WEIGHT, unwrap: unwrap || "join_weight" }],
    company,
    scope,
  });
}

function renderPopQualificationsInterpreterHtml(popType) {
  if (!popType?.qualifications_raw) return "";
  return renderParadoxWeightBlockHtml({
    title: pdxZ("资质公式", "Qualifications"),
    raw: popType.qualifications_raw,
    scope: "pop",
    key: "qualifications",
    unwrap: "qualifications",
  });
}

function pdxRenderCompactCardOrInline(raw, { key = "cond", title = "", scope = "country", unwrap = "", extraClass = "pdx-card-compact", inline = false } = {}) {
  const source = String(raw || "").trim();
  if (!source) return "";
  if (inline) {
    const { items } = pdxAnalyzeScript(source, { scope, unwrap, mode: PDX_MODES.TRIGGER, richTooltipLinks: true });
    if (!items.length || pdxAllTrivial(items)) return "";
    return `<div class="pdx-inline-list">${renderPdxConditionNodesHtml(items)}</div>`;
  }
  const secTitle = title || pdxZ("触发条件", "Trigger condition");
  return renderParadoxConditionCardHtml({
    sections: [{ key, title: secTitle, raw: source, scope, unwrap, mode: PDX_MODES.TRIGGER }],
    scope,
    unwrap,
    extraClass,
    toolbarTitle: secTitle,
    richTooltipLinks: true,
  });
}

function renderLawConditionInterpreterHtml(law, group = null) {
  if (!law) return "";
  const zh = pdxIsZh();
  const sections = [];
  const pushCond = (key, locKey, zhTitle, enTitle, condObj) => {
    const raw = String(condObj?.raw || "").trim();
    if (!raw) return;
    sections.push({
      key,
      title: typeof t === "function" ? t(locKey, zh ? zhTitle : enTitle) : (zh ? zhTitle : enTitle),
      raw,
      scope: "country",
      unwrap: key,
      mode: PDX_MODES.TRIGGER,
    });
  };
  pushCond("is_visible", "board.law.visibleCondition", "可见条件", "Visible condition", law.is_visible);
  pushCond("can_enact", "board.law.enactCondition", "颁布条件", "Enact condition", law.can_enact);
  pushCond("enable", "board.law.groupEnableCondition", "法律组启用条件", "Law group enable", group?.enable);
  pushCond("change_allowed_trigger", "board.law.groupChangeCondition", "法律组变更条件", "Law group change", group?.change_allowed_trigger);
  if (!sections.length) return "";
  return renderParadoxConditionCardHtml({
    sections,
    scope: "country",
    extraClass: "pdx-card-wide-label",
    richTooltipLinks: true,
    selfEntityKey: law.key || "",
  });
}

function renderIdeologyRequirementsInterpreterHtml(ideology) {
  if (!ideology) return "";
  const req = ideology.character_requirements || {};
  const zh = pdxIsZh();
  const sections = [];
  const addReq = (key, locKey, zhTitle, enTitle, condObj, scope) => {
    const raw = String(condObj?.raw || "").trim();
    if (!raw) return;
    sections.push({
      key,
      title: typeof t === "function" ? t(locKey, zh ? zhTitle : enTitle) : (zh ? zhTitle : enTitle),
      raw,
      scope,
      mode: PDX_MODES.TRIGGER,
    });
  };
  addReq("country", "board.ideology.countryRequirement", "国家要求", "Country requirement", req.country, "country");
  addReq("leader", "board.ideology.leaderRequirement", "领袖要求", "Leader requirement", req.interest_group_leader, "ig");
  addReq("non_leader", "board.ideology.nonLeaderRequirement", "非领袖要求", "Non-leader requirement", req.non_interest_group_leader, "country");
  if (!sections.length) return "";
  return renderParadoxConditionCardHtml({
    sections,
    scope: "country",
    extraClass: "pdx-card-wide-label",
    richTooltipLinks: true,
    selfEntityKey: ideology.key || "",
  });
}

function renderIdeologyWeightEntryConditionHtml(entry, scope = "country") {
  const raw = String(entry?.condition_raw || "").trim();
  if (!raw) return "";
  return pdxRenderCompactCardOrInline(raw, {
    key: "condition",
    title: typeof t === "function" ? t("board.country.flags.triggerCondition", pdxZ("触发条件", "Trigger condition")) : pdxZ("触发条件", "Trigger condition"),
    scope,
  });
}

function renderInterestGroupRuleConditionHtml(rule) {
  const raw = String(rule?.condition_raw || "").trim();
  if (!raw) return "";
  return pdxRenderCompactCardOrInline(raw, {
    key: "condition",
    title: typeof t === "function" ? t("board.country.flags.triggerCondition", pdxZ("触发条件", "Trigger condition")) : pdxZ("触发条件", "Trigger condition"),
    scope: "country",
  });
}

function renderCountryVariantConditionHtml(raw, options = {}) {
  return pdxRenderCompactCardOrInline(raw, {
    key: options.key || "trigger",
    title: options.title || (typeof t === "function" ? t("board.country.flags.triggerCondition", pdxZ("触发条件", "Trigger condition")) : pdxZ("触发条件", "Trigger condition")),
    scope: "country",
    unwrap: options.unwrap || "",
  });
}

function renderDynamicStateNameConditionHtml(raw, options = {}) {
  return pdxRenderCompactCardOrInline(raw, {
    key: "trigger",
    title: typeof t === "function" ? t("board.country.flags.triggerCondition", pdxZ("触发条件", "Trigger condition")) : pdxZ("触发条件", "Trigger condition"),
    scope: "stateRegion",
    unwrap: options.unwrap || "trigger",
    inline: Boolean(options.inline),
  });
}

/* ───────────────────────── Cross-Board Entry Points: Achievements, Decisions, Journals & Events ───────────────────────── */

function renderAchievementInterpreterHtml(achievement) {
  if (!achievement) return "";
  const zh = pdxIsZh();
  const sections = [];
  const possibleTitle = t("board.achievement.possibleScript", zh ? "前置筛选条件" : "Eligibility conditions");
  const happenedTitle = t("board.achievement.happenedScript", zh ? "达成脚本" : "Completion script");

  if (achievement.script?.possible === null) {
    sections.push({
      key: "possible",
      title: possibleTitle,
      raw: "# (no possible block defined)",
      scope: "country",
      mode: PDX_MODES.TRIGGER,
      bodyHtml: renderPdxConditionNodesHtml([{
        kind: "leaf",
        html: pdxEsc(t("board.achievement.noPossibleScript", zh ? "原版未定义前置筛选条件。" : "The base game does not define an eligibility script.")),
        tone: "muted",
      }]),
    });
  } else {
    const possibleRaw = String(achievement.script?.possible || "").trim();
    if (possibleRaw) {
      const { items } = pdxAnalyzeScript(possibleRaw, {
        scope: "country",
        mode: PDX_MODES.TRIGGER,
        unwrap: "possible",
        richTooltipLinks: true,
        expandLogicTooltips: true,
        selfEntityKey: achievement.key || "",
      });
      if (!items.length || pdxAllTrivial(items)) {
        sections.push({
          key: "possible",
          title: possibleTitle,
          raw: possibleRaw,
          scope: "country",
          mode: PDX_MODES.TRIGGER,
          bodyHtml: renderPdxConditionNodesHtml([{
            kind: "leaf",
            html: pdxEsc(zh ? "无开局国家或前置筛选限制（任意国家均可参与达成）" : "No starting country or eligibility restriction"),
            tone: "muted",
          }]),
        });
      } else {
        sections.push({
          key: "possible",
          title: possibleTitle,
          raw: possibleRaw,
          scope: "country",
          mode: PDX_MODES.TRIGGER,
          unwrap: "possible",
        });
      }
    }
  }

  const happenedRaw = String(achievement.script?.happened || "").trim();
  if (happenedRaw) {
    sections.push({
      key: "happened",
      title: happenedTitle,
      raw: happenedRaw,
      scope: "country",
      mode: PDX_MODES.TRIGGER,
      unwrap: "happened",
    });
  }

  if (!sections.length) return "";
  return renderParadoxConditionCardHtml({
    sections,
    scope: "country",
    extraClass: "pdx-card-wide-label",
    richTooltipLinks: true,
    expandLogicTooltips: true,
    selfEntityKey: achievement.key || "",
  });
}

const pdxAchievementEntitiesCache = new WeakMap();
function pdxGetAchievementEntityPairs(achievement) {
  if (!achievement || typeof achievement !== "object") return [];
  let cached = pdxAchievementEntitiesCache.get(achievement);
  if (cached) return cached;
  const selfKey = achievement.key || "";
  const pairs = [];
  if (achievement.script?.possible) pairs.push(...pdxExtractAstEntityPairs(parseParadoxScript(achievement.script.possible), selfKey));
  if (achievement.script?.happened) pairs.push(...pdxExtractAstEntityPairs(parseParadoxScript(achievement.script.happened), selfKey));
  for (const detail of achievement.details || []) {
    if (detail?.key) pairs.push(...pdxLookupLocEntities(detail.key));
  }
  for (const c of achievement.related_countries || []) {
    if (c?.tag) pairs.push(["country", c.tag]);
  }
  pdxAchievementEntitiesCache.set(achievement, pairs);
  return pairs;
}

function renderAchievementRichTextHtml(achievement, plainText) {
  const zh = pdxIsZh();
  const src = String(plainText ?? "")
    .replace(/\[THIS\.GetCountry\.GetName(?:NoFormatting)?\]/gi, zh ? "该国" : "Target country")
    .replace(/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetAdjective(?:NoFormatting)?\]/gi, zh ? "本国" : "this country's")
    .replace(/\[(?:ROOT\.GetCountry|SCOPE\.GetRootScope\.GetCountry)\.GetName(?:NoFormatting)?\]/gi, zh ? "本国" : "this country");
  if (!src || !achievement) return pdxEsc(src);
  const ctx = pdxCreateContext({
    scope: "country",
    mode: PDX_MODES.TRIGGER,
    richTooltipLinks: true,
    selfEntityKey: achievement.key || "",
  });
  return pdxLinkifyTextWithEntitiesHtml(src, pdxGetAchievementEntityPairs(achievement), ctx).html;
}

const pdxAchievementSearchTokensCache = new WeakMap();
function getAchievementSearchEntityTokens(achievement) {
  if (!achievement || typeof achievement !== "object") return [];
  let cached = pdxAchievementSearchTokensCache.get(achievement);
  if (cached) return cached;
  const ctx = pdxCreateContext({ scope: "country", mode: PDX_MODES.TRIGGER, richTooltipLinks: true, selfEntityKey: achievement.key || "" });
  const tokens = new Set();
  const kindToSearchPrefix = {
    country: "country",
    state: "state_region",
    strategicRegion: "strategic_region",
    geographicRegion: "geographic_region",
    building: "building",
    good: "goods",
    company: "company",
    law: "law",
    lawAmendment: "law_amendment",
    technology: "technology",
    interestGroup: "interest_group",
    party: "party",
    ideology: "ideology",
    culture: "culture",
    religion: "religion",
    character: "character",
    characterTrait: "characterTrait",
    journal: "journal",
    decision: "decision",
    event: "event",
  };
  for (const [kind, rawKey] of pdxGetAchievementEntityPairs(achievement)) {
    const info = pdxResolveEntity(kind, rawKey, ctx);
    if (!info.key) continue;
    tokens.add(info.key);
    if (info.label) tokens.add(info.label);
    const prefix = kindToSearchPrefix[kind];
    if (prefix && typeof searchNames === "function") {
      for (const n of searchNames(`${prefix}:${info.key}`)) if (n) tokens.add(n);
    }
  }
  cached = [...tokens];
  pdxAchievementSearchTokensCache.set(achievement, cached);
  return cached;
}

function renderDecisionInterpreterHtml(decision) {
  if (!decision) return "";
  const zh = pdxIsZh();
  const sections = [];
  if (String(decision.is_shown_raw || "").trim()) {
    sections.push({
      key: "is_shown",
      title: t("board.decision.shown", zh ? "显示条件" : "Shown when"),
      raw: decision.is_shown_raw,
      scope: "country",
      mode: PDX_MODES.TRIGGER,
      unwrap: "is_shown",
    });
  }
  if (String(decision.possible_raw || "").trim()) {
    sections.push({
      key: "possible",
      title: t("board.decision.possible", zh ? "可用条件" : "Possible when"),
      raw: decision.possible_raw,
      scope: "country",
      mode: PDX_MODES.TRIGGER,
      unwrap: "possible",
    });
  }
  if (String(decision.when_taken_raw || "").trim()) {
    sections.push({
      key: "when_taken",
      title: t("board.decision.whenTaken", zh ? "执行效果" : "When taken"),
      raw: decision.when_taken_raw,
      scope: "country",
      mode: PDX_MODES.EFFECT,
      unwrap: "when_taken",
    });
  }
  const aiRaw = String(decision.ai_chance_raw || "").trim();
  if (aiRaw) {
    sections.push({
      key: "ai_chance",
      title: t("board.decision.aiChance", zh ? "AI 倾向权重" : "AI weight"),
      raw: aiRaw,
      scope: "country",
      mode: PDX_MODES.WEIGHT,
      unwrap: "ai_chance",
      bodyHtml: renderParadoxWeightPlainHtml(aiRaw, { scope: "country", unwrap: "ai_chance" }),
    });
  }
  if (!sections.length) return "";
  return renderParadoxConditionCardHtml({
    sections,
    scope: "country",
    extraClass: "pdx-card-wide-label",
    richTooltipLinks: true,
    selfEntityKey: decision.id || decision.script_key || "",
  });
}

function pdxCleanOutcomeHeader(headerKey, flags, index, zh) {
  if (headerKey) {
    if (headerKey === "JOURNAL_ENTRY_TIMEOUT") return zh ? "超时结局" : "Timeout outcome";
    if (headerKey === "je_standard_completion_header") return zh ? "完成结局" : "Completion outcome";
    if (headerKey === "je_standard_failure_header") return zh ? "失败结局" : "Failure outcome";
    const loc = pdxLoc(headerKey);
    if (loc) return loc.replace(/[：:]\s*$/, "");
  }
  if (flags.includes("timeout")) return zh ? "超时结局" : "Timeout outcome";
  if (flags.includes("fail") || flags.includes("failure")) return zh ? "失败结局" : "Failure outcome";
  return zh ? `结局分支 ${index + 1}` : `Outcome ${index + 1}`;
}

function renderJournalInterpreterHtml(journal) {
  if (!journal) return "";
  const zh = pdxIsZh();
  const sections = [];

  // Parse full `journal.raw` when available so 1.15+ deep journal blocks (`immediate`, `on_*_pulse`,
  // `modifiers_while_active`, `scaling_modifiers_while_active`, `is_progressing`, `should_be_involved`,
  // `status_desc`, `scripted_button`, `scripted_progress_bar`, `timeout`, and `outcome`) are decoded losslessly!
  const rawFull = String(journal.raw || "").replace(/^\uFEFF/, "").trim();
  const rawBlocksByKey = new Map();
  const rawPairsByKey = new Map();
  const rawOutcomeNodes = [];

  if (rawFull) {
    const fullAst = parseParadoxScript(rawFull);
    const rootKids = (fullAst.length === 1 && fullAst[0].kind === "block") ? (fullAst[0].children || []) : fullAst;
    for (const node of rootKids) {
      const slice = rawFull.slice(node.startOffset, node.endOffset);
      if (node.kind === "block" && node.key === "outcome") {
        rawOutcomeNodes.push({ node, slice });
      } else if (node.kind === "block") {
        if (!rawBlocksByKey.has(node.key)) rawBlocksByKey.set(node.key, []);
        rawBlocksByKey.get(node.key).push({ node, slice });
      } else if (node.kind === "pair") {
        if (!rawPairsByKey.has(node.key)) rawPairsByKey.set(node.key, []);
        rawPairsByKey.get(node.key).push(node);
      }
    }
  }

  const getBlockSlices = (key, fallbackRaw = "") => {
    const hits = rawBlocksByKey.get(key);
    if (hits?.length) return hits.map((h) => h.slice).join("\n");
    return String(fallbackRaw || "").trim();
  };

  // 1. Journal Mechanics Overview (Buttons, Progress Bars, Active/Scaling Modifiers, Timeout & Inheritance Flags)
  {
    const metaItems = [];
    const buttons = (rawPairsByKey.get("scripted_button") || []).map((p) => p.value);
    if (buttons.length) {
      const grouped = [];
      const byLabel = new Map();
      for (const b of buttons) {
        const bLoc = pdxLoc(b);
        const label = bLoc || b;
        const existing = byLabel.get(label);
        if (existing) {
          existing.keys.push(b);
        } else {
          const entry = { label, hasLoc: Boolean(bLoc), keys: [b] };
          byLabel.set(label, entry);
          grouped.push(entry);
        }
      }
      const btnLabels = grouped.map((entry) => {
        const mainHtml = entry.hasLoc ? `<strong>${pdxEsc(entry.label)}</strong>` : pdxCode(entry.keys[0]);
        if (entry.keys.length <= 1) return mainHtml;
        const titleAttr = pdxEsc(entry.keys.join(", "));
        return `${mainHtml}<span class="pdx-muted" title="${titleAttr}">${zh ? `（×${entry.keys.length}）` : ` (×${entry.keys.length})`}</span>`;
      });
      metaItems.push({
        kind: "leaf",
        html: zh ? `交互按钮：${btnLabels.join("、")}` : `Scripted buttons: ${btnLabels.join(", ")}`,
      });
    }
    const bars = (rawPairsByKey.get("scripted_progress_bar") || []).map((p) => p.value);
    if (bars.length) {
      const barLabels = bars.map((b) => {
        const bLoc = pdxLoc(b);
        return bLoc ? `<strong>${pdxEsc(bLoc)}</strong>` : pdxCode(b);
      });
      metaItems.push({
        kind: "leaf",
        html: zh ? `自定义进度条：${barLabels.join("、")}` : `Scripted progress bars: ${barLabels.join(", ")}`,
      });
    }
    const timeoutVal = rawPairsByKey.get("timeout")?.[0]?.value || (journal.timeout ? String(journal.timeout) : "");
    if (timeoutVal) {
      const numDays = Number(timeoutVal);
      const timeHuman = Number.isFinite(numDays) && numDays > 0
        ? (numDays % 365 === 0
          ? pdxZ(`${numDays / 365} 年（${numDays} 天）`, `${numDays / 365} years (${numDays} days)`)
          : numDays % 30 === 0
            ? pdxZ(`${numDays / 30} 个月（${numDays} 天）`, `${numDays / 30} months (${numDays} days)`)
            : pdxFormatDays(timeoutVal))
        : pdxEsc(pdxFormatFormulaOperand(timeoutVal));
      metaItems.push({
        kind: "leaf",
        html: zh ? `超时期限：<strong>${timeHuman}</strong>` : `Timeout: <strong>${timeHuman}</strong>`,
      });
    }
    for (const modKey of ["modifiers_while_active", "scaling_modifiers_while_active"]) {
      for (const h of rawBlocksByKey.get(modKey) || []) {
        const { items } = pdxAnalyzeScript(h.slice, { scope: "country", mode: PDX_MODES.TRIGGER });
        metaItems.push(...items.filter((it) => !it.trivial));
      }
    }
    const flagNotes = [];
    if (rawPairsByKey.get("transferable")?.[0]?.value === "yes") flagNotes.push(zh ? "政权转移可继承" : "transferable");
    if (rawPairsByKey.get("can_revolution_inherit")?.[0]?.value === "yes") flagNotes.push(zh ? "革命政权可继承" : "inherited by revolution");
    if (rawPairsByKey.get("can_deactivate")?.[0]?.value === "yes") flagNotes.push(zh ? "未满足条件时可暂停停用" : "can deactivate");
    if (flagNotes.length) {
      metaItems.push({
        kind: "leaf",
        html: zh ? `生命周期特性：${pdxEsc(flagNotes.join(" · "))}` : `Lifecycle flags: ${pdxEsc(flagNotes.join(" · "))}`,
        tone: "muted",
      });
    }
    if (metaItems.length) {
      const metaRawParts = [
        ...(rawPairsByKey.get("scripted_button") || []).map((p) => `scripted_button = ${p.value}`),
        ...(rawPairsByKey.get("scripted_progress_bar") || []).map((p) => `scripted_progress_bar = ${p.value}`),
        ...(timeoutVal ? [`timeout = ${timeoutVal}`] : []),
        ...(rawBlocksByKey.get("modifiers_while_active") || []).map((h) => h.slice),
        ...(rawBlocksByKey.get("scaling_modifiers_while_active") || []).map((h) => h.slice),
      ];
      sections.push({
        key: "journal_mechanics",
        title: zh ? "日志机制与持续效果" : "Journal mechanics",
        raw: metaRawParts.join("\n"),
        scope: "country",
        mode: PDX_MODES.TRIGGER,
        bodyHtml: renderPdxConditionNodesHtml(metaItems),
      });
    }
  }

  const pushCond = (key, i18nKey, zhFallback, enFallback, raw) => {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return;
    sections.push({
      key,
      title: t(i18nKey, zh ? zhFallback : enFallback),
      raw: trimmed,
      scope: "country",
      mode: PDX_MODES.TRIGGER,
      unwrap: key,
    });
  };

  // 2. Visibility, Situation Involvement & Activation Conditions
  const actRaw = getBlockSlices("activation_description", journal.activation_description_raw);
  const hasMeaningfulAct = actRaw && !/^(?:activation_description\s*=\s*\{\s*)?always\s*=\s*(?:yes|no)\s*\}?$/i.test(actRaw);
  if (hasMeaningfulAct) {
    pushCond("activation_description", "board.journal.activation", "激活条件说明", "Activation description", actRaw);
  }
  pushCond("is_shown_in_lobby", "board.journal.shownInLobby", "开局大厅展示条件", "Shown in lobby", getBlockSlices("is_shown_in_lobby"));
  pushCond("is_shown_when_inactive", "board.journal.shownWhenInactive", "未激活时显示条件", "Shown when inactive", getBlockSlices("is_shown_when_inactive", journal.is_shown_when_inactive_raw));
  pushCond("should_be_involved", "board.journal.shouldBeInvolved", "局势卷入条件", "Involvement conditions", getBlockSlices("should_be_involved"));
  pushCond("should_show_when_not_involved", "board.journal.shownWhenNotInvolved", "未卷入旁观可见条件", "Shown when uninvolved", getBlockSlices("should_show_when_not_involved"));
  pushCond("possible", "board.journal.possible", "激活条件", "Activation conditions", getBlockSlices("possible", journal.possible_raw));

  // 3. Activation Immediate Effects
  const immRaw = [getBlockSlices("immediate"), getBlockSlices("immediate_all_involved")].filter(Boolean).join("\n");
  if (immRaw) {
    sections.push({
      key: "immediate",
      title: t("board.journal.immediate", zh ? "激活时立即执行" : "On activation"),
      raw: immRaw,
      scope: "country",
      mode: PDX_MODES.EFFECT,
      ...(rawBlocksByKey.has("immediate") && !rawBlocksByKey.has("immediate_all_involved") ? { unwrap: "immediate" } : {}),
    });
  }

  // 4. Progress Gate & Value Formulas
  pushCond("is_progressing", "board.journal.isProgressing", "进度推进前提", "Progressing when", getBlockSlices("is_progressing"));
  for (const [key, i18nKey, zhFb, enFb, fbRaw] of [
    ["current_value", "board.journal.currentValue", "当前进度值", "Current value", journal.current_value_raw],
    ["goal_add_value", "board.journal.goalValue", "目标增量值", "Goal value", journal.goal_add_value_raw],
  ]) {
    const trimmed = getBlockSlices(key, fbRaw);
    if (!trimmed) continue;
    sections.push({
      key,
      title: t(i18nKey, zh ? zhFb : enFb),
      raw: trimmed,
      scope: "country",
      mode: PDX_MODES.WEIGHT,
      unwrap: key,
      bodyHtml: renderParadoxWeightPlainHtml(trimmed, { scope: "country", unwrap: key }),
    });
  }

  // 5. Periodic Pulses (`on_weekly_pulse`, `on_monthly_pulse`, `on_yearly_pulse`)
  const pulseRaw = [
    getBlockSlices("on_weekly_pulse"),
    getBlockSlices("on_monthly_pulse"),
    getBlockSlices("on_yearly_pulse"),
  ].filter(Boolean).join("\n");
  if (pulseRaw) {
    sections.push({
      key: "pulses",
      title: zh ? "周期脉冲与随机事件池" : "Periodic pulses",
      raw: pulseRaw,
      scope: "country",
      mode: PDX_MODES.EFFECT,
    });
  }

  // 6. Dynamic Status Bar State Machine (`status_desc`)
  const statusRaw = getBlockSlices("status_desc");
  if (statusRaw) {
    sections.push({
      key: "status_desc",
      title: zh ? "动态状态栏逻辑" : "Dynamic status",
      raw: statusRaw,
      scope: "country",
      mode: PDX_MODES.TRIGGER,
    });
  }

  // 7. Classic Completion / Failure / Timeout / Invalidation Conditions & Effects
  pushCond("complete", "board.journal.complete", "完成条件", "Completion conditions", getBlockSlices("complete", journal.complete_raw));
  pushCond("fail", "board.journal.fail", "失败条件", "Failure conditions", getBlockSlices("fail", journal.fail_raw));
  pushCond("invalid", "board.journal.invalid", "失效条件", "Invalidation conditions", getBlockSlices("invalid", journal.invalid_raw));

  for (const [key, i18nKey, zhFb, enFb, fbRaw] of [
    ["on_complete", "board.journal.completeEffect", "完成时效果", "On complete", journal.on_complete_raw],
    ["on_fail", "board.journal.failEffect", "失败时效果", "On fail", journal.on_fail_raw],
    ["on_timeout", "board.journal.timeoutEffect", "超时效果", "On timeout", journal.on_timeout_raw],
    ["on_invalid", "board.journal.invalidEffect", "失效时效果", "On invalid", getBlockSlices("on_invalid")],
  ]) {
    const trimmed = getBlockSlices(key, fbRaw);
    if (!trimmed) continue;
    sections.push({
      key,
      title: t(i18nKey, zh ? zhFb : enFb),
      raw: trimmed,
      scope: "country",
      mode: PDX_MODES.EFFECT,
      unwrap: key,
    });
  }

  // 8. 1.15+ Multi-Branch `outcome = { header flags color trigger effect effect_all_involved }`
  if (rawOutcomeNodes.length) {
    rawOutcomeNodes.forEach(({ node, slice }, idx) => {
      const headerPair = node.children.find((c) => c.kind === "pair" && c.key === "header");
      const flagsBlock = node.children.find((c) => c.kind === "block" && c.key === "flags");
      const flags = (flagsBlock?.children || []).map((f) => f.value || f.key).filter(Boolean);
      const outcomeTitle = pdxCleanOutcomeHeader(headerPair?.value || "", flags, idx, zh);

      const trigNode = node.children.find((c) => c.kind === "block" && c.key === "trigger");
      const effNode = node.children.find((c) => c.kind === "block" && c.key === "effect");
      const effAllNode = node.children.find((c) => c.kind === "block" && c.key === "effect_all_involved");

      const outcomeItems = [];
      if (trigNode) {
        const trigSlice = rawFull.slice(trigNode.startOffset, trigNode.endOffset);
        const { items } = pdxAnalyzeScript(trigSlice, { scope: "country", mode: PDX_MODES.TRIGGER, unwrap: "trigger", richTooltipLinks: true, selfEntityKey: journal.id || journal.key || "" });
        if (items.length) {
          outcomeItems.push({
            kind: "group",
            badge: zh ? "达成条件" : "When",
            html: zh ? "结局触发条件：" : "Triggered when:",
            children: items,
          });
        }
      } else if (flags.includes("timeout")) {
        outcomeItems.push({
          kind: "leaf",
          html: zh ? "日志倒计时耗尽时自动触发" : "Triggered automatically when the journal times out",
          tone: "muted",
        });
      }
      if (effNode) {
        const effSlice = rawFull.slice(effNode.startOffset, effNode.endOffset);
        const { items } = pdxAnalyzeScript(effSlice, { scope: "country", mode: PDX_MODES.EFFECT, unwrap: "effect", richTooltipLinks: true, selfEntityKey: journal.id || journal.key || "" });
        if (items.length) {
          outcomeItems.push({
            kind: "group",
            badge: zh ? "结算效果" : "Effects",
            html: zh ? "达成后执行效果：" : "Outcome effects:",
            children: items,
          });
        }
      }
      if (effAllNode) {
        const effAllSlice = rawFull.slice(effAllNode.startOffset, effAllNode.endOffset);
        const { items } = pdxAnalyzeScript(effAllSlice, { scope: "country", mode: PDX_MODES.EFFECT, richTooltipLinks: true, selfEntityKey: journal.id || journal.key || "" });
        outcomeItems.push(...items);
      }
      if (outcomeItems.length) {
        sections.push({
          key: `outcome_${idx}`,
          title: outcomeTitle,
          raw: slice,
          scope: "country",
          mode: PDX_MODES.EFFECT,
          bodyHtml: renderPdxConditionNodesHtml(outcomeItems),
        });
      }
    });
  } else if (Array.isArray(journal.outcomes) && journal.outcomes.length) {
    journal.outcomes.forEach((out, idx) => {
      const flags = out.flags || [];
      const title = pdxCleanOutcomeHeader("", flags, idx, zh);
      const items = [];
      if (String(out.trigger_raw || "").trim()) {
        const { items: tItems } = pdxAnalyzeScript(out.trigger_raw, { scope: "country", mode: PDX_MODES.TRIGGER, unwrap: "trigger", richTooltipLinks: true, selfEntityKey: journal.id || journal.key || "" });
        if (tItems.length) items.push({ kind: "group", badge: zh ? "达成条件" : "When", html: zh ? "结局触发条件：" : "Triggered when:", children: tItems });
      }
      if (String(out.effect_raw || "").trim()) {
        const { items: eItems } = pdxAnalyzeScript(out.effect_raw, { scope: "country", mode: PDX_MODES.EFFECT, unwrap: "effect", richTooltipLinks: true, selfEntityKey: journal.id || journal.key || "" });
        if (eItems.length) items.push({ kind: "group", badge: zh ? "结算效果" : "Effects", html: zh ? "达成后执行效果：" : "Outcome effects:", children: eItems });
      }
      if (items.length) {
        sections.push({
          key: `outcome_${idx}`,
          title,
          raw: out.raw || [out.trigger_raw, out.effect_raw].filter(Boolean).join("\n"),
          scope: "country",
          mode: PDX_MODES.EFFECT,
          bodyHtml: renderPdxConditionNodesHtml(items),
        });
      }
    });
  }

  if (!sections.length) return "";
  return renderParadoxConditionCardHtml({
    sections,
    scope: "country",
    extraClass: "pdx-card-wide-label",
    richTooltipLinks: true,
    selfEntityKey: journal.id || journal.key || "",
  });
}

function pdxEventRootScope(event) {
  const cleanType = String(event?.event_type || "").trim().replace(/[^a-z_]/gi, "").toLowerCase();
  if (cleanType === "state_event") return "state";
  if (cleanType === "character_event") return "character";
  return "country";
}

function pdxFormatCooldownHtml(cooldownRaw) {
  const ast = pdxUnwrapSection(parseParadoxScript(cooldownRaw), "cooldown");
  const parts = [];
  for (const unit of ["years", "months", "days"]) {
    const p = pdxFindChildPair(ast, unit);
    if (p) {
      if (p.value === "never_fire_again_modifier_time") {
        return pdxZ("永不重复触发", "Never fires again");
      }
      const txt = pdxFormatDurationUnit(p.value, unit);
      if (txt) parts.push(txt);
    }
  }
  return parts.length ? parts.join(" ") : "";
}

function pdxDlcLabelHtml(dlcKey, ctx) {
  const clean = String(dlcKey || "").trim();
  if (!clean) return "";
  if (clean.toLowerCase() === "dlc_vc") return "<strong>Victorian Century</strong>";
  const iconKey = PDX_DLC_FEATURE_KEYS[clean] || (/^dlc\d+$/i.test(clean) ? clean.toLowerCase() : "");
  if (iconKey) return pdxPill("dlc", iconKey, ctx);
  const enumLabel = typeof t === "function" ? t(`enum.companyDlc.${clean}`, "") : "";
  if (enumLabel) return `<strong>${pdxEsc(enumLabel)}</strong>`;
  return pdxPill("dlc", clean, ctx) || pdxCode(clean);
}

function renderEventInterpreterHtml(event) {
  if (!event) return "";
  const zh = pdxIsZh();
  const rootScope = pdxEventRootScope(event);
  const rawFull = String(event.raw || "").replace(/^\uFEFF/, "").trim();
  const rawBlocksByKey = new Map();
  const rawPairsByKey = new Map();

  if (rawFull) {
    const fullAst = parseParadoxScript(rawFull);
    const rootKids = (fullAst.length === 1 && fullAst[0].kind === "block") ? (fullAst[0].children || []) : fullAst;
    for (const node of rootKids) {
      const slice = rawFull.slice(node.startOffset, node.endOffset);
      const k = String(node.key || "").toLowerCase();
      if (node.kind === "block") {
        if (!rawBlocksByKey.has(k)) rawBlocksByKey.set(k, []);
        rawBlocksByKey.get(k).push({ node, slice });
      } else if (node.kind === "pair") {
        if (!rawPairsByKey.has(k)) rawPairsByKey.set(k, []);
        rawPairsByKey.get(k).push(node);
      }
    }
  }

  const getBlockSlices = (key, fallbackRaw = "") => {
    const hits = rawBlocksByKey.get(key);
    if (hits?.length) return hits.map((h) => h.slice).join("\n");
    return String(fallbackRaw || "").trim();
  };

  const sections = [];

  // 1. Event Mechanics & Metadata (`fire_only_once`, `cooldown`, `dlc`, `category`)
  {
    const metaItems = [];
    const metaRawParts = [];
    const fireOnce = Boolean(event.fire_only_once) || rawPairsByKey.get("fire_only_once")?.[0]?.value === "yes";
    if (fireOnce) {
      metaItems.push({
        kind: "leaf",
        html: zh ? "<strong>单局仅触发一次</strong>" : "<strong>Fires only once</strong>",
      });
      metaRawParts.push("fire_only_once = yes");
    }
    const cooldownRaw = getBlockSlices("cooldown", event.script?.cooldown);
    if (cooldownRaw) {
      const cdText = pdxFormatCooldownHtml(cooldownRaw);
      metaItems.push({
        kind: "leaf",
        html: cdText
          ? pdxZ(`冷却期：<strong>${cdText}</strong>`, `Cooldown: <strong>${cdText}</strong>`)
          : pdxZ(`冷却期：${pdxCode(cooldownRaw)}`, `Cooldown: ${pdxCode(cooldownRaw)}`),
      });
      metaRawParts.push(cooldownRaw);
    }
    const dlcs = [];
    if (Array.isArray(event.dlc)) dlcs.push(...event.dlc);
    else if (event.dlc) dlcs.push(event.dlc);
    for (const p of rawPairsByKey.get("dlc") || []) if (p.value) dlcs.push(p.value);
    for (const b of rawBlocksByKey.get("dlc") || []) {
      for (const c of b.node.children || []) {
        const v = String(c.value || c.key || "").trim();
        if (v) dlcs.push(v);
      }
    }
    const uniqDlcs = [...new Set(dlcs)];
    if (uniqDlcs.length) {
      const ctx = pdxCreateContext({ scope: rootScope, mode: PDX_MODES.TRIGGER });
      const dlcLabels = uniqDlcs.map((d) => pdxDlcLabelHtml(d, ctx));
      metaItems.push({
        kind: "leaf",
        html: pdxZ(`需要扩展包：${dlcLabels.join("、")}`, `Requires DLC: ${dlcLabels.join(", ")}`),
      });
      metaRawParts.push(...uniqDlcs.map((d) => `dlc = ${d}`));
    }
    const cat = event.category || rawPairsByKey.get("category")?.[0]?.value || "";
    if (cat) {
      const catMap = {
        enactment: ["立法推进事件", "Law enactment"],
        revolution: ["革命进程事件", "Revolution"],
      };
      const catLabel = catMap[cat] ? pdxZ(catMap[cat][0], catMap[cat][1]) : cat;
      metaItems.push({
        kind: "leaf",
        html: pdxZ(`事件类别：<strong>${pdxEsc(catLabel)}</strong>`, `Category: <strong>${pdxEsc(catLabel)}</strong>`),
        tone: "muted",
      });
      metaRawParts.push(`category = ${cat}`);
    }
    if (metaItems.length) {
      sections.push({
        key: "event_mechanics",
        title: zh ? "事件机制与限制" : "Event mechanics",
        raw: metaRawParts.join("\n"),
        scope: rootScope,
        mode: PDX_MODES.TRIGGER,
        bodyHtml: renderPdxConditionNodesHtml(metaItems),
      });
    }
  }

  const trigRaw = getBlockSlices("trigger", event.script?.trigger || event.trigger_raw);
  const cancelRaw = getBlockSlices("cancellation_trigger", event.script?.cancellation_trigger);
  const immRaw = getBlockSlices("immediate", event.script?.immediate || event.immediate_raw);
  const afterRaw = getBlockSlices("after", event.script?.after);

  if (trigRaw) {
    sections.push({
      key: "trigger",
      title: t("board.event.trigger", zh ? "触发条件" : "Trigger conditions"),
      raw: trigRaw,
      scope: rootScope,
      mode: PDX_MODES.TRIGGER,
      unwrap: "trigger",
    });
  }
  if (cancelRaw) {
    sections.push({
      key: "cancellation_trigger",
      title: t("board.event.cancellationTrigger", zh ? "自动取消条件" : "Cancellation trigger"),
      raw: cancelRaw,
      scope: rootScope,
      mode: PDX_MODES.TRIGGER,
      unwrap: "cancellation_trigger",
    });
  }
  if (immRaw) {
    sections.push({
      key: "immediate",
      title: t("board.event.immediate", zh ? "立即执行效果" : "Immediate effects"),
      raw: immRaw,
      scope: rootScope,
      mode: PDX_MODES.EFFECT,
      unwrap: "immediate",
    });
  }
  if (afterRaw) {
    sections.push({
      key: "after",
      title: t("board.event.after", zh ? "选项后统一执行" : "After any option"),
      raw: afterRaw,
      scope: rootScope,
      mode: PDX_MODES.EFFECT,
      unwrap: "after",
    });
  }
  if (!sections.length) return "";
  return renderParadoxConditionCardHtml({
    sections,
    company: event,
    scope: rootScope,
    extraClass: "pdx-card-wide-label",
    richTooltipLinks: true,
    selfEntityKey: event.id || event.key || "",
  });
}

function renderEventOptionInterpreterHtml(event, option) {
  const raw = String(option?.script || option?.raw || "").trim();
  if (!raw) return "";
  const zh = pdxIsZh();
  const rootScope = pdxEventRootScope(event);
  const cleanRaw = raw.replace(/^\uFEFF/, "");
  const ast = pdxUnwrapSection(parseParadoxScript(cleanRaw), "option");
  const sliceNodeSource = (node) => cleanRaw.slice(node.startOffset, node.endOffset);

  let trigRaw = "";
  let unavailRaw = "";
  let aiRaw = "";
  let highlightedOption = false;
  let fallbackOption = false;
  const effectNodes = [];
  for (const node of ast) {
    const keyLower = String(node.key || "").toLowerCase();
    if (keyLower === "name" || keyLower === "flavor" || keyLower === "soundeffect" || keyLower === "icon") continue;
    if (node.kind === "pair" && keyLower === "default_option") continue;
    if (node.kind === "pair" && keyLower === "highlighted_option") {
      if (String(node.value || "").toLowerCase() === "yes") highlightedOption = true;
      continue;
    }
    if (node.kind === "pair" && keyLower === "fallback") {
      if (String(node.value || "").toLowerCase() === "yes") fallbackOption = true;
      continue;
    }
    if (keyLower === "show_as_unavailable" && !unavailRaw) {
      unavailRaw = sliceNodeSource(node);
      continue;
    }
    if (node.kind === "block" && keyLower === "trigger" && !trigRaw) {
      trigRaw = sliceNodeSource(node);
      continue;
    }
    if (node.kind === "block" && keyLower === "ai_chance" && !aiRaw) {
      aiRaw = sliceNodeSource(node);
      continue;
    }
    effectNodes.push(sliceNodeSource(node));
  }

  const sections = [];
  if (highlightedOption || fallbackOption) {
    const flags = [];
    if (highlightedOption) flags.push(zh ? "高亮推荐选项" : "Highlighted option");
    if (fallbackOption) flags.push(zh ? "保底兜底选项" : "Fallback option");
    sections.push({
      key: "option_flags",
      title: zh ? "选项特性" : "Option flags",
      raw: [highlightedOption ? "highlighted_option = yes" : "", fallbackOption ? "fallback = yes" : ""].filter(Boolean).join("\n"),
      scope: rootScope,
      mode: PDX_MODES.TRIGGER,
      bodyHtml: renderPdxConditionNodesHtml([{
        kind: "leaf",
        html: `<strong>${pdxEsc(flags.join(zh ? " · " : " · "))}</strong>`,
        tone: highlightedOption ? "pos" : "muted",
      }]),
    });
  }
  if (trigRaw) {
    sections.push({
      key: "option_trigger",
      title: zh ? "选项可用条件" : "Available when",
      raw: trigRaw,
      scope: rootScope,
      mode: PDX_MODES.TRIGGER,
      unwrap: "trigger",
    });
  }
  if (unavailRaw) {
    const unavailAst = pdxUnwrapSection(parseParadoxScript(unavailRaw), "show_as_unavailable");
    const isAlwaysYes = unavailAst.length === 1 && unavailAst[0].kind === "pair" && unavailAst[0].key === "always" && unavailAst[0].value === "yes";
    const isAlwaysNo = unavailAst.length === 1 && unavailAst[0].kind === "pair" && unavailAst[0].key === "always" && unavailAst[0].value === "no";
    if (!isAlwaysNo) {
      sections.push({
        key: "show_as_unavailable",
        title: zh ? "不可用时显示" : "Shown unavailable",
        raw: unavailRaw,
        scope: rootScope,
        mode: PDX_MODES.TRIGGER,
        unwrap: "show_as_unavailable",
        ...(isAlwaysYes ? {
          bodyHtml: renderPdxConditionNodesHtml([{
            kind: "leaf",
            html: zh ? "不满足可用前提时作为灰显选项展示" : "Shown as unavailable when trigger fails",
            tone: "muted",
          }]),
        } : {}),
      });
    }
  }
  const effRaw = effectNodes.join("\n").trim();
  if (effRaw) {
    sections.push({
      key: "option_effects",
      title: zh ? "选项效果" : "Effects",
      raw: effRaw,
      scope: rootScope,
      mode: PDX_MODES.EFFECT,
    });
  }
  if (aiRaw) {
    sections.push({
      key: "ai_chance",
      title: zh ? "AI 选择权重" : "AI weight",
      raw: aiRaw,
      scope: rootScope,
      mode: PDX_MODES.WEIGHT,
      unwrap: "ai_chance",
      bodyHtml: renderParadoxWeightPlainHtml(aiRaw, { scope: rootScope, unwrap: "ai_chance" }),
    });
  }
  if (!sections.length) return "";
  return renderParadoxConditionCardHtml({
    sections,
    company: option,
    scope: rootScope,
    extraClass: "pdx-card-wide-label",
    richTooltipLinks: true,
    selfEntityKey: event?.id || event?.key || "",
  });
}

/* ───────────────────────── Rendering: name variants ───────────────────────── */

/** Party `name = { first_valid = { triggered_desc = { desc trigger } ... } }` -> one row per variant. */
function renderParadoxNameVariantsHtml({ title, raw, company = null, scope = "country", key = "name", onAst = null }) {
  const source = String(raw || "").trim();
  if (!source) return "";
  const ctx = pdxCreateContext({ company, scope, mode: PDX_MODES.TRIGGER });
  const ast = pdxUnwrapSection(parseParadoxScript(source), "name");
  const variants = [];
  const collect = (nodes) => {
    for (const node of nodes) {
      if (node.kind === "block" && node.key === "triggered_desc") {
        node.used = true;
        const desc = pdxFindChildPair(node.children, "desc");
        const trig = pdxFindChildBlock(node.children, "trigger");
        const items = trig ? pdxTranslateStatements(trig.children, ctx, "and") : [];
        const left = node.children.filter((c) => !c.used);
        variants.push({ desc: desc?.value || "", items: [...items, ...pdxTranslateStatements(left, ctx, "and")] });
      } else if (node.kind === "block" && node.key === "first_valid") {
        node.used = true;
        collect(node.children);
      } else if (node.kind === "pair" && (node.key === "desc" || node.key === "fallback")) {
        node.used = true;
        variants.push({ desc: node.value, items: [], fallback: true });
      } else if (node.kind === "block") {
        node.used = true;
        collect(node.children);
      }
    }
  };
  collect(ast);
  if (onAst) onAst(ast);
  const bodyHtml = `<div class="pdx-variants">${variants.map((v) => {
    const name = pdxLoc(v.desc) || v.desc;
    const cond = v.items.length ? renderPdxConditionNodesHtml(v.items) : `<span class="pdx-muted">${pdxEsc(pdxZ("其余情况", "Otherwise"))}</span>`;
    return `<article class="pdx-variant"><div class="pdx-variant-name">${pdxEsc(name)}</div>${cond}</article>`;
  }).join("")}</div>`;
  return renderParadoxConditionCardHtml({ sections: [{ key, title, raw: source, bodyHtml, scope, unwrap: "name" }], company, scope });
}

/* ───────────────────────── Interaction (views + copy) ───────────────────────── */

function pdxListToText(ul, depth = 0) {
  const lines = [];
  ul.querySelectorAll(":scope > li").forEach((li) => {
    const line = li.querySelector(":scope > .pdx-condition-line");
    if (line) lines.push(`${"  ".repeat(depth)}- ${line.textContent.replace(/\s+/g, " ").trim()}`);
    const child = li.querySelector(":scope > ul");
    if (child) lines.push(...pdxListToText(child, depth + 1));
  });
  return lines;
}

function pdxCardText(card) {
  const view = card.getAttribute("data-pdx-view") || "plain";
  const out = [];
  card.querySelectorAll(".pdx-row").forEach((row) => {
    out.push(`【${row.querySelector(".pdx-row-label")?.textContent.trim()}】`);
    if (view === "plain") {
      const body = row.querySelector(".pdx-view-plain");
      const lists = body.querySelectorAll(":scope > ul");
      if (lists.length) lists.forEach((ul) => out.push(...pdxListToText(ul)));
      else out.push(body.innerText.replace(/\n{2,}/g, "\n").trim());
    } else if (view === "raw") {
      out.push([...row.querySelectorAll(".pdx-view-raw .pdx-src-line")].map((el) => el.lastElementChild.textContent).join("\n"));
    } else {
      row.querySelectorAll(".pdx-annot-row").forEach((r) => {
        out.push([...r.querySelectorAll(".pdx-annot-src .pdx-src-line")].map((el) => `${el.firstElementChild.textContent}  ${el.lastElementChild.textContent}`).join("\n"));
        const ul = r.querySelector(".pdx-annot-note > ul");
        if (ul) out.push(...pdxListToText(ul).map((l) => `    ${l}`));
      });
    }
    out.push("");
  });
  return out.join("\n").trim();
}

function pdxCopyText(text, button) {
  const done = () => {
    button.classList.add("is-copied");
    window.setTimeout(() => button.classList.remove("is-copied"), 1200);
  };
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(done, () => pdxLegacyCopy(text, done));
  } else {
    pdxLegacyCopy(text, done);
  }
}

function pdxLegacyCopy(text, done) {
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try { document.execCommand("copy"); done(); } catch { /* clipboard unavailable */ }
  area.remove();
}

if (typeof document !== "undefined") {
  document.addEventListener("click", (event) => {
    const viewBtn = event.target.closest?.(".pdx-view-btn");
    if (viewBtn) {
      const card = viewBtn.closest(".pdx-card");
      if (!card) return;
      pdxCurrentView = viewBtn.dataset.pdxView || "plain";
      document.querySelectorAll(".pdx-card").forEach((c) => {
        c.setAttribute("data-pdx-view", pdxCurrentView);
        c.querySelectorAll(".pdx-view-btn").forEach((b) => {
          const on = b.dataset.pdxView === pdxCurrentView;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", String(on));
        });
      });
      return;
    }
    const copyBtn = event.target.closest?.(".pdx-copy-btn");
    if (copyBtn) {
      const card = copyBtn.closest(".pdx-card");
      if (card) pdxCopyText(pdxCardText(card), copyBtn);
    }
  });
}

export {
  renderPdxConditionNodesHtml,
  interpretParadoxScriptHtml,
  pdxFormattedSource,
  pdxToolbarHtml,
  pdxAnnotatedHtml,
  pdxRawHtml,
  renderParadoxConditionCardHtml,
  renderCompanyConditionInterpreterHtml,
  renderLawAmendmentConditionInterpreterHtml,
  renderLawAmendmentEffectsInterpreterHtml,
  renderParadoxWeightPlainHtml,
  renderParadoxWeightBlockHtml,
  renderPopQualificationsInterpreterHtml,
  renderLawConditionInterpreterHtml,
  renderIdeologyRequirementsInterpreterHtml,
  renderIdeologyWeightEntryConditionHtml,
  renderInterestGroupRuleConditionHtml,
  renderCountryVariantConditionHtml,
  renderDynamicStateNameConditionHtml,
  renderAchievementInterpreterHtml,
  renderAchievementRichTextHtml,
  getAchievementSearchEntityTokens,
  renderDecisionInterpreterHtml,
  renderJournalInterpreterHtml,
  renderEventInterpreterHtml,
  renderEventOptionInterpreterHtml,
  renderParadoxNameVariantsHtml,
  pdxCardText,
};
