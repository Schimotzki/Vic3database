import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("runtime-tests/diplomatic-war-scope-v1");

function read(relativePath) {
  const fullPath = path.join(root, relativePath);
  assert.ok(fs.existsSync(fullPath), `missing probe file: ${relativePath}`);
  return fs.readFileSync(fullPath, "utf8");
}

const descriptor = read("descriptor.mod");
const actions = read("common/diplomatic_actions/zz_diplomatic_war_scope_action.txt");
const plays = read("common/diplomatic_plays/zz_diplomatic_war_scope_play.txt");
const goals = read("common/war_goal_types/zz_diplomatic_war_scope_goal.txt");
const onActions = read("common/on_actions/zz_diplomatic_war_scope_on_actions.txt");
const events = read("events/diplomatic_war_scope_events.txt");
const scriptedTests = read("tools/scripted_tests/diplomatic_war_scope.txt");
const localization = read("localization/english/diplomatic_war_scope_l_english.yml");
const simplifiedChineseLocalization = read("localization/simp_chinese/diplomatic_war_scope_l_simp_chinese.yml");

assert.match(descriptor, /name\s*=\s*"Diplomatic War Scope Runtime Probe v1"/);
assert.match(actions, /diplomatic_scope_probe_action\s*=\s*\{/);
assert.match(actions, /scope:target_country/);
assert.match(actions, /accept_effect\s*=\s*\{/);
assert.match(plays, /diplomatic_scope_probe_play\s*=\s*\{/);
assert.match(plays, /war_goal\s*=\s*diplomatic_scope_probe_goal/);
assert.match(goals, /diplomatic_scope_probe_goal\s*=\s*\{/);
assert.match(goals, /kind\s*=\s*custom/);
assert.match(goals, /target_type\s*=\s*country/i);
assert.match(onActions, /on_game_started_after_lobby\s*=\s*\{[\s\S]*on_actions\s*=\s*\{\s*diplomatic_war_scope_after_lobby\s*\}/);
assert.match(onActions, /on_diplomatic_action\s*=\s*\{[\s\S]*on_actions\s*=\s*\{\s*diplomatic_war_scope_action_observer\s*\}/);
assert.match(onActions, /on_diplomatic_play_started\s*=\s*\{[\s\S]*on_actions\s*=\s*\{\s*diplomatic_war_scope_play_observer\s*\}/);
assert.match(onActions, /scope:initiator/);
assert.match(onActions, /scope:target/);
assert.doesNotMatch(onActions, /limit\s*=\s*\{\s*root\s*\?=\s*c:GBR\s*\}/);
assert.doesNotMatch(onActions, /is_diplomatic_action_type\s*=/);
assert.doesNotMatch(onActions, /\bfirst_country\s*=\s*\{/);
assert.doesNotMatch(onActions, /\bsecond_country\s*=\s*\{/);
assert.match(onActions, /scope:actor\s*\?=\s*\{/);
assert.match(onActions, /scope:recipient\s*\?=\s*\{/);
assert.match(onActions, /c:GBR\s*\?=\s*this/);
assert.match(onActions, /c:FRA\s*\?=\s*this/);
assert.match(onActions, /limit\s*=\s*\{\s*scope:actor\s*\?=\s*\{\s*c:GBR\s*\?=\s*this\s*\}\s*scope:recipient\s*\?=\s*\{\s*c:FRA\s*\?=\s*this\s*\}/);
assert.match(onActions, /create_diplomatic_play\s*=\s*\{/);
assert.match(onActions, /add_war_goal\s*=\s*\{/);
assert.match(onActions, /on_wargoal_enforced\s*=\s*\{[\s\S]*diplomatic_war_scope_wargoal_enforced_observer/);
assert.match(onActions, /diplomatic_war_scope_wargoal_enforced_observer\s*=\s*\{/);
assert.match(onActions, /scope:diplomatic_play/);
assert.match(onActions, /scope:wargoal_impact/);
assert.match(goals, /scope:creator_country/);
assert.match(goals, /scope:target_country/);
assert.match(goals, /scope:diplomatic_play/);
assert.match(goals, /scope:target_state/);
assert.match(goals, /scope:stakeholder/);
assert.match(goals, /scope:target_region/);
assert.match(goals, /scope:article_options/);
assert.match(events, /namespace\s*=\s*diplomatic_war_scope/);
assert.match(onActions, /trigger_event\s*=\s*\{\s*id = diplomatic_war_scope\.1\s+days = 1/);
assert.match(events, /DIPLOMATIC_WAR_SCOPE_ALL_CHECKS_PASS/);
assert.match(events, /diplomatic_war_scope\.3\s*=\s*\{/);
assert.match(events, /DIPLOMATIC_WAR_SCOPE_DIAGNOSTIC_MARKERS_END/);
assert.match(events, /has_global_variable\s*=\s*diplomatic_scope_probe_action_seen/);
assert.match(events, /has_global_variable\s*=\s*diplomatic_scope_probe_action_actor_gbr/);
assert.match(events, /has_global_variable\s*=\s*diplomatic_scope_probe_action_recipient_fra/);
assert.match(events, /has_global_variable\s*=\s*diplomatic_scope_probe_action_pair_valid/);
assert.match(scriptedTests, /last_date\s*=\s*"1836\.1\.10"/);
assert.match(scriptedTests, /diplomatic_war_scope/);
assert.match(localization, /diplomatic_scope_probe_action_action_notification_desc/);
assert.match(localization, /diplomatic_scope_probe_action_propose_name/);
assert.match(simplifiedChineseLocalization, /diplomatic_scope_probe_action_action_notification_desc/);
assert.match(scriptedTests, /has_global_variable\s*=\s*diplomatic_scope_probe_play_root/);
assert.match(scriptedTests, /has_global_variable\s*=\s*diplomatic_scope_probe_war_goal_declared/);
assert.match(scriptedTests, /has_global_variable\s*=\s*diplomatic_scope_probe_action_seen/);
assert.match(scriptedTests, /has_global_variable\s*=\s*diplomatic_scope_probe_war_goal_enforced/);
assert.match(scriptedTests, /has_global_variable\s*=\s*diplomatic_scope_probe_on_action_war_goal_enforced/);

console.log("Diplomatic war scope probe contract passed.");
