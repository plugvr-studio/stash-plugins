"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const plugin = fs.readFileSync(require.resolve("../plugins/delete-from-player/delete-from-player.js"), "utf8");

// Use the demo renderer so keyed unmounts and late callbacks exercise real hook state.
async function player({ nested = false, missingLoader = false, ambiguous = false, loadDialog } = {}) {
  const root = { childNodes: [] };
  const location = { pathname: "/scenes/1" };
  const p = { location, closes: [], deleted: [], pickerCloses: [], menuClicks: 0 };
  const controls = {
    querySelector: () => null,
    insertBefore(button) { p.button = button; button.isConnected = true; },
  };
  const document = {
    addEventListener(name, fn, capture) {
      if (name === "keydown" && capture) p.capture = fn;
    },
    removeEventListener(name, fn, capture) {
      if (name === "keydown" && capture && p.capture === fn) p.capture = null;
    },
    createElement() {
      return {
        classList: { toggle() {} },
        closest() { return null; },
        setAttribute() {},
        addEventListener(name, fn) { this["on" + name] = fn; },
        click() { p.clicks++; return this.onclick({ stopPropagation() {} }); },
        remove() { this.isConnected = false; if (p.button === this) p.button = null; },
      };
    },
    querySelector: () => ({ querySelector: () => controls }),
    fullscreenElement: { contains: () => true },
    exitFullscreen: async () => {},
  };
  class Observer { observe() {} disconnect() {} }
  const context = vm.createContext({
    window: { location, requestAnimationFrame() {} }, document,
    MutationObserver: Observer, ResizeObserver: Observer, setTimeout, clearTimeout, console,
  });
  for (const file of ["preact.umd.js", "hooks.umd.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../docs/vendor/preact-10.27.3", file), "utf8"), context);
  }
  const React = { ...context.preact, ...context.preactHooks };
  const e = React.createElement;
  let patch;
  let menuOpen = false;
  function Wrapper({ children }) { return children; }
  function Picker() { return null; }
  function MenuItem({ onClick }) { p.menu = onClick; return null; }
  function DeleteScenesDialog(props) {
    p.dialog = props;
    React.useLayoutEffect(() => () => {
      p.closes.push(props.selected[0].id);
      p.dialog = null;
    }, []);
    return null;
  }
  function WrappedDialog(props) {
    return e(Wrapper, {}, e(DeleteScenesDialog, props));
  }

  context.window.PluginApi = {
    React,
    GQL: { useConfigurationQuery: () => ({ data: { configuration: {} } }) },
    loadableComponents: missingLoader ? {} : {
      DeleteScenesDialog: loadDialog || (async () => ({ default: nested ? WrappedDialog : DeleteScenesDialog })),
    },
    patch: { after(name, fn) { assert.equal(name, "ScenePage"); patch = fn; } },
  };
  vm.runInContext(plugin, context);
  p.replaceLoader = loader => { context.window.PluginApi.loadableComponents.DeleteScenesDialog = loader; };

  // The host menu's own dialog takes its selection from each new ScenePage render.
  p.render = (id, extra = false) => {
    location.pathname = "/scenes/" + id;
    const scene = { id, files: [] };
    const action = e(MenuItem, { key: "delete-scene", onClick() { p.menuClicks++; menuOpen = true; } });
    const onDelete = () => p.deleted.push(id);
    const dialog = menuOpen && e(DeleteScenesDialog, {
      selected: [scene], onClose(deleted) { menuOpen = false; if (deleted) onDelete(); },
    });
    const picker = item => e(Picker, {
      selected: [item], onClose() { p.pickerCloses.push(item.id); },
    });
    const page = e(React.Fragment, {}, action, picker({ id: "99" }),
      nested ? e(Wrapper, {}, dialog) : dialog, picker(scene), (extra || ambiguous) && picker(scene));
    React.render(patch({ scene, onDelete }, page), root);
  };
  p.click = async () => {
    await p.button.click();
    p.render(location.pathname.split("/").pop());
  };
  p.clicks = 0;
  p.render("1");
  await new Promise(resolve => setImmediate(resolve));
  return p;
}

