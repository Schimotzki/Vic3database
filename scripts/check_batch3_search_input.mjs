import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const roots = ["site", "site/vc", "Victorian Century Database", "site/explorable-real-world-resources", "site/tr-rr-compat", "site/ra"];
const files = ["ui", "boards", "economy", "military", "filters", "news", "characters", "name-pools", "culture-incorporation", "state-statistics", "pops"];
const source = (root, file) => readFile(new URL(`../${root}/app/${file}.js`, import.meta.url), "utf8");

// Minimal event surface, including capture-before-bubble and dynamic delegation.
class Input {
  value = "";
  isConnected = true;
  listeners = [];
  addEventListener(type, listener, capture = false) {
    this.listeners.push({ type, listener, capture });
  }
  closest(selector) { return selector === "[data-search]" ? this : null; }
  emit(type, properties = {}) {
    const event = {
      target: this, key: "", isComposing: false, keyCode: 0, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      stopImmediatePropagation() { this.stopped = true; },
      ...properties,
    };
    for (const capture of [true, false]) {
      for (const binding of this.listeners) {
        if (binding.type !== type || Boolean(binding.capture) !== capture) continue;
        binding.listener(event);
        if (event.stopped) return event;
      }
    }
    return event;
  }
}

for (const root of roots) {
  for (const file of files) {
    assert.equal(await source(root, file), await source("site", file), `${root}/${file}: shared source drift`);
  }
  const code = await source(root, "ui");
  const start = code.indexOf("const composingSearchInputs =");
  const end = code.indexOf("function syncChromeHeight()", start);
  assert.ok(start >= 0 && end > start, "production search helpers must exist");
  let now = 0;
  let nextTimer = 0;
  const timers = new Map();
  const location = { href: "https://example.test/#/country" };
  const context = vm.createContext({
    location,
    setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, { callback, at: now + delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext(code.slice(start, end), context);
  const advance = (ms) => {
    now += ms;
    for (const [id, timer] of [...timers]) {
      if (timer.at <= now) { timers.delete(id); timer.callback(); }
    }
  };
  const names = ["大清", "日本", "France"];
  const input = new Input();
  let visible = names;
  let query = "";
  let renders = 0;
  let submissions = 0;
  const apply = () => {
    if (query === input.value) return;
    query = input.value;
    visible = names.filter((name) => name.toLowerCase().includes(query.toLowerCase()));
    renders++;
  };
  context.bindSearchInput(input, apply);
  context.bindSearchSubmitOnEnter(input, () => { apply(); submissions++; });
  input.value = "F"; input.emit("input"); advance(60);
  input.value = "France"; input.emit("input"); advance(119);
  assert.deepEqual(visible, names, "typing must not replace results before debounce expires");
  advance(1);
  assert.deepEqual(visible, ["France"]);
  assert.equal(renders, 1, "a burst must produce only the final result set");

  input.emit("compositionstart");
  input.value = "ri"; input.emit("input", { isComposing: true }); advance(200);
  assert.deepEqual(visible, ["France"], "IME preedit must not filter results");
  const imeEnter = input.emit("keydown", { key: "Enter", keyCode: 229 });
  assert.equal(submissions, 0, "IME Enter must not submit or navigate");
  assert.equal(imeEnter.defaultPrevented, false, "IME must still be allowed to commit");
  input.value = "日本"; input.emit("compositionend"); input.emit("input"); advance(120);
  assert.deepEqual(visible, ["日本"]);
  assert.equal(renders, 2, "compositionend and final input must coalesce");

  input.value = "大清"; input.emit("input");
  input.value = ""; input.emit("search");
  assert.deepEqual(visible, names, "clearing must immediately restore all results");
  advance(200);
  assert.deepEqual(visible, names, "a canceled query must not overwrite cleared results");
  input.value = "大清"; input.emit("input");
  const beforeEnter = renders;
  input.emit("keydown", { key: "Enter" });
  assert.deepEqual(visible, ["大清"], "Enter must flush before submission");
  assert.equal(submissions, 1);
  advance(200);
  assert.equal(renders, beforeEnter + 1, "Enter and its canceled timer must not double-render");

  for (const stale of ["route", "detached", "value"]) {
    input.value = "France"; input.emit("input");
    if (stale === "route") location.href += "/other";
    if (stale === "detached") input.isConnected = false;
    if (stale === "value") input.value = "日本";
    advance(120);
    assert.deepEqual(visible, ["大清"], `${stale}: stale callback must not replace results`);
    input.isConnected = true;
  }
  const container = new Input();
  const dynamic = new Input();
  let delegated = names;
  context.bindSearchInput(container, (event) => {
    delegated = names.filter((name) => name.includes(event.target.value));
  }, "[data-search]");
  container.emit("compositionstart", { target: dynamic });
  dynamic.value = "日"; container.emit("input", { target: dynamic }); advance(120);
  assert.deepEqual(delegated, names);
  dynamic.value = "日本";
  container.emit("compositionend", { target: dynamic });
  container.emit("input", { target: dynamic });
  container.emit("keydown", { target: dynamic, key: "ArrowDown" });
  assert.deepEqual(delegated, ["日本"], "delegated navigation must flush committed input");
  advance(120);
  assert.deepEqual(delegated, ["日本"]);
  console.log(`PASS ${root}: debounce, IME, clear, Enter, stale callbacks, dynamic search`);
}
