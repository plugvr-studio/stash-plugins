// Smoke-test only bytes already compared with source by check-yaml.rb.
// Each plugin gets a separate Stash stub and no other plugin's globals.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const id = process.argv[2];
const [files, scripts] = JSON.parse(fs.readFileSync(0, "utf8"));
const required = {
  "delete-from-player": {
    files: ["delete-from-player.css", "delete-from-player.js"],
    patch: "after:ScenePage",
  },
  "pair-qr": {
    files: ["qrcode.js", "pair-qr.js", "pair-qr.css",
      "icons/custom.svg", "icons/plugvr.svg", "icons/stashxr.svg"],
    patch: "after:NumberSetting",
  },
  "reset-resume": {
    files: ["reset-resume.js"],
    patch: "before:SettingsToolsSection",
  },
}[id];
assert.ok(required, "Missing installed-file checklist for " + id);
assert.deepEqual(files, [id + ".yml", ...required.files].sort(), id + " installed files");
assert.deepEqual(scripts.map(([name]) => name), required.files.filter(name => name.endsWith(".js")));

const patches = [];
const window = {
  location: new URL("https://stash.example/"),
  PluginApi: {
    React: { createElement() {}, Component: class {} },
    GQL: { useConfigurationQuery() {} },
    patch: {
      before(name) { patches.push("before:" + name); },
      after(name) { patches.push("after:" + name); },
    },
  },
};
const context = vm.createContext({
  window, URL, TextEncoder, console, document: { querySelector: () => null },
});
for (const [filename, source] of scripts) {
  vm.runInContext(source, context, { filename });
}
assert.deepEqual(patches, [required.patch]);
if (id === "pair-qr") {
  const code = window.PairQrQrcode(0, "M");
  code.addData("https://stash.example/");
  code.make();
  assert.match(code.createDataURL(), /^data:image\/gif;base64,R0lGOD/);
}
