/*
 * Pdx Interpreter v3 — Module 06: Domain Semantic Flattening & Control-Flow Blocks
 *
 * Implements multi-clause semantic folding for:
 *  - State regions, geographic/strategic facets, traits, homelands & pigeonhole region sets
 *  - Building level sorting, unleveled-first disambiguation & country-held (`levels_owned_by_country`) folding
 *  - Diplomatic treaties & articles
 *  - Custom tooltips with real-level agreement verification
 *  - Cross-scope composite OR / NOR symmetry (allies, subject chains, multi-region incorporation)
 *  - Logical combinators (AND, OR, NOT, NOR, NAND, trigger_if/else_if/else) & dynamic scope matchers
 */
import {
  pdxAstSignature,
  pdxFindChildBlock,
  pdxFindChildPair,
  pdxMarkAll,
} from "./01-parser.mjs";
import {
  PDX_ACCEPTANCE_STATUS,
  PDX_CUSTOM_TOOLTIP_MAP,
  PDX_INVARIANT_PAIR_KEYS,
  PDX_LAW_STANCE_LABELS,
  PDX_LOCATION_FACETS,
  PDX_MERGE_RULES,
  PDX_PROVINCE_GROUPS,
  PDX_PROVINCE_TO_STATE_REGION,
  PDX_SCOPE_LABELS,
  pdxCode,
  pdxCountPhrase,
  pdxEsc,
  pdxFormatRelationsThreshold,
  pdxGroup,
  pdxIsRootRef,
  pdxIsZeroCountPair,
  pdxIsZh,
  pdxLeaf,
  pdxLevelNumber,
  pdxLevelPhrase,
  pdxLoc,
  pdxLowerEnClause,
  pdxIsDynamicLoc,
  pdxNegateItem,
  pdxOpSymbol,
  pdxStripPrefix,
  pdxZ,
} from "./02-tables-and-i18n.mjs";
import {
  pdxChildCtx,
  pdxCountryRefHtml,
  pdxExtractAstEntityPairs,
  pdxLinkifyTextWithEntitiesHtml,
  pdxLookupLocEntities,
  pdxLookupVarSources,
  pdxPill,
  pdxPrettyKey,
  pdxRelatedPillsNoteHtml,
} from "./03-context-and-pills.mjs";
import {
  pdxRegisterBlockMatcher,
  pdxRegisterBlockRules,
  pdxRunStatements,
} from "./04-rule-registry.mjs";
import {
  pdxFallbackRawBlock,
  pdxLeafOrExtraGroup,
  pdxScopeShell,
  pdxScopeShellGroup,
} from "./05-trigger-leaf-and-flow.mjs";

/** Split the children of a state scope into location facets, trait/homeland adjectives, and the rest. */
function pdxStateFacets(children, ctx) {
  const facets = [];
  const rest = [];
  const traits = [];
  const homelands = [];
  let incorporated = null;
  let coastal = null;
  const regionFlow = (nodes, rule, sep = " ") => {
    const seen = new Set();
    const uniqueNodes = [];
    for (const n of nodes) {
      n.used = true;
      const k = pdxStripPrefix(n.value);
      if (!seen.has(k)) {
        seen.add(k);
        uniqueNodes.push(n);
      }
    }
    return uniqueNodes.map((n) => pdxPill(rule.kind, n.value, ctx)).join(sep);
  };
  for (const child of children) {
    if (child.used) continue;
    // only a plain `= yes/no` folds into the sentence; anything else (`!=`, a repeated flag) stays a normal condition
    if (child.kind === "pair" && child.key === "is_incorporated" && child.op === "=" && incorporated === null && /^(yes|no)$/.test(child.value)) {
      child.used = true;
      incorporated = child.value === "yes";
    } else if (child.kind === "pair" && child.key === "is_coastal" && child.op === "=" && coastal === null && /^(yes|no)$/.test(child.value)) {
      child.used = true;
      coastal = child.value === "yes";
    } else if (child.kind === "pair" && child.key === "has_state_trait" && child.op === "=") {
      child.used = true;
      traits.push(child);
    } else if (child.kind === "block" && child.key === "state_region" && child.children.length === 1 && child.children[0].kind === "pair" && child.children[0].key === "is_homeland" && child.children[0].op === "=" && !child.children[0].used) {
      child.used = true;
      child.children[0].used = true;
      homelands.push(child.children[0]);
    } else if (child.kind === "pair" && PDX_LOCATION_FACETS.has(child.key) && PDX_MERGE_RULES[child.key] && child.op === "=") {
      child.used = true;
      facets.push({ rule: PDX_MERGE_RULES[child.key], nodes: [child] });
    } else if (child.kind === "block" && child.key === "OR" && child.children.length && child.children.every((c) => c.kind === "pair" && c.key === child.children[0].key && PDX_LOCATION_FACETS.has(c.key) && PDX_MERGE_RULES[c.key] && c.op === "=")) {
      child.used = true;
      facets.push({ rule: PDX_MERGE_RULES[child.children[0].key], nodes: child.children });
    } else {
      rest.push(child);
    }
  }
  return { facets, rest, incorporated, coastal, traits, homelands, regionFlow };
}

/** Location facets of a state scope -> "[大德意志] 地理区域内" / "[A] [B] 任一战略区域内". */
function pdxFacetPhrase(info) {
  const zh = pdxIsZh();
  return info.facets.map(({ rule, nodes }) => {
    const pills = info.regionFlow(nodes, rule);
    const many = nodes.length > 1;
    if (zh) {
      const suffix = rule.kind === "state" ? "地域" : rule.kind === "strategicRegion" ? "战略区域" : "地理区域";
      return many ? `${pills} 任一${suffix}内` : `${pills} ${suffix}内`;
    }
    const suffix = rule.kind === "state" ? "state region" : rule.kind === "strategicRegion" ? "strategic region" : "geographic region";
    return many ? `in any of the ${pills} ${suffix}s` : `in the ${pills} ${suffix}`;
  });
}

/** Adjective in front of "地区": 已整合 / 沿海 / 有[特质]特质的 / [文化]本土 (English: { pre, post }). */
function pdxStateAdjective(info, ctx, plural = false) {
  const zh = pdxIsZh();
  const inc = info.incorporated === true ? (zh ? "已整合" : "incorporated") : info.incorporated === false ? (zh ? "未整合" : "unincorporated") : "";
  const coast = info.coastal === true ? (zh ? "沿海" : "coastal") : info.coastal === false ? (zh ? "内陆" : "inland") : "";
  const traitPills = (info.traits || []).map((t) => pdxPill("stateTrait", t.value, ctx));
  const homePills = (info.homelands || []).map((h) => pdxPill("culture", h.value, ctx));
  if (zh) {
    const parts = [];
    if (inc && coast) parts.push(`${inc}的${coast}`);
    else if (inc || coast) parts.push(inc || coast);
    if (traitPills.length) {
      if (parts.length && !parts[parts.length - 1].endsWith("的")) parts[parts.length - 1] += "且";
      parts.push(`有 ${traitPills.join("、")} 特质的`);
    }
    if (homePills.length) {
      if (parts.length && !parts[parts.length - 1].endsWith("的")) parts[parts.length - 1] += "的";
      parts.push(`${homePills.join("、")} 本土`);
    }
    return parts.join("");
  }
  const pre = [inc, coast].filter(Boolean).map((w) => `${w} `).join("");
  const postParts = [];
  if (homePills.length) postParts.push(plural ? `that are ${homePills.join(" / ")} homelands` : `that is a ${homePills.join(" / ")} homeland`);
  if (traitPills.length) postParts.push(`with the ${traitPills.join(" and ")} trait`);
  return { pre, post: postParts.length ? ` ${postParts.join(" ")}` : "" };
}

/** "[X] 已整合，并在 [X] 拥有" — the incorporated check folded into the building sentence. */
function pdxRegionOwnsLead(regionHtml, incorporated) {
  if (incorporated === true) return pdxZ(`${regionHtml} 已整合，并在 ${regionHtml} 拥有`, `${regionHtml} is incorporated, and this country has, in ${regionHtml}, `);
  if (incorporated === false) return pdxZ(`${regionHtml} 未整合，并在 ${regionHtml} 拥有`, `${regionHtml} is unincorporated, and this country has, in ${regionHtml}, `);
  return pdxZ(`在 ${regionHtml} 拥有`, `In ${regionHtml}, this country has `);
}

function pdxIsUnleveledFact(f) {
  if (!f.lvl) return true;
  return (f.lvl.op === ">=" || f.lvl.op === "=" || f.lvl.op === "==") && Number(f.lvl.value) === 1;
}

function pdxSameLevelSpec(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.op === b.op && String(a.value) === String(b.value);
}

/** any_scope_building (inside a state) -> { bld, lvl, own, occ } when it is a simple "has building at level" test. */
function pdxBuildingFacts(node, ctx) {
  const rest = [];
  const touched = [];
  let bld = "";
  let lvl = null;
  let own = false;
  let occ = "";
  const mark = (n) => { n.used = true; touched.push(n); };
  for (const child of node.children) {
    if (child.used) continue;
    if (child.kind === "pair" && child.key === "is_building_type" && child.op === "=") {
      mark(child);
      bld = pdxPill("building", child.value, ctx);
    } else if (child.kind === "block" && child.key === "OR" && child.children.length && child.children.every((c) => c.kind === "pair" && c.key === "is_building_type" && c.op === "=")) {
      mark(child);
      child.children.forEach(mark);
      bld = child.children.map((c) => pdxPill("building", c.value, ctx)).join(" / ");
    } else if (child.kind === "pair" && (child.key === "level" || child.key === "levels")) {
      mark(child);
      lvl = { op: child.op, value: child.value };
    } else if (child.kind === "block" && child.key === "levels_owned_by_country" && child.children.every((c) => c.kind === "pair" && ((c.key === "value") || (c.key === "target" && pdxIsRootRef(c.value))))) {
      mark(child);
      own = true;
      child.children.forEach(mark);
      const val = child.children.find((c) => c.key === "value");
      if (val) lvl = { op: val.op, value: val.value };
    } else if (child.kind === "pair" && child.key === "occupancy") {
      mark(child);
      const pct = Number.isFinite(Number(child.value)) ? `${Math.round(Number(child.value) * 100)}%` : child.value;
      occ = pdxZ(`（雇佣率 ${pdxEsc(pdxOpSymbol(child.op))} ${pdxEsc(pct)}）`, ` (occupancy ${pdxEsc(pdxOpSymbol(child.op))} ${pdxEsc(pct)})`);
    } else {
      rest.push(child);
    }
  }
  if (!bld || rest.length) {
    touched.forEach((n) => { n.used = false; });
    return null;
  }
  return { bld, lvl, own, occ, touched };
}

function pdxBuildingPhrase(facts, suppressOwn = false) {
  const showOwn = facts.own && !suppressOwn;
  if (pdxIsZh()) return `${showOwn ? "本国持有的" : ""}${pdxLevelPhrase(facts.lvl)}${facts.bld}${facts.occ}`;
  const enOwn = showOwn ? "country-held " : "";
  // English puts `at least level 5` BEFORE `country-held` so it never reads `country-held at least level 5`
  if (facts.lvl?.op === "!=") return `${enOwn}${facts.bld} at any level other than ${pdxLevelNumber(facts.lvl.value)}${facts.occ}`;
  return `${pdxLevelPhrase(facts.lvl)}${enOwn}${facts.bld}${facts.occ}`;
}

/** Combine 1..N building facts in the same state, sorting unleveled buildings first so level >= N never looks like it applies to them. */
function pdxJoinBuildingFacts(factsList, suppressOwn = false) {
  if (factsList.length === 1) return pdxBuildingPhrase(factsList[0], suppressOwn);
  const sorted = [...factsList].sort((a, b) => Number(pdxIsUnleveledFact(b)) - Number(pdxIsUnleveledFact(a)));
  return sorted.map((f) => pdxBuildingPhrase(f, suppressOwn)).join(pdxZ(" 与 ", " and "));
}

/**
 * Check if an `any_scope_treaty` block asserts an active treaty article `X` granted to `ROOT`:
 *  - 1.9 / VC style: `any_scope_treaty = { binds = ROOT  any_scope_article = { has_type = X } }`
 *  - 1.15+ style:    `any_scope_treaty = { [binds = ROOT]  any_scope_article = { has_type = X  target_country = root } }`
 */
