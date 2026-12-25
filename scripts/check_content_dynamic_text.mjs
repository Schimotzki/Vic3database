import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../site/app/content-dynamic-text.js", import.meta.url), "utf8");
const context = { escapeHtml: (value) => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") };
vm.runInNewContext(source, context, { filename: "site/app/content-dynamic-text.js" });

const { readableContentText, readableContentHtml } = context;
assert.equal(typeof readableContentText, "function", "shared readable text converter must be defined");
assert.equal(readableContentText("[ROOT.GetCountry.GetName]的[ROOT.GetCountry.GetRuler.GetPrimaryRoleTitle]"), "（当前国家）的（统治者头衔）");
assert.equal(readableContentText("[ROOT.GetCountry.GetRuler.GetFullName]"), "（统治者姓名）");
assert.equal(readableContentText("[SCOPE.sCharacter('romeo').GetFullName]"), "（相关人物姓名）");
assert.equal(readableContentText("[SCOPE.sLaw('current_law_scope').GetName]"), "（当前法律）");
assert.equal(readableContentText("[SCOPE.gsInterestGroup('relevant_ig').GetName]"), "（相关利益集团）");
assert.equal(readableContentText("[SCOPE.sParty('ruling_party').GetName]"), "（相关政党）");
assert.equal(readableContentText("[SCOPE.sPoliticalLobby('relevant_lobby').GetName]"), "（相关游说团）");
assert.equal(readableContentText("[SCOPE.sState('capital_scope').GetCityHubName]"), "（相关城市）");
assert.equal(readableContentText("[GetGeographicRegion('geographic_region_angola').GetNameNoFormatting]"), "（安哥拉地区）");
assert.equal(readableContentText("[SCOPE.sGoods('coal_scope').GetName]"), "（煤炭）");
assert.equal(readableContentText("[Unknown.GetMystery]"), "（动态内容）");
assert.equal(readableContentText("[concept_heir]"), "[concept_heir]", "concept links must remain intact");
const html = readableContentHtml("由[ROOT.GetCountry.GetRuler.GetPrimaryRoleTitle]决定");
assert.match(html, /class="dynamic-content-token"/);
assert.match(html, /title="\[ROOT\.GetCountry\.GetRuler\.GetPrimaryRoleTitle\]"/);
assert.match(html, /（统治者头衔）/);
assert.doesNotMatch(html, /<script/i, "converter output must remain escaped HTML");

// Compare lexical content independently of display whitespace. Strings, escapes
// and comments are atomic: changing their contents must fail this comparison.
function scriptTokens(text) {
  const tokens = [];
  const pattern = /\s+|#[^\r\n]*|\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*(?:"|$)|'(?:\\[\s\S]|[^'\\])*(?:'|$)|\\[\s\S]|[{}]|[^\s{}#"'\\/]+|\//gy;
  let match;
  while ((match = pattern.exec(text))) {
    if (!/^\s+$/.test(match[0])) tokens.push(match[0]);
  }
  assert.equal(pattern.lastIndex, 0);
  return tokens;
}

const { formatContentScript } = context;
assert.equal(typeof formatContentScript, "function");
assert.equal(formatContentScript(null), "");
assert.equal(formatContentScript(0), "0");
assert.equal(formatContentScript("root = {\nleaf = { value = yes }\nnext = no\n}"), "root = {\n  leaf = {\n    value = yes\n  }\n  next = no\n}");
const fixtures = [
  'root={ value="{ literal } # not comment" child={ n=1 } }',
  String.raw`root = { value = "escaped \" } { \\ quote" child = { n = 1 } }`,
  "root={ value='} literal { # text' child={ n=1 } }",
  'root={ # } { comment stays exact  \r\nchild={ n=1 } # { } trailing  \r\n}',
  'root={ // } { comment stays exact  \nchild={ n=1 }\n}',
  'root={ /* } { \n  multiline comment */ child={ n=1 } }',
  String.raw`root={ escaped=\{ other=\} child={ n=1 } }`,
  'root={ value="first\n  } { second" child={ n=1 } }',
  'root={ value="unterminated } {',
  'root={ /* unterminated } {',
  '}} root={ child={ n=1 }',
  'root={ value="<script>&\"unsafe\"" }',
  'root={x=1}next={y=2}# comment\nlast=yes',
];
for (const fixture of fixtures) {
  const formatted = formatContentScript(fixture);
  assert.deepEqual(scriptTokens(formatted), scriptTokens(fixture), "formatting must preserve lexical content");
  assert.equal(formatContentScript(formatted), formatted, "formatting must be idempotent");
}
assert.match(formatContentScript('root={ value="}{" # } {\nnext=yes\n}'), /\n  next=yes\n}$/);
assert.match(formatContentScript(String.raw`root={ value=\} child={ n=1 } }`), /\n  value=\\} child=\{\n    n=1/);

