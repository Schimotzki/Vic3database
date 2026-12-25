import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("runtime-tests/modifier-flow-v1");

function read(relativePath) {
  const fullPath = path.join(root, relativePath);
  assert.ok(fs.existsSync(fullPath), `missing probe file: ${relativePath}`);
  return fs.readFileSync(fullPath, "utf8");
}

function balancedBraces(source, label) {
  let depth = 0;
  for (const character of source) {
    if (character === "{") depth += 1;
    if (character === "}") depth -= 1;
    assert.ok(depth >= 0, `${label} closes before it opens`);
  }
  assert.equal(depth, 0, `${label} has unbalanced braces`);
}

const descriptor = read("descriptor.mod");
const modifierTypes = read("common/modifier_type_definitions/zz_modifier_flow_types.txt");
const staticModifiers = read("common/static_modifiers/zz_modifier_flow_modifiers.txt");
const onActions = read("common/on_actions/zz_modifier_flow_on_actions.txt");
const events = read("events/modifier_flow_events.txt");
const scriptedTests = read("tools/scripted_tests/modifier_flow.txt");
const contentLoad = fs.readFileSync(path.resolve("runtime-tests/vanilla-userdir-v5/content_load.json"), "utf8");

balancedBraces(modifierTypes, "modifier type file");
balancedBraces(staticModifiers, "static modifier file");
balancedBraces(onActions, "on-action file");
balancedBraces(events, "event file");
balancedBraces(scriptedTests, "scripted-test file");

assert.match(descriptor, /name\s*=\s*"Vicdata Modifier Flow Runtime Probe v1"/);
assert.match(contentLoad, /D:\\\\Bot\\\\Vic3\\\\Victoria3_DB\\\\runtime-tests\\\\modifier-flow-v1/);
assert.match(modifierTypes, /country_vicdata_modifier_flow_country_add\s*=\s*\{/);
assert.match(modifierTypes, /state_vicdata_modifier_flow_country_source_add\s*=\s*\{/);
assert.match(modifierTypes, /state_vicdata_modifier_flow_state_source_add\s*=\s*\{/);
assert.match(staticModifiers, /modifier_flow_country_source\s*=\s*\{[\s\S]*country_vicdata_modifier_flow_country_add\s*=\s*11[\s\S]*state_vicdata_modifier_flow_country_source_add\s*=\s*13/);
assert.match(staticModifiers, /modifier_flow_state_source\s*=\s*\{[\s\S]*state_vicdata_modifier_flow_state_source_add\s*=\s*17/);
assert.match(onActions, /on_game_started_after_lobby\s*=\s*\{[\s\S]*on_actions\s*=\s*\{\s*modifier_flow_after_lobby\s*\}/);
assert.match(onActions, /c:GBR\s*=\s*\{[\s\S]*trigger_event\s*=\s*\{\s*id\s*=\s*modifier_flow\.1/);

for (const eventId of [1, 2, 3]) {
  assert.match(events, new RegExp(`modifier_flow\\.${eventId}\\s*=\\s*\\{`));
}

assert.match(events, /add_modifier\s*=\s*modifier_flow_country_source/);
assert.match(events, /add_modifier\s*=\s*modifier_flow_state_source/);
assert.match(events, /remove_modifier\s*=\s*modifier_flow_country_source/);
assert.match(events, /remove_modifier\s*=\s*modifier_flow_state_source/);
assert.match(events, /trigger_event\s*=\s*\{\s*id\s*=\s*modifier_flow\.2\s+days\s*=\s*1/);
assert.match(events, /trigger_event\s*=\s*\{\s*id\s*=\s*modifier_flow\.3\s+days\s*=\s*1/);

for (const phase of ["baseline", "immediate_add", "delayed_add", "immediate_remove", "delayed_remove"]) {
  assert.match(events, new RegExp(`MODIFIER_FLOW_${phase.toUpperCase()}_BEGIN`));
  assert.match(events, new RegExp(`MODIFIER_FLOW_${phase.toUpperCase()}_END`));
}

for (const expression of [
  "modifier:country_vicdata_modifier_flow_country_add",
  "modifier:state_vicdata_modifier_flow_country_source_add",
  "modifier:state_vicdata_modifier_flow_state_source_add",
]) {
  assert.ok(events.includes(expression), `missing modifier read: ${expression}`);
}

assert.match(events, /scope:probe_country\s*\?=\s*\{[\s\S]*modifier:country_vicdata_modifier_flow_country_add/);
assert.match(events, /scope:probe_state\s*\?=\s*\{[\s\S]*modifier:state_vicdata_modifier_flow_country_source_add/);
assert.match(events, /scope:probe_state\s*\?=\s*\{[\s\S]*modifier:state_vicdata_modifier_flow_state_source_add/);

assert.match(scriptedTests, /last_date\s*=\s*"1836\.1\.10"/);
assert.match(events, /modifier_flow\.4\s*=\s*\{/);

console.log("Modifier flow probe contract passed.");
