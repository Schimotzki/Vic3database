/*
 * Pdx Interpreter v3 — Module 04: Tri-Modal Rule Registry (Trigger / Weight / Effect / Shared)
 *
 * Replaces monolithic switch statements with an explicit, duplicate-guarded registry:
 *  - Isolates `trigger`, `weight`, `effect`, and `shared` rules so homonymous Clausewitz keys
 *    can carry distinct semantics per modality without colliding.
 *  - Throws immediately on duplicate key registration within the same modality (preventing
 *    unreachable duplicate-case bugs such as TechDebt D-01).
 *  - Holds the late-bound recursive statement translator handle so domain modules remain a strict DAG
 *    with zero circular ES module imports.
 */

const PDX_VALID_RULE_MODES = new Set(["trigger", "weight", "effect", "shared"]);

function pdxCreateRuleRegistry() {
  const pairMaps = {
    trigger: new Map(),
    weight: new Map(),
    effect: new Map(),
    shared: new Map(),
  };
  const pairMatchers = {
    trigger: [],
    weight: [],
    effect: [],
    shared: [],
  };
  const pairMatcherNames = {
    trigger: new Set(),
    weight: new Set(),
    effect: new Set(),
    shared: new Set(),
  };
  const blockMaps = {
    trigger: new Map(),
    weight: new Map(),
    effect: new Map(),
    shared: new Map(),
  };
  const blockMatchers = {
    trigger: [],
    weight: [],
    effect: [],
    shared: [],
  };
  const blockMatcherNames = {
    trigger: new Set(),
    weight: new Set(),
    effect: new Set(),
    shared: new Set(),
  };

  function assertValidMode(mode) {
    if (!PDX_VALID_RULE_MODES.has(mode)) {
      throw new Error(`Invalid Paradox interpreter rule mode: "${mode}"`);
    }
  }

  function modeSearchOrder(activeMode) {
    const m = PDX_VALID_RULE_MODES.has(activeMode) ? activeMode : "trigger";
    if (m === "effect") return ["effect", "shared", "trigger"];
    if (m === "weight") return ["weight", "shared", "trigger", "effect"];
    if (m === "shared") return ["shared", "trigger", "effect"];
    return ["trigger", "shared", "effect"];
  }

  function registerPairRules(mode, rulesRecord) {
    assertValidMode(mode);
    const target = pairMaps[mode];
    for (const [key, handler] of Object.entries(rulesRecord || {})) {
      if (typeof handler !== "function") {
        throw new TypeError(`Pair rule "${key}" in mode "${mode}" must be a function`);
      }
      if (target.has(key)) {
        throw new Error(`Duplicate pair rule "${key}" registered in mode "${mode}"`);
      }
      target.set(key, handler);
    }
  }

  function registerPairMatcher(mode, name, matcherFn) {
    assertValidMode(mode);
    if (!name || typeof matcherFn !== "function") {
      throw new TypeError(`Pair matcher "${name}" in mode "${mode}" requires a name and function`);
    }
    if (pairMatcherNames[mode].has(name)) {
      throw new Error(`Duplicate pair matcher "${name}" registered in mode "${mode}"`);
    }
    pairMatcherNames[mode].add(name);
    pairMatchers[mode].push({ name, match: matcherFn });
  }

  function registerBlockRules(mode, rulesRecord) {
    assertValidMode(mode);
    const target = blockMaps[mode];
    for (const [key, handler] of Object.entries(rulesRecord || {})) {
      if (typeof handler !== "function") {
        throw new TypeError(`Block rule "${key}" in mode "${mode}" must be a function`);
      }
      if (target.has(key)) {
        throw new Error(`Duplicate block rule "${key}" registered in mode "${mode}"`);
      }
      target.set(key, handler);
    }
  }

  function registerBlockMatcher(mode, name, matcherFn) {
    assertValidMode(mode);
    if (!name || typeof matcherFn !== "function") {
      throw new TypeError(`Block matcher "${name}" in mode "${mode}" requires a name and function`);
    }
    if (blockMatcherNames[mode].has(name)) {
      throw new Error(`Duplicate block matcher "${name}" registered in mode "${mode}"`);
    }
    blockMatcherNames[mode].add(name);
    blockMatchers[mode].push({ name, match: matcherFn });
  }

  function dispatchPair(node, ctx) {
    const order = modeSearchOrder(ctx?.mode);
    const lowerKey = typeof node.key === "string" ? node.key.toLowerCase() : "";
    for (const m of order) {
      const exact = pairMaps[m].get(node.key) || (lowerKey && lowerKey !== node.key ? pairMaps[m].get(lowerKey) : undefined);
      if (exact) return { handled: true, value: exact(node, ctx) };
      for (const entry of pairMatchers[m]) {
        const res = entry.match(node, ctx);
        if (res !== undefined) return { handled: true, value: res };
      }
    }
    return { handled: false, value: null };
  }

  function dispatchBlock(node, ctx) {
    const order = modeSearchOrder(ctx?.mode);
    const lowerKey = typeof node.key === "string" ? node.key.toLowerCase() : "";
    for (const m of order) {
      const exact = blockMaps[m].get(node.key) || (lowerKey && lowerKey !== node.key ? blockMaps[m].get(lowerKey) : undefined);
      if (exact) return { handled: true, value: exact(node, ctx) };
      for (const entry of blockMatchers[m]) {
        const res = entry.match(node, ctx);
        if (res !== undefined) return { handled: true, value: res };
      }
    }
    return { handled: false, value: null };
  }

  function stats() {
    return {
      pairCounts: Object.fromEntries(Object.entries(pairMaps).map(([m, map]) => [m, map.size])),
      pairMatcherCounts: Object.fromEntries(Object.entries(pairMatchers).map(([m, list]) => [m, list.length])),
      blockCounts: Object.fromEntries(Object.entries(blockMaps).map(([m, map]) => [m, map.size])),
      blockMatcherCounts: Object.fromEntries(Object.entries(blockMatchers).map(([m, list]) => [m, list.length])),
    };
  }

  return {
    registerPairRules,
    registerPairMatcher,
    registerBlockRules,
    registerBlockMatcher,
    dispatchPair,
    dispatchBlock,
    stats,
  };
}