for (const locale of ["zh-Hans", "en"]) {
  context.localeRuntime = { current: locale };
  const tokenHtml = readableContentHtml('[ROOT.GetCountry.GetName] <script>');
  assert.match(tokenHtml, /tabindex="0"/);
  assert.match(tokenHtml, /data-concept-kind="dynamicText"/);
  assert.match(tokenHtml, /data-concept-key="\[ROOT\.GetCountry\.GetName\]"/);
  assert.match(tokenHtml, /data-concept-description="[^"]+"/);
  assert.match(tokenHtml, /aria-description=/);
  assert.doesNotMatch(tokenHtml, /data-concept-search=|href=|data-concept-kind="country"/);
  assert.match(tokenHtml, /&lt;script&gt;/);
  assert.match(tokenHtml, locale === "en" ? /current country/ : /当前国家/);
  assert.match(tokenHtml, locale === "en" ? /current game context/ : /游戏当前上下文/);
}
context.localeRuntime.current = "zh-Hans";

const readApp = (name) => fs.readFileSync(new URL(`../site/app/${name}.js`, import.meta.url), "utf8");
const journals = readApp("journals");
const events = readApp("events");
vm.runInNewContext(`${journals}\n${events}`, context);
context.t = (key, fallback) => typeof fallback === "string" ? fallback : key;
context.localizedNumber = String;
context.journalEntryGroups = [{ id: 'long"group', locales: { zhHans: { name: 'Long "group" & name' } } }];
const raw = 'root={ value="}<script>" child={ n=1 } }';
const escapedScript = context.escapeHtml(formatContentScript(raw));
assert.ok(context.journalConditionSection("label", raw).includes(`<pre>${escapedScript}</pre>`));
context.document = { documentElement: { lang: "zh-Hans" } };
assert.ok(context.journalOutcomesHtml({ outcomes: [{ raw }] }).includes(`<pre>${escapedScript}</pre>`));
context.relatedCountriesHtml = () => "";
context.standaloneSiteConfig = null;
const journalHtml = context.journalDetailHtml({ id: "fixture", raw, sources: [] });
assert.ok(journalHtml.includes(`<pre>${escapedScript}</pre>`));
context.eventOptionText = () => "Option";
assert.ok(context.eventOptionDetailHtml({}, { script: raw }, 0).includes(`<pre>${escapedScript}</pre>`));
assert.match(events, /escapeHtml\(formatContentScript\(event\.script\[key\]\)\)/);
assert.match(context.journalSectionHtml('long"group', []), /title="Long &quot;group&quot; &amp; name"/);
for (const source of [journals, events]) {
  assert.equal((source.match(/<span title=/g) || []).length, 2, "group name titles must cover navigation and results");
  assert.equal((source.match(/<code title=/g) || []).length, 2, "group ID titles must cover navigation and results");
}

// Exercise the existing delegated hover/focus handlers without a browser.
const ui = readApp("ui");
const functionSource = (name) => {
  const start = ui.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} must exist`);
  const next = ui.indexOf("\nfunction ", start + 1);
  return ui.slice(start, next < 0 ? undefined : next);
};
const handlers = new Map();
const shown = [];
const scheduled = [];
const target = {
  dataset: { conceptKey: "[ROOT.GetCountry.GetName]", conceptKind: "dynamicText" },
  getBoundingClientRect: () => ({ right: 125, top: 40 }),
};
const eventContext = {
  document: { addEventListener: (name, handler) => handlers.set(name, handler) },
  scheduleConceptTooltip: (...args) => scheduled.push(args),
  showConceptTooltip: (...args) => shown.push(args),
  hideConceptTooltip: () => {},
};
vm.runInNewContext(`${functionSource("bindConceptEvents")}\nbindConceptEvents();`, eventContext);
const targetEvent = { target: { closest: () => target }, clientX: 90, clientY: 30 };
handlers.get("pointerover")(targetEvent);
handlers.get("mouseover")(targetEvent);
handlers.get("focusin")(targetEvent);
assert.equal(scheduled.length, 2);
assert.equal(scheduled[0][0], target);
assert.equal(shown[0][0], target);
assert.equal(shown[0][1].clientX, 125);
assert.equal(shown[0][1].clientY, 40);
let prevented = false;
handlers.get("contextmenu")({ ...targetEvent, preventDefault: () => { prevented = true; } });
assert.equal(prevented, false, "dynamic text must not pretend to filter a real entity");

const styles = fs.readFileSync(new URL("../site/styles/events.css", import.meta.url), "utf8");
assert.match(styles, /\.dynamic-content-token:focus-visible\s*\{[^}]*outline:/);
assert.match(styles, /\.event-group-title small\s*\{[^}]*flex: 0 0 auto;[^}]*white-space: nowrap/);
assert.match(styles, /\.event-group-nav-item small\s*\{[^}]*min-width: max-content/);
for (const selector of [".event-group-title code", ".event-group-nav-item code"]) {
  const declaration = styles.slice(styles.indexOf(`${selector} {`)).split("}")[0];
  assert.match(declaration, /min-width: 0/);
  assert.match(declaration, /text-overflow: ellipsis/);
}

console.log(JSON.stringify({ content_dynamic_text: "ok", formatter_fixtures: fixtures.length, tooltip: "hover/focus delegated", script_rendering: "journal/event escaped", group_overflow: "contract ok" }, null, 2));
