import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const probeRoot = path.join(root, 'runtime-tests', 'journal-entry-lifecycle-v1');
const files = {
  descriptor: path.join(probeRoot, 'descriptor.mod'),
  groups: path.join(probeRoot, 'common', 'journal_entry_groups', 'zz_journal_entry_lifecycle_groups.txt'),
  entries: path.join(probeRoot, 'common', 'journal_entries', 'zz_journal_entry_lifecycle_test.txt'),
  onActions: path.join(probeRoot, 'common', 'on_actions', 'zz_journal_entry_lifecycle_on_actions.txt'),
  events: path.join(probeRoot, 'events', 'journal_entry_lifecycle_events.txt'),
  scriptedTest: path.join(probeRoot, 'tools', 'scripted_tests', 'journal_entry_lifecycle.txt'),
  zh: path.join(probeRoot, 'localization', 'simp_chinese', 'journal_entry_lifecycle_l_simp_chinese.yml'),
  en: path.join(probeRoot, 'localization', 'english', 'journal_entry_lifecycle_l_english.yml'),
};

for (const filePath of Object.values(files)) {
  assert.ok(fs.existsSync(filePath), `missing probe file: ${path.relative(root, filePath)}`);
}

function tokenize(source) {
  const tokens = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) { index += 1; continue; }
    if (char === '#') {
      while (index < source.length && source[index] !== '\n') index += 1;
      continue;
    }
    const doubleOperator = source.slice(index, index + 2);
    if (['?=', '>=', '<=', '!='].includes(doubleOperator)) {
      tokens.push(doubleOperator);
      index += 2;
      continue;
    }
    if ('{}=><'.includes(char)) { tokens.push(char); index += 1; continue; }
    if (char === '"') {
      let value = '';
      index += 1;
      while (index < source.length && source[index] !== '"') {
        if (source[index] === '\\' && index + 1 < source.length) {
          value += source[index] + source[index + 1];
          index += 2;
        } else {
          value += source[index];
          index += 1;
        }
      }
      assert.equal(source[index], '"', 'unterminated quoted string');
      index += 1;
      tokens.push(value);
      continue;
    }
    let end = index;
    while (end < source.length && !/[\s{}=#"]/u.test(source[end])) end += 1;
    tokens.push(source.slice(index, end));
    index = end;
  }
  return tokens;
}

function parseScript(source) {
  const tokens = tokenize(source);
  let index = 0;
  function parseBlock(expectClose = false) {
    const nodes = [];
    while (index < tokens.length) {
      if (tokens[index] === '}') {
        assert.ok(expectClose, 'unexpected closing brace');
        index += 1;
        return nodes;
      }
      const key = tokens[index++];
      if (['=', '?=', '>=', '<=', '!=', '>', '<'].includes(tokens[index])) {
        const operator = tokens[index++];
        if (tokens[index] === '{') {
          index += 1;
          nodes.push({ key, operator, value: parseBlock(true) });
        } else {
          assert.ok(index < tokens.length, `missing value for ${key}`);
          nodes.push({ key, operator, value: tokens[index++] });
        }
      } else {
        nodes.push({ key: null, value: key });
      }
    }
    assert.ok(!expectClose, 'unclosed block');
    return nodes;
  }
  return parseBlock(false);
}

function block(nodes, key) {
  const match = nodes.find((node) => node.key === key && Array.isArray(node.value));
  assert.ok(match, `missing block: ${key}`);
  return match.value;
}

function scalar(nodes, key) {
  return nodes.find((node) => node.key === key && !Array.isArray(node.value))?.value;
}

function hasScalar(nodes, key, value) {
  return nodes.some((node) => node.key === key && node.value === value);
}

function hasScalarDeep(nodes, key, value) {
  return nodes.some((node) => (
    (node.key === key && node.value === value)
    || (Array.isArray(node.value) && hasScalarDeep(node.value, key, value))
  ));
}

