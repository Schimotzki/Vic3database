import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const probeRoot = path.join(root, 'runtime-tests', 'on-action-dispatch-v1');
const onActionPath = path.join(probeRoot, 'common', 'on_actions', 'zz_on_action_dispatch_test.txt');
const eventPath = path.join(probeRoot, 'events', 'on_action_dispatch_events.txt');
const testPath = path.join(probeRoot, 'tools', 'scripted_tests', 'on_action_dispatch.txt');

for (const filePath of [onActionPath, eventPath, testPath]) {
  assert.ok(fs.existsSync(filePath), `missing probe file: ${path.relative(root, filePath)}`);
}

const onActions = fs.readFileSync(onActionPath, 'utf8');
const events = fs.readFileSync(eventPath, 'utf8');
const scriptedTest = fs.readFileSync(testPath, 'utf8');

function balancedBraces(source, label) {
  let depth = 0;
  for (const char of source.replace(/#.*$/gm, '')) {
    if (char === '{') depth += 1;
    if (char === '}') depth -= 1;
    assert.ok(depth >= 0, `${label} closes a block before it opens`);
  }
  assert.equal(depth, 0, `${label} has unbalanced braces`);
}

balancedBraces(onActions, 'on-action file');
balancedBraces(events, 'event file');
balancedBraces(scriptedTest, 'scripted-test file');

const topLevelOnActions = [...onActions.matchAll(/^([a-z0-9_]+)\s*=\s*\{/gmi)].map((match) => match[1]);
for (const name of [
  'on_action_dispatch_after_lobby',
  'on_action_dispatch_fixed',
  'on_action_dispatch_fixed_day_2',
  'on_action_dispatch_concurrent',
  'on_action_dispatch_random',
  'on_action_dispatch_first_valid',
  'on_action_dispatch_fallback_source',
  'on_action_dispatch_fallback_target',
]) {
  assert.ok(topLevelOnActions.includes(name), `missing top-level on_action: ${name}`);
}

assert.match(onActions, /on_game_started_after_lobby\s*=\s*\{\s*on_actions\s*=\s*\{\s*on_action_dispatch_after_lobby\s*\}/s);
assert.match(onActions, /on_action_dispatch_fixed\s*=\s*\{\s*events\s*=\s*\{\s*on_action_dispatch\.1\s*delay\s*=\s*\{\s*days\s*=\s*1\s*}\s*on_action_dispatch\.2\s*}\s*on_actions\s*=\s*\{\s*delay\s*=\s*\{\s*days\s*=\s*2\s*}\s*on_action_dispatch_fixed_day_2\s*}\s*}/s);
assert.match(onActions, /on_action_dispatch_fixed_day_2\s*=\s*\{\s*events\s*=\s*\{\s*on_action_dispatch\.3\s*}\s*}/s);
assert.match(onActions, /random_events\s*=\s*\{[\s\S]*?100\s*=\s*on_action_dispatch\.5[\s\S]*?100\s*=\s*on_action_dispatch\.6[\s\S]*?100\s*=\s*on_action_dispatch\.7[\s\S]*?}/);
assert.match(onActions, /first_valid\s*=\s*\{\s*on_action_dispatch\.8\s*on_action_dispatch\.9\s*on_action_dispatch\.10\s*}/s);
assert.match(onActions, /on_action_dispatch_fallback_source\s*=\s*\{[\s\S]*?first_valid\s*=\s*\{\s*on_action_dispatch\.11\s*}[\s\S]*?fallback\s*=\s*on_action_dispatch_fallback_target[\s\S]*?}/);
assert.match(onActions, /on_action_dispatch_concurrent\s*=\s*\{[\s\S]*?events\s*=\s*\{\s*on_action_dispatch\.4\s*}[\s\S]*?effect\s*=\s*\{[\s\S]*?set_local_variable[\s\S]*?save_scope_as/s);

const eventIds = [...events.matchAll(/^on_action_dispatch\.(\d+)\s*=\s*\{/gm)].map((match) => Number(match[1]));
assert.deepEqual(eventIds, Array.from({ length: 13 }, (_, index) => index + 1));
for (const id of [5, 8, 11]) {
  assert.match(events, new RegExp(`on_action_dispatch\\.${id}\\s*=\\s*\\{[\\s\\S]*?trigger\\s*=\\s*\\{\\s*always\\s*=\\s*no\\s*}`, 's'), `event ${id} must be invalid`);
}
for (const id of [6, 7, 9, 10]) {
  assert.match(events, new RegExp(`on_action_dispatch\\.${id}\\s*=\\s*\\{[\\s\\S]*?trigger\\s*=\\s*\\{\\s*always\\s*=\\s*yes\\s*}`, 's'), `event ${id} must be valid`);
}

for (const marker of [
  'on_action_dispatch_fixed_immediate',
  'on_action_dispatch_fixed_day_1',
  'on_action_dispatch_fixed_day_2',
  'on_action_dispatch_concurrent_effect_ran',
  'on_action_dispatch_concurrent_event_ran',
  'on_action_dispatch_effect_local_absent_in_event',
  'on_action_dispatch_effect_scope_absent_in_event',
  'on_action_dispatch_random_exactly_one',
  'on_action_dispatch_first_valid_second',
  'on_action_dispatch_fallback_ran',
]) {
  assert.match(scriptedTest, new RegExp(`has_global_variable\\s*=\\s*${marker}`), `missing success assertion: ${marker}`);
}

console.log('on-action dispatch probe contract passed');
