import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const app = [
  fs.readFileSync(path.join(root, "site", "app", "boards.js"), "utf8"),
  fs.readFileSync(path.join(root, "site", "app", "data.js"), "utf8"),
  fs.readFileSync(path.join(root, "site", "app", "runtime.js"), "utf8"),
  fs.readFileSync(path.join(root, "site", "app", "ui.js"), "utf8"),
].join("\n");
const index = fs.readFileSync(path.join(root, "site", "versions", "1.15.3", "data-index.js"), "utf8");
const html = fs.readFileSync(path.join(root, "site", "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "site", "styles", "home.css"), "utf8");
const search = fs.readFileSync(path.join(root, "site", "versions", "1.15.3", "search-index.js"), "utf8");
const expectedPartyOrder = [
  "anarchist_party",
  "religious_party",
  "revolutionary_party",
  "military_party",
  "communist_party",
  "socialist_party",
  "free_trade_party",
  "radical_party",
  "liberal_party",
  "agrarian_party",
  "fascist_party",
  "conservative_party",
];

assert.match(app, /const partyBoardOrder\s*=\s*\[/, "party board order is missing");
assert.match(app, new RegExp(`partyBoardOrder\\s*=\\s*\\[\\s*${expectedPartyOrder.map((key) => `\\"${key}\\"`).join("[\\s\\S]*")}`), "party board must follow the color order");
assert.equal((app.match(/"[a-z_]+_party"/g) || []).filter((key) => key !== '"revolutionary_party"').length >= 11, true, "party board must list regular parties");
assert.match(app, /function renderPartyBoard\s*\(/, "party board renderer is missing");
assert.match(app, /function renderPartyBoardDetail\s*\(/, "party detail renderer is missing");
assert.match(app, /function partyFlavorRoute\s*\(/, "party flavor route helper is missing");
assert.match(app, /function renderPartyFlavorBoardDetail\s*\(/, "party flavor detail renderer is missing");
assert.match(app, /party\/.*flavor/, "party flavor route is missing");
assert.match(app, /partyFlavorRoute[\s\S]*name_variants/, "party detail must link flavor names to child pages");
assert.match(app, /party-flavor-name-links/, "party detail must render flavor names in the header");

assert.match(app, /renderParadoxWeightBlockHtml/, "join-weight must use the interpreter weight cards");
assert.match(app, /renderParadoxConditionCardHtml/, "party conditions must use the interpreter condition cards");
assert.match(app, /partyUniqueVariants/, "same-name flavor branches must be merged onto one sub-page");
assert.match(app, /partyDynamicNameMechanisms/, "dynamic party names must state their generation mechanism");
assert.match(app, /function renderPartyJoinWeight\s*\(/, "join-weight renderer is missing");
assert.match(app, /partyBoardOrder[\s\S]*revolutionary_party/, "revolutionary party must share the board order");
assert.doesNotMatch(app, /party-board-grid-special|party-special-section/, "party board must use one shared grid");
assert.match(app, /party\.join_weight\?\.raw|row\.join_weight\?\.raw/, "party detailed search must index join weights");
assert.match(app, /kind === "party"/, "party search navigation is missing");
assert.match(index, /"party"\s*:/, "version data index must contain a party chunk");
assert.match(index, /data-parties\.js/, "version data index must load data-parties.js");
assert.match(html, /data-nav-view="party"/, "top navigation must contain a party entry");
assert.match(html, /<option value="party"/, "board selector must contain a party entry");
assert.match(css, /body\[data-view="party"\][\s\S]*?display:\s*none/, "party board must hide map layout panels");
assert.match(css, /\.party-board-grid[\s\S]*?repeat\(4,\s*minmax\(0,\s*1fr\)\)/, "desktop party cards need four columns");
assert.match(css, /@media[\s\S]*?\.party-board-grid[\s\S]*?repeat\(3,\s*minmax\(0,\s*1fr\)\)/, "medium party board needs three columns");
assert.match(css, /@media[\s\S]*?\.party-board-grid[\s\S]*?repeat\(2,\s*minmax\(0,\s*1fr\)\)/, "narrow party board needs two columns");
assert.match(search, /"kind":"party"/, "party records must be searchable");
assert.match(fs.readFileSync(path.join(root, "site", "app", "presentation.js"), "utf8"), /partyFlavorRoute|party.*name_variants/, "country detail must expose party flavor links");
assert.match(fs.readFileSync(path.join(root, "site", "locales", "ui.zh-Hans.js"), "utf8"), /party\.colorOrder/);
assert.match(fs.readFileSync(path.join(root, "site", "locales", "ui.en.js"), "utf8"), /party\.colorOrder/);
console.log("party_board: ok");
