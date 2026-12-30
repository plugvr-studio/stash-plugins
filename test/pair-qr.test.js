"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const plugin = path.resolve(__dirname, "../plugins/pair-qr");
const preview = fs.readFileSync(path.join(plugin, "preview.html"), "utf8");
const vendor = preview.match(/<script src="([^"]+)preact\.umd\.js"/)[1];

// Let the demo's actual renderer handle hook state, keyed remounts and refs.
// Only model the DOM operations it needs for this plugin.
class Element {
  constructor(tag, data) {
    this.tag = tag;
    this.data = data;
    this.childNodes = [];
    this.style = {};
    this.onclick = this.onchange = null;
  }
  insertBefore(child, next) {
    child.parentNode?.removeChild(child);
    child.parentNode = this;
    this.childNodes.splice(next ? this.childNodes.indexOf(next) : this.childNodes.length, 0, child);
  }
  removeChild(child) {
    this.childNodes.splice(this.childNodes.indexOf(child), 1);
    child.parentNode = null;
  }
  get nextSibling() {
    const siblings = this.parentNode?.childNodes;
    return siblings?.[siblings.indexOf(this) + 1];
  }
  get text() { return this.data ?? this.childNodes.map(child => child.text).join(""); }
  get nodes() { return [this, ...this.childNodes.flatMap(child => child.nodes)]; }
  setAttribute(name, value) { this[name] = value; }
  removeAttribute(name) { delete this[name]; }
  addEventListener(name, fn) { this["on" + name] = fn; }
  removeEventListener(name) { this["on" + name] = null; }
  focus() {}
}

function settings(apiKey = "sample.key", username = "demo") {
  return { data: { configuration: { general: { apiKey, username } } }, loading: false };
}

function withMode(defaultMode) {
  const result = settings();
  result.data.configuration.plugins = { "pair-qr": { defaultMode } };
  return result;
}

function demo(initial = settings(), page = "https://stash.example", base = "/") {
  const root = new Element("div");
  const encoded = [];
  const requests = [];
  let encoderCalls = 0;
  let notify;
  class MutationObserver {
    constructor(callback) { this.callback = callback; }
    observe() { notify = this.callback; }
    disconnect() { notify = null; }
  }
  let patch;
  const context = vm.createContext({
    console, URL, TextEncoder, MutationObserver, setTimeout, clearTimeout,
    document: {
      querySelector: () => ({ getAttribute: () => base }),
      createElementNS: (_, tag) => new Element(tag),
      createTextNode: data => new Element("#text", data),
    },
    window: {
      MutationObserver,
      location: new URL(page),
      PairQrQrcode() {
        encoderCalls++;
        return {
          addData: text => encoded.push(text),
          make() {},
          getModuleCount: () => 21,
          createDataURL: () => "data:image/gif;base64," + Buffer.from(encoded.at(-1)).toString("base64"),
        };
      },
    },
  });
  function run(file) {
    vm.runInContext(fs.readFileSync(path.resolve(plugin, file), "utf8"), context, { filename: file });
  }
  run(vendor + "preact.umd.js");
  run(vendor + "hooks.umd.js");
  const React = { ...context.preact, ...context.preactHooks };
  React.options.debounceRendering = fn => fn();
  context.window.PluginApi = {
    React,
    patch: { after: (_, fn) => { patch = fn; } },
    GQL: {
      useConfigurationQuery(options) {
        const [result, update] = React.useState(initial);
        React.useMemo(() => requests.push({ options, update }), []);
        return result;
      },
    },
  };
  run("pair-qr.js");
  const render = () => React.render(patch({ id: "maxSessionAge" }, null), root);
  const find = match => root.nodes.find(match);
  const click = label => find(node => node.tag === "button" && node.text === label).onclick({ type: "click" });
  const field = id => find(node => node.id === "pair-qr-" + id);
  const change = (node, value) => node.onchange({ type: "change", target: { value } });
  render();
  click("Show QR code");
  return {
    root, encoded, requests, field, click,
    get encoderCalls() { return encoderCalls; },
    format: value => change(find(node => node.type === "radio" && node.value === value), value),
    change: (id, value) => change(field(id), value),
    setBase(...values) {
      const records = values.map(value => {
        const oldValue = base;
        base = value;
        return { type: "attributes", target: { tagName: "BASE" }, oldValue };
      });
      if (notify) notify(records);
      else render();
    },
    update: result => requests.at(-1).update(result),
    hasCode: () => !!find(node => node.tag === "img" && node.src.startsWith("data:")),
  };
}