const PDX_DEFAULT_REGISTRY = pdxCreateRuleRegistry();

let pdxBoundStatementTranslator = null;
let pdxBoundValueBlockSummarizer = null;

function pdxBindStatementTranslator(fn) {
  pdxBoundStatementTranslator = fn;
}

function pdxRunStatements(nodes, ctx, listMode = "and") {
  if (typeof pdxBoundStatementTranslator !== "function") {
    throw new Error("Paradox statement translator has not been bound yet");
  }
  return pdxBoundStatementTranslator(nodes, ctx, listMode);
}

function pdxBindValueBlockSummarizer(fn) {
  pdxBoundValueBlockSummarizer = fn;
}

function pdxSummarizeValueBlock(blockNode, ctx, options) {
  if (typeof pdxBoundValueBlockSummarizer !== "function") {
    throw new Error("Paradox value-block summarizer has not been bound yet");
  }
  return pdxBoundValueBlockSummarizer(blockNode, ctx, options);
}

function pdxRegisterPairRules(mode, rulesRecord) {
  PDX_DEFAULT_REGISTRY.registerPairRules(mode, rulesRecord);
}

function pdxRegisterPairMatcher(mode, name, matcherFn) {
  PDX_DEFAULT_REGISTRY.registerPairMatcher(mode, name, matcherFn);
}

function pdxRegisterBlockRules(mode, rulesRecord) {
  PDX_DEFAULT_REGISTRY.registerBlockRules(mode, rulesRecord);
}

function pdxRegisterBlockMatcher(mode, name, matcherFn) {
  PDX_DEFAULT_REGISTRY.registerBlockMatcher(mode, name, matcherFn);
}

export {
  PDX_VALID_RULE_MODES,
  PDX_DEFAULT_REGISTRY,
  pdxCreateRuleRegistry,
  pdxBindStatementTranslator,
  pdxRunStatements,
  pdxBindValueBlockSummarizer,
  pdxSummarizeValueBlock,
  pdxRegisterPairRules,
  pdxRegisterPairMatcher,
  pdxRegisterBlockRules,
  pdxRegisterBlockMatcher,
};