function pdxMatchRootTreatyArticle(block) {
  if (!block || block.kind !== "block" || block.key !== "any_scope_treaty") return null;
  const binds = block.children.find((c) => c.kind === "pair" && c.key === "binds" && c.op === "=" && /^root$/i.test(c.value));
  const art = block.children.find((c) => c.kind === "block" && c.key === "any_scope_article");
  if (!art) return null;
  const expectedTreatyKids = (binds ? 1 : 0) + 1;
  if (block.children.length !== expectedTreatyKids) return null;
  const typePair = art.children.find((c) => c.kind === "pair" && c.key === "has_type" && c.op === "=");
  const tgtRoot = art.children.find((c) => c.kind === "pair" && c.key === "target_country" && c.op === "=" && /^root$/i.test(c.value));
  if (!typePair) return null;
  const expectedArtKids = 1 + (tgtRoot ? 1 : 0);
  if (art.children.length !== expectedArtKids) return null;
  if (!binds && !tgtRoot) return null;
  return typePair.value;
}

function pdxIsNotThisRootGuard(node) {
  if (!node) return false;
  if (node.kind === "pair" && /^(this|owner)$/i.test(node.key) && node.op === "!=" && /^root$/i.test(node.value)) return true;
  if (node.kind === "block" && (node.key === "NOT" || node.key === "NOR") && node.children.length === 1) {
    const inner = node.children[0];
    return inner.kind === "pair" && /^this$/i.test(inner.key) && (inner.op === "=" || inner.op === "?=") && /^root$/i.test(inner.value);
  }
  return false;
}

/**
 * Special patterns inside `s:STATE_X = { any_scope_state = { ... } }`:
 *  1) Bombay Burmah: `owner = { [NOT = { this = root }]  OR = { any_scope_treaty(..., article=X)  top_overlord ?= { any_scope_treaty(..., article=X) } } }`
 *  2) NHM (Holland): `OR = { owner = root  owner = { relations:root >= X } }`
 */
function pdxTrySpecialRegionOwnerPattern(node, info, regionHtml, countPair, ctx) {
  if (countPair || info.incorporated !== null || info.coastal !== null || info.facets.length || info.traits.length || info.homelands.length) return null;
  if (info.rest.length !== 1) return null;
  const only = info.rest[0];
  const zh = pdxIsZh();

  // Pattern 1: treaty article from state owner or its top overlord
  if (only.kind === "block" && only.key === "owner") {
    const meaningfulOwnerKids = only.children.filter((c) => !pdxIsNotThisRootGuard(c));
    if (meaningfulOwnerKids.length === 1 && meaningfulOwnerKids[0].kind === "block" && meaningfulOwnerKids[0].key === "OR" && meaningfulOwnerKids[0].children.length === 2) {
      const [b1, b2] = meaningfulOwnerKids[0].children;
      const direct = b1.key === "any_scope_treaty" ? b1 : b2.key === "any_scope_treaty" ? b2 : null;
      const overlord = b1.key === "top_overlord" ? b1 : b2.key === "top_overlord" ? b2 : null;
      if (direct && overlord && overlord.kind === "block" && overlord.children.length === 1) {
        const a1 = pdxMatchRootTreatyArticle(direct);
        const a2 = pdxMatchRootTreatyArticle(overlord.children[0]);
        if (a1 && a1 === a2) {
          pdxMarkAll(only);
          const artPill = pdxPill("article", a1, ctx);
          return pdxLeaf(node, zh
            ? `从拥有全部或部分 ${regionHtml} 地域的国家或其最高宗主国获得了 ${artPill}`
            : `Has ${artPill} from a country owning all or part of ${regionHtml} (or its top overlord)`);
        }
      }
    }
  }

  // Pattern 2: owns a state in region OR has relations >= threshold with a country owning a state in region
  if (only.kind === "block" && only.key === "OR" && only.children.length === 2) {
    const ownPair = only.children.find((c) => c.kind === "pair" && c.key === "owner" && c.op !== "!=" && pdxIsRootRef(c.value));
    const relOwner = only.children.find((c) => c.kind === "block" && c.key === "owner" && c.children.length === 1 && c.children[0].kind === "pair" && c.children[0].key === "relations:root");
    if (ownPair && relOwner) {
      pdxMarkAll(only);
      const relPair = relOwner.children[0];
      const relText = pdxFormatRelationsThreshold(relPair.op, relPair.value);
      return pdxLeaf(node, zh
        ? `在 ${regionHtml} 地域拥有地区，或与在 ${regionHtml} 地域拥有地区的国家关系${relText}`
        : `Owns a state in ${regionHtml}, or has relations ${relText} with a country owning a state in ${regionHtml}`);
    }
  }
  return null;
}

