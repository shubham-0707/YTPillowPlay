"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MediaSessionGate,
  extractVideoId,
  makeTrackKey,
  resolveTrackVideoId,
} = require("../lyrics-core.js");

const TRACK_A = makeTrackKey({ videoId: "track_A123", title: "Song A", artist: "Artist A" });
const TRACK_B = makeTrackKey({ videoId: "track_B456", title: "Song B", artist: "Artist B" });

function confirmInitialTrack(gate, media = { name: "media-a" }) {
  gate.observeMedia("node-1|blob:a|song", 0);
  gate.expectTrack(TRACK_A);
  gate.markReady("node-1|blob:a|song", 0);
  const session = gate.confirm(TRACK_A, media, 1, 0);
  assert.ok(session);
  return { media, session };
}

test("extracts a video id from watch URLs and YouTube thumbnails", () => {
  assert.equal(extractVideoId("https://music.youtube.com/watch?v=GX9x62kFsVU&list=abc"), "GX9x62kFsVU");
  assert.equal(extractVideoId("https://i.ytimg.com/vi/GX9x62kFsVU/hqdefault.jpg"), "GX9x62kFsVU");
  assert.equal(extractVideoId("https://example.com/no-track"), "");
});

test("waits for URL, player bar and queue identity to agree", () => {
  assert.equal(resolveTrackVideoId({
    urlVideoId: "track_B456",
    barVideoId: "track_A123",
    selectedVideoId: "track_A123",
  }), "");
  assert.equal(resolveTrackVideoId({
    urlVideoId: "track_B456",
    barVideoId: "track_B456",
    selectedVideoId: "track_A123",
  }), "");
  assert.equal(resolveTrackVideoId({
    urlVideoId: "track_B456",
    barVideoId: "track_B456",
    selectedVideoId: "track_B456",
  }), "track_B456");
});

test("allows a user-requested Song/Video switch to bridge alternate video ids", () => {
  assert.equal(resolveTrackVideoId({
    urlVideoId: "video_B456",
    barVideoId: "video_B456",
    selectedVideoId: "song_A123",
    allowSelectedMismatch: true,
  }), "video_B456");
  assert.equal(resolveTrackVideoId({
    urlVideoId: "song_A123",
    barVideoId: "video_B456",
    selectedVideoId: "song_A123",
    allowSelectedMismatch: true,
  }), "video_B456");
});

test("does not associate new lyrics with the previous stream when metadata changes first", () => {
  const gate = new MediaSessionGate(650);
  confirmInitialTrack(gate);

  gate.expectTrack(TRACK_B);
  gate.markReady("node-1|blob:a|song", 50);
  assert.equal(gate.confirm(TRACK_B, {}, 2, 1000), null);

  gate.beginTransition("node-1|blob:b|song", 100);
  gate.markReady("node-1|blob:b|song", 120);
  assert.equal(gate.confirm(TRACK_B, {}, 2, 700), null);
  assert.ok(gate.confirm(TRACK_B, {}, 2, 751));
});

test("a Next request cannot make the unchanged old media token ready for the new track", () => {
  const gate = new MediaSessionGate(100);
  confirmInitialTrack(gate);

  gate.requireTransition(10);
  gate.expectTrack(TRACK_B);
  gate.markReady("node-1|blob:a|song", 20);
  assert.equal(gate.confirm(TRACK_B, {}, 2, 1000), null);

  gate.beginTransition("node-1|blob:a|song", 1010);
  gate.markReady("node-1|blob:a|song", 1020);
  assert.ok(gate.confirm(TRACK_B, {}, 2, 1110));
});

test("supports a stream change that arrives before the new metadata", () => {
  const gate = new MediaSessionGate(300);
  confirmInitialTrack(gate);

  gate.beginTransition("node-1|blob:b|song", 100);
  gate.markReady("node-1|blob:b|song", 120);
  gate.expectTrack(TRACK_B);

  assert.equal(gate.confirm(TRACK_B, {}, 2, 350), null);
  assert.ok(gate.confirm(TRACK_B, {}, 2, 401));
});