for (const filePath of [files.groups, files.entries, files.onActions, files.events, files.scriptedTest]) {
  const data = fs.readFileSync(filePath);
  assert.deepEqual([...data.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${path.basename(filePath)} missing UTF-8 BOM`);
}

const groups = parseScript(fs.readFileSync(files.groups, 'utf8'));
assert.equal(scalar(block(groups, 'je_group_lifecycle_probe_country'), 'context'), 'country');
assert.equal(scalar(block(groups, 'je_group_lifecycle_probe_global'), 'context'), 'none');

const entries = parseScript(fs.readFileSync(files.entries, 'utf8'));
const entryKeys = entries.filter((node) => node.key?.startsWith('je_lifecycle_probe_')).map((node) => node.key);
assert.deepEqual(entryKeys, [
  'je_lifecycle_probe_activation',
  'je_lifecycle_probe_complete',
  'je_lifecycle_probe_fail',
  'je_lifecycle_probe_invalid',
  'je_lifecycle_probe_status',
  'je_lifecycle_probe_involved',
]);

const activation = block(entries, 'je_lifecycle_probe_activation');
assert.ok(hasScalar(block(activation, 'possible'), 'always', 'no'));
assert.ok(hasScalar(block(activation, 'immediate'), 'set_global_variable', 'je_lifecycle_probe_activation_immediate'));

for (const [key, triggerKey, triggerVariable, effectKey, effectMarker] of [
  ['je_lifecycle_probe_complete', 'complete', 'je_lifecycle_probe_complete_trigger', 'on_complete', 'je_lifecycle_probe_completed'],
  ['je_lifecycle_probe_fail', 'fail', 'je_lifecycle_probe_fail_trigger', 'on_fail', 'je_lifecycle_probe_failed'],
  ['je_lifecycle_probe_invalid', 'invalid', 'je_lifecycle_probe_invalid_trigger', 'on_invalid', 'je_lifecycle_probe_invalidated'],
]) {
  const entry = block(entries, key);
  assert.ok(hasScalar(block(entry, triggerKey), 'has_variable', triggerVariable), `${key} trigger mismatch`);
  assert.ok(hasScalar(block(entry, effectKey), 'set_global_variable', effectMarker), `${key} outcome mismatch`);
}

const statusEntry = block(entries, 'je_lifecycle_probe_status');
assert.ok(hasScalar(block(statusEntry, 'immediate'), 'set_global_variable', 'je_lifecycle_probe_status_immediate'));
assert.ok(hasScalarDeep(block(statusEntry, 'immediate'), 'save_scope_as', 'je_lifecycle_probe_status_target'));
assert.ok(hasScalarDeep(block(statusEntry, 'immediate'), 'set_global_variable', 'je_lifecycle_probe_target_saved'));
assert.ok(hasScalarDeep(block(statusEntry, 'immediate'), 'set_global_variable', 'je_lifecycle_probe_target_is_fra'));
const statusDesc = block(statusEntry, 'status_desc');
const statusBranches = block(statusDesc, 'first_valid').filter((node) => node.key === 'triggered_desc').map((node) => node.value);
assert.equal(statusBranches.length, 2);
assert.equal(scalar(statusBranches[0], 'desc'), 'je_lifecycle_probe_status_updated');
assert.ok(hasScalar(block(statusBranches[0], 'trigger'), 'has_variable', 'je_lifecycle_probe_status_updated'));
assert.equal(scalar(statusBranches[1], 'desc'), 'je_lifecycle_probe_status_initial');
assert.ok(hasScalar(block(statusBranches[1], 'trigger'), 'always', 'yes'));

const involved = block(entries, 'je_lifecycle_probe_involved');
assert.equal(scalar(involved, 'group'), 'je_group_lifecycle_probe_global');
assert.ok(hasScalar(block(involved, 'possible'), 'always', 'yes'));
const involvedCondition = block(block(involved, 'should_be_involved'), 'OR');
assert.ok(hasScalar(involvedCondition, 'c:GBR', 'this'));
assert.ok(hasScalar(involvedCondition, 'c:FRA', 'this'));
assert.ok(involved.some((node) => node.key === 'immediate_all_involved'));

const onActions = parseScript(fs.readFileSync(files.onActions, 'utf8'));
const gameStart = block(onActions, 'on_game_started_after_lobby');
assert.ok(block(gameStart, 'on_actions').some((node) => node.value === 'journal_entry_lifecycle_after_lobby'));
const entry = block(onActions, 'journal_entry_lifecycle_after_lobby');
const entryEffect = block(entry, 'effect');
assert.ok(hasScalar(entryEffect, 'add_contextless_journal_entry', 'je_lifecycle_probe_involved'));
const gbr = block(entryEffect, 'c:GBR');
assert.equal(gbr.filter((node) => node.key === 'add_journal_entry').length, 5);
assert.equal(gbr.filter((node) => node.key === 'trigger_event').length, 3);
const statusAdd = gbr.filter((node) => node.key === 'add_journal_entry')
  .map((node) => node.value)
  .find((value) => Array.isArray(value) && scalar(value, 'type') === 'je_lifecycle_probe_status');
assert.ok(statusAdd, 'missing status journal entry addition');
assert.equal(scalar(statusAdd, 'target'), 'c:FRA');

const events = parseScript(fs.readFileSync(files.events, 'utf8'));
assert.equal(scalar(events, 'namespace'), 'journal_entry_lifecycle');
const eventKeys = events.filter((node) => node.key?.startsWith('journal_entry_lifecycle.')).map((node) => node.key);
assert.deepEqual(eventKeys, [
  'journal_entry_lifecycle.1',
  'journal_entry_lifecycle.2',
  'journal_entry_lifecycle.3',
  'journal_entry_lifecycle.4',
]);
const diagnosticEvent = block(events, 'journal_entry_lifecycle.4');
assert.equal(scalar(diagnosticEvent, 'orphan'), 'yes');
for (const [successMarker, failureMarker] of [
  ['JE_LIFECYCLE_CHECK_ACTIVATION_IMMEDIATE_PRESENT', 'JE_LIFECYCLE_CHECK_ACTIVATION_IMMEDIATE_ABSENT'],
  ['JE_LIFECYCLE_CHECK_COMPLETED_PRESENT', 'JE_LIFECYCLE_CHECK_COMPLETED_ABSENT'],
  ['JE_LIFECYCLE_CHECK_FAILED_PRESENT', 'JE_LIFECYCLE_CHECK_FAILED_ABSENT'],
  ['JE_LIFECYCLE_CHECK_INVALIDATED_PRESENT', 'JE_LIFECYCLE_CHECK_INVALIDATED_ABSENT'],
  ['JE_LIFECYCLE_CHECK_STATUS_IMMEDIATE_PRESENT', 'JE_LIFECYCLE_CHECK_STATUS_IMMEDIATE_ABSENT'],
  ['JE_LIFECYCLE_CHECK_STATUS_UPDATED_PRESENT', 'JE_LIFECYCLE_CHECK_STATUS_UPDATED_ABSENT'],
  ['JE_LIFECYCLE_CHECK_TARGET_SAVED_PRESENT', 'JE_LIFECYCLE_CHECK_TARGET_SAVED_ABSENT'],
  ['JE_LIFECYCLE_CHECK_TARGET_IS_FRA_PRESENT', 'JE_LIFECYCLE_CHECK_TARGET_IS_FRA_ABSENT'],
  ['JE_LIFECYCLE_CHECK_INVOLVED_GBR_PRESENT', 'JE_LIFECYCLE_CHECK_INVOLVED_GBR_ABSENT'],
  ['JE_LIFECYCLE_CHECK_INVOLVED_FRA_PRESENT', 'JE_LIFECYCLE_CHECK_INVOLVED_FRA_ABSENT'],
  ['JE_LIFECYCLE_CHECK_NO_UNEXPECTED_INVOLVED', 'JE_LIFECYCLE_CHECK_UNEXPECTED_INVOLVED_PRESENT'],
  ['JE_LIFECYCLE_CHECK_ACTIVATION_ACTIVE', 'JE_LIFECYCLE_CHECK_ACTIVATION_INACTIVE'],
  ['JE_LIFECYCLE_CHECK_STATUS_ACTIVE', 'JE_LIFECYCLE_CHECK_STATUS_INACTIVE'],
  ['JE_LIFECYCLE_CHECK_COMPLETE_INACTIVE', 'JE_LIFECYCLE_CHECK_COMPLETE_ACTIVE'],
  ['JE_LIFECYCLE_CHECK_FAIL_INACTIVE', 'JE_LIFECYCLE_CHECK_FAIL_ACTIVE'],
  ['JE_LIFECYCLE_CHECK_INVALID_INACTIVE', 'JE_LIFECYCLE_CHECK_INVALID_ACTIVE'],
]) {
  assert.ok(hasScalarDeep(diagnosticEvent, 'debug_log', successMarker), `missing diagnostic marker: ${successMarker}`);
  assert.ok(hasScalarDeep(diagnosticEvent, 'debug_log', failureMarker), `missing diagnostic marker: ${failureMarker}`);
}

const scriptedTest = fs.readFileSync(files.scriptedTest, 'utf8');
assert.match(scriptedTest, /success\s*=\s*\{[\s\S]*?c:GBR\s*\?=\s*\{/);
for (const marker of [
  'je_lifecycle_probe_activation_immediate',
  'je_lifecycle_probe_completed',
  'je_lifecycle_probe_failed',
  'je_lifecycle_probe_invalidated',
  'je_lifecycle_probe_status_immediate',
  'je_lifecycle_probe_status_updated',
  'je_lifecycle_probe_target_saved',
  'je_lifecycle_probe_target_is_fra',
  'je_lifecycle_probe_involved_gbr',
  'je_lifecycle_probe_involved_fra',
]) {
  assert.match(scriptedTest, new RegExp(`has_global_variable\\s*=\\s*${marker}`), `missing test marker: ${marker}`);
}
for (const key of ['je_lifecycle_probe_complete', 'je_lifecycle_probe_fail', 'je_lifecycle_probe_invalid']) {
  assert.match(scriptedTest, new RegExp(`NOT\\s*=\\s*\\{\\s*has_journal_entry\\s*=\\s*${key}\\s*}`), `missing inactive assertion: ${key}`);
}
assert.match(scriptedTest, /NOT\s*=\s*\{\s*has_global_variable\s*=\s*je_lifecycle_probe_unexpected_involved_country\s*}/);

function localizationKeys(filePath, language) {
  const data = fs.readFileSync(filePath);
  assert.equal(data[0], 0xef, `${path.basename(filePath)} missing UTF-8 BOM`);
  assert.equal(data[1], 0xbb, `${path.basename(filePath)} missing UTF-8 BOM`);
  assert.equal(data[2], 0xbf, `${path.basename(filePath)} missing UTF-8 BOM`);
  const text = data.toString('utf8').replace(/^\ufeff/, '');
  assert.match(text, new RegExp(`^l_${language}:`, 'm'));
  return new Set([...text.matchAll(/^\s+([A-Za-z0-9_.-]+):(?:\d+)?\s+"/gm)].map((match) => match[1]));
}

const zhKeys = localizationKeys(files.zh, 'simp_chinese');
const enKeys = localizationKeys(files.en, 'english');
assert.deepEqual([...zhKeys].sort(), [...enKeys].sort(), 'localization key sets differ');
for (const key of [
  ...entryKeys.flatMap((entryKey) => [entryKey, `${entryKey}_reason`, `${entryKey}_goal`]),
  'je_lifecycle_probe_status_initial',
  'je_lifecycle_probe_status_updated',
]) {
  assert.ok(zhKeys.has(key), `missing localization key: ${key}`);
}

console.log('journal-entry lifecycle probe contract passed');