function pdxTranslateStateScope(node, ctx, global, inRegion, regionHtml, extraOpts = {}) {
  const zh = pdxIsZh();
  const subjectScope = extraOpts.subjectScope || ""; // "selfOrSubject" | "selfOrAlly" | ""
  const presetGeoKey = extraOpts.geographicRegionKey || "";
  const countPair = pdxFindChildPair(node.children, "count");
  // inside s:STATE_X (or any_scope_state) the sentence already states ownership unless an OR tests owner alternatives
  if (inRegion || !global) {
    const ownerRoot = node.children.find((c) => c.kind === "pair" && c.key === "owner" && c.op !== "!=" && pdxIsRootRef(c.value) && !c.used);
    if (ownerRoot) ownerRoot.used = true;
  }
  const info = pdxStateFacets(node.children, ctx);

  if (inRegion && !subjectScope) {
    const special = pdxTrySpecialRegionOwnerPattern(node, info, regionHtml, countPair, ctx);
    if (special) return special;
  }

  // Pigeonhole rule (Ynchausti): OR of N >= 2 distinct `state_region`s + `count >= N` (or `= N`) on `any_scope_state`
  // Since a country can own at most 1 state per state_region, count >= N means EVERY listed region must qualify!
  let eachRegionHtml = "";
  if (!global && !inRegion && !subjectScope && countPair && (countPair.op === ">=" || countPair.op === "=" || countPair.op === "==") && info.facets.length === 1 && info.facets[0].rule.kind === "state") {
    const distinctKeys = new Set(info.facets[0].nodes.map((n) => pdxStripPrefix(n.value)));
    if (distinctKeys.size >= 2 && Number(countPair.value) === distinctKeys.size) {
      eachRegionHtml = info.regionFlow(info.facets[0].nodes, info.facets[0].rule, zh ? " 和 " : " and ");
      info.facets.length = 0;
    }
  }

  // Multiple `state_region`s with `count < N` on owned states (e.g. Gran Azucarera: 3 Cuba regions, count >= 2): "[A] [B] [C] 中，…"
  let amongRegionsHtml = "";
  if (!global && !eachRegionHtml && !inRegion && countPair && info.facets.length === 1 && info.facets[0].rule.kind === "state" && info.facets[0].nodes.length >= 2) {
    amongRegionsHtml = info.regionFlow(info.facets[0].nodes, info.facets[0].rule, " ");
    info.facets.length = 0;
  }

  // A lone state_region facet reads best as "in [STATE] owns ..." on owned states (`!global`);
  // for global `any_state`, keep `state_region` as a location facet unless every child is a country-held building (`levels_owned_by_country`)
  let globalSingleRegionHtml = "";
  if (!inRegion && info.facets.length === 1 && info.facets[0].rule.kind === "state" && info.facets[0].nodes.length === 1) {
    if (!global) {
      inRegion = true;
      regionHtml = info.regionFlow(info.facets[0].nodes, info.facets[0].rule);
      info.facets.length = 0;
    } else {
      // Peek without consuming yet; if it's pure country-held buildings we consume it below
      globalSingleRegionHtml = pdxPill("state", info.facets[0].nodes[0].value, ctx);
    }
  }
  const stateCtx = pdxChildCtx(ctx, "state");

  // 1) custom_tooltip { text any_scope_building } only re-states the building test: unwrap when levels agree
  // 2) OR = { any_scope_building{type=A, lvl=L}  any_scope_building{type=B, lvl=L} } -> single merged building block
  info.rest = info.rest.map((child) => {
    if (child.kind === "block" && child.key === "custom_tooltip" && !child.used) {
      const kids = child.children.filter((c) => !(c.kind === "pair" && c.key === "text"));
      if (kids.length === 1 && kids[0].kind === "block" && kids[0].key === "any_scope_building") {
        const textKey = child.children.find((c) => c.kind === "pair" && c.key === "text")?.value || "";
        const said = textKey.match(/at_least_(\d+)_levels/);
        const real = kids[0].children.find((c) => c.kind === "pair" && (c.key === "level" || c.key === "levels"));
        if (said && real && real.op === ">=" && real.value === said[1]) {
          child.used = true;
          child.children.filter((c) => c.kind === "pair" && c.key === "text").forEach((c) => { c.used = true; });
          return kids[0];
        }
      }
      return child;
    }
    if (child.kind === "block" && child.key === "OR" && !child.used && child.children.length >= 2 && child.children.every((b) => b.kind === "block" && b.key === "any_scope_building")) {
      // Probe without mutating unless all branches share identical level/own/occ
      const parsed = child.children.map((b) => {
        const types = b.children.filter((c) => c.kind === "pair" && c.key === "is_building_type" && c.op === "=");
        const lvls = b.children.filter((c) => c.kind === "pair" && (c.key === "level" || c.key === "levels"));
        const other = b.children.filter((c) => !types.includes(c) && !lvls.includes(c));
        if (types.length !== 1 || lvls.length > 1 || other.length) return null;
        return { typePair: types[0], lvl: lvls[0] ? { op: lvls[0].op, value: lvls[0].value } : null };
      });
      if (parsed.every(Boolean) && parsed.every((p) => pdxSameLevelSpec(p.lvl, parsed[0].lvl))) {
        pdxMarkAll(child);
        const synChildren = [
          { kind: "block", key: "OR", op: "=", children: parsed.map((p) => ({ kind: "pair", key: "is_building_type", op: "=", value: p.typePair.value, used: false })), used: false },
          ...(parsed[0].lvl ? [{ kind: "pair", key: "level", op: parsed[0].lvl.op, value: parsed[0].lvl.value, used: false }] : []),
        ];
        return { kind: "block", key: "any_scope_building", op: "=", children: synChildren, line: child.line, endLine: child.endLine, used: false };
      }
    }
    return child;
  });

  // Convert standalone `has_building = X` into a synthetic unleveled building block, or mark it redundant ONLY if X is already guaranteed to exist (>= 1 / > / = >=1)
  const guaranteedBuildingKeys = new Set();
  info.rest.filter((c) => c.kind === "block" && c.key === "any_scope_building").forEach((block) => {
    const lvls = block.children.filter((c) => c.kind === "pair" && (c.key === "level" || c.key === "levels"));
    const guaranteesPresence = lvls.every((l) => (l.op === ">=" || l.op === ">" || l.op === "=" || l.op === "==") && Number(l.value) >= 1);
    if (guaranteesPresence) {
      block.children.filter((c) => c.kind === "pair" && c.key === "is_building_type" && c.op === "=").forEach((c) => guaranteedBuildingKeys.add(c.value));
    }
  });
  const hasOtherNonBuilding = info.rest.some((c) => !(c.kind === "block" && c.key === "any_scope_building") && !(c.kind === "pair" && c.key === "has_building" && c.op === "="));
  if (!hasOtherNonBuilding) {
    // Peek whether all existing any_scope_building blocks are simple before mutating `has_building`
    const canFlattenAll = info.rest.filter((c) => c.kind === "block" && c.key === "any_scope_building").every((b) => {
      return b.children.every((ch) => (ch.kind === "pair" && ["is_building_type", "level", "levels", "occupancy"].includes(ch.key))
        || (ch.kind === "block" && ch.key === "OR" && ch.children.every((x) => x.kind === "pair" && x.key === "is_building_type" && x.op === "="))
        || (ch.kind === "block" && ch.key === "levels_owned_by_country" && ch.children.every((x) => x.kind === "pair" && (x.key === "value" || (x.key === "target" && pdxIsRootRef(x.value))))));
    });
    if (canFlattenAll) {
      info.rest = info.rest.flatMap((child) => {
        if (child.kind === "pair" && child.key === "has_building" && child.op === "=" && !child.used) {
          child.used = true;
          if (guaranteedBuildingKeys.has(child.value)) return [];
          return [{ kind: "block", key: "any_scope_building", op: "=", children: [{ kind: "pair", key: "is_building_type", op: "=", value: child.value, used: false }], line: child.line, endLine: child.endLine, used: false }];
        }
        return [child];
      });
    }
  }

  // Collect all building blocks when no other complex child remains -> single combined sentence!
  const buildingBlocks = info.rest.filter((c) => c.kind === "block" && c.key === "any_scope_building");
  const otherRest = info.rest.filter((c) => !buildingBlocks.includes(c));
  let buildingFactsList = null;
  if (buildingBlocks.length >= 1 && !otherRest.length) {
    const probed = buildingBlocks.map((b) => pdxBuildingFacts(b, stateCtx));
    if (probed.every(Boolean)) {
      buildingBlocks.forEach((b) => { b.used = true; });
      buildingFactsList = probed;
    } else {
      // Roll back `used` on sibling building blocks so the fallback group translates every child cleanly
      probed.forEach((f) => { if (f?.touched) f.touched.forEach((n) => { n.used = false; }); });
    }
  }

  // If global `any_state` is pure country-held buildings in a single named region (VC Massey-Harris / Ricordi), consume that region into `inRegion`
  if (global && globalSingleRegionHtml && buildingFactsList && !presetGeoKey && buildingFactsList.every((f) => f.own) && !countPair && info.incorporated === null && info.coastal === null) {
    inRegion = true;
    regionHtml = info.regionFlow(info.facets[0].nodes, info.facets[0].rule);
    info.facets.length = 0;
  }

  const facetParts = pdxFacetPhrase(info, ctx);
  const zeroCount = pdxIsZeroCountPair(countPair);
  const countText = countPair && !zeroCount ? pdxCountPhrase(countPair, Boolean(ctx?.company)) : "";
  const isPluralEn = Boolean(countPair || eachRegionHtml || amongRegionsHtml);
  const adjObj = pdxStateAdjective(info, ctx, isPluralEn);
  const adjZh = zh ? adjObj : "";
  const adjEnPre = !zh ? adjObj.pre : "";
  const adjEnPost = !zh ? adjObj.post : "";

  const whereParts = [];
  if (presetGeoKey) {
    const geoPill = pdxPill("geographicRegion", presetGeoKey, ctx);
    whereParts.push(zh ? `${geoPill} 地理区域内` : `in the ${geoPill} geographic region`);
  }
  whereParts.push(...facetParts);
  const where = whereParts.join(zh ? "，且" : " and ");
  const whereLead = where ? (zh ? `${where}，` : `${where}, `) : "";

  const subjectOwnerZh = subjectScope === "selfOrSubject"
    ? "本国 / 本国的附属国 / 本国附属国的附属国 "
    : subjectScope === "selfOrAlly"
      ? "本国或任一盟友"
      : global ? "" : ctx.scope === "allyCountry" ? "该同盟国" : ctx.scope === "subjectCountry" ? "该附属国" : ctx.scope === "foreignCountry" ? "该国" : "本国";
  const subjectOwnerEn = subjectScope === "selfOrSubject"
    ? "of this country or its subjects (including sub-subjects)"
    : subjectScope === "selfOrAlly"
      ? "of this country or an ally"
      : global ? "" : ctx.scope === "allyCountry" ? "of that ally" : ctx.scope === "subjectCountry" ? "of that subject" : ctx.scope === "foreignCountry" ? "of that country" : "of this country";
  const whoActorZh = subjectScope === "selfOrSubject"
    ? "本国 / 本国的附属国 / 本国附属国的附属国"
    : subjectScope === "selfOrAlly"
      ? "本国或任一盟友"
      : ctx.scope === "allyCountry" ? "该同盟国" : ctx.scope === "subjectCountry" ? "该附属国" : ctx.scope === "foreignCountry" ? "该国" : "本国";
  const whoActorEn = subjectScope === "selfOrSubject"
    ? "This country or its subjects (including sub-subjects)"
    : subjectScope === "selfOrAlly"
      ? "This country or an ally"
      : ctx.scope === "allyCountry" ? "That ally" : ctx.scope === "subjectCountry" ? "That subject" : ctx.scope === "foreignCountry" ? "That country" : "This country";
  const whoVerbEn = subjectScope ? "own" : "owns";

  if (buildingFactsList) {
    // VC Massey-Harris / Ricordi / Budapest Mill / United Fruit: `any_state` (global) where every building has `levels_owned_by_country = { target = ROOT ... }`
    const allCountryHeldGlobal = global && buildingFactsList.every((f) => f.own);
    if (allCountryHeldGlobal && !countPair && info.incorporated === null && info.coastal === null) {
      if (inRegion && !adjZh && !adjEnPre && !adjEnPost) {
        const heldPhrase = pdxJoinBuildingFacts(buildingFactsList, true);
        return pdxLeaf(node, zh
          ? `${whereLead}本国在 ${regionHtml} 持有${heldPhrase}`
          : `${whereLead}This country holds, in ${regionHtml}, ${heldPhrase}`);
      }
      if (presetGeoKey && !facetParts.length && !adjZh && !adjEnPre && !adjEnPost) {
        const geoPill = pdxPill("geographicRegion", presetGeoKey, ctx);
        const heldPhrase = pdxJoinBuildingFacts(buildingFactsList, true);
        return pdxLeaf(node, zh
          ? `本国在 ${geoPill} 地理区域内任一地区持有${heldPhrase}`
          : `This country holds ${heldPhrase} in any state in the ${geoPill} geographic region`);
      }
      const heldWithOwn = pdxJoinBuildingFacts(buildingFactsList, false);
      return pdxLeaf(node, zh
        ? `${whereLead}任一${adjZh}地区有${heldWithOwn}`
        : `${whereLead}any ${adjEnPre}state${adjEnPost} has ${heldWithOwn}`);
    }

    const phrase = pdxJoinBuildingFacts(buildingFactsList, false);
    if (eachRegionHtml) {
      const extraAdjZh = adjZh ? `（${adjZh}地区）` : "";
      const extraAdjEn = (adjEnPre || adjEnPost) ? ` (in ${adjEnPre}states${adjEnPost})` : "";
      return pdxLeaf(node, zh
        ? `${whereLead}${eachRegionHtml} 分别有${phrase}${extraAdjZh}`
        : `${whereLead}${eachRegionHtml} each have ${phrase}${extraAdjEn}`);
    }
    if (amongRegionsHtml) {
      return pdxLeaf(node, zh
        ? `${amongRegionsHtml} 中，${subjectOwnerZh}${countText}${adjZh}地区有${phrase}`
        : `Among ${amongRegionsHtml}, ${countText}${adjEnPre}states${subjectOwnerEn ? ` ${subjectOwnerEn}` : ""}${adjEnPost} have ${phrase}`);
    }
    if (!global && inRegion && !countPair && !subjectScope) {
      const extra = adjZh && info.incorporated === null ? `${adjZh}地区中的` : "";
      const regKey = node.children.find((c) => c.kind === "pair" && c.key === "state_region")?.value;
      const cleanReg = regKey ? pdxStripPrefix(regKey) : "";
      return pdxLeaf(node, `${whereLead}${pdxRegionOwnsLead(regionHtml, info.incorporated)}${extra}${phrase}`, "", {
        ...(info.incorporated === true && cleanReg && ctx.scope === "country" ? { impliesIncorporatedRegion: cleanReg } : {}),
      });
    }
    const regionWhere = inRegion ? (zh ? `${regionHtml} 地域内，` : `in the ${regionHtml} state region, `) : "";
    const anyWord = subjectScope === "selfOrSubject" ? "任意" : "任一";
    if (zh) {
      if (subjectScope === "selfOrSubject") {
        const locNoInner = facetParts.map((p) => p.replace(/内$/, "")).join("、");
        const locPart = inRegion ? `在 ${regionHtml} 地域` : locNoInner ? `在 ${locNoInner} ` : "";
        return pdxLeaf(node, `${subjectOwnerZh}${locPart}${countText || "任意"}${adjZh}地区有${phrase}`);
      }
      return pdxLeaf(node, `${whereLead}${regionWhere}${subjectOwnerZh}${countText || anyWord}${adjZh}地区有${phrase}`);
    }
    // English: put `of this country` right after `state(s)` BEFORE `that is/are ...` / `with the ... trait`
    return pdxLeaf(node, `${whereLead}${regionWhere}${countText || "any "}${adjEnPre}state${countText ? "s" : ""}${subjectOwnerEn ? ` ${subjectOwnerEn}` : ""}${adjEnPost} ${countText ? "have" : "has"} ${phrase}`);
  }
  if (!info.rest.length) {
    if (eachRegionHtml) {
      return pdxLeaf(node, zh
        ? `${whereLead}本国在 ${eachRegionHtml} 均拥有${adjZh}地区`
        : `${whereLead}This country owns ${adjEnPre}states${adjEnPost} in each of ${eachRegionHtml}`);
    }
    if (amongRegionsHtml) {
      if (zeroCount) {
        return pdxLeaf(node, zh
          ? `${amongRegionsHtml} 中，${whoActorZh}不拥有任何${adjZh}地区`
          : `Among ${amongRegionsHtml}, ${whoActorEn.toLowerCase()} ${subjectScope ? "own" : "owns"} no ${adjEnPre}states${adjEnPost}`);
      }
      return pdxLeaf(node, zh
        ? `${amongRegionsHtml} 中，${whoActorZh}拥有${countText}${adjZh}地区`
        : `Among ${amongRegionsHtml}, ${whoActorEn.toLowerCase()} ${whoVerbEn} ${countText}${adjEnPre}states${adjEnPost}`);
    }
    if (global) {
      const regLeadZh = inRegion ? `在 ${regionHtml} ` : "";
      const regTailEn = inRegion ? ` in ${regionHtml}` : "";
      if (zeroCount) {
        return pdxLeaf(node, zh
          ? `${whereLead}${regLeadZh}不存在任何${adjZh}地区`
          : `${whereLead}there are no ${adjEnPre}states${adjEnPost}${regTailEn}`);
      }
      return pdxLeaf(node, zh
        ? `${whereLead}${regLeadZh}存在${countText || "任意"}${adjZh}地区`
        : `${whereLead}there ${countText ? "are " : "is "}${countText || "any "}${adjEnPre}state${countText ? "s" : ""}${adjEnPost}${regTailEn}`);
    }
    if (inRegion) {
      const regKey = node.children.find((c) => c.kind === "pair" && c.key === "state_region")?.value;
      const cleanReg = regKey ? pdxStripPrefix(regKey) : "";
      if (info.incorporated === true && !countPair && info.coastal === null && !info.traits.length && !info.homelands.length && !whereLead && !subjectScope) {
        return pdxLeaf(node, zh ? `${regionHtml} 已整合` : `${regionHtml} is incorporated`, "", {
          ...(ctx.scope === "country" ? { pureIncorporatedRegion: cleanReg } : {}),
        });
      }
      if (zeroCount) {
        return pdxLeaf(node, zh
          ? `${whereLead}${whoActorZh}在 ${regionHtml} 不拥有任何${adjZh}地区`
          : `${whereLead}${whoActorEn} ${whoVerbEn} no ${adjEnPre}states${adjEnPost} in ${regionHtml}`);
      }
      return pdxLeaf(node, zh
        ? `${whereLead}${whoActorZh}在 ${regionHtml} 拥有${countText || "任意"}${adjZh}地区`
        : `${whereLead}${whoActorEn} ${whoVerbEn} ${countText || "any "}${adjEnPre}state${countText ? "s" : ""}${adjEnPost} in ${regionHtml}`);
    }
    if (zeroCount) {
      return pdxLeaf(node, zh
        ? `${whereLead}${whoActorZh}不拥有任何${adjZh}地区`
        : `${whereLead}${whoActorEn.toLowerCase()} ${whoVerbEn} no ${adjEnPre}states${adjEnPost}`);
    }
    return pdxLeaf(node, zh
      ? `${whereLead}${whoActorZh}拥有${countText || "任意"}${adjZh}地区`
      : `${whereLead}${whoActorEn.toLowerCase()} ${whoVerbEn} ${countText || "any "}${adjEnPre}state${countText ? "s" : ""}${adjEnPost}`);
  }
  // not compact: group with the remaining conditions (preserve eachRegionHtml / amongRegionsHtml / inRegion / subjectScope!)
  const inner = pdxRunStatements(info.rest, stateCtx, "and");
  const lead = [];
  if (info.incorporated !== null) lead.push(pdxLeaf(node, info.incorporated ? zh ? "该地区为<strong>已整合地区</strong>" : "State is <strong>incorporated</strong>" : zh ? "该地区为<strong>未整合地区</strong>" : "State is <strong>unincorporated</strong>"));
  if (info.coastal !== null) lead.push(pdxLeaf(node, info.coastal ? zh ? "该地区为沿海地区" : "State is coastal" : zh ? "该地区为内陆地区" : "State is inland"));
  info.traits.forEach((t) => lead.push(pdxLeaf(t, zh ? `拥有地区特质 ${pdxPill("stateTrait", t.value, ctx)}` : `Has state trait ${pdxPill("stateTrait", t.value, ctx)}`)));
  info.homelands.forEach((h) => lead.push(pdxLeaf(h, zh ? `为 ${pdxPill("culture", h.value, ctx)} 的本土地区` : `Is a homeland of ${pdxPill("culture", h.value, ctx)}`)));
  if (eachRegionHtml) {
    lead.unshift(pdxLeaf(node, zh ? `位于 ${eachRegionHtml}（各地域均需满足）` : `In each of ${eachRegionHtml}`));
  } else if (amongRegionsHtml) {
    lead.unshift(pdxLeaf(node, zh ? `位于 ${amongRegionsHtml} 任一地域` : `Located in any of ${amongRegionsHtml}`));
  }
  const regionPlaceZh = inRegion ? `在 ${regionHtml} ` : "";
  const regionPlaceEn = inRegion ? `in ${regionHtml} ` : "";
  const subject = global
    ? (zh ? `${regionPlaceZh}${zeroCount ? "不存在" : "存在"}` : (inRegion ? `${whereLead ? "in" : "In"} ${regionHtml}, there are ${zeroCount ? "no " : ""}` : `There are ${zeroCount ? "no " : ""}`))
    : (zh ? `${whoActorZh}${regionPlaceZh}${zeroCount ? "不拥有" : "拥有"}` : `${whoActorEn} ${whoVerbEn} ${zeroCount ? "no " : ""}${regionPlaceEn}`);
  const head = zh
    ? `${whereLead}${subject}${zeroCount ? "任何" : (countText || "任意")}地区满足：`
    : `${whereLead}${subject}${zeroCount ? "states" : `${countText || "any "}state(s)`} satisfying:`;
  return pdxGroup(zh ? "地区" : "State", head, [...lead, ...inner], { ...(zeroCount ? { tone: "neg" } : {}), line: node.line, endLine: node.endLine });
}

