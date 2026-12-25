import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import nodeAssert from "node:assert/strict";
import { readSiteAppSource } from "./site_frontend_sources.mjs";

const root = process.cwd();
const appSource = readSiteAppSource(root);
const indexSource = fs.readFileSync(path.join(root, "site", "index.html"), "utf8").replace(/^\uFEFF/, "");
const failures = [];

const setView = functionSource("setView");
const resetBoardView = functionSource("resetBoardView");
const changeBoard = functionSource("changeBoard");
const applyHash = functionSource("applyHash");

assert(resetBoardView, "missing resetBoardView helper");
assert(changeBoard, "missing shared changeBoard helper");
assert(/state\.resultsPanelMode\s*=\s*"side"/.test(resetBoardView), "board-view reset should restore the results panel");
assert(/document\.body\.classList\.remove\("filters-collapsed"\)/.test(resetBoardView), "board-view reset should reveal the filter panel");
assert(/updatePanelToggleState\(\)/.test(resetBoardView), "board-view reset should synchronize panel button labels");
assert(/state\.view\s*!==\s*view[\s\S]*resetBoardView\(\)/.test(changeBoard), "changing boards should reset the previous board layout");
assert(/changeBoard\(view,\s*view === "region" \? "stateRegion" : view\)/.test(setView), "navigation should use the shared board change helper");
assert(!/state\.view\s*=/.test(applyHash), "hash routing should use the shared board change helper");
assert(/changeBoard\("company", "company"\)/.test(applyHash), "company hash routing should reset a previous board layout");
assert(/app\/ui\.js\?v=20261114-layout1/.test(indexSource), "UI script cache version should cover the current layout changes");

// Execute the production functions with small DOM/observer stubs on all sites.
for (const site of ["site", "site/vc", "Victorian Century Database"]) {
  const source = fs.readFileSync(path.join(root, site, "app/ui.js"), "utf8");
  const extract = (name) => {
    const match = source.match(new RegExp(`^function ${name}\\([^]*?^}`, "m"));
    nodeAssert.ok(match, `${site}: missing ${name}`);
    return match[0];
  };
  let height = 75.2;
  let observerCallback, observedHeader, resizeCallback;
  const properties = new Map();
  const header = { getBoundingClientRect: () => ({ height }) };
  const context = {
    document: {
      querySelector: () => header,
      documentElement: { style: { setProperty: (key, value) => properties.set(key, value) } },
      fonts: { ready: Promise.resolve() },
    },
    window: { addEventListener: (name, callback, options) => {
      nodeAssert.equal(name, "resize");
      nodeAssert.equal(options.passive, true);
      resizeCallback = callback;
    } },
    ResizeObserver: class {
      constructor(callback) { observerCallback = callback; }
      observe(element) { observedHeader = element; }
    },
  };
  vm.runInNewContext(extract("bindHeaderHeight"), context);
  context.bindHeaderHeight();
  nodeAssert.equal(observedHeader, header, `${site}: observe the actual header`);
  for (const key of ["--header-height", "--chrome-height"]) nodeAssert.equal(properties.get(key), "76px");
  height = 123.4;
  observerCallback();
  nodeAssert.equal(properties.get("--header-height"), "124px");
  nodeAssert.equal(properties.get("--chrome-height"), "124px");
  height = 0;
  observerCallback();
  nodeAssert.equal(properties.get("--header-height"), "124px", `${site}: hidden header must not erase the measured height`);
  height = 96;
  resizeCallback();
  nodeAssert.equal(properties.get("--chrome-height"), "96px");
  height = 107;
  await Promise.resolve();
  nodeAssert.equal(properties.get("--header-height"), "107px", `${site}: font loading must remeasure the header`);
  delete context.ResizeObserver;
  delete context.document.fonts;
  nodeAssert.doesNotThrow(() => context.bindHeaderHeight(), `${site}: resize fallback without observer/font APIs`);
  context.document.querySelector = () => null;
  nodeAssert.doesNotThrow(() => context.bindHeaderHeight(), `${site}: missing header is harmless`);

  const inputs = Object.fromEntries(["searchInput", "eventSearchInput", "journalSearchInput", "decisionSearchInput"].map((key) => [key, { value: "previous query" }]));
  let resets = 0;
  const board = {
    state: {}, els: inputs,
    resetBoardView: () => { resets += 1; },
    clearCultureIncorporationCalculatorState() {},
    clearStateStatisticsCalculatorState() {},
  };
  vm.runInNewContext(extract("changeBoard"), board);
  for (const previous of ["country", "event", "journal", "decision", "company", "technology"]) {
    Object.assign(board.state, { view: previous, search: "previous query", globalSearch: "independent global query", mapFullscreen: true, mapFullscreenReturn: {}, mapFullscreenSnapshot: {} });
    Object.values(inputs).forEach((input) => { input.value = "previous query"; });
    const next = previous === "country" ? "technology" : "country";
    const before = resets;
    board.changeBoard(next, next);
    nodeAssert.equal(board.state.search, "", `${site}: ${previous} search must not leak to ${next}`);
    Object.values(inputs).forEach((input) => nodeAssert.equal(input.value, ""));
    nodeAssert.equal(resets, before + 1);
    nodeAssert.equal(board.state.globalSearch, "independent global query");
    nodeAssert.equal(board.state.mapFullscreen, false);
    nodeAssert.equal(board.state.mapFullscreenSnapshot, null);
    board.state.search = "same board query";
    inputs.searchInput.value = "same board query";
    board.changeBoard(next, "detail");
    nodeAssert.equal(board.state.search, "same board query", `${site}: detail navigation preserves its board search`);
    nodeAssert.equal(inputs.searchInput.value, "same board query");
    nodeAssert.equal(resets, before + 1);
  }
  board.els = {};
  nodeAssert.doesNotThrow(() => board.changeBoard("region", "stateStatistics"), `${site}: absent optional search fields`);
}

if (failures.length) {
  console.error(failures.map((failure) => `- ${failure}`).join("\n"));
  process.exit(1);
}

console.log(JSON.stringify({ board_view_reset: "ok" }, null, 2));

function functionSource(name) {
  const start = appSource.indexOf(`function ${name}`);
  if (start < 0) return "";
  const signatureEnd = appSource.indexOf(")", start);
  const bodyStart = appSource.indexOf("{", signatureEnd);
  if (bodyStart < 0) return "";
  let depth = 0;
  for (let index = bodyStart; index < appSource.length; index += 1) {
    const char = appSource[index];
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return appSource.slice(start, index + 1);
    }
  }
  return appSource.slice(start);
}

function assert(condition, message) {
  if (!condition) failures.push(message);
}