for (const nested of [false, true]) {
  test("queue advancement dismisses only the player confirmation" + (nested ? " with a wrapped host dialog" : ""), async () => {
    const p = await player({ nested });
    await p.click();
    const first = p.dialog;
    assert.equal(first.selected[0].id, "1");
    assert.deepEqual(p.closes, []);
    assert.deepEqual(p.pickerCloses, []);
    p.render("2");
    assert.equal(p.dialog, null);
    assert.deepEqual(p.closes, ["1"]);
    assert.deepEqual(p.pickerCloses, []);
    await new Promise(resolve => setImmediate(resolve));
    await p.click();
    assert.equal(p.dialog.selected[0].id, "2");
    first.onClose(true);
    assert.deepEqual(p.deleted, []);
    assert.deepEqual(p.closes, ["1"]);
    const second = p.dialog;
    second.onClose(true);
    second.onClose(true);
    assert.deepEqual(p.deleted, ["2"]);
  });
}

test("missing dialog identity leaves ambiguous pages with just their native menu", async () => {
  const p = await player({ missingLoader: true, ambiguous: true });
  assert.ok(!p.button);
  p.menu();
  p.render("1");
  assert.equal(p.dialog.selected[0].id, "1");
  assert.deepEqual(p.pickerCloses, []);
});

test("an unsupported Stash dialog module cannot expose the shortcut", async () => {
  const p = await player({ loadDialog: async () => ({}) });
  assert.ok(!p.button);
  assert.equal(p.menuClicks, 0);
});

test("losing the host component while open retires the confirmation", async () => {
  const p = await player();
  await p.click();
  const first = p.dialog;
  p.replaceLoader(async () => ({}));
  p.render("1", true);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(!p.button);
  assert.equal(p.dialog, null);
  first.onClose(true);
  assert.deepEqual(p.deleted, []);
  assert.deepEqual(p.closes, ["1"]);
  assert.deepEqual(p.pickerCloses, []);
});

test("a late callback after cancellation cannot affect a new confirmation for the same scene", async () => {
  const p = await player();
  await p.click();
  const first = p.dialog;
  first.onClose(false);
  p.render("1");
  assert.equal(p.dialog, null);
  await p.click();
  first.onClose(true);
  assert.deepEqual(p.deleted, []);
  assert.deepEqual(p.closes, ["1"]);
  p.dialog.onClose(true);
  assert.deepEqual(p.deleted, ["1"]);
});

test("ambiguity appearing while open cannot leave a dialog following the queue", async () => {
  const p = await player();
  await p.click();
  const first = p.dialog;
  p.render("1", true);
  p.render("2", true);
  first.onClose(true);
  assert.equal(p.dialog, null);
  assert.deepEqual(p.closes, ["1"]);
  assert.deepEqual(p.deleted, []);
  assert.deepEqual(p.pickerCloses, []);
  assert.equal(p.menuClicks, 0);
});

test("navigation during fullscreen exit prevents opening confirmation", async () => {
  const p = await player();
  const click = p.click();
  p.location.pathname = "/scenes/2";
  await click;
  assert.ok(!p.dialog);
  assert.equal(p.menuClicks, 0);
});

test("a detached player button cannot open confirmation", async () => {
  const p = await player();
  const click = p.click();
  p.button.isConnected = false;
  await click;
  assert.ok(!p.dialog);
  assert.equal(p.menuClicks, 0);
});

test("Space on the shortcut bypasses Stash's capture handler without cancelling the native click", async () => {
  const p = await player();
  function reachesPlayer(target, key) {
    let stopped = false;
    p.capture?.({ target, key, stopPropagation() { stopped = true; } });
    return !stopped;
  }
  assert.equal(reachesPlayer(p.button, " "), false);
  assert.equal(reachesPlayer({}, " "), true);
  assert.equal(reachesPlayer(p.button, "ArrowRight"), true);
  assert.equal(p.clicks, 0);
  await p.click();
  assert.equal(p.dialog.selected[0].id, "1");
  p.render("2");
  assert.equal(p.capture, null);
});
