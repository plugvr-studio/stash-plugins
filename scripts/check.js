// Checks the plugin code before it is built and deployed (deploy.yml runs it):
// - every plugin script parses;
// - every plugin has the shared code block once, the same in each.
// Run it locally with: node scripts/check.js
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const PLUGINS = path.join(ROOT, "plugins");
// The first and last lines of the shared code block.
const START = "// ---- Shared code:";
const END = "// ---- End of shared code.";

let failures = 0;

function fail(message) {
  console.error("FAIL " + message);
  failures += 1;
}

const blocks = [];

for (const plugin of fs.readdirSync(PLUGINS, { withFileTypes: true })) {
  if (!plugin.isDirectory()) {
    continue;
  }
  const dir = path.join(PLUGINS, plugin.name);
  const before = blocks.length;
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".js"))) {
    const where = path.posix.join("plugins", plugin.name, file);
    const source = fs.readFileSync(path.join(dir, file), "utf8");
    try {
      new vm.Script(source, { filename: where });
    } catch (err) {
      fail(where + " does not parse: " + err.message);
      continue;
    }

    const lines = source.split(/\r?\n/);
    const start = lines.findIndex((line) => line.trim().startsWith(START));
    const end = lines.findIndex((line) => line.trim().startsWith(END));
    if (start < 0 && end < 0) {
      continue;
    }
    if (start < 0 || end < start) {
      fail(where + " has a shared code block without its start or end line.");
      continue;
    }
    blocks.push({ where: where, start: start, lines: lines.slice(start, end + 1) });
  }
  if (blocks.length - before !== 1) {
    fail(
      "plugins/" + plugin.name + " has the shared code block " +
        (blocks.length - before) + " times; copy it from another plugin, once."
    );
  }
}

const first = blocks[0];
for (const block of blocks.slice(1)) {
  const length = Math.max(first.lines.length, block.lines.length);
  for (let i = 0; i < length; i += 1) {
    if (first.lines[i] !== block.lines[i]) {
      fail(
        "The shared code differs: " +
          first.where + ":" + (first.start + i + 1) + " has\n    " +
          (first.lines[i] === undefined ? "(end of block)" : first.lines[i].trim()) +
          "\n  but " + block.where + ":" + (block.start + i + 1) + " has\n    " +
          (block.lines[i] === undefined ? "(end of block)" : block.lines[i].trim())
      );
      break;
    }
  }
}

if (failures) {
  process.exit(1);
}
console.log(
  "Plugin scripts parse; shared code is identical in " +
    blocks.map((block) => block.where).join(", ") + "."
);