test("the first code uses the fresh StashXR default, ignoring case and whitespace", () => {
  const dialog = demo({ ...withMode("PlugVR"), loading: true });
  assert.ok(!dialog.root.nodes.some(node => node.type === "radio" && node.checked));
  assert.equal(dialog.encoderCalls, 0);
  dialog.update(withMode("  stashXR  "));
  assert.deepEqual(dialog.encoded, ['STASHXR1:{"url":"https://stash.example","auth":"apikey","key":"sample.key"}']);
});

test("Custom as the default requires approval before encoding anything", () => {
  const dialog = demo(withMode("Custom"));
  assert.equal(dialog.field("text").value, "{apiKey}");
  assert.equal(dialog.encoderCalls, 0);
  dialog.click("Include API key");
  assert.deepEqual(dialog.encoded, ["sample.key"]);
});

test("blank, invalid and explicit PlugVR defaults open in PlugVR", () => {
  for (const mode of ["", "unknown", true, "PlugVR"]) {
    const dialog = demo(withMode(mode));
    assert.ok(dialog.field("name"));
    assert.equal(JSON.parse(dialog.encoded[0]).apiKey, "sample.key");
  }
});

test("a manual choice survives loading and reopening until the default changes", () => {
  const dialog = demo({ loading: true });
  dialog.format("Custom");
  dialog.update(withMode("StashXR"));
  assert.ok(dialog.field("text"));
  dialog.click("Close");
  dialog.click("Show QR code");
  dialog.update(withMode("StashXR"));
  assert.ok(dialog.field("text"));
  assert.equal(dialog.encoderCalls, 0);
  dialog.click("Close");
  dialog.click("Show QR code");
  dialog.update(withMode("PlugVR"));
  assert.ok(dialog.field("name"));
  assert.equal(JSON.parse(dialog.encoded[0]).apiKey, "sample.key");
});

test("fresh settings override cached data on loading, error and retry", () => {
  const stale = settings("old.key");
  const dialog = demo({ ...stale, loading: true });
  assert.deepEqual(dialog.encoded, []);
  assert.equal(dialog.requests[0].options.fetchPolicy, "no-cache");
  assert.equal(dialog.requests[0].options.context.queryDeduplication, false);
  dialog.update({ ...stale, error: new Error("failed") });
  assert.equal(dialog.hasCode(), false);
  dialog.click("Retry");
  assert.equal(dialog.requests.length, 2);
  assert.deepEqual(dialog.encoded, []);
  dialog.update(settings("new.key"));
  assert.equal(JSON.parse(dialog.encoded.at(-1)).apiKey, "new.key");
  dialog.update({ ...stale, loading: true });
  assert.equal(dialog.hasCode(), false);
  dialog.update({ ...stale, errors: [{ message: "partial" }] });
  assert.equal(dialog.hasCode(), false);
  assert.equal(dialog.encoded.length, 1);
});

test("late settings after reopening cannot supply a key", () => {
  const dialog = demo({ loading: true });
  dialog.click("Close");
  dialog.click("Show QR code");
  dialog.requests[0].update(settings("old.key"));
  assert.deepEqual(dialog.encoded, []);
  dialog.update(settings("new.key"));
  assert.equal(JSON.parse(dialog.encoded.at(-1)).apiKey, "new.key");
});

test("key rotation replaces the old image element before the new image loads", () => {
  const dialog = demo(settings("retired"));
  const image = () => dialog.root.nodes.find(node => node.src?.startsWith("data:"));
  const previous = image();
  dialog.update(settings("rotated"));
  assert.equal(JSON.parse(dialog.encoded.at(-1)).apiKey, "rotated");
  assert.ok(image() && image() !== previous);
  dialog.update(settings("rotated", ""));
  assert.equal("apiKey" in JSON.parse(dialog.encoded.at(-1)), false);
});

