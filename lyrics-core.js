(function exposeLyricsCore(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.YTPlayLyricsCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
  "use strict";

  function normalizeText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  // LRC lines may have whole seconds, fractional seconds, or multiple tags
  // for a repeated chorus. The highlighter expects chronological order.
  function parseLRC(text) {
    const result = [];
    for (const raw of String(text || "").split(/\r?\n/)) {
      const match = raw.trim().match(/^((?:\[\d+:\d{2}(?:\.\d+)?\])+)(.*)$/);
      if (!match || !match[2].trim()) continue;
      for (const tag of match[1].matchAll(/\[(\d+):(\d{2}(?:\.\d+)?)\]/g)) {
        result.push({ time: Number(tag[1]) * 60 + Number(tag[2]), text: match[2].trim() });
      }
    }
    return result.sort((a, b) => a.time - b.time);
  }

  function isVideoId(value) {
    return /^[A-Za-z0-9_-]{6,}$/.test(value || "");
  }

  function extractVideoId(value) {
    if (typeof value !== "string" || !value) return "";

    try {
      const url = new URL(value, "https://music.youtube.com/");
      const queryId = url.searchParams.get("v") || "";
      if (isVideoId(queryId)) return queryId;

      const pathMatch = url.pathname.match(/\/(?:vi|vi_webp|embed|shorts)\/([^/?#]+)/);
      if (pathMatch && isVideoId(pathMatch[1])) return pathMatch[1];

      if (url.hostname === "youtu.be") {
        const shortId = url.pathname.split("/").filter(Boolean)[0] || "";
        if (isVideoId(shortId)) return shortId;
      }
    } catch (_) {}

    const imageMatch = value.match(/\/(?:vi|vi_webp)\/([A-Za-z0-9_-]{6,})(?:[/?#]|$)/);
    return imageMatch ? imageMatch[1] : "";
  }

  function makeTrackKey(track) {
    if (!track) return "";
    return [
      normalizeText(track.videoId),
      normalizeText(track.title).toLocaleLowerCase(),
      normalizeText(track.artist).toLocaleLowerCase(),
    ].join("\u241f");
  }

  function resolveTrackVideoId({
    urlVideoId = "",
    barVideoId = "",
    selectedVideoId = "",
    allowSelectedMismatch = false,
  } = {}) {
    if (urlVideoId && barVideoId && urlVideoId !== barVideoId && !allowSelectedMismatch) return "";

    const playbackVideoId = (allowSelectedMismatch && barVideoId)
      || urlVideoId
      || barVideoId
      || selectedVideoId;
    if (selectedVideoId
      && playbackVideoId
      && selectedVideoId !== playbackVideoId
      && !allowSelectedMismatch) {
      return "";
    }
    return playbackVideoId;
  }

  /**
   * Associates rendered lyrics with a concrete media-source epoch.
   *
   * A URL/title change is not enough to prove that the shared media element has
   * switched streams. This gate requires both the expected track and a ready
   * media epoch before syncing or allowing click-to-seek.
   */
  class MediaSessionGate {
    constructor(settleMs = 650) {
      this.settleMs = settleMs;
      this.epoch = 0;
      this.readyEpoch = -1;
      this.assignedEpoch = -1;
      this.assignedTrackKey = "";
      this.expectedTrackKey = "";
      this.expectedEpoch = -1;
      this.trackEpoch = -1;
      this.waitingTrackKey = "";
      this.reservedEpoch = -1;
      this.reservedTrackKey = "";
      this.requiredEpoch = 0;
      this.notBefore = 0;
      this.token = "";
      this.session = null;
    }

    observeMedia(token, now = Date.now(), forceTransition = false) {
      const nextToken = String(token || "");

      if (!this.token) {
        this.token = nextToken;
        // A track-change intent can arrive before YouTube mounts its first
        // media node. In that ordering, the first real token is the requested
        // boundary rather than an already-existing epoch.
        if (this.requiredEpoch > this.epoch) {
          this.epoch += 1;
          this.readyEpoch = -1;
          this.session = null;
          if (this.waitingTrackKey === this.expectedTrackKey
            && this.epoch >= this.requiredEpoch) {
            this.trackEpoch = this.epoch;
            this.reservedEpoch = this.epoch;
            this.reservedTrackKey = this.expectedTrackKey;
          }
          return true;
        }
        return false;
      }
      if (!forceTransition && nextToken === this.token) return false;

      this.token = nextToken;
      this.epoch += 1;
      this.readyEpoch = -1;
      this.session = null;
      this.notBefore = Math.max(this.notBefore, now + this.settleMs);

      if (this.expectedTrackKey) {
        this.requiredEpoch = Math.max(this.requiredEpoch, this.epoch);
        if (this.waitingTrackKey === this.expectedTrackKey) {
          this.trackEpoch = this.epoch;
          this.reservedEpoch = this.epoch;
          this.reservedTrackKey = this.expectedTrackKey;
        }
      }
      return true;
    }

    beginTransition(token, now = Date.now()) {
      return this.observeMedia(token, now, true);
    }

    /** Update src/mode identity inside an already-open loading boundary. */
    adoptMediaToken(token) {
      const nextToken = String(token || "");
      if (!nextToken || nextToken === this.token) return false;
      this.token = nextToken;
      this.session = null;
      return true;
    }

    requireTransition(now = Date.now()) {
      this.session = null;
      // Each user intent is distinct. Collapsing two rapid Next presses into
      // one epoch can associate the final metadata with an intermediate stream.
      this.requiredEpoch = Math.max(this.requiredEpoch, this.epoch) + 1;
      this.notBefore = Math.max(this.notBefore, now + this.settleMs);
    }

    expectTrack(trackKey) {
      const nextKey = String(trackKey || "");
      const previousExpectedKey = this.expectedTrackKey;
      this.expectedTrackKey = nextKey;
      this.session = null;

      if (previousExpectedKey === nextKey) return;

      const epochReservedForAnotherTrack = this.reservedEpoch === this.epoch
        && this.reservedTrackKey
        && this.reservedTrackKey !== nextKey;

      if (!previousExpectedKey) {
        if (this.requiredEpoch > this.epoch) {
          this.waitingTrackKey = nextKey;
        } else {
          this.requiredEpoch = this.epoch;
          this.trackEpoch = this.epoch;
          this.waitingTrackKey = "";
          this.reservedEpoch = this.epoch;
          this.reservedTrackKey = nextKey;
        }
      } else if (!epochReservedForAnotherTrack
        && this.epoch > this.trackEpoch
        && this.requiredEpoch <= this.epoch) {
        this.requiredEpoch = this.epoch;
        this.trackEpoch = this.epoch;
        this.waitingTrackKey = "";
        this.reservedEpoch = this.epoch;
        this.reservedTrackKey = nextKey;
      } else {
        this.requiredEpoch = Math.max(this.requiredEpoch, this.epoch + 1);
        this.waitingTrackKey = nextKey;
      }
      this.expectedEpoch = this.epoch;
    }

    markReady(token, now = Date.now()) {
      this.observeMedia(token, now, false);
      this.readyEpoch = this.epoch;
      if (this.waitingTrackKey === this.expectedTrackKey && this.epoch >= this.requiredEpoch) {
        this.trackEpoch = this.epoch;
        this.reservedEpoch = this.epoch;
        this.reservedTrackKey = this.expectedTrackKey;
        this.waitingTrackKey = "";
      }
    }

    invalidate() {
      this.session = null;
    }

    /** Explicitly associates a proven same-track reload with the open epoch. */
    reserveCurrentTrack(trackKey) {
      const key = String(trackKey || "");
      const reservedForAnotherTrack = this.reservedEpoch === this.epoch
        && this.reservedTrackKey
        && this.reservedTrackKey !== key;
      if (!key
        || key !== this.expectedTrackKey
        || this.epoch < this.requiredEpoch
        || reservedForAnotherTrack) {
        return false;
      }

      this.trackEpoch = this.epoch;
      this.reservedEpoch = this.epoch;
      this.reservedTrackKey = key;
      this.waitingTrackKey = "";
      return true;
    }

    canConfirm(trackKey, now = Date.now(), blocked = false) {
      return !blocked
        && Boolean(trackKey)
        && trackKey === this.expectedTrackKey
        && this.epoch >= this.requiredEpoch
        && this.readyEpoch === this.epoch
        && this.reservedEpoch === this.epoch
        && this.reservedTrackKey === trackKey
        && now >= this.notBefore;
    }

    claimTrack(trackKey, now = Date.now(), blocked = false) {
      if (!this.canConfirm(trackKey, now, blocked)) return false;

      this.assignedTrackKey = trackKey;
      this.assignedEpoch = this.epoch;
      this.trackEpoch = this.epoch;
      this.reservedEpoch = this.epoch;
      this.reservedTrackKey = trackKey;
      this.waitingTrackKey = "";
      this.requiredEpoch = this.epoch;
      return true;
    }

    confirm(trackKey, media, renderGeneration, now = Date.now(), blocked = false) {
      if (!this.claimTrack(trackKey, now, blocked)) return null;
      this.session = {
        trackKey,
        media,
        renderGeneration,
        epoch: this.epoch,
        token: this.token,
      };
      return this.session;
    }

    isCurrent(session, trackKey, media, renderGeneration, token, blocked = false) {
      return !blocked
        && Boolean(session)
        && session === this.session
        && session.trackKey === trackKey
        && session.media === media
        && session.renderGeneration === renderGeneration
        && session.epoch === this.epoch
        && session.token === String(token || "");
    }
  }

  return {
    MediaSessionGate,
    parseLRC,
    extractVideoId,
    makeTrackKey,
    normalizeText,
    resolveTrackVideoId,
  };
});