function pdxTranslateTreaty(node, ctx) {
  const zh = pdxIsZh();
  const binds = pdxFindChildPair(node.children, "binds");
  const articleBlocks = node.children.filter((c) => c.kind === "block" && c.key === "any_scope_article" && !c.used);
  const articles = [];
  let simple = articleBlocks.length > 0;
  for (const block of articleBlocks) {
    const hasType = block.children.find((c) => c.kind === "pair" && c.key === "has_type" && c.op === "=");
    const srcPair = block.children.find((c) => c.kind === "pair" && c.key === "source_country" && c.op === "=");
    const tgtPair = block.children.find((c) => c.kind === "pair" && c.key === "target_country" && c.op === "=");
    const expectedLen = (hasType ? 1 : 0) + (srcPair ? 1 : 0) + (tgtPair ? 1 : 0);
    if (!hasType || block.children.length !== expectedLen) { simple = false; break; }
    articles.push({ block, hasType, srcPair, tgtPair });
  }
  if (simple && articles.length) {
    articles.forEach(({ block, hasType, srcPair, tgtPair }) => {
      block.used = true;
      hasType.used = true;
      if (srcPair) srcPair.used = true;
      if (tgtPair) tgtPair.used = true;
    });
    const pills = articles.map(({ hasType, srcPair, tgtPair }) => {
      const artPill = pdxPill("article", hasType.value, ctx);
      const quals = [];
      if (srcPair) quals.push(pdxZ(`来源国：${pdxCountryRefHtml(srcPair.value, ctx)}`, `from ${pdxCountryRefHtml(srcPair.value, ctx)}`));
      if (tgtPair) quals.push(pdxZ(`目标国：${pdxCountryRefHtml(tgtPair.value, ctx)}`, `to ${pdxCountryRefHtml(tgtPair.value, ctx)}`));
      return quals.length ? `${artPill}${pdxZ(`（${quals.join("，")}）`, ` (${quals.join(", ")})`)}` : artPill;
    }).join(" ");
    const leftover = node.children.filter((c) => !c.used);
    if (!leftover.length) {
      const partner = binds ? pdxCountryRefHtml(binds.value, ctx) : "";
      return pdxLeaf(node, zh
        ? `${partner ? `与 ${partner} ` : ""}存在包含条款 ${pills} 的外交条约`
        : `${partner ? `Has a treaty with ${partner} ` : "Has a treaty "}containing article ${pills}`);
    }
    const inner = pdxRunStatements(leftover, pdxChildCtx(ctx, "treaty"), "and");
    return pdxGroup(zh ? "条约" : "Treaty", zh ? `${binds ? `与 ${pdxCountryRefHtml(binds.value, ctx)} ` : ""}存在包含条款 ${pills} 的条约，且：` : `Treaty${binds ? ` with ${pdxCountryRefHtml(binds.value, ctx)}` : ""} containing ${pills}, and:`, inner);
  }
  const inner = pdxRunStatements(node.children, pdxChildCtx(ctx, "treaty"), "and");
  return pdxGroup(zh ? "条约" : "Treaty", zh ? `${binds ? `与 ${pdxCountryRefHtml(binds.value, ctx)} ` : ""}存在生效的外交条约满足：` : `Has an active treaty${binds ? ` with ${pdxCountryRefHtml(binds.value, ctx)}` : ""} satisfying:`, inner);
}

/** The `level` / `levels` pair of the first any_scope_building inside a custom_tooltip, if any. */
function pdxFindRealLevel(node) {
  const block = (node.children || []).find((c) => c.kind === "block" && c.key === "any_scope_building");
  return block?.children.find((c) => c.kind === "pair" && (c.key === "level" || c.key === "levels")) || null;
}

function pdxIsPureVariableNodes(nodes) {
  if (!nodes || !nodes.length) return true;
  return nodes.every((c) => {
    if (c.kind === "pair") {
      return c.key === "has_variable" || c.key === "has_global_variable" || c.key === "has_variable_list";
    }
    if (c.kind === "block") {
      if (c.key === "has_variable" || c.key === "has_global_variable") return true;
      if (c.key === "AND" || c.key === "OR" || c.key === "NOT" || c.key === "NOR" || c.key === "NAND" || c.key === "hidden_trigger") {
        return pdxIsPureVariableNodes(c.children);
      }
    }
    return false;
  });
}

function pdxCollectDirectVarSourcePairs(nodes, selfEntityKey = "") {
  const out = [];
  const walk = (list) => {
    for (const c of list || []) {
      if (c.kind === "pair" && (c.key === "has_variable" || c.key === "has_global_variable" || c.key === "set_variable" || c.key === "set_global_variable")) {
        out.push(...pdxLookupVarSources(c.value, selfEntityKey));
      } else if (c.kind === "block") {
        if (c.key === "has_variable" || c.key === "has_global_variable" || c.key === "set_variable" || c.key === "set_global_variable" || c.key === "change_variable" || c.key === "change_global_variable") {
          const np = c.children.find((k) => k.kind === "pair" && k.key === "name");
          if (np) out.push(...pdxLookupVarSources(np.value, selfEntityKey));
        } else {
          walk(c.children);
        }
      }
    }
  };
  walk(nodes);
  return out;
}

function pdxTranslateCustomTooltip(node, ctx) {
  const zh = pdxIsZh();
  const textPair = pdxFindChildPair(node.children, "text");
  const key = textPair?.value || "";
  // "…at_least_N_levels…" tooltips only stand in for the real test when they agree with it;
  // otherwise the real condition is translated so the actual number is never hidden
  const said = key.match(/at_least_(\d+)_levels/);
  const realLevel = said ? pdxFindRealLevel(node) : null;
  const disagrees = said && realLevel && !(realLevel.op === ">=" && realLevel.value === said[1]);
  const entry = disagrees ? null : PDX_CUSTOM_TOOLTIP_MAP[key];
  if (disagrees) {
    const innerAll = pdxRunStatements(node.children, ctx, "and");
    return innerAll.length === 1 ? innerAll[0] : pdxGroup(zh ? "条件" : "All of", zh ? "同时满足以下条件：" : "All of the following:", innerAll);
  }
  if (entry) {
    // the tooltip text is what the player reads; its inner triggers stay visible in the annotated / raw views
    node.children.forEach(pdxMarkAll);
    const pill = entry.pill ? pdxPill(entry.pill[0], entry.pill[1], ctx) : "";
    return pdxLeaf(node, zh ? entry.zh.replace("{pill}", pill) : entry.en.replace("{pill}", pill), "", { tooltip: true });
  }
  const restNodes = node.children.filter((c) => !c.used);
  const hasInnerChildren = restNodes.length > 0;
  const text = hasInnerChildren && pdxIsDynamicLoc(key) ? "" : pdxLoc(key);
  if (text) {
    if (ctx?.richTooltipLinks) {
      if (ctx.expandLogicTooltips && hasInnerChildren && !pdxIsPureVariableNodes(restNodes)) {
        const innerLogic = pdxRunStatements(restNodes, ctx, "and");
        if (innerLogic.length === 1) return innerLogic[0];
        if (innerLogic.length > 1) {
          return pdxGroup(
            zh ? "条件" : "All of",
            zh ? "同时满足以下条件：" : "All of the following:",
            innerLogic,
            { line: node.line, endLine: node.endLine },
          );
        }
      }
      const entityPairs = [
        ...pdxLookupLocEntities(key),
        ...pdxExtractAstEntityPairs(restNodes, ctx.selfEntityKey),
      ];
      const linked = pdxLinkifyTextWithEntitiesHtml(text, entityPairs, ctx);
      const varNote = pdxRelatedPillsNoteHtml(pdxCollectDirectVarSourcePairs(restNodes, ctx.selfEntityKey), ctx, linked.matchedIds);
      node.children.forEach(pdxMarkAll);
      return pdxLeaf(node, `${linked.html}${varNote}`, "", { tooltip: true });
    }
    node.children.forEach(pdxMarkAll);
    return pdxLeaf(node, pdxEsc(text), "", { tooltip: true });
  }
  const inner = pdxRunStatements(node.children, ctx, "and");
  if (inner.length === 1) return inner[0];
  if (inner.length > 1) {
    const isEff = ctx.mode === "effect";
    return pdxGroup(
      isEff ? (zh ? "效果" : "Effects") : (zh ? "条件" : "All of"),
      isEff ? (zh ? "执行以下效果：" : "Apply the following:") : (zh ? "同时满足以下条件：" : "All of the following:"),
      inner,
      { line: node.line, endLine: node.endLine },
    );
  }
  const fallbackText = pdxLoc(key);
  if (fallbackText) {
    if (ctx?.richTooltipLinks) {
      const linked = pdxLinkifyTextWithEntitiesHtml(fallbackText, pdxLookupLocEntities(key), ctx);
      return pdxLeaf(node, linked.html, "", { tooltip: true });
    }
    return pdxLeaf(node, pdxEsc(fallbackText), "", { tooltip: true });
  }
  if (key) return pdxLeaf(node, pdxCode(key));
  return null;
}

/**
 * Extract `{ regionKey, inc }` if `node` is a pure state-presence check in a single named region:
 *  - `any_scope_state = { state_region = s:STATE_X [is_incorporated = yes] [owner = root] }`
 *  - `s:STATE_X = { any_scope_state = { [is_incorporated = yes] [owner = root] } }`
 */
function pdxMatchSimpleRegionState(node) {
  if (!node || node.kind !== "block" || node.used) return null;
  let stateBlock = null;
  let regionKey = "";
  if (node.key === "any_scope_state") {
    stateBlock = node;
  } else if (node.key.startsWith("s:") && node.children.length === 1 && node.children[0].kind === "block" && node.children[0].key === "any_scope_state") {
    regionKey = pdxStripPrefix(node.key);
    stateBlock = node.children[0];
  } else {
    return null;
  }
  let inc = false;
  for (const c of stateBlock.children) {
    if (c.kind === "pair" && c.key === "state_region" && c.op === "=" && !regionKey) {
      regionKey = pdxStripPrefix(c.value);
    } else if (c.kind === "pair" && c.key === "is_incorporated" && c.op === "=" && c.value === "yes") {
      inc = true;
    } else if (c.kind === "pair" && c.key === "owner" && c.op === "=" && pdxIsRootRef(c.value)) {
      // implicit root ownership
    } else {
      return null;
    }
  }
  return regionKey ? { regionKey, inc } : null;
}