test("StashXR and Custom hide stale keys, plain text works offline", () => {
  const dialog = demo();
  dialog.format("StashXR");
  assert.equal(dialog.encoded.at(-1), 'STASHXR1:{"url":"https://stash.example","auth":"apikey","key":"sample.key"}');
  dialog.update({ ...settings(), error: new Error("offline") });
  assert.equal(dialog.hasCode(), false);
  dialog.format("Custom");
  dialog.change("text", "Hello");
  assert.equal(dialog.encoded.at(-1), "Hello");
  dialog.change("text", "{apiKey}");
  assert.equal(dialog.hasCode(), false);
  dialog.update({ ...settings(), loading: true });
  assert.equal(dialog.hasCode(), false);
  dialog.update(settings("", "demo"));
  assert.equal(dialog.hasCode(), false);
});

test("login removal omits leftover keys in all formats", () => {
  const dialog = demo(settings("retired", ""));
  assert.equal("apiKey" in JSON.parse(dialog.encoded.at(-1)), false);
  dialog.format("StashXR");
  assert.equal(dialog.encoded.at(-1), 'STASHXR1:{"url":"https://stash.example","auth":"none"}');
  assert.ok(!dialog.field("method"));
  dialog.format("Custom");
  dialog.change("text", "Key={apiKey}");
  assert.equal(dialog.encoded.at(-1), "Key=");
  assert.doesNotMatch(dialog.encoded.join(), /retired/);
  assert.match(dialog.root.text, /network settings/);
});

test("same-origin HTTPS retains proxy paths in payload and icons", () => {
  const dialog = demo(settings(), "https://stash.example/settings", "/proxy/stash/");
  const url = "https://stash.example/proxy/stash";
  assert.equal(JSON.parse(dialog.encoded.at(-1)).url, url);
  assert.ok(dialog.root.text.includes(url));
  const icons = dialog.root.nodes.filter(node => node.className === "pair-qr-icon");
  assert.equal(icons.length, 3);
  assert.ok(icons.every(icon => icon.src.startsWith(url + "/plugin/")));
});

test("HTTP requires approval again after cancellation, method switch or close", () => {
  const dialog = demo(settings(), "http://192.168.1.20:9999");
  assert.deepEqual(dialog.encoded, []);
  assert.match(dialog.root.text, /HTTP/);
  dialog.click("Allow pairing");
  assert.equal(dialog.hasCode(), true);
  dialog.click("Cancel approval");
  assert.equal(dialog.hasCode(), false);
  dialog.click("Allow pairing");
  dialog.format("StashXR");
  assert.equal(dialog.hasCode(), false);
  dialog.click("Allow pairing");
  dialog.change("method", "password");
  assert.ok(!dialog.field("password"));
  dialog.click("Allow pairing");
  assert.ok(dialog.field("password"));
  dialog.change("method", "apikey");
  assert.equal(dialog.hasCode(), false);
  dialog.click("Allow pairing");
  dialog.click("Close");
  dialog.click("Show QR code");
  assert.equal(dialog.hasCode(), false);
});

