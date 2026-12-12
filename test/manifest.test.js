"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, "manifest.json"), "utf8"));

test("loads the lyrics core before the content script and references existing files", () => {
  const musicScript = manifest.content_scripts.find(script => (
    script.matches || []
  ).includes("*://music.youtube.com/*"));

  assert.ok(musicScript, "music.youtube.com content script entry is missing");
  assert.deepEqual(musicScript.js, ["lyrics-core.js", "content.js"]);

  for (const filename of musicScript.js) {
    assert.equal(fs.existsSync(path.join(projectRoot, filename)), true, `${filename} does not exist`);
  }
});

test("declares the external lyric provider used by the content script", () => {
  assert.ok(manifest.host_permissions.includes("https://lrclib.net/*"));
  assert.equal(manifest.version, "3.0.3");
});
