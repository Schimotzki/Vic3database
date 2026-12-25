/*
 * Pdx Interpreter v3 — Module 08: Full-Rule Registration & Script Analyzer
 *
 * Ensures all domain Trigger, Shared, Weight, and Effect rule modules (05, 06, 07) are loaded
 * into the default registry and exposes top-level script analysis (`pdxAnalyzeScript`).
 */
import {
  parseParadoxScript,
  pdxUnwrapSection,
} from "./01-parser.mjs";
import {
  pdxDeduplicateIncorporatedItems,
} from "./02-tables-and-i18n.mjs";
import {
  pdxCreateContext,
  pdxExtendKnownFacts,
} from "./03-context-and-pills.mjs";
import {
  pdxPruneRedundantExists,
  pdxTranslateNode,
  pdxTranslateStatements,
} from "./05-trigger-leaf-and-flow.mjs";
import "./06-domain-flattening.mjs";
import "./06b-extended-triggers.mjs";
import "./07-effect-and-weight.mjs";
import "./07b-extended-effects.mjs";

/** Translate raw script into items, per top-level statement. Returns { ast, statements:[{node, items}], items }. */
function pdxAnalyzeScript(raw, options = {}) {
  const ast = options.unwrap ? pdxUnwrapSection(parseParadoxScript(raw), options.unwrap) : parseParadoxScript(raw);
  pdxPruneRedundantExists(ast);
  const ctx = pdxExtendKnownFacts(pdxCreateContext(options), ast);
  const statements = ast.map((node) => {
    const result = pdxTranslateNode(node, ctx);
    const items = (Array.isArray(result) ? result : result ? [result] : []).filter(Boolean);
    return { node, items };
  });
  const flatItems = pdxDeduplicateIncorporatedItems(statements.flatMap((s) => s.items));
  return { ast, statements, items: flatItems };
}

export {
  pdxTranslateNode,
  pdxTranslateStatements,
  pdxAnalyzeScript,
};
