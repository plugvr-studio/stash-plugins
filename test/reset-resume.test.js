"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../plugins/reset-resume/reset-resume.js"), "utf8");
const settle = () => new Promise(resolve => setImmediate(resolve));
const range = n => Array.from({ length: n }, (_, i) => String(i + 1));
const data = ids => ({ data: { findScenes: {
  scenes: ids.map(id => typeof id === "string" ? { id, resume_time: 10, play_count: 1 } : id),
  count: ids.length,
} } });

// Drive the installed row and its dialog with independent hook state and a manual debounce clock.
function fixture(resume, plays = []) {
  const lib = { resume, plays, queries: [], writes: [], evicted: [] };
  const timers = new Set();
  let patch, hooks;
  const React = {
    Component: class {},
    Fragment: "fragment",
    Children: { forEach: (children, fn) => children.forEach(fn) },
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useState(initial) {
      const state = hooks, i = state.index++;
      if (!(i in state)) state[i] = initial;
      return [state[i], value => { state[i] = typeof value === "function" ? value(state[i]) : value; }];
    },
    useEffect(effect, deps) {
      const i = hooks.index++, old = hooks[i];
      if (!old || deps.some((value, j) => value !== old.deps[j])) {
        old?.cleanup?.();
        hooks[i] = { deps, cleanup: effect() };
      }
    },
  };
  const client = {
    async query({ query, variables, fetchPolicy }) {
      if (query.includes("__schema")) {
        if (lib.check) await lib.check();
        const fields = [
          { name: "sceneResetActivity", args: [{ name: "reset_resume" }, { name: "reset_duration" }] },
          { name: "sceneResetPlayCount" },
        ];
        return { data: { __schema: { mutationType: { fields } } } };
      }
      const filter = variables.scene_filter;
      const kind = filter.resume_time ? "resume" : "plays";
      lib.queries.push({ filter, kind, query, fetchPolicy });
      return lib.query ? lib.query(kind) : data(lib[kind]);
    },
    async mutate({ mutation, variables, errorPolicy }) {
      const kind = mutation.includes("sceneResetActivity") ? "resume" : "plays";
      const ids = Object.values(variables);
      lib.writes.push({ kind, ids, mutation, errorPolicy });
      const success = { data: Object.fromEntries(ids.map((_, i) => ["s" + i, kind === "resume" ? true : 0])) };
      return lib.mutate ? lib.mutate(success, kind) : success;
    },
    cache: {
      identify: scene => scene.id,
      evict: ({ id, fieldName }) => lib.evicted.push(id + "." + fieldName),
      gc() {},
    },
  };
  const PluginApi = {
    React, patch: { before(_, fn) { patch = fn; } }, components: { TagSelect() {} },
    libraries: { Apollo: { gql: s => s } }, utils: { StashService: { getClient: () => client } },
  };
  vm.runInNewContext(source, {
    window: { PluginApi }, document: {}, console,
    setTimeout(fn, ms) { assert.equal(ms, 250); timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  });
  const children = [{ props: { heading: { props: { to: "/sceneFilenameParser" } } } }];
  const Row = patch({ children })[0].children.props.children[1].props.children[0].type;
  let row = [], dialog = [];
  function render() {
    const nodes = [];
    function walk(node) {
      if (Array.isArray(node)) return node.forEach(walk);
      if (node == null) return;
      nodes.push(node);
      if (node.props) walk(node.props.children);
    }
    hooks = row;
    hooks.index = 0;
    const [setting, modal] = Row().props.children;
    walk(setting);
    if (modal) {
      hooks = dialog;
      hooks.index = 0;
      walk(modal.type(modal.props));
    } else {
      dialog.forEach(slot => slot?.cleanup?.());
      dialog = [];
    }
    return nodes;
  }
  lib.find = name => render().find(node => node.props && (node.props.id === "reset-resume-" + name ||
    (node.type === "button" && node.props.children[0] === name) || node.type === PluginApi.components[name]))?.props;
  lib.text = () => render().filter(n => typeof n === "string").join(" ");
  lib.click = name => {
    const button = lib.find(name);
    assert.ok(button && !button.disabled, name + " unavailable: " + lib.text());
    button.onClick();
    render();
  };
  lib.tick = async () => {
    for (const fn of timers) { timers.delete(fn); fn(); }
    await settle();
  };
  lib.open = async (both = false) => {
    await settle();
    lib.click("Options…");
    if (both) lib.find("what-plays").onChange({ target: { checked: true } });
    assert.ok(lib.find("confirm").disabled);
    await lib.tick();
  };
  lib.confirm = async () => { lib.click("confirm"); await settle(); };
  lib.unmount = () => {
    for (const slot of [...row, ...dialog]) slot?.cleanup?.();
    row = [];
    dialog = [];
  };
  lib.mount = async () => { render(); await settle(); };
  render();
  return lib;
}

test("the reset lock precedes verification and survives a Tools remount", async () => {
  const lib = fixture(["1"]);
  await lib.open();
  let rejectCheck;
  lib.check = () => new Promise((_, reject) => { rejectCheck = reject; });
  const stale = lib.find("confirm");
  await lib.confirm();
  lib.unmount();
  await lib.mount();
  assert.match(lib.text(), /Checking the reviewed scenes/);
  lib.check = null;
  stale.onClick();
  rejectCheck(Error("verification timeout"));
  await settle();
  assert.match(lib.text(), /verification timeout/);
  assert.equal(lib.writes.length, 0);
  await lib.open();
  await lib.confirm();
  assert.equal(lib.writes.length, 1);
});

for (const timeout of [false, true]) {
  test("one job across Tools changes, restoring " + (timeout ? "a timeout" : "success"), async () => {
    const lib = fixture(range(51));
    await lib.open();
    let finish;
    lib.mutate = success => new Promise((resolve, reject) => {
      finish = () => timeout ? reject(Error("timeout")) : resolve(success);
    });
    const stale = lib.find("confirm");
    await lib.confirm();
    lib.unmount();
    await lib.mount();
    assert.match(lib.text(), /Resetting Resume Time: 0 of 51 scenes/);
    assert.ok(lib.find("Resetting…").disabled);
    lib.find("Resetting…").onClick();
    assert.equal(lib.find("confirm"), undefined);
    stale.onClick();
    await settle();
    assert.deepEqual(lib.writes.map(w => w.ids), [range(50)]);
    lib.unmount();
    lib.mutate = null;
    finish();
    await settle();
    await lib.mount();
    if (timeout) {
      assert.match(lib.text(), /timeout.*0 confirmed, 0 failed, 50 unknown, 1 unattempted/);
      assert.equal(lib.writes.length, 1);
      lib.click("Review remaining…");
      await lib.tick();
      await lib.confirm();
      assert.deepEqual(lib.writes.slice(1).map(w => w.ids), [range(50), ["51"]]);
    } else {
      assert.match(lib.text(), /Resume Time reset on 51 scenes/);
      assert.deepEqual(lib.writes.map(w => w.ids), [range(50), ["51"]]);
    }
  });
}

test("the dialog warns about tab changes and new activity before confirmation", async () => {
  const lib = fixture(["1"]);
  await lib.open();
  assert.match(lib.text(), /Pause playback until the reset finishes/);
  assert.match(lib.text(), /continues.*tabs/);
});

test("confirming a new tag selection retires the retry even if verification fails", async () => {
  const lib = fixture(["10"], ["10"]);
  await lib.open(true);
  lib.click("scope-tags");
  const tagA = { id: "1", name: "Alpha" }, tagB = { id: "2", name: "Beta" };
  lib.find("TagSelect").onSelect([tagA]);
  assert.ok(lib.find("confirm").disabled);
  await lib.tick();
  lib.mutate = () => { throw Error("timeout"); };
  await lib.confirm();
  assert.equal(lib.writes.length, 1);
  lib.resume = lib.plays = ["20"];
  lib.click("New reset…");
  lib.find("TagSelect").onSelect([tagB]);
  assert.ok(lib.find("confirm").disabled);
  await lib.tick();
  lib.query = () => { throw Error("verification failed"); };
  await lib.confirm();
  assert.match(lib.text(), /verification failed/);
  assert.equal(lib.find("Review remaining…"), undefined);
  lib.query = lib.mutate = null;
  await lib.open();
  assert.equal(lib.find("TagSelect").values[0].name, "Beta");
  await lib.confirm();
  assert.deepEqual(lib.writes.map(w => w.ids), [["10"], ["20"], ["20"]]);
});

test("canceling New reset and a failed retry check preserve the original scope and per-option IDs", async () => {
  const lib = fixture(["10", "11"], ["10", "11"]);
  await lib.open(true);
  lib.click("scope-tags");
  const tags = ["Alpha", "Beta", "Gamma", "Delta"].map((name, i) => ({ id: String(i + 1), name }));
  lib.find("TagSelect").onSelect(tags);
  lib.click("match-all");
  lib.find("sub-tags").onChange({ target: { checked: false } });
  assert.ok(lib.find("confirm").disabled);
  await lib.tick();
  lib.mutate = () => ({ data: { s0: true, s1: false } });
  await lib.confirm();
  lib.click("New reset…");
  // An editable tag selector must never receive the retry's own objects.
  lib.find("TagSelect").values[0].name = "Edited";
  lib.find("TagSelect").onSelect([{ id: "9", name: "Other" }]);
  lib.click("Cancel");
  lib.resume = lib.plays = ["10", "11", "20"];
  lib.click("Review remaining…");
  await lib.tick();
  assert.match(lib.text(), /All of these tags.*Alpha.*Beta.*Gamma.*Delta.*Sub-tags excluded/i);
  assert.match(lib.text(), /1 Resume Time.*2 Play Count/);
  lib.query = () => { throw Error("retry check failed"); };
  await lib.confirm();
  assert.match(lib.text(), /retry check failed/);
  lib.query = lib.mutate = null;
  lib.unmount();
  await lib.mount();
  lib.click("Review remaining…");
  await lib.tick();
  await lib.confirm();
  assert.deepEqual(lib.writes.slice(1).map(w => [w.kind, w.ids]), [["resume", ["11"]], ["plays", ["10", "11"]]]);
  for (const { filter } of lib.queries.slice(-4)) {
    assert.deepEqual({ ...filter.tags, value: Array.from(filter.tags.value) },
      { value: ["1", "2", "3", "4"], modifier: "INCLUDES_ALL", depth: 0 });
  }
});

for (const kind of ["resume", "plays"]) {
  test("changed " + kind + " values stop both writes, including retries", async () => {
    const lib = fixture(["1"], ["1"]);
    await lib.open(true);
    lib[kind] = [{ id: "1", resume_time: 60, play_count: 2 }];
    await lib.confirm();
    assert.equal(lib.writes.length, 0);
    const label = kind === "resume" ? "Resume Time" : "Play Count";
    assert.ok(lib.text().includes(label + " changed. 0 added, 0 removed, 1 updated"));
    lib.mutate = () => { throw Error("timeout"); };
    await lib.confirm();
    lib.click("Review remaining…");
    await lib.tick();
    lib[kind] = ["1"];
    lib.mutate = null;
    await lib.confirm();
    assert.equal(lib.writes.length, 1);
    assert.ok(lib.text().includes(label + " changed. 0 added, 0 removed, 1 updated"));
    await lib.confirm();
    assert.deepEqual(lib.writes.map(w => w.kind), ["resume", "resume", "plays"]);
    for (const q of lib.queries) {
      assert.match(q.query, q.kind === "resume" ? /\bresume_time\b/ : /\bplay_count\b/);
    }
  });
}

test("a new play after an empty preview forces a fresh review before either reset", async () => {
  const lib = fixture(["1"]);
  await lib.open(true);
  lib.plays = ["2"];
  await lib.confirm();
  assert.equal(lib.writes.length, 0);
  assert.match(lib.text(), /Play Count changed. 1 added, 0 removed/);
  await lib.confirm();
  assert.deepEqual(lib.writes.map(w => w.ids), [["1"], ["2"]]);
});

test("same-count ID swap blocks writes, including when a tag changes", async () => {
  const lib = fixture(["1"]);
  await lib.open();
  lib.click("scope-tags");
  assert.ok(lib.find("confirm").disabled);
  await lib.tick();
  assert.equal(lib.queries.length, 1);
  lib.find("TagSelect").onSelect([{ id: "5" }, { id: "8" }]);
  lib.click("match-all");
  lib.find("sub-tags").onChange({ target: { checked: false } });
  assert.ok(lib.find("confirm").disabled);
  await lib.tick();
  lib.resume = ["2"];
  await lib.confirm();
  assert.equal(lib.writes.length, 0);
  assert.match(lib.text(), /Resume Time changed. 1 added, 1 removed/);
  for (const { filter } of lib.queries.slice(1)) {
    assert.deepEqual({ ...filter.tags, value: Array.from(filter.tags.value) },
      { value: ["5", "8"], modifier: "INCLUDES_ALL", depth: 0 });
  }
});

test("late previews cannot replace a new choice, including a return to the original settings", async () => {
  const lib = fixture(["1"]);
  await lib.open();
  const pending = [];
  lib.query = () => new Promise(done => pending.push(done));
  lib.find("what-plays").onChange({ target: { checked: true } });
  assert.ok(lib.find("confirm").disabled);
  await lib.tick();
  lib.find("what-plays").onChange({ target: { checked: false } });
  assert.ok(lib.find("confirm").disabled);
  lib.query = () => data([]);
  await lib.tick();
  assert.equal(pending.length, 2);
  pending.forEach(resolve => resolve(data(["1"])));
  await settle();
  assert.match(lib.text(), /Nothing to reset/);
  assert.ok(lib.find("confirm").disabled);
});

test("invalid IDs or partial query data disable confirmation, failed revalidation writes nothing", async () => {
  for (const result of [
    data(["1", null]), data(["1", ""]), data([{ id: "1" }]), data([{ id: "1", resume_time: NaN }]),
    { ...data(["1"]), errors: [{}] },
    { ...data(["1"]), partial: true }, { ...data(["1"]), loading: true },
  ]) {
    const lib = fixture(["1"]);
    lib.query = () => result;
    await lib.open();
    assert.ok(lib.find("confirm").disabled);
  }
  const lib = fixture(["1"], ["2"]);
  await lib.open(true);
  lib.query = kind => kind === "resume" ? data(["1"]) : Promise.reject(Error("timeout"));
  await lib.confirm();
  assert.equal(lib.writes.length, 0);
  assert.match(lib.text(), /timeout/i);
});

test("frozen IDs ignore order and duplicates and never expand during the first operation", async () => {
  for (const plays of [[], ["3"]]) {
    const lib = fixture(["1", "2", "1"], plays);
    await lib.open(true);
    assert.match(lib.text(), /2 Resume Time/);
    lib.resume = ["2", "1"];
    lib.mutate = success => { lib.plays = ["3", "4"]; return success; };
    await lib.confirm();
    assert.deepEqual(lib.writes.map(w => w.ids), plays.length ? [["1", "2"], ["3"]] : [["1", "2"]]);
    assert.match(lib.writes[0].mutation, /reset_duration: false/);
    assert.ok(lib.queries.every(q => q.fetchPolicy === "no-cache" && /scenes\s*\{\s*id/.test(q.query)));
    assert.equal(lib.queries.length, 4);
  }
});

test("mixed response keeps confirmed writes and limits review and retry to remaining eligible IDs", async () => {
  const lib = fixture(range(51), ["1"]);
  await lib.open(true);
  lib.mutate = ({ data }) => {
    data.s1 = false;
    data.s2 = null;
    delete data.s3;
    return { data, errors: [{ message: "partial" }] };
  };
  await lib.confirm();
  assert.equal(lib.writes.length, 1);
  assert.equal(lib.writes[0].errorPolicy, "all");
  assert.match(lib.text(), /47 confirmed, 1 failed, 2 unknown, 1 unattempted/);
  assert.match(lib.text(), /0 confirmed, 0 failed, 0 unknown, 1 unattempted/);
  assert.match(lib.text(), /may have taken effect/);
  assert.deepEqual(lib.evicted.filter(v => v.endsWith(".resume_time")), range(50).map(id => id + ".resume_time"));
  lib.mutate = null;
  lib.resume = ["1", "2", "3", "51", "70"];
  lib.plays = ["1", "70"];
  lib.click("Review remaining…");
  await lib.tick();
  assert.equal(lib.writes.length, 1);
  assert.match(lib.text(), /3 Resume Time/);
  assert.equal(lib.find("scope-all"), undefined);
  lib.resume = ["1", "2", "4", "51", "70"];
  await lib.confirm();
  assert.equal(lib.writes.length, 1);
  assert.match(lib.text(), /changed/i);
  await lib.confirm();
  assert.deepEqual(lib.writes.slice(1).map(w => w.ids), [["2", "4", "51"], ["1"]]);
});

test("a timeout marks only the attempted batch unknown and stops later batches", async () => {
  for (const before of [0, 50]) {
    const lib = fixture(range(before + 55));
    await lib.open();
    lib.mutate = success => {
      if (lib.writes.length > before / 50) throw Error("timeout");
      return success;
    };
    await lib.confirm();
    assert.equal(lib.writes.length, before / 50 + 1);
    assert.ok(lib.text().includes(before + " confirmed, 0 failed, 50 unknown, 5 unattempted"));
    assert.equal(lib.evicted.filter(v => v.endsWith(".resume_time")).length, before + 50);
  }
});

test("GraphQL errors stop the next batch even when all aliases returned success", async () => {
  const lib = fixture(range(51));
  await lib.open();
  lib.mutate = success => ({ ...success, errors: [{ message: "GraphQL error" }] });
  await lib.confirm();
  assert.equal(lib.writes.length, 1);
  assert.match(lib.text(), /50 confirmed, 0 failed, 0 unknown, 1 unattempted/);
});

test("a canceled retry preserves the tag filter and cannot expand into a new reset", async () => {
  const lib = fixture(["1"]);
  await lib.open();
  lib.click("scope-tags");
  lib.find("TagSelect").onSelect([{ id: "5", name: "VR" }]);
  assert.ok(lib.find("confirm").disabled);
  await lib.tick();
  lib.mutate = () => ({ data: null, errors: [{ message: "No response" }] });
  await lib.confirm();
  assert.match(lib.text(), /0 confirmed, 0 failed, 1 unknown, 0 unattempted/);
  lib.resume = ["2"];
  lib.click("Review remaining…");
  await lib.tick();
  assert.ok(lib.find("confirm").disabled);
  lib.click("Cancel");
  lib.click("Review remaining…");
  await lib.tick();
  assert.ok(lib.find("confirm").disabled);
  assert.equal(lib.writes.length, 1);
  for (const { filter } of lib.queries.slice(1)) {
    assert.deepEqual({ ...filter.tags, value: Array.from(filter.tags.value) },
      { value: ["5"], modifier: "INCLUDES", depth: -1 });
  }
});

test("failure of the second operation preserves the first and all returned successes", async () => {
  const lib = fixture(["1"], ["1", "2", "3"]);
  await lib.open(true);
  lib.mutate = (success, kind) => kind === "resume" ? success : { data: { s0: 0, s1: 1 } };
  await lib.confirm();
  assert.match(lib.text(), /Resume Time.*1 confirmed, 0 failed, 0 unknown, 0 unattempted/);
  assert.match(lib.text(), /Play Count.*1 confirmed, 1 failed, 1 unknown, 0 unattempted/);
  assert.ok(lib.evicted.includes("3.play_history"));
  lib.click("Review remaining…");
  await lib.tick();
  lib.mutate = null;
  await lib.confirm();
  assert.deepEqual(lib.writes.slice(2).map(w => w.ids), [["2", "3"]]);
});

test("preview a large synthetic library", async t => {
  const lib = fixture(range(100000));
  const initial = process.memoryUsage().heapUsed;
  const start = performance.now();
  await lib.open();
  assert.match(lib.text(), /100\D?000 Resume Time/);
  t.diagnostic("100k scenes, mock client excluding debounce: " + Math.round(performance.now() - start) +
    " ms, heap delta " + ((process.memoryUsage().heapUsed - initial) / 1048576).toFixed(1) + " MiB");
});