/** Flatten composite OR / NOR patterns across scopes (subject/ally symmetry, multi-region incorporated OR, etc.). */
function pdxTryCompositeOrNor(node, ctx, isNor) {
  const kids = (node.children || []).filter((c) => !c.used);
  if (kids.length < 2) return null;
  const zh = pdxIsZh();

  // 0) Province-group ownership shortcuts (`OR`/`NOR` over every `p:xHEX.state.owner = this` in Kurils / Sakhalin)
  if (kids.every((c) => c.kind === "pair" && /^p:(x[0-9a-f]+)\.state\.owner$/i.test(c.key) && (c.op === "=" || c.op === "?=") && /^(this|root|owner)$/i.test(c.value))) {
    const idSet = new Set(kids.map((c) => c.key.match(/^p:(x[0-9a-f]+)\.state\.owner$/i)[1].toLowerCase()));
    const hitGroup = PDX_PROVINCE_GROUPS.find((g) => g.ids.size === idSet.size && [...idSet].every((id) => g.ids.has(id)));
    if (hitGroup) {
      kids.forEach(pdxMarkAll);
      return pdxLeaf(
        node,
        isNor
          ? (zh ? `未控制${hitGroup.zh}的任何地块` : `Does not control any province in ${hitGroup.en}`)
          : (zh ? `控制${hitGroup.zh}的任一地块` : `Controls any province in ${hitGroup.en}`),
      );
    }
  }

  // 1) NOR = { country_has_primary_culture = X   any_scope_ally = { country_has_primary_culture = X } }  (National Iranian Oil)
  //    OR  = { country_has_primary_culture = X   any_scope_ally = { country_has_primary_culture = X } }  (Anglo-Persian Oil / Perskhlopok)
  if (kids.length === 2) {
    const culPair = kids.find((c) => c.kind === "pair" && c.key === "country_has_primary_culture" && c.op === "=");
    const allyBlock = kids.find((c) => c.kind === "block" && c.key === "any_scope_ally" && c.children.length === 1 && c.children[0].kind === "pair" && c.children[0].key === "country_has_primary_culture" && c.children[0].op === "=");
    if (culPair && allyBlock && pdxStripPrefix(culPair.value) === pdxStripPrefix(allyBlock.children[0].value)) {
      kids.forEach(pdxMarkAll);
      const culPill = pdxPill("culture", culPair.value, ctx);
      if (isNor) {
        return pdxLeaf(node, zh
          ? `本国主流文化不含 ${culPill}，且不与主流文化包含 ${culPill} 的国家结盟`
          : `Neither this country nor any of its allies has ${culPill} as a primary culture`);
      }
      return pdxLeaf(node, zh
        ? `本国或任一盟友的主流文化包含 ${culPill}`
        : `This country or an ally has ${culPill} as a primary culture`);
    }

    // 2) OR = { any_subject_or_below = { any_scope_state = { ... } }   any_scope_state = { ... } }  (Russian-American / CCCI)
    //    Only merge when neither branch uses `count` (a per-polity count is stricter than a cross-empire sum) or `prev`/`this`/`from`
    if (!isNor) {
      const safeForCrossScopeMerge = (stateNode) => {
        if (stateNode.children.some((c) => c.kind === "pair" && c.key === "count")) return false;
        return !/\b(prev|this|from)\b/i.test(pdxAstSignature(stateNode));
      };
      const subBlock = kids.find((c) => c.kind === "block" && c.key === "any_subject_or_below" && c.children.length === 1 && c.children[0].kind === "block" && c.children[0].key === "any_scope_state");
      const selfState = kids.find((c) => c.kind === "block" && c.key === "any_scope_state");
      if (subBlock && selfState && safeForCrossScopeMerge(selfState) && pdxAstSignature(subBlock.children[0]) === pdxAstSignature(selfState)) {
        pdxMarkAll(subBlock);
        selfState.used = true;
        return pdxTranslateStateScope(selfState, ctx, false, false, "", { subjectScope: "selfOrSubject" });
      }

      // 3) OR = { any_scope_state = { ... }   any_scope_ally = { any_scope_state = { ... } } }  (Moscow Irrigation)
      const allyState = kids.find((c) => c.kind === "block" && c.key === "any_scope_ally" && c.children.length === 1 && c.children[0].kind === "block" && c.children[0].key === "any_scope_state");
      if (allyState && selfState && safeForCrossScopeMerge(selfState) && pdxAstSignature(allyState.children[0]) === pdxAstSignature(selfState)) {
        pdxMarkAll(allyState);
        selfState.used = true;
        return pdxTranslateStateScope(selfState, ctx, false, false, "", { subjectScope: "selfOrAlly" });
      }
    }
  }

  // 4) OR of 2+ simple region state checks (Ralli Brothers / Stabilimento Tecnico):
  //    e.g. OR = { any_scope_state={state_region=A is_incorporated=yes}  any_scope_state={state_region=B is_incorporated=yes} }
  if (!isNor) {
    const matched = kids.map(pdxMatchSimpleRegionState);
    if (matched.every(Boolean) && matched.every((m) => m.inc === matched[0].inc)) {
      kids.forEach(pdxMarkAll);
      const pills = matched.map((m) => pdxPill("state", `s:${m.regionKey}`, ctx));
      if (matched[0].inc) {
        return pdxLeaf(node, zh
          ? `${pills.join(" 或 ")} 已整合`
          : `${pills.join(" or ")} is incorporated`);
      }
      return pdxLeaf(node, zh
        ? `本国在 ${pills.join(" 或 ")} 拥有任意地区`
        : `This country owns any state in ${pills.join(" or ")}`);
    }
  }
  return null;
}

function pdxNotItems(node, ctx) {
  const composite = pdxTryCompositeOrNor(node, ctx, true);
  if (composite) return composite;
  const activeKids = (node.children || []).filter((c) => !c.used);
  if (activeKids.length === 1 && activeKids[0].kind === "block") {
    const onlyKey = activeKids[0].key;
    if (onlyKey === "AND" || onlyKey === "and") {
      activeKids[0].used = true;
      const res = pdxTranslateNandBlock(activeKids[0], ctx);
      return res ? { ...res, line: node.line, endLine: node.endLine } : null;
    }
    if (onlyKey === "OR" || onlyKey === "or") {
      activeKids[0].used = true;
      const res = pdxNotItems(activeKids[0], ctx);
      return res ? { ...res, line: node.line, endLine: node.endLine } : null;
    }
  }
  const zh = pdxIsZh();
  const inner = pdxRunStatements(node.children, ctx, "nor");
  if (!inner.length) return null;
  if (inner.length === 1) return pdxNegateItem(inner[0]);
  // several children: none of them may hold
  return pdxGroup(zh ? "均不" : "None", zh ? "以下条件<strong>均不成立</strong>：" : "<strong>None</strong> of the following:", inner, { tone: "neg", line: node.line, endLine: node.endLine });
}

function pdxTranslateLawStanceBlock(node, ctx) {
  const zh = pdxIsZh();
  const { key, children } = node;
  const law = pdxFindChildPair(children, "law");
  const val = pdxFindChildPair(children, "value");
  const rest = children.filter((c) => !c.used);
  if (law && val && !rest.length && (val.value === "0" || String(val.value).toLowerCase() === "neutral") && /^(<|>)$/.test(val.op)) {
    const lawPill = pdxPill("law", law.value, ctx);
    return pdxLeaf(node, key === "law_stance"
      ? (val.op === ">" ? zh ? `支持现行法律 ${lawPill}` : `Supports ${lawPill}` : zh ? `反对现行法律 ${lawPill}` : `Opposes ${lawPill}`)
      : (val.op === ">" ? zh ? `支持颁布法律 ${lawPill}` : `Supports enacting ${lawPill}` : zh ? `反对颁布法律 ${lawPill}` : `Opposes enacting ${lawPill}`));
  }
  if (law && val) {
    const lawPill = pdxPill("law", law.value, ctx);
    const stanceObj = PDX_LAW_STANCE_LABELS[String(val.value || "").toLowerCase()];
    const valText = stanceObj ? pdxZ(stanceObj.zh, stanceObj.en) : val.value;
    const label = key === "law_stance" ? zh ? "对法律的态度" : "Stance on" : zh ? "对颁布法律的态度" : "Stance on enacting";
    return pdxLeafOrExtraGroup(node, ctx, zh ? "立场" : "Stance", `${label} ${lawPill} ${pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(valText)}</strong>`, rest);
  }
  return pdxFallbackRawBlock(node, ctx);
}

function pdxTranslateAndBlock(node, ctx) {
  const zh = pdxIsZh();
  const { children } = node;
  const approvalExists = children.find((c) => !c.used && c.kind === "pair" && c.key === "exists" && c.value === "scope:approval");
  const approvalCmp = children.find((c) => !c.used && c.kind === "pair" && c.key === "scope:approval");
  if (approvalExists && approvalCmp && children.filter((c) => !c.used).length === 2) {
    approvalExists.used = true;
    approvalCmp.used = true;
    return pdxLeaf(
      node,
      zh ? `对关联法律持赞同态度（审批态度 ${pdxEsc(pdxOpSymbol(approvalCmp.op))} ${pdxEsc(approvalCmp.value)}）` : `Approves of the associated law (approval ${pdxEsc(pdxOpSymbol(approvalCmp.op))} ${pdxEsc(approvalCmp.value)})`,
      zh ? `未对关联法律持赞同态度（审批态度需 ${pdxEsc(pdxOpSymbol(approvalCmp.op))} ${pdxEsc(approvalCmp.value)}）` : `Does not approve of the associated law (approval ${pdxEsc(pdxOpSymbol(approvalCmp.op))} ${pdxEsc(approvalCmp.value)})`,
    );
  }
  const items = pdxRunStatements(children, ctx, "and");
  if (!items.length) return null;
  if (items.length === 1) return items[0];
  return pdxGroup(zh ? "同时" : "All of", zh ? "满足以下<strong>全部</strong>条件：" : "All of the following:", items, { line: node.line, endLine: node.endLine });
}

