/*
 * Pdx Interpreter v3 — ES Module Barrel Entry Point
 *
 * Re-exports all modular layers in strict DAG topological order (01 -> 09) for direct Node.js
 * unit testing and programmatic analysis. Browser / vm bundle is produced by scripts/build_pdx_interpreter.mjs.
 */
export const PDX_MODULE_FILES = Object.freeze([
  "01-parser.mjs",
  "02-tables-and-i18n.mjs",
  "03-context-and-pills.mjs",
  "04-rule-registry.mjs",
  "05-trigger-leaf-and-flow.mjs",
  "06-domain-flattening.mjs",
  "06b-extended-triggers.mjs",
  "07-effect-and-weight.mjs",
  "07b-extended-effects.mjs",
  "08-statement-dispatcher.mjs",
  "09-view-cards-and-dom.mjs",
]);

export * from "./01-parser.mjs";
export * from "./02-tables-and-i18n.mjs";
export * from "./03-context-and-pills.mjs";
export * from "./04-rule-registry.mjs";
export * from "./05-trigger-leaf-and-flow.mjs";
export * from "./06-domain-flattening.mjs";
export * from "./06b-extended-triggers.mjs";
export * from "./07-effect-and-weight.mjs";
export * from "./07b-extended-effects.mjs";
export * from "./08-statement-dispatcher.mjs";
export * from "./09-view-cards-and-dom.mjs";