test("alternate destination cannot load icons or reuse another approval", () => {
  const dialog = demo(settings(), "https://stash.example", "https://other.example/stash/");
  assert.deepEqual(dialog.encoded, []);
  assert.ok(dialog.root.text.includes("https://other.example/stash"));
  assert.match(dialog.root.text, /different origin/);
  for (const icon of dialog.root.nodes.filter(node => node.tag === "img")) {
    assert.equal(new URL(icon.src).origin, "https://stash.example");
  }
  dialog.click("Allow pairing");
  assert.equal(JSON.parse(dialog.encoded.at(-1)).url, "https://other.example/stash");
  dialog.setBase("https://localhost:9999/");
  assert.equal(dialog.hasCode(), false);
  assert.match(dialog.root.text, /can't reach/);
  dialog.setBase("https://other.example/stash/");
  assert.equal(dialog.hasCode(), false);
});

test("malformed addresses, credentials and unsupported schemes block pairing", () => {
  for (const base of ["ftp://host", "https://[", "https://demo:pass@stash.example", "javascript:void(0)"]) {
    const dialog = demo(settings(), "https://stash.example", base);
    assert.deepEqual(dialog.encoded, []);
    assert.doesNotMatch(dialog.root.text, /demo:pass/);
    dialog.format("StashXR");
    assert.ok(!dialog.field("password"));
    assert.equal(dialog.hasCode(), false);
    dialog.format("Custom");
    dialog.change("text", "{url}");
    assert.equal(dialog.hasCode(), false);
    dialog.change("text", "plain");
    assert.equal(dialog.encoded.at(-1), "plain");
  }
});

test("confirmed login without a key permits StashXR password pairing and clearing", () => {
  const dialog = demo(settings("   "));
  assert.equal(dialog.hasCode(), false);
  dialog.format("StashXR");
  dialog.change("method", "password");
  dialog.field("user").value = "  demo  ";
  dialog.field("password").value = " a b ";
  dialog.click("Generate QR code");
  assert.equal(dialog.encoded.at(-1), 'STASHXR1:{"url":"https://stash.example","auth":"password","user":"demo","pass":" a b "}');
  assert.ok(!dialog.field("password"));
  dialog.click("Clear code");
  assert.equal(dialog.hasCode(), false);
  assert.ok(!dialog.field("password").value);
  dialog.update({ ...settings(), loading: true });
  assert.ok(!dialog.field("password"));
});

test("Custom defaults to {apiKey} and encodes only the key after approval", () => {
  const dialog = demo();
  dialog.format("Custom");
  assert.equal(dialog.field("text").value, "{apiKey}");
  assert.equal(dialog.hasCode(), false);
  dialog.click("Include API key");
  assert.equal(dialog.encoded.at(-1), "sample.key");
});

test("Custom key insertion requires fresh approval for every template and name edit", () => {
  const dialog = demo();
  dialog.format("Custom");
  const link = "https://other.example/{name}?key={apiKey}";
  dialog.change("text", link);
  assert.equal(dialog.hasCode(), false);
  assert.match(dialog.root.text, /logs/);
  dialog.change("name", "sample");
  dialog.click("Include API key");
  assert.equal(dialog.encoded.at(-1), "https://other.example/sample?key=sample.key");
  assert.doesNotMatch(dialog.root.text, /sample\.key/);
  dialog.change("name", "changed");
  assert.equal(dialog.hasCode(), false);
  dialog.click("Include API key");
  dialog.change("text", link + "2");
  assert.equal(dialog.hasCode(), false);
  dialog.change("text", link);
  assert.equal(dialog.hasCode(), false);
});

test("a proxy change during a request blocks pairing until fresh settings at the original address", () => {
  const dialog = demo({ loading: true }, "https://stash.example/a/settings", "/a/");
  const first = dialog.requests[0];
  dialog.setBase("/b/");
  first.update(settings("a.key"));
  for (const format of ["PlugVR", "StashXR", "Custom"]) {
    dialog.format(format);
    if (format === "Custom") dialog.change("text", "{url}/{apiKey}");
    assert.equal(dialog.hasCode(), false);
    assert.match(dialog.root.text, /reload/i);
    assert.doesNotMatch(dialog.root.text, /Include API key|Allow pairing|Retry/);
    assert.ok(!dialog.field("method"));
  }
  assert.equal(dialog.encoderCalls, 0);
  dialog.click("Close");
  dialog.click("Show QR code");
  assert.equal(dialog.requests.length, 1);
  assert.equal(dialog.hasCode(), false);
  dialog.change("text", "offline");
  assert.equal(dialog.encoded.at(-1), "offline");
  dialog.format("PlugVR");
  dialog.setBase("/a/");
  assert.equal(dialog.requests.length, 2);
  first.update(settings("stale.key"));
  assert.equal(dialog.hasCode(), false);
  dialog.update(settings("fresh.key"));
  assert.equal(JSON.parse(dialog.encoded.at(-1)).apiKey, "fresh.key");
});

for (const mode of ["PlugVR", "StashXR", "password input", "password code", "Custom"]) {
  test("proxy changes discard " + mode + " and any approval", () => {
    const dialog = demo({ loading: true }, "https://stash.example/a/settings", "/a/");
    dialog.update(settings("a.key"));
    dialog.setBase("https://STASH.example:443/a");
    assert.equal(dialog.hasCode(), true);
    assert.equal(dialog.requests.length, 1);
    if (mode.startsWith("password")) {
      dialog.format("StashXR");
      dialog.change("method", "password");
      dialog.field("user").value = "demo";
      dialog.field("password").value = "sample";
      if (mode === "password code") dialog.click("Generate QR code");
    } else {
      dialog.format(mode);
      if (mode === "Custom") {
        dialog.change("text", "{url}?key={apiKey}");
        dialog.click("Include API key");
      }
    }
    assert.equal(dialog.hasCode(), mode !== "password input");
    const calls = dialog.encoderCalls;
    dialog.setBase("/b/");
    assert.equal(dialog.hasCode(), false);
    assert.ok(!dialog.field("password"));
    assert.doesNotMatch(dialog.root.text, /Cancel approval|Clear code|Generate QR code/);
    assert.match(dialog.root.text, /reload/i);
    assert.equal(dialog.encoderCalls, calls);
    dialog.setBase("/a/");
    assert.equal(dialog.hasCode(), false);
    assert.equal(dialog.requests.length, 2);
    dialog.update(settings("fresh.key"));
    if (mode === "Custom") {
      assert.equal(dialog.hasCode(), false);
      dialog.click("Include API key");
      assert.equal(dialog.encoded.at(-1), "https://stash.example/a?key=fresh.key");
    } else {
      assert.match(dialog.encoded.at(-1), /fresh\.key/);
      if (mode.startsWith("password")) {
        dialog.change("method", "password");
        assert.ok(!dialog.field("password").value);
      }
    }
  });
}

test("a proxy round trip in one observer batch still clears the approved template", () => {
  const dialog = demo(settings(), "https://stash.example/a/settings", "/a/");
  dialog.format("Custom");
  dialog.change("text", "{url}/{apiKey}");
  dialog.click("Include API key");
  assert.equal(dialog.hasCode(), true);
  dialog.setBase("/b/", "/a/");
  assert.equal(dialog.hasCode(), false);
  assert.equal(dialog.requests.length, 2);
  assert.match(dialog.root.text, /Include API key/);
});

test("the bundled UTF-8 byte encoder at level M fits 2331 bytes, but not 2332", () => {
  const context = vm.createContext({ window: {} });
  vm.runInContext(fs.readFileSync(path.join(plugin, "qrcode.js"), "utf8"), context);
  function encode(text) {
    const code = context.window.PairQrQrcode(0, "M");
    code.addData(text);
    code.make();
    return code.createDataURL(2);
  }
  for (const text of ["x".repeat(2331), "🔌".repeat(582) + "€"]) {
    assert.equal(Buffer.byteLength(text), 2331);
    assert.match(encode(text), /^data:image\/gif;base64,/);
    assert.throws(() => encode(text + "x"), /code length overflow/);
  }
});

test("oversized UTF-8 text and expanded placeholders never reach the encoder", () => {
  const dialog = demo();
  dialog.format("Custom");
  const fits = "🔌".repeat(582) + "€";
  dialog.change("text", fits);
  assert.equal(dialog.encoded.at(-1), fits);
  const calls = dialog.encoderCalls;
  for (const text of [fits + "x", "x".repeat(2332), "x".repeat(256 * 1024), "{url}".repeat(500)]) {
    dialog.change("text", text);
    assert.equal(dialog.encoderCalls, calls);
    assert.equal(dialog.hasCode(), false);
    assert.match(dialog.root.text, /too long/);
  }
  dialog.change("text", "{name}".repeat(1000));
  dialog.change("name", "a".repeat(2000));
  assert.equal(dialog.encoderCalls, calls);
  dialog.change("name", "ab");
  assert.equal(dialog.encoded.at(-1), "ab".repeat(1000));
  dialog.change("text", '{"name":"{name}"}');
  dialog.change("name", '"'.repeat(1200));
  assert.equal(dialog.hasCode(), false);
  dialog.change("name", '"ok"');
  assert.equal(JSON.parse(dialog.encoded.at(-1)).name, '"ok"');
});

test("oversized credentials are rejected intact in all formats", () => {
  const dialog = demo(settings("🔌".repeat(600)));
  dialog.format("StashXR");
  dialog.format("Custom");
  dialog.change("text", "{apiKey}");
  dialog.click("Include API key");
  assert.match(dialog.root.text, /too long/);
  dialog.format("StashXR");
  dialog.change("method", "password");
  dialog.field("user").value = "demo";
  dialog.field("password").value = "🔌".repeat(600);
  dialog.click("Generate QR code");
  assert.match(dialog.root.text, /too long/);
  assert.equal(dialog.encoderCalls, 0);
  assert.equal(dialog.field("password").value, "🔌".repeat(600));
  dialog.field("password").value = "short";
  dialog.click("Generate QR code");
  assert.match(dialog.encoded.at(-1), /"pass":"short"/);
});
