"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.resolve(__dirname, "..", "content.js"), "utf8");

test("always applies large bold styling to YouTube Music native lyrics", () => {
  assert.match(source, /ytmusic-description-shelf-renderer \.description[\s\S]*?font-size: 26px !important;/);
  assert.match(source, /ytmusic-description-shelf-renderer \.description[\s\S]*?font-weight: 800 !important;/);
  assert.match(source, /#ytms-lyrics-overlay\.nosync \.ytms-line[\s\S]*?font-weight: 800;/);
});

test("keeps native lyrics visible while the synced source is loading", () => {
  const hideRule = source.match(/\/\* Hide native lyrics ONLY[\s\S]*?\}/)?.[0] || "";
  assert.match(hideRule, /:has\(#ytms-lyrics-overlay\)/);
  assert.doesNotMatch(hideRule, /ytms-lyrics-loader/);

  const loadLyrics = source.slice(
    source.indexOf("async function loadLyrics"),
    source.indexOf("function invalidateRenderedLyrics")
  );
  assert.ok(
    loadLyrics.indexOf("hideNativeChildren(wrapper)") > loadLyrics.indexOf("await lrcPromise"),
    "native lyrics must not be hidden before the synced-lyrics request finishes"
  );
});

test("a lyric click retries guarded session binding before it seeks", () => {
  const clickHandler = source.slice(
    source.indexOf('div.addEventListener("click"'),
    source.indexOf("overlay.appendChild(div)")
  );
  assert.match(clickHandler, /maybeConfirmMediaSession\(\)/);
  assert.match(clickHandler, /media\.currentTime =/);
  assert.ok(
    clickHandler.indexOf("maybeConfirmMediaSession()") < clickHandler.indexOf("media.currentTime ="),
    "session recovery must happen before seeking"
  );
});