test("stream-first auto-advance works even if the previous lyrics never rendered", () => {
  const gate = new MediaSessionGate(100);
  gate.observeMedia("node-1|blob:a|song", 0);
  gate.expectTrack(TRACK_A);

  gate.beginTransition("node-1|blob:b|song", 100);
  gate.markReady("node-1|blob:b|song", 110);
  gate.expectTrack(TRACK_A); // Production rechecks the still-visible old metadata.
  gate.expectTrack(TRACK_B);

  assert.equal(gate.requiredEpoch, gate.epoch);
  assert.ok(gate.confirm(TRACK_B, {}, 2, 200));
});

test("one ready media epoch cannot be reused by a rapidly skipped track", () => {
  const gate = new MediaSessionGate(0);
  confirmInitialTrack(gate);

  gate.beginTransition("node-1|blob:b|song", 100);
  gate.markReady("node-1|blob:b|song", 100);
  gate.expectTrack(TRACK_B);
  assert.equal(gate.claimTrack(TRACK_B, 100), true);

  gate.expectTrack("track_C789");
  assert.equal(gate.confirm("track_C789", {}, 3, 1000), null);
  assert.equal(gate.requiredEpoch, gate.epoch + 1);
});

test("a ready epoch is reserved even when an intermediate track has no synced lyrics", () => {
  const gate = new MediaSessionGate(0);
  confirmInitialTrack(gate);

  gate.expectTrack(TRACK_B);
  gate.beginTransition("node-1|blob:b|song", 100);
  gate.markReady("node-1|blob:b|song", 100);
  gate.expectTrack("track_C789");

  assert.equal(gate.confirm("track_C789", {}, 3, 1000), null);
  assert.equal(gate.requiredEpoch, gate.epoch + 1);
});

test("two rapid Next intents cannot bind the final track to the intermediate stream", () => {
  const gate = new MediaSessionGate(0);
  confirmInitialTrack(gate);

  gate.requireTransition(10);
  gate.requireTransition(20);
  gate.beginTransition("node-1|blob:b|song", 30);
  gate.markReady("node-1|blob:b|song", 30);
  gate.expectTrack("track_C789");

  assert.equal(gate.epoch, 1);
  assert.equal(gate.requiredEpoch, 2);
  assert.equal(gate.confirm("track_C789", {}, 3, 1000), null);

  gate.beginTransition("node-1|blob:c|song", 40);
  gate.markReady("node-1|blob:c|song", 40);
  assert.ok(gate.confirm("track_C789", {}, 3, 1000));
});

test("lifecycle and src events for one resource consume only one requested epoch", () => {
  const gate = new MediaSessionGate(0);
  confirmInitialTrack(gate);

  gate.requireTransition(10);
  gate.requireTransition(20);

  // ended/loadstart opens B's boundary while currentSrc still points at A.
  gate.beginTransition("node-1|blob:a|song", 30);
  assert.equal(gate.adoptMediaToken("node-1|blob:b|song"), true);
  gate.markReady("node-1|blob:b|song", 40);
  gate.expectTrack("track_C789");

  assert.equal(gate.epoch, 1);
  assert.equal(gate.requiredEpoch, 2);
  assert.equal(gate.confirm("track_C789", {}, 3, 1000), null);
});

test("the first media token consumes a transition requested before media mounted", () => {
  const gate = new MediaSessionGate(0);
  gate.requireTransition(10);
  gate.expectTrack(TRACK_A);

  assert.equal(gate.observeMedia("node-1|blob:a|song", 20), true);
  gate.markReady("node-1|blob:a|song", 20);

  assert.equal(gate.epoch, 1);
  assert.ok(gate.confirm(TRACK_A, {}, 1, 20));
});

test("invalidates click/sync state while switching Song and Video modes", () => {
  const gate = new MediaSessionGate(200);
  const { media, session } = confirmInitialTrack(gate);

  gate.beginTransition("node-1|blob:video|video", 100);
  gate.expectTrack(TRACK_A);

  assert.equal(gate.isCurrent(session, TRACK_A, media, 1, "node-1|blob:video|video"), false);
  gate.markReady("node-1|blob:video|video", 110);
  assert.equal(gate.reserveCurrentTrack(TRACK_A), true);
  assert.equal(gate.confirm(TRACK_A, media, 2, 299), null);
  assert.ok(gate.confirm(TRACK_A, media, 2, 300));
});

