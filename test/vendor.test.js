"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const plugin = path.join(root, "plugins/pair-qr");

test("Pair QR demo uses both patched local Preact bundles", () => {
  const html = readFileSync(path.join(plugin, "preview.html"), "utf8");
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]);
  const bundles = {
    "preact.umd.js": "f28523c7651c99e50720a16c83a543198394b06cf6cca02504cbd248ab6b4457",
    "hooks.umd.js": "c2a0121123419a0788e7a3e0adde79f9f9dc9d455c918abbfe6f74651b4be054",
  };
  assert.deepEqual(scripts.filter(src => src.includes("preact")),
    Object.keys(bundles).map(name => "../../docs/vendor/preact-10.27.3/" + name));
  for (const [file, hash] of Object.entries(bundles)) {
    const bytes = readFileSync(path.join(root, "docs/vendor/preact-10.27.3", file));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), hash);
  }
});