function pdxTranslateTriggerBranchBlock(node, ctx) {
  const zh = pdxIsZh();
  const { key, children } = node;
  const limit = key === "trigger_else" ? null : pdxFindChildBlock(children, "limit");
  if (limit && ctx.knownPairSigs?.size) {
    // Consume limit pairs already asserted on the enclosing AND list at the same scope (e.g. `country_has_primary_culture = cu:han` in VC Kaiping Mining)
    limit.children.forEach((c) => {
      if (c.kind === "pair" && !c.used && PDX_INVARIANT_PAIR_KEYS.has(c.key) && c.op === "=" && ctx.knownPairSigs.has(`${ctx.scope}:${c.key}=${pdxStripPrefix(c.value)}`)) {
        c.used = true;
      }
    });
  }
  const cleanCtx = { ...ctx, inOrBranch: false };
  const limitItems = limit ? pdxRunStatements(limit.children, cleanCtx, "and") : [];
  const thenItems = pdxRunStatements(children, cleanCtx, "and");
  // Standalone `trigger_if` inside an `OR` block evaluates to TRUE whenever its `limit` is false in Clausewitz!
  if (key === "trigger_if" && ctx.inOrBranch && limitItems.length === 1 && limitItems[0].kind === "leaf" && thenItems.length === 1 && thenItems[0].kind === "leaf") {
    const lim = limitItems[0];
    const thn = thenItems[0];
    // Clean redundant subject pill if limit is `[GBR] 存在` and body starts with `[GBR] `
    let bodyHtml = thn.html;
    const existPrefixMatch = lim.html.match(/^(<(?:a|span) class="pdx-pill[^>]*>[\s\S]*?<\/(?:a|span)>)\s*(?:存在|exists)$/);
    if (existPrefixMatch) {
      const pillHtml = existPrefixMatch[1];
      if (zh && bodyHtml.startsWith(`${pillHtml} `)) {
        bodyHtml = `其${bodyHtml.slice(pillHtml.length + 1)}`;
      } else if (!zh && bodyHtml.startsWith(`${pillHtml}: `)) {
        const rest = bodyHtml.slice(pillHtml.length + 2);
        bodyHtml = rest.charAt(0).toLowerCase() + rest.slice(1);
      }
    }
    const vacuousNote = lim.negHtml
      ? pdxZ(`<span class="pdx-muted">（注：${lim.negHtml}时此项直接成立）</span>`, `<span class="pdx-muted"> (note: satisfied automatically if ${lim.negHtml.charAt(0).toLowerCase()}${lim.negHtml.slice(1)})</span>`)
      : pdxZ(`<span class="pdx-muted">（注：前提不成立时此项直接成立）</span>`, `<span class="pdx-muted"> (note: satisfied automatically if the premise is false)</span>`);
    return pdxLeaf(node, zh
      ? `若 ${lim.html}：${bodyHtml} ${vacuousNote}`
      : `If ${pdxLowerEnClause(lim.html)}: ${bodyHtml}${vacuousNote}`);
  }
  const badge = key === "trigger_if" ? (zh ? "若" : "If") : key === "trigger_else_if" ? (zh ? "否则若" : "Else if") : (zh ? "否则" : "Else");
  let head;
  let children2 = thenItems;
  if (!limit) head = zh ? "否则，需满足：" : "Otherwise:";
  else if (limitItems.length === 1 && limitItems[0].kind === "leaf") {
    head = zh ? `${limitItems[0].html}，则需满足：` : `${limitItems[0].html}, then:`;
  } else {
    head = zh ? "满足前提时，需满足：" : "When the premise holds, then:";
    if (limitItems.length) children2 = [pdxGroup(zh ? "前提" : "When", zh ? "需满足以下前提：" : "Premise:", limitItems), ...thenItems];
  }
  return pdxGroup(badge, head, children2, { line: node.line, endLine: node.endLine });
}

function pdxTranslateConditionalIfBlock(node, ctx) {
  const zh = pdxIsZh();
  const { key, children } = node;
  const limit = key === "else" ? null : pdxFindChildBlock(children, "limit");
  const cleanCtx = { ...ctx, inOrBranch: false };
  const limitItems = limit ? pdxRunStatements(limit.children, { ...cleanCtx, mode: "trigger" }, "and") : [];
  const thenItems = pdxRunStatements(children, cleanCtx, "and");
  const badge = key === "if" ? (zh ? "若" : "If") : key === "else_if" ? (zh ? "否则若" : "Else if") : (zh ? "否则" : "Else");
  let head;
  let children2 = thenItems;
  if (!limit) {
    head = key === "else"
      ? (zh ? "否则，执行：" : "Otherwise, apply:")
      : (zh ? "执行：" : "Execute:");
  } else if (limitItems.length === 1 && limitItems[0].kind === "leaf") {
    head = zh ? `若 ${limitItems[0].html}：` : `If ${pdxLowerEnClause(limitItems[0].html)}:`;
  } else {
    head = zh ? "满足前提时执行：" : "When the premise holds:";
    if (limitItems.length) children2 = [pdxGroup(zh ? "前提" : "When", zh ? "前提条件：" : "Premise:", limitItems), ...thenItems];
  }
  return pdxGroup(badge, head, children2, { line: node.line, endLine: node.endLine });
}

// Additional entity-prefixed scopes (`je:`, `mg:`, `g:`, `b:`, `cu:`, `rel:`, `sr:`, `law_type:`, `region_state:`, `p:x...`, `scope:`)
const PDX_SAVED_SCOPE_LABELS = {
  journal_entry: { scope: "journal", badge: ["日志", "Journal"], zh: "当前日志条目", en: "Current journal entry" },
  military_formation: { scope: "militaryFormation", badge: ["编队", "Formation"], zh: "目标编队", en: "Target formation" },
  target: { scope: "country", badge: ["目标", "Target"], zh: "目标对象", en: "Target" },
  target_country: { scope: "country", badge: ["目标国", "Target"], zh: "目标国家", en: "Target country" },
  target_state: { scope: "state", badge: ["目标地区", "Target state"], zh: "目标地区", en: "Target state" },
  target_character: { scope: "character", badge: ["目标角色", "Target"], zh: "目标角色", en: "Target character" },
  initiator: { scope: "country", badge: ["发起国", "Initiator"], zh: "发起国", en: "Initiator country" },
  relevant_company: { scope: "company", badge: ["公司", "Company"], zh: "关联公司", en: "Relevant company" },
};

// Chain-only segment descriptors (used inside dotted scope chains without altering single-key block rules)
const PDX_DOTTED_CHAIN_EXTRA_SEGMENTS = {
  power_bloc: { scope: "powerBloc", badge: ["国家集团", "Power bloc"], zh: "国家集团", en: "Power bloc" },
  power_bloc_leader: { scope: "foreignCountry", badge: ["集团领袖国", "Bloc leader"], zh: "国家集团领袖国", en: "Power bloc leader" },
  state_region: { scope: "stateRegion", badge: ["地域", "State region"], zh: "所属地域", en: "State region" },
  region: { scope: "strategicRegion", badge: ["战略区域", "Strategic region"], zh: "战略区域", en: "Strategic region" },
  country_definition: { scope: "country", badge: ["国家定义", "Country def"], zh: "国家初始定义", en: "Country definition" },
  building: { scope: "building", badge: ["建筑", "Building"], zh: "关联建筑", en: "Building" },
  ideology: { scope: "ideology", badge: ["意识形态", "Ideology"], zh: "意识形态", en: "Ideology" },
  most_desired_law: { scope: "law", badge: ["法律", "Law"], zh: "最期望的法律", en: "Most desired law" },
  imposer_of_law: { scope: "foreignCountry", badge: ["强加国", "Imposer"], zh: "强加法律的国家", en: "Law imposer" },
  imposed_law: { scope: "law", badge: ["强加法律", "Imposed law"], zh: "被强加的法律", en: "Imposed law" },
  home_state: { scope: "state", badge: ["故乡地区", "Home state"], zh: "故乡地区", en: "Home state" },
  civil_war_origin_country: { scope: "country", badge: ["国家", "Country"], zh: "内战母国", en: "Civil war origin country" },
  target: { scope: "country", badge: ["目标", "Target"], zh: "目标对象", en: "Target" },
  interest_group_type: { scope: "ig", badge: ["集团类型", "IG type"], zh: "利益集团类型", en: "Interest group type" },
  commander: { scope: "character", badge: ["指挥官", "Commander"], zh: "指挥官", en: "Commander" },
  executive: { scope: "character", badge: ["总裁", "Executive"], zh: "公司总裁", en: "Company executive" },
  currently_active_law_in_group: { scope: "law", badge: ["现行法律", "Active law"], zh: "同法律组现行法律", en: "Active law in group" },
  current_hq: { scope: "hq", badge: ["司令部", "HQ"], zh: "当前司令部", en: "Current HQ" },
  home_hq: { scope: "hq", badge: ["母港司令部", "Home HQ"], zh: "本土司令部", en: "Home HQ" },
  front: { scope: "front", badge: ["战线", "Front"], zh: "所在战线", en: "Front" },
};

function pdxResolveSingleScopeSegment(seg, ctx) {
  const zh = pdxIsZh();
  if (/^(this|THIS)$/.test(seg)) {
    return { skipLead: true, scope: ctx.scope, badge: zh ? "当前" : "Current", html: `<span class="pdx-scope-label">${pdxZ("当前对象", "Current scope")}</span>` };
  }
  if (/^(root|ROOT)$/.test(seg)) {
    return { scope: ctx.rootScope || "country", badge: zh ? "国家" : "Country", html: `<span class="pdx-scope-label">${pdxZ("本国", "This country")}</span>` };
  }
  if (/^(prev|PREV)$/.test(seg)) {
    return { scope: "prev", badge: zh ? "上层" : "Prev", html: `<span class="pdx-scope-label">${pdxZ("上一对象", "Previous scope")}</span>` };
  }
  if (seg === "owner") {
    const label = ctx.scope === "state" || ctx.scope === "building" ? pdxZ("该地区拥有国", "Owner of the state") : pdxZ("所属国家", "Owner country");
    return { scope: "country", badge: zh ? "国家" : "Country", html: `<span class="pdx-scope-label">${label}</span>` };
  }
  if (PDX_SCOPE_LABELS[seg]) {
    const sc = PDX_SCOPE_LABELS[seg];
    return { scope: sc.scope, badge: pdxZ(sc.zh, sc.en), html: `<span class="pdx-scope-label">${pdxZ(sc.zh, sc.en)}</span>` };
  }
  if (PDX_DOTTED_CHAIN_EXTRA_SEGMENTS[seg]) {
    const sc = PDX_DOTTED_CHAIN_EXTRA_SEGMENTS[seg];
    return { scope: sc.scope, badge: pdxZ(sc.badge[0], sc.badge[1]), html: `<span class="pdx-scope-label">${pdxZ(sc.zh, sc.en)}</span>` };
  }
  if (seg === "type") {
    return { scope: ctx.scope, badge: zh ? "类型" : "Type", html: `<span class="pdx-scope-label">${pdxZ("类型", "Type")}</span>` };
  }
  if (seg.startsWith("c:")) return { scope: "foreignCountry", badge: zh ? "国家" : "Country", html: pdxPill("country", seg, ctx) };
  if (seg.startsWith("s:")) return { scope: "stateRegion", badge: zh ? "地域" : "Region", html: pdxPill("state", seg, ctx) };
  if (seg.startsWith("sr:")) return { scope: "strategicRegion", badge: zh ? "战略区域" : "Region", html: pdxPill("strategicRegion", seg, ctx) };
  if (/^p:x[0-9a-f]+$/i.test(seg)) {
    const hex = seg.slice(2);
    const srKey = PDX_PROVINCE_TO_STATE_REGION[hex.toLowerCase()];
    if (srKey) {
      const sPill = pdxPill("state", srKey, ctx);
      return {
        scope: "province",
        badge: zh ? "地块" : "Province",
        html: pdxZ(`${sPill} 地块 <span class="pdx-token">${pdxEsc(hex)}</span>`, `Province <span class="pdx-token">${pdxEsc(hex)}</span> in ${sPill}`),
      };
    }
    return { scope: "province", badge: zh ? "地块" : "Province", html: pdxZ(`地块 <span class="pdx-token">${pdxEsc(hex)}</span>`, `Province <span class="pdx-token">${pdxEsc(hex)}</span>`) };
  }
  if (seg.startsWith("region_state:")) {
    const tag = seg.slice("region_state:".length);
    const cPill = pdxPill("country", tag, ctx);
    return { scope: "state", badge: zh ? "地区" : "State", html: pdxZ(`${cPill} 所属地区`, `${cPill} state`) };
  }
  if (seg.startsWith("ig:")) return { scope: "ig", badge: zh ? "集团" : "Group", html: pdxPill("interestGroup", seg, ctx) };
  if (seg.startsWith("py:")) return { scope: "party", badge: zh ? "政党" : "Party", html: pdxPill("party", seg.slice(3), ctx) };
  if (seg.startsWith("je:")) return { scope: "journal", badge: zh ? "日志" : "Journal", html: pdxPill("journal", seg.slice(3), ctx) };
  if (seg.startsWith("mg:")) {
    const gPill = pdxPill("good", seg.slice(3), ctx);
    return { scope: "marketGood", badge: zh ? "市场商品" : "Market good", html: pdxZ(`市场商品 ${gPill}`, `Market good ${gPill}`) };
  }
  if (seg.startsWith("sg:")) {
    const gPill = pdxPill("good", seg.slice(3), ctx);
    return { scope: "stateGood", badge: zh ? "地区商品" : "State good", html: pdxZ(`地区商品 ${gPill}`, `State good ${gPill}`) };
  }
  if (seg.startsWith("g:")) return { scope: "good", badge: zh ? "商品" : "Good", html: pdxPill("good", seg.slice(2), ctx) };
  if (seg.startsWith("b:")) return { scope: "building", badge: zh ? "建筑" : "Building", html: pdxPill("building", seg.slice(2), ctx) };
  if (seg.startsWith("company:")) return { scope: "company", badge: zh ? "公司" : "Company", html: pdxPill("company", seg.slice("company:".length), ctx) };
  if (seg.startsWith("cu:")) return { scope: "culture", badge: zh ? "文化" : "Culture", html: pdxPill("culture", seg.slice(3), ctx) };
  if (seg.startsWith("rel:") || seg.startsWith("religion:")) return { scope: "religion", badge: zh ? "宗教" : "Religion", html: pdxPill("religion", seg, ctx) };
  if (seg.startsWith("i:") || seg.startsWith("ideology:")) {
    const ideoKey = seg.replace(/^(?:ideology|i):/, "");
    return { scope: "ideology", badge: zh ? "意识形态" : "Ideology", html: pdxPill("ideology", ideoKey, ctx) };
  }
  if (seg.startsWith("law_type:")) return { scope: "law", badge: zh ? "法律" : "Law", html: pdxPill("law", seg, ctx) };
  if (seg.startsWith("active_law:")) {
    const lgKey = seg.slice("active_law:".length);
    const lgLabel = pdxLoc(lgKey) || pdxPrettyKey(lgKey);
    return { scope: "law", badge: zh ? "现行法" : "Active law", html: pdxZ(`现行法律（${pdxEsc(lgLabel)}）`, `Active law (${pdxEsc(lgLabel)})`) };
  }
  if (seg.startsWith("var:") || seg.startsWith("global_var:")) {
    const isGlob = seg.startsWith("global_var:");
    const vName = seg.replace(/^global_var:|^var:/, "");
    return {
      scope: ctx.scope,
      badge: zh ? "变量对象" : "Var scope",
      html: pdxZ(`${isGlob ? "全局变量" : "变量"} ${pdxCode(vName)} 指向的对象`, `Object in ${isGlob ? "global var" : "var"} ${pdxCode(vName)}`),
    };
  }
  if (/^(?:scope:)?actor$/i.test(seg)) {
    return {
      scope: "country",
      badge: zh ? "国家" : "Country",
      html: `<span class="pdx-scope-label">${pdxZ("目标国家", "Target country")}</span>`,
    };
  }
  if (seg.startsWith("scope:")) {
    const name = seg.slice(6);
    const known = PDX_SAVED_SCOPE_LABELS[name];
    if (known) {
      return {
        scope: known.scope,
        badge: pdxZ(known.badge[0], known.badge[1]),
        html: `<span class="pdx-scope-label">${pdxZ(known.zh, known.en)}</span>`,
      };
    }
    const inferredScope = /_ig$|interest_group/i.test(name) ? "ig"
      : /_party$/i.test(name) ? "party"
        : /_state$/i.test(name) ? "state"
          : /_country$|_nation$|_gp/i.test(name) ? "country"
            : /agitator|character|leader|ruler|general|admiral|participant/i.test(name) ? "character"
              : ctx.scope;
    return {
      scope: inferredScope,
      badge: zh ? "作用域" : "Scope",
      html: pdxZ(`作用域 ${pdxCode(name)}`, `Scope ${pdxCode(name)}`),
    };
  }
  return null;
}

function pdxResolveScopeChainSegments(rawKey, ctx) {
  const str = String(rawKey || "").trim();
  if (!str) return null;
  const rawParts = str.split(".").filter(Boolean);
  if (!rawParts.length) return null;
  const resolved = [];
  let curCtx = ctx;
  for (let i = 0; i < rawParts.length; i += 1) {
    const seg = pdxResolveSingleScopeSegment(rawParts[i], curCtx);
    if (!seg) return null;
    if (!(i === 0 && seg.skipLead && rawParts.length > 1)) {
      resolved.push(seg);
    }
    curCtx = pdxChildCtx(curCtx, seg.scope);
  }
  if (!resolved.length) return null;
  const last = resolved[resolved.length - 1];
  return {
    resolved,
    last,
    nextCtx: curCtx,
    chainHtml: resolved.map((r) => r.html).join(pdxZ(" 的 ", " → ")),
  };
}

function pdxTranslateOrBlock(node, ctx) {
  const zh = pdxIsZh();
  const composite = pdxTryCompositeOrNor(node, ctx, false);
  if (composite) return composite;
  const items = pdxRunStatements(node.children, ctx, "or");
  if (!items.length) return null;
  if (items.length === 1) return items[0];
  return pdxGroup(zh ? "任一" : "Any", zh ? "满足以下<strong>任一</strong>条件：" : "<strong>Any</strong> of the following:", items, { tone: "or", line: node.line, endLine: node.endLine });
}

function pdxTranslateNandBlock(node, ctx) {
  const zh = pdxIsZh();
  const items = pdxRunStatements(node.children, ctx, "and");
  if (!items.length) return null;
  if (items.length === 1) return pdxNegateItem(items[0]);
  return pdxGroup(zh ? "非同时" : "Not all", zh ? "<strong>不同时</strong>满足以下全部条件：" : "Not all of the following:", items, { tone: "neg", line: node.line, endLine: node.endLine });
}

function pdxRegisterDomainAndSharedBlockRules() {
  pdxRegisterBlockRules("trigger", {
    hidden_trigger(node, ctx) {
      return pdxRunStatements(node.children, ctx, "and");
    },
    has_building_levels_in_state_region(node, ctx) {
      const zh = pdxIsZh();
      const { key, children } = node;
      const regionPair = pdxFindChildPair(children, "region");
      const bldPair = pdxFindChildPair(children, "building");
      const lvlPair = pdxFindChildPair(children, "level") || pdxFindChildPair(children, "levels") || pdxFindChildPair(children, "count");
      const incPair = pdxFindChildPair(children, "is_incorporated");
      const rest = children.filter((c) => !c.used);
      if (regionPair && bldPair && !rest.length) {
        const regHtml = pdxPill("state", regionPair.value, ctx);
        const phrase = `${pdxLevelPhrase(lvlPair ? { op: lvlPair.op, value: lvlPair.value } : null)}${pdxPill("building", bldPair.value, ctx)}`;
        const incorporated = incPair ? incPair.value !== "no" : null;
        const cleanReg = pdxStripPrefix(regionPair.value);
        return pdxLeaf(node, `${pdxRegionOwnsLead(regHtml, incorporated)}${phrase}`, "", {
          ...(incorporated === true && cleanReg && ctx.scope === "country" ? { impliesIncorporatedRegion: cleanReg } : {}),
        });
      }
      // unknown extra keys: keep them visible rather than dropping them
      const base = [regionPair, bldPair, lvlPair, incPair].filter(Boolean).map((p) => pdxLeaf(p, `${pdxCode(p.key)} ${pdxEsc(pdxOpSymbol(p.op))} <span class="pdx-token">${pdxEsc(p.value)}</span>`));
      return pdxGroup(zh ? "建筑" : "Building", pdxCode(key), [...base, ...pdxRunStatements(rest, ctx, "and")]);
    },
    country_has_building_type_levels(node, ctx) {
      const zh = pdxIsZh();
      const { children } = node;
      const tgt = pdxFindChildPair(children, "target");
      const val = pdxFindChildPair(children, "value");
      const rest = children.filter((c) => !c.used);
      if (tgt) {
        const bldHtml = pdxPill("building", tgt.value, ctx);
        const num = val ? pdxLevelNumber(val.value) : "";
        const words = { ">=": ["至少", "at least"], ">": ["多于", "more than"], "<=": ["至多", "at most"], "<": ["低于", "below"], "!=": ["不等于", "other than"] };
        const [zhOp, enOp] = words[val?.op] || ["恰好", "exactly"];
        const head = val
          ? pdxZ(`全国 ${bldHtml} 合计${zhOp} ${num} 级`, `${bldHtml} levels nationwide total ${enOp} ${num}`)
          : pdxZ(`本国拥有 ${bldHtml}`, `Has ${bldHtml}`);
        return pdxLeafOrExtraGroup(node, ctx, zh ? "建筑" : "Building", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    cultural_acceptance_base(node, ctx) {
      const zh = pdxIsZh();
      const { children } = node;
      const tgt = pdxFindChildPair(children, "target");
      const val = pdxFindChildPair(children, "value");
      const rest = children.filter((c) => !c.used);
      if (tgt && val) {
        const tier = PDX_ACCEPTANCE_STATUS[val.value];
        const statusText = tier
          ? pdxZ(`${tier.zh}（${tier.score}）`, `${tier.en} (${tier.score})`)
          : (pdxLoc(val.value) || val.value);
        const zhWords = { ">=": "不低于", ">": "高于", "<=": "不高于", "<": "低于", "!=": "不等于", "=": "为", "==": "为" };
        const enWords = { ">=": "at least", ">": "above", "<=": "at most", "<": "below", "!=": "other than", "=": "at", "==": "at" };
        const head = zh
          ? `对 ${pdxPill("culture", tgt.value, ctx)} 的基础文化接纳度${zhWords[val.op] || ` ${pdxEsc(pdxOpSymbol(val.op))}`} <strong>${pdxEsc(statusText)}</strong>`
          : `Base cultural acceptance of ${pdxPill("culture", tgt.value, ctx)} is ${enWords[val.op] || pdxEsc(pdxOpSymbol(val.op))} <strong>${pdxEsc(statusText)}</strong>`;
        return pdxLeafOrExtraGroup(node, ctx, zh ? "文化" : "Culture", head, rest);
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    law_stance: pdxTranslateLawStanceBlock,
    law_enactment_stance: pdxTranslateLawStanceBlock,
    any_in_list(node, ctx) {
      const zh = pdxIsZh();
      const { children } = node;
      const varPair = pdxFindChildPair(children, "variable") || pdxFindChildPair(children, "list");
      const rest = children.filter((c) => !c.used);
      if (varPair && rest.length === 1 && rest[0].kind === "pair" && rest[0].key.startsWith("cu:") && /^(this|root|owner|prev|from)$/i.test(rest[0].value)) {
        rest[0].used = true;
        const culturePill = pdxPill("culture", rest[0].key, ctx);
        return pdxLeaf(
          node,
          zh ? `变量列表 ${pdxCode(varPair.value)} 包含文化 ${culturePill}` : `Variable list ${pdxCode(varPair.value)} contains culture ${culturePill}`,
          zh ? `变量列表 ${pdxCode(varPair.value)} 不包含文化 ${culturePill}` : `Variable list ${pdxCode(varPair.value)} does not contain culture ${culturePill}`,
        );
      }
      const restItems = pdxRunStatements(rest, ctx, "and");
      const head = varPair
        ? pdxZ(`变量列表 ${pdxCode(varPair.value)} 中存在项满足：`, `Any item in variable list ${pdxCode(varPair.value)} satisfies:`)
        : pdxZ("列表中存在项满足：", "Any item in list satisfies:");
      return pdxGroup(zh ? "列表" : "List", head, restItems, { line: node.line, endLine: node.endLine });
    },
    ig_is_member_of_dominant_party(node, ctx) {
      const zh = pdxIsZh();
      const { children } = node;
      const party = pdxFindChildPair(children, "PARTY");
      const rest = children.filter((c) => !c.used);
      if (party) {
        const p = pdxPill("party", party.value, ctx);
        return pdxLeafOrExtraGroup(
          node,
          ctx,
          zh ? "政党" : "Party",
          zh ? `所属政党是占主导地位的 ${p}` : `Belongs to the dominant party ${p}`,
          rest,
          zh ? `所属政党不是占主导地位的 ${p}` : `Does not belong to the dominant party ${p}`,
        );
      }
      return pdxFallbackRawBlock(node, ctx);
    },
    any_scope_building(node, ctx) {
      const zh = pdxIsZh();
      const facts = pdxBuildingFacts(node, pdxChildCtx(ctx, "building"));
      if (facts) {
        return pdxLeaf(node, zh ? `该地区建有${pdxBuildingPhrase(facts)}` : `Has ${pdxBuildingPhrase(facts)}`);
      }
      const innerItems = pdxRunStatements(node.children.filter((c) => !c.used), pdxChildCtx(ctx, "building"), "and");
      return pdxGroup(zh ? "建筑" : "Building", zh ? "该地区存在任意建筑满足：" : "Any building in the state satisfies:", innerItems);
    },
    state_region(node, ctx) {
      const zh = pdxIsZh();
      return pdxScopeShell(node, ctx, node.key, `<span class="pdx-scope-label">${pdxZ("所属地域", "State region")}</span>`, zh ? "地域" : "Region", "stateRegion");
    },
    any_state_in_latin_america(node, ctx) {
      return pdxTranslateStateScope(node, ctx, true, false, "", { geographicRegionKey: "geographic_region_latin_america" });
    },
    any_scope_state(node, ctx) {
      const fromRegionScope = ctx.scope === "stateRegion" || ctx.scope === "strategicRegion";
      return pdxTranslateStateScope(node, ctx, fromRegionScope, false, "");
    },
    any_state(node, ctx) {
      return pdxTranslateStateScope(node, ctx, true, false, "");
    },
    any_scope_treaty(node, ctx) {
      return pdxTranslateTreaty(node, ctx);
    },
    any_scope_article(node, ctx) {
      const zh = pdxIsZh();
      const innerItems = pdxRunStatements(node.children, pdxChildCtx(ctx, "article"), "and");
      return pdxGroup(zh ? "条款" : "Article", zh ? "存在条款满足：" : "Has an article satisfying:", innerItems);
    },
    OR: pdxTranslateOrBlock,
    or: pdxTranslateOrBlock,
    AND: pdxTranslateAndBlock,
    and: pdxTranslateAndBlock,
    "": pdxTranslateAndBlock,
    NOT: pdxNotItems,
    not: pdxNotItems,
    NOR: pdxNotItems,
    nor: pdxNotItems,
    NAND: pdxTranslateNandBlock,
    nand: pdxTranslateNandBlock,
    filter(node, ctx) {
      const zh = pdxIsZh();
      return pdxGroup(zh ? "筛选" : "Filter", zh ? "筛选范围：" : "Filtered to:", pdxRunStatements(node.children, ctx, "and"), { line: node.line, endLine: node.endLine });
    },
    trigger_if: pdxTranslateTriggerBranchBlock,
    trigger_else_if: pdxTranslateTriggerBranchBlock,
    trigger_else: pdxTranslateTriggerBranchBlock,
    any_primary_culture(node, ctx) {
      const zh = pdxIsZh();
      const kids = node.children.filter((c) => !c.used);
      if (kids.length === 1 && kids[0].kind === "pair" && kids[0].key === "has_discrimination_trait" && kids[0].op === "=") {
        kids[0].used = true;
        const traitPill = pdxPill("cultureTrait", kids[0].value, ctx);
        return pdxLeaf(
          node,
          zh ? `存在具有 ${traitPill} 特质的主流文化` : `Has a primary culture with the ${traitPill} trait`,
          zh ? `不存在具有 ${traitPill} 特质的主流文化` : `Has no primary culture with the ${traitPill} trait`,
        );
      }
      return pdxScopeShellGroup(node, ctx, zh ? "文化" : "Culture", zh ? "任意本国主流文化满足：" : "Any primary culture satisfies:", "culture");
    },
    any_scope_ally(node, ctx) {
      const zh = pdxIsZh();
      return pdxScopeShellGroup(node, ctx, zh ? "盟友" : "Ally", zh ? "任意同盟国满足：" : "Any allied country satisfies:", "allyCountry");
    },
    any_subject_or_below(node, ctx) {
      const zh = pdxIsZh();
      return pdxScopeShellGroup(node, ctx, zh ? "附属国" : "Subject", zh ? "任意附属国（含其下级附属国）满足：" : "Any subject (or below) satisfies:", "subjectCountry");
    },
    any_interest_group(node, ctx) {
      const zh = pdxIsZh();
      const igCtx = pdxChildCtx(ctx, "ig");
      const hasQuantifier = node.children.some((c) => !c.used && c.kind === "pair" && (c.key === "count" || c.key === "percent"));
      if (!hasQuantifier) {
        const adjZh = [];
        const adjEn = [];
        for (const c of node.children) {
          if (c.used || c.kind !== "pair" || c.op !== "=") continue;
          if (c.key === "is_in_government" && (c.value === "yes" || c.value === "no")) {
            c.used = true;
            adjZh.push(c.value === "yes" ? "执政" : "在野");
            adjEn.push(c.value === "yes" ? "in-government" : "opposition");
          } else if ((c.key === "is_marginal" || c.key === "ig_counts_as_marginal") && (c.value === "yes" || c.value === "no")) {
            c.used = true;
            adjZh.push(c.value === "yes" ? "边缘" : "非边缘");
            adjEn.push(c.value === "yes" ? "marginal" : "non-marginal");
          } else if (c.key === "is_powerful" && (c.value === "yes" || c.value === "no")) {
            c.used = true;
            adjZh.push(c.value === "yes" ? "举足轻重的" : "非举足轻重的");
            adjEn.push(c.value === "yes" ? "powerful" : "non-powerful");
          }
        }
        const restNodes = node.children.filter((c) => !c.used);
        const qZh = adjZh.length >= 2 ? adjZh.join("且") : (adjZh[0] || "");
        const qEn = adjEn.length ? `${adjEn.join(" ")} ` : "";
        if (adjZh.length && !restNodes.length) {
          return pdxLeaf(
            node,
            zh ? `存在${qZh}利益集团` : `Has any ${qEn}interest group`,
            zh ? `不存在${qZh}利益集团` : `Has no ${qEn}interest group`,
          );
        }
        const innerItems = pdxRunStatements(restNodes, igCtx, "and");
        if (innerItems.length === 1 && innerItems[0].kind === "leaf") {
          return pdxLeaf(
            node,
            zh ? `任意${qZh}利益集团：${innerItems[0].html}` : `Any ${qEn}interest group: ${innerItems[0].html}`,
            zh ? `没有任何${qZh}利益集团满足：${innerItems[0].html}` : `No ${qEn}interest group satisfies: ${innerItems[0].html}`,
            { line: node.line, endLine: node.endLine },
          );
        }
        return pdxGroup(
          zh ? "集团" : "Group",
          zh ? `任意${qZh}利益集团满足：` : `Any ${qEn}interest group satisfies:`,
          innerItems,
          { line: node.line, endLine: node.endLine },
        );
      }
      return pdxScopeShellGroup(node, ctx, zh ? "集团" : "Group", zh ? "任意利益集团满足：" : "Any interest group satisfies:", "ig");
    },
    any_active_law(node, ctx) {
      const zh = pdxIsZh();
      return pdxScopeShell(node, ctx, node.key, `<span class="pdx-scope-label">${pdxZ("任意现行法律", "Any active law")}</span>`, zh ? "现行法" : "Active law", "law");
    },
    currently_enacting_law(node, ctx) {
      const zh = pdxIsZh();
      return pdxScopeShell(node, ctx, node.key, `<span class="pdx-scope-label">${pdxZ("正在颁布的法律", "Currently enacting law")}</span>`, zh ? "颁布中" : "Enacting", "law");
    },
    any_member(node, ctx) {
      const zh = pdxIsZh();
      return pdxScopeShellGroup(node, ctx, zh ? "成员" : "Member", zh ? "任意成员集团满足：" : "Any member group satisfies:", "ig");
    },
  });

  pdxRegisterBlockRules("shared", {
    custom_tooltip: pdxTranslateCustomTooltip,
    custom_tooltip_no_bullet: pdxTranslateCustomTooltip,
    custom_label: pdxTranslateCustomTooltip,
    if: pdxTranslateConditionalIfBlock,
    else_if: pdxTranslateConditionalIfBlock,
    else: pdxTranslateConditionalIfBlock,
    limit(node, ctx) {
      const zh = pdxIsZh();
      return pdxGroup(zh ? "前提" : "When", zh ? "前提：" : "Premise:", pdxRunStatements(node.children, { ...ctx, mode: "trigger" }, "and"));
    },
    owner(node, ctx) {
      const zh = pdxIsZh();
      const label = ctx.scope === "state" || ctx.scope === "building" ? pdxZ("该地区拥有国", "Owner of the state") : pdxZ("所属国家", "Owner country");
      return pdxScopeShell(node, ctx, "owner", `<span class="pdx-scope-label">${label}</span>`, zh ? "国家" : "Country", "country", { ownerLabel: label });
    },
    ROOT(node, ctx) {
      const zh = pdxIsZh();
      return pdxScopeShell(node, ctx, "root", `<span class="pdx-scope-label">${pdxZ("本国", "Country")}</span>`, zh ? "国家" : "Country", "country");
    },
    root(node, ctx) {
      const zh = pdxIsZh();
      return pdxScopeShell(node, ctx, "root", `<span class="pdx-scope-label">${pdxZ("本国", "Country")}</span>`, zh ? "国家" : "Country", "country");
    },
  });

  pdxRegisterBlockMatcher("shared", "named_scope_label", (node, ctx) => {
    if (node.key === "actor" || node.key === "scope:actor") {
      if (ctx.rootScope === "country" && ctx.scope === "country") {
        return pdxRunStatements(node.children, ctx, "and");
      }
      return pdxScopeShell(node, ctx, node.key, `<span class="pdx-scope-label">${pdxZ("目标国家", "Target country")}</span>`, pdxZ("国家", "Country"), "country");
    }
    const sc = PDX_SCOPE_LABELS[node.key];
    if (!sc) return undefined;
    return pdxScopeShell(node, ctx, node.key, `<span class="pdx-scope-label">${pdxZ(sc.zh, sc.en)}</span>`, pdxZ(sc.zh, sc.en), sc.scope);
  });

  function pdxSubtreeMentionsNonRootStateTest(nodes) {
    for (const n of nodes || []) {
      if (n.key === "owner" || n.key === "has_claim_by" || n.key === "is_treaty_port") return true;
      if (n.children && pdxSubtreeMentionsNonRootStateTest(n.children)) return true;
    }
    return false;
  }

  pdxRegisterBlockMatcher("shared", "state_region_prefix", (node, ctx) => {
    if (node.key.includes(".") || !node.key.startsWith("s:")) return undefined;
    const zh = pdxIsZh();
    const regionHtml = pdxPill("state", node.key, ctx);
    const stateKids = node.children.filter((c) => !c.used);
    // s:STATE_X = { any_scope_state = { owner = root } }  ->  "在 [X] 拥有任意地区"
    if (stateKids.length === 1 && stateKids[0].kind === "block" && stateKids[0].key === "any_scope_state") {
      const target = stateKids[0];
      target.used = true;
      const hasDirectRootOwner = target.children.some((c) => c.kind === "pair" && c.key === "owner" && c.op !== "!=" && pdxIsRootRef(c.value));
      const hasImplicitRootBldOrInc = !pdxSubtreeMentionsNonRootStateTest(target.children)
        && target.children.some((c) => (c.kind === "pair" && c.key === "is_incorporated") || (c.kind === "block" && c.key === "any_scope_building"));
      const isGlobalState = !(hasDirectRootOwner || hasImplicitRootBldOrInc);
      return pdxTranslateStateScope(target, ctx, isGlobalState, true, regionHtml);
    }
    const innerItems = pdxRunStatements(node.children, pdxChildCtx(ctx, "stateRegion"), "and");
    if (innerItems.length === 1 && innerItems[0].kind === "leaf") {
      return {
        ...innerItems[0],
        pureIncorporatedRegion: "",
        impliesIncorporatedRegion: "",
        html: `${regionHtml}${pdxZ("：", ": ")}${innerItems[0].html}`,
        negHtml: "",
        line: node.line,
        endLine: node.endLine,
      };
    }
    return pdxGroup(zh ? "地域" : "Region", zh ? `地域 ${regionHtml} 满足：` : `State region ${regionHtml} satisfies:`, innerItems, { line: node.line, endLine: node.endLine });
  });

  pdxRegisterBlockMatcher("shared", "country_tag_prefix", (node, ctx) => {
    if (node.key.includes(".") || !node.key.startsWith("c:")) return undefined;
    const zh = pdxIsZh();
    const countryHtml = pdxPill("country", node.key, ctx);
    const kids = node.children.filter((c) => !c.used);
    // c:X ?= { has_war_with = root }  ->  "正与 [X] 处于战争状态"  (symmetric)
    if (kids.length === 1 && kids[0].kind === "pair" && kids[0].key === "has_war_with" && pdxIsRootRef(kids[0].value)) {
      kids[0].used = true;
      return pdxLeaf(node, zh ? `正与 ${countryHtml} 处于战争状态` : `Is at war with ${countryHtml}`, zh ? `未与 ${countryHtml} 处于战争状态` : `Is not at war with ${countryHtml}`);
    }
    return pdxScopeShell(node, ctx, node.key, countryHtml, zh ? "国家" : "Country", "foreignCountry");
  });

  pdxRegisterBlockMatcher("shared", "party_scope_prefix", (node, ctx) => {
    if (node.key.includes(".") || !node.key.startsWith("py:")) return undefined;
    const zh = pdxIsZh();
    const partyKey = node.key.slice(3);
    return pdxScopeShell(node, ctx, node.key, pdxPill("party", partyKey, ctx), zh ? "政党" : "Party", "party");
  });

  pdxRegisterBlockMatcher("shared", "ig_scope_prefix", (node, ctx) => {
    if (node.key.includes(".") || !node.key.startsWith("ig:")) return undefined;
    const zh = pdxIsZh();
    return pdxScopeShell(node, ctx, node.key, pdxPill("interestGroup", node.key, ctx), zh ? "集团" : "Group", "ig");
  });

  pdxRegisterBlockMatcher("shared", "entity_and_saved_scope_prefix", (node, ctx) => {
    if (node.key.includes(".")) return undefined;
    if (!/^(?:je|mg|sg|g|b|company|cu|rel|religion|i|ideology|sr|law_type|active_law|var|global_var|region_state|scope|p):/.test(node.key)) return undefined;
    const seg = pdxResolveSingleScopeSegment(node.key, ctx);
    if (!seg) return undefined;
    return pdxScopeShell(node, ctx, node.key, seg.html, seg.badge, seg.scope);
  });

  pdxRegisterBlockMatcher("shared", "dotted_scope_chain", (node, ctx) => {
    if (!node.key.includes(".")) return undefined;
    const chainInfo = pdxResolveScopeChainSegments(node.key, ctx);
    if (!chainInfo || chainInfo.resolved.length < 1) return undefined;
    return pdxScopeShell(node, ctx, node.key, chainInfo.chainHtml, chainInfo.last.badge, chainInfo.last.scope);
  });

  pdxRegisterBlockMatcher("trigger", "any_state_in_geographic_region", (node, ctx) => {
    const anyStateGeoMatch = node.key.match(/^any_state_in_([a-z0-9_]+)$/);
    if (!anyStateGeoMatch) return undefined;
    return pdxTranslateStateScope(node, ctx, true, false, "", { geographicRegionKey: `geographic_region_${anyStateGeoMatch[1]}` });
  });
}

pdxRegisterDomainAndSharedBlockRules();

export {
  pdxStateFacets,
  pdxFacetPhrase,
  pdxStateAdjective,
  pdxRegionOwnsLead,
  pdxIsUnleveledFact,
  pdxSameLevelSpec,
  pdxBuildingFacts,
  pdxBuildingPhrase,
  pdxJoinBuildingFacts,
  pdxMatchRootTreatyArticle,
  pdxTrySpecialRegionOwnerPattern,
  pdxTranslateStateScope,
  pdxTranslateTreaty,
  pdxFindRealLevel,
  pdxTranslateCustomTooltip,
  pdxMatchSimpleRegionState,
  pdxTryCompositeOrNor,
  pdxNotItems,
  pdxResolveSingleScopeSegment,
  pdxResolveScopeChainSegments,
};