test("rejects stale render generations and blocked ad sessions", () => {
  const gate = new MediaSessionGate(0);
  const { media, session } = confirmInitialTrack(gate);

  assert.equal(gate.isCurrent(session, TRACK_A, media, 2, "node-1|blob:a|song"), false);
  assert.equal(gate.isCurrent(session, TRACK_A, media, 1, "node-1|blob:a|song", true), false);
});

test("invalidates the previous lyric session as soon as a different track is expected", () => {
  const gate = new MediaSessionGate(0);
  const { media, session } = confirmInitialTrack(gate);

  gate.expectTrack(TRACK_B);

  assert.equal(gate.isCurrent(session, TRACK_A, media, 1, "node-1|blob:a|song"), false);
  assert.equal(gate.session, null);
});

test("binds a confirmed lyric session to its exact track, media, generation and token", () => {
  const gate = new MediaSessionGate(0);
  const { media, session } = confirmInitialTrack(gate);

  assert.equal(gate.isCurrent(session, TRACK_A, media, 1, "node-1|blob:a|song"), true);
  assert.equal(gate.isCurrent(session, TRACK_B, media, 1, "node-1|blob:a|song"), false);
  assert.equal(gate.isCurrent(session, TRACK_A, { name: "replacement" }, 1, "node-1|blob:a|song"), false);
  assert.equal(gate.isCurrent(session, TRACK_A, media, 2, "node-1|blob:a|song"), false);
  assert.equal(gate.isCurrent(session, TRACK_A, media, 1, "node-1|blob:b|song"), false);
});

test("a same-token media boundary still needs a fresh ready event", () => {
  const gate = new MediaSessionGate(100);
  const { media, session } = confirmInitialTrack(gate);

  assert.equal(gate.beginTransition("node-1|blob:a|song", 10), true);
  assert.equal(gate.epoch, 1);
  assert.equal(gate.isCurrent(session, TRACK_A, media, 1, "node-1|blob:a|song"), false);
  assert.equal(gate.confirm(TRACK_A, media, 2, 1000), null);

  gate.markReady("node-1|blob:a|song", 20);
  assert.equal(gate.reserveCurrentTrack(TRACK_A), true);
  assert.equal(gate.confirm(TRACK_A, media, 2, 109), null);
  assert.ok(gate.confirm(TRACK_A, media, 2, 110));
});

test("a blocked ad cannot claim an otherwise ready media epoch", () => {
  const gate = new MediaSessionGate(0);
  const media = { name: "media-a" };
  gate.observeMedia("node-1|blob:a|song", 0);
  gate.expectTrack(TRACK_A);
  gate.markReady("node-1|blob:a|song", 0);

  assert.equal(gate.claimTrack(TRACK_A, 0, true), false);
  assert.equal(gate.assignedTrackKey, "");
  assert.equal(gate.confirm(TRACK_A, media, 1, 0, true), null);
  assert.equal(gate.session, null);

  assert.ok(gate.confirm(TRACK_A, media, 1, 0, false));
});

test("old metadata cannot claim a new unassigned source epoch", () => {
  const gate = new MediaSessionGate(0);
  const { media } = confirmInitialTrack(gate);

  gate.beginTransition("node-1|blob:b|song", 10);
  gate.markReady("node-1|blob:b|song", 10);

  assert.equal(gate.confirm(TRACK_A, media, 2, 10), null);
});

test('supports short lyrics, repeated timestamps and whole-second tags in playback order', () => {
  const { parseLRC } = require('../lyrics-core.js');
  assert.deepEqual(parseLRC('[ar:Artist]\r\n[00:30.125][00:04] chorus\r\n[00:05.4] verse\n[00:06]'), [
    { time: 4, text: 'chorus' }, { time: 5.4, text: 'verse' }, { time: 30.125, text: 'chorus' },
  ]);
  assert.deepEqual(parseLRC('plain text without timestamps'), []);
});
