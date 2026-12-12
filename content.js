/**
 * YT Music Arrow Shortcuts v3.0.3
 *
 * Right Arrow x1  → seek forward 10s
 * Right Arrow x2  → next track
 * Left Arrow x1   → seek backward 10s
 * Left Arrow x2   → previous track
 * Up Arrow        → volume up 5%
 * Down Arrow      → volume down 5%
 * 'M' key         → voice search (multilingual)
 */

(() => {
  "use strict";

  const DOUBLE_TAP_WINDOW_MS = 300;
  const SEEK_SECONDS = 10;
  const VOLUME_STEP = 5;
  const SILENCE_TIMEOUT_MS = 1000;

  let lastRightTime = 0;
  let lastLeftTime = 0;
  let rightTimer = null;
  let leftTimer = null;

  // ─── Player Controls ───────────────────────────────────────────────

  function getMedia() {
    const elements = Array.from(document.querySelectorAll("video, audio"));
    const primary = document.querySelector(
      "#movie_player video.html5-main-video, #movie_player video, #movie_player audio"
    );
    return primary
      || elements.find(media => !media.paused && !media.ended && media.readyState > 0)
      || elements.find(media => Boolean(media.currentSrc) && media.readyState > 0)
      || elements[0]
      || null;
  }

  function seekForward(seconds) {
    const media = getMedia();
    if (media) media.currentTime = Math.min(media.currentTime + seconds, media.duration);
  }

  function seekBackward(seconds) {
    const media = getMedia();
    if (media) media.currentTime = Math.max(media.currentTime - seconds, 0);
  }

  function nextTrack() {
    const btn = document.querySelector(".next-button.ytmusic-player-bar")
      || document.querySelector("tp-yt-paper-icon-button.next-button")
      || document.querySelector("[aria-label='Next']")
      || document.querySelector(".next-button");
    if (btn) btn.click();
  }

  function previousTrack() {
    const btn = document.querySelector(".previous-button.ytmusic-player-bar")
      || document.querySelector("tp-yt-paper-icon-button.previous-button")
      || document.querySelector("[aria-label='Previous']")
      || document.querySelector(".previous-button");
    if (btn) btn.click();
  }

  function changeVolume(delta) {
    const media = getMedia();
    if (!media) return;
    const newVol = Math.max(0, Math.min(1, media.volume + delta / 100));
    media.volume = newVol;
    const slider = document.querySelector("#volume-slider");
    if (slider) slider.value = Math.round(newVol * 100);
    showVolumeToast(Math.round(newVol * 100));
  }

  function showVolumeToast(percent) {
    let toast = document.getElementById("ytms-volume-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "ytms-volume-toast";
      Object.assign(toast.style, {
        position: "fixed",
        top: "10%",
        left: "50%",
        transform: "translateX(-50%)",
        background: "rgba(0,0,0,0.85)",
        color: "#fff",
        padding: "10px 24px",
        borderRadius: "8px",
        fontSize: "15px",
        fontFamily: "'Google Sans', Roboto, sans-serif",
        zIndex: "99999",
        transition: "opacity 0.3s",
        pointerEvents: "none",
      });
      document.body.appendChild(toast);
    }
    toast.textContent = `🔊 ${percent}%`;
    toast.style.opacity = "1";
    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => { toast.style.opacity = "0"; }, 800);
  }

  // ─── Voice Search (Multilingual) ──────────────────────────────────

  let micActive = false;
  let recognition = null;
  let wasPlayingBeforeMic = false;

  const LANG_OPTIONS = [
    { code: "hi-IN", label: "हिंदी / Hinglish" },
    { code: "en-US", label: "English" },
    { code: "es-ES", label: "Español" },
    { code: "ko-KR", label: "한국어" },
    { code: "ja-JP", label: "日本語" },
    { code: "fr-FR", label: "Français" },
    { code: "ar-SA", label: "العربية" },
    { code: "pt-BR", label: "Português" },
    { code: "de-DE", label: "Deutsch" },
    { code: "zh-CN", label: "中文" },
  ];
  let hinglishOutput = localStorage.getItem("ytms-hinglish") !== "false";
  let micLang = hinglishOutput ? "hi-IN" : "en-US";
  let currentLangIndex = LANG_OPTIONS.findIndex(l => l.code === micLang);
  if (currentLangIndex < 0) currentLangIndex = 0;

  function injectMicStyles() {
    if (document.getElementById("ytms-mic-styles")) return;
    const style = document.createElement("style");
    style.id = "ytms-mic-styles";
    style.textContent = `
      #ytms-mic-overlay {
        position: fixed;
        inset: 0;
        display: flex;
        align-items: flex-start;
        justify-content: center;
        padding-top: 12vh;
        background: rgba(0, 0, 0, 0.85);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        z-index: 999999;
        animation: ytms-fade-in 0.15s ease;
      }
      @keyframes ytms-fade-in {
        from { opacity: 0; transform: scale(0.98); }
        to { opacity: 1; transform: scale(1); }
      }
      #ytms-mic-card {
        background: #212121;
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 24px;
        padding: 48px 56px;
        min-width: 420px;
        max-width: 540px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 24px;
        box-shadow: 0 24px 80px rgba(0,0,0,0.8), 0 0 0 1px rgba(255,255,255,0.05);
        font-family: 'YouTube Sans', 'Google Sans', Roboto, -apple-system, sans-serif;
      }
      #ytms-mic-icon-ring {
        width: 80px;
        height: 80px;
        border-radius: 50%;
        background: #cc0000;
        display: flex;
        align-items: center;
        justify-content: center;
        animation: ytms-pulse 1.5s ease-in-out infinite;
        cursor: pointer;
      }
      @keyframes ytms-pulse {
        0%, 100% { box-shadow: 0 0 0 0 rgba(204, 0, 0, 0.4); transform: scale(1); }
        50% { box-shadow: 0 0 0 18px rgba(204, 0, 0, 0); transform: scale(1.05); }
      }
      #ytms-mic-icon-ring svg {
        width: 36px;
        height: 36px;
        fill: #fff;
      }
      #ytms-mic-title {
        color: #fff;
        font-size: 20px;
        font-weight: 500;
        margin-top: -4px;
      }
      #ytms-mic-status {
        color: #aaa;
        font-size: 14px;
        font-weight: 400;
        letter-spacing: 0.3px;
      }
      #ytms-mic-transcript {
        color: #fff;
        font-size: 24px;
        font-weight: 400;
        text-align: center;
        min-height: 36px;
        line-height: 1.4;
        word-break: break-word;
        padding: 0 12px;
      }
      #ytms-mic-divider {
        width: 100%;
        height: 1px;
        background: rgba(255,255,255,0.08);
        margin: 4px 0;
      }
      #ytms-mic-controls {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      #ytms-mic-lang {
        color: #aaa;
        font-size: 13px;
        font-weight: 500;
        background: rgba(255,255,255,0.06);
        border: 1px solid rgba(255,255,255,0.1);
        padding: 6px 16px;
        border-radius: 18px;
        cursor: pointer;
        transition: all 0.15s;
      }
      #ytms-mic-lang:hover {
        background: rgba(255,255,255,0.1);
        color: #fff;
        border-color: rgba(255,255,255,0.2);
      }
      #ytms-mic-toggle {
        color: #aaa;
        font-size: 13px;
        font-weight: 500;
        background: rgba(255,255,255,0.06);
        border: 1px solid rgba(255,255,255,0.1);
        padding: 6px 16px;
        border-radius: 18px;
        cursor: pointer;
        transition: all 0.15s;
      }
      #ytms-mic-toggle:hover {
        background: rgba(255,255,255,0.1);
        color: #fff;
        border-color: rgba(255,255,255,0.2);
      }
      #ytms-mic-toggle.off {
        color: #666;
        border-color: rgba(255,255,255,0.06);
      }
      #ytms-mic-hint {
        color: #999;
        font-size: 12px;
        margin-top: 4px;
        display: flex;
        gap: 12px;
        align-items: center;
      }
      .ytms-hint-key {
        background: rgba(255,255,255,0.1);
        border: 1px solid rgba(255,255,255,0.2);
        color: #fff;
        padding: 3px 8px;
        border-radius: 4px;
        font-size: 11px;
        font-weight: 600;
        font-family: monospace;
      }
      .ytms-hint-item {
        display: flex;
        align-items: center;
        gap: 5px;
      }
    `;
    document.head.appendChild(style);
  }

  function showMicUI() {
    injectMicStyles();
    let overlay = document.getElementById("ytms-mic-overlay");
    if (overlay) overlay.remove();

    overlay = document.createElement("div");
    overlay.id = "ytms-mic-overlay";
    overlay.innerHTML = `
      <div id="ytms-mic-card">
        <div id="ytms-mic-title">Listening...</div>
        <div id="ytms-mic-icon-ring">
          <svg viewBox="0 0 24 24"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1-9c0-.55.45-1 1-1s1 .45 1 1v6c0 .55-.45 1-1 1s-1-.45-1-1V5z"/><path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/></svg>
        </div>
        <div id="ytms-mic-status">Say a song, artist, or album</div>
        <div id="ytms-mic-transcript"></div>
        <div id="ytms-mic-divider"></div>
        <div id="ytms-mic-controls">
          <div id="ytms-mic-lang"></div>
          <div id="ytms-mic-toggle"></div>
        </div>
        <div id="ytms-mic-hint">
          <span class="ytms-hint-item"><span class="ytms-hint-key">Tab</span> language</span>
          <span class="ytms-hint-item"><span class="ytms-hint-key">Space</span> toggle mode</span>
          <span class="ytms-hint-item"><span class="ytms-hint-key">Esc</span> cancel</span>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeMicUI();
    });
    document.getElementById("ytms-mic-lang").addEventListener("click", cycleLang);
    document.getElementById("ytms-mic-toggle").addEventListener("click", toggleHinglish);
    // Set initial state from persisted preference
    const langEl = document.getElementById("ytms-mic-lang");
    const toggleEl = document.getElementById("ytms-mic-toggle");
    if (hinglishOutput) {
      langEl.textContent = "🌐 हिंदी / Hinglish";
      toggleEl.textContent = "🅰️ Hinglish mode — speaks Hindi/Hinglish";
    } else {
      langEl.textContent = "🌐 English";
      toggleEl.textContent = "🅰️ English mode — speaks English/Foreign";
      toggleEl.classList.add("off");
    }
  }

  function toggleHinglish() {
    hinglishOutput = !hinglishOutput;
    localStorage.setItem("ytms-hinglish", hinglishOutput.toString());
    const el = document.getElementById("ytms-mic-toggle");
    if (hinglishOutput) {
      micLang = "hi-IN";
      currentLangIndex = 0;
      if (el) {
        el.textContent = "🅰️ Hinglish mode — speaks Hindi/Hinglish";
        el.classList.remove("off");
      }
      const langEl = document.getElementById("ytms-mic-lang");
      if (langEl) langEl.textContent = "🌐 हिंदी / Hinglish";
    } else {
      micLang = "en-US";
      currentLangIndex = 1;
      if (el) {
        el.textContent = "🅰️ English mode — speaks English/Foreign";
        el.classList.add("off");
      }
      const langEl = document.getElementById("ytms-mic-lang");
      if (langEl) langEl.textContent = "🌐 English";
    }
    // Restart recognition with new lang
    if (recognition) {
      recognition.abort();
      recognition = null;
    }
    startRecognition();
  }

  function closeMicUI() {
    if (recognition) {
      recognition.abort();
      recognition = null;
    }
    micActive = false;
    resumePlayback();
    const overlay = document.getElementById("ytms-mic-overlay");
    if (overlay) overlay.remove();
  }

  function pausePlayback() {
    const media = getMedia();
    if (media && !media.paused) {
      wasPlayingBeforeMic = true;
      media.pause();
    } else {
      wasPlayingBeforeMic = false;
    }
  }

  function resumePlayback() {
    if (wasPlayingBeforeMic) {
      const media = getMedia();
      if (media) media.play();
      wasPlayingBeforeMic = false;
    }
  }

  function cycleLang() {
    currentLangIndex = (currentLangIndex + 1) % LANG_OPTIONS.length;
    micLang = LANG_OPTIONS[currentLangIndex].code;
    const label = LANG_OPTIONS[currentLangIndex].label;
    const el = document.getElementById("ytms-mic-lang");
    if (el) el.textContent = `🌐 ${label}`;
    if (recognition) {
      recognition.abort();
      recognition = null;
    }
    startRecognition();
  }

  function startRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition = new SpeechRecognition();
    recognition.lang = micLang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;

    let silenceTimer = null;

    recognition.onresult = (event) => {
      let interim = "";
      let final = "";

      for (let i = 0; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          final += event.results[i][0].transcript;
        } else {
          interim += event.results[i][0].transcript;
        }
      }

      const display = final || interim;
      if (display) {
        const el = document.getElementById("ytms-mic-transcript");
        if (el) el.textContent = `"${display}"`;
        const title = document.getElementById("ytms-mic-title");
        if (title) title.textContent = final ? "Got it! Searching..." : "Listening...";
        const status = document.getElementById("ytms-mic-status");
        if (status) status.textContent = "";
      }

      clearTimeout(silenceTimer);
      if (final || display) {
        silenceTimer = setTimeout(() => {
          const query = (final || display).trim();
          if (query) {
            performSearch(query);
            closeMicUI();
          }
        }, SILENCE_TIMEOUT_MS);
      }
    };

    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "permission-denied") {
        const title = document.getElementById("ytms-mic-title");
        if (title) title.textContent = "Mic access denied";
        const el = document.getElementById("ytms-mic-transcript");
        if (el) el.textContent = "Allow microphone in browser settings";
        setTimeout(closeMicUI, 2000);
      } else if (event.error === "no-speech") {
        if (micActive) try { recognition.start(); } catch(e) {}
      }
    };

    recognition.onend = () => {
      if (micActive) {
        try { recognition.start(); } catch(e) {}
      }
    };

    try { recognition.start(); } catch(e) {}
  }

  function openVoiceSearch() {
    if (micActive) { closeMicUI(); return; }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Speech recognition not supported. Please use Chrome.");
      return;
    }

    pausePlayback();
    micActive = true;
    showMicUI();
    startRecognition();
  }

  async function performSearch(query) {
    if (!query) return;
    wasPlayingBeforeMic = false;

    // If Hinglish output is ON and query contains Devanagari, transliterate
    let searchQuery = query;
    if (hinglishOutput && /[ऀ-ॿ]/.test(query)) {
      try {
        const romanized = await transliterateViaGoogle(query);
        if (romanized) searchQuery = romanized;
      } catch (e) {
        // Fallback: use raw query if API fails
        console.warn("[YT Music Shortcuts] Transliteration failed, using raw:", e);
      }
    }

    window.location.href = `https://music.youtube.com/search?q=${encodeURIComponent(searchQuery)}`;
  }

  /**
   * Uses Google Translate API (free tier) to transliterate Devanagari → Roman.
   * This gives proper results: "बैड बनी" → "bad bunny", "सनम रे" → "sanam re"
   */
  async function transliterateViaGoogle(text) {
    // Google Translate's transliterate endpoint
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=hi&tl=en&dt=rm&q=${encodeURIComponent(text)}`;

    const response = await fetch(url);
    if (!response.ok) return null;

    const data = await response.json();

    // The romanization is in data[0][i][3] for each segment
    // Or we can use the transliteration from data[3] if available
    // Format: data[0] = [[translated, original, pronunciation, romanized], ...]

    // Try to get romanized form from the response
    let romanized = "";

    // data[0] contains sentence segments
    if (data && data[0]) {
      for (const segment of data[0]) {
        // segment[3] is the romanized/transliterated form of the source
        if (segment && segment[3]) {
          romanized += segment[3];
        }
      }
    }

    // If no romanization found, check if there's a phonetic transcription
    if (!romanized && data && data[0]) {
      for (const segment of data[0]) {
        // segment[0] is the translated text (English) — use as fallback
        if (segment && segment[0]) {
          romanized += segment[0];
        }
      }
    }

    return romanized.trim() || null;
  }

  // ─── Utility ───────────────────────────────────────────────────────

  function isTyping(event) {
    const tag = event.target.tagName.toLowerCase();
    if (tag === "input" || tag === "textarea") return true;
    if (event.target.isContentEditable) return true;
    return false;
  }

  // ─── Main Key Handler ──────────────────────────────────────────────

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && micActive) { closeMicUI(); return; }
      if (event.key === "Tab" && micActive) {
        event.stopPropagation();
        event.preventDefault();
        cycleLang();
        return;
      }
      if (event.key === " " && micActive) {
        event.stopPropagation();
        event.preventDefault();
        toggleHinglish();
        return;
      }
      if (isTyping(event)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const key = event.key;

      if (key === "ArrowRight" && !event.shiftKey) {
        event.stopPropagation();
        event.preventDefault();
        const now = Date.now();
        if (now - lastRightTime < DOUBLE_TAP_WINDOW_MS) {
          clearTimeout(rightTimer); lastRightTime = 0; nextTrack();
        } else {
          lastRightTime = now;
          rightTimer = setTimeout(() => { seekForward(SEEK_SECONDS); lastRightTime = 0; }, DOUBLE_TAP_WINDOW_MS);
        }
        return;
      }

      if (key === "ArrowLeft" && !event.shiftKey) {
        event.stopPropagation();
        event.preventDefault();
        const now = Date.now();
        if (now - lastLeftTime < DOUBLE_TAP_WINDOW_MS) {
          clearTimeout(leftTimer); lastLeftTime = 0; previousTrack();
        } else {
          lastLeftTime = now;
          leftTimer = setTimeout(() => { seekBackward(SEEK_SECONDS); lastLeftTime = 0; }, DOUBLE_TAP_WINDOW_MS);
        }
        return;
      }

      if (key === "ArrowUp") {
        event.stopPropagation(); event.preventDefault(); changeVolume(VOLUME_STEP); return;
      }
      if (key === "ArrowDown") {
        event.stopPropagation(); event.preventDefault(); changeVolume(-VOLUME_STEP); return;
      }
      if ((key === "m" || key === "M") && !event.shiftKey) {
        event.stopPropagation(); event.preventDefault(); openVoiceSearch(); return;
      }
    },
    true
  );

  // ─── Inject Mic Icon next to YT Music Search Bar ───────────────────

  function injectMicButton() {
    if (document.getElementById("ytms-mic-btn")) return;

    const searchBox = document.querySelector("ytmusic-search-box");
    if (!searchBox) {
      setTimeout(injectMicButton, 1000);
      return;
    }

    const btn = document.createElement("button");
    btn.id = "ytms-mic-btn";
    btn.title = "YTPlay — Voice Search (M)";
    btn.innerHTML = `
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
        <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1-9c0-.55.45-1 1-1s1 .45 1 1v6c0 .55-.45 1-1 1s-1-.45-1-1V5z"/>
        <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/>
      </svg>
    `;
    Object.assign(btn.style, {
      background: "rgba(255,255,255,0.08)",
      border: "1px solid rgba(255,255,255,0.15)",
      color: "rgba(255,255,255,0.8)",
      cursor: "pointer",
      padding: "8px",
      borderRadius: "50%",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      transition: "all 0.2s",
      marginLeft: "10px",
      flexShrink: "0",
    });
    btn.addEventListener("mouseenter", () => {
      btn.style.color = "#fff";
      btn.style.background = "rgba(255,255,255,0.15)";
      btn.style.borderColor = "rgba(255,255,255,0.3)";
    });
    btn.addEventListener("mouseleave", () => {
      btn.style.color = "rgba(255,255,255,0.8)";
      btn.style.background = "rgba(255,255,255,0.08)";
      btn.style.borderColor = "rgba(255,255,255,0.15)";
    });
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openVoiceSearch();
    });

    // Insert right after the search box element
    searchBox.parentElement.insertBefore(btn, searchBox.nextSibling);
  }

  // Wait for page to fully load, then inject
  if (document.readyState === "complete") {
    injectMicButton();
  } else {
    window.addEventListener("load", injectMicButton);
  }
  // Also observe DOM changes in case of SPA navigation
  const observer = new MutationObserver(() => {
    if (!document.getElementById("ytms-mic-btn")) injectMicButton();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // ─── Spotify-like Synced Lyrics (LRCLIB) v8.0 ────────────────────────

  (function initLyrics() {
    /**
     * ARCHITECTURE v8.0 — "Track identity + media-session epochs"
     *
     * Key principles:
     * - Read videoId/title/artist from the same selected queue item
     * - Require a new media epoch before new-track lyrics can seek or sync
     * - Treat Song ↔ Video as a media transition even when the track is unchanged
     * - Hook replacement <video> and <audio> elements throughout SPA navigation
     * - Generation counter discards stale async work
     * - NEVER pause or interfere with playback
     */

    const core = globalThis.YTPlayLyricsCore;
    if (!core) {
      console.error("[YTPlay] Lyrics core was not loaded");
      return;
    }

    const {
      MediaSessionGate,
      extractVideoId,
      makeTrackKey,
      normalizeText,
      parseLRC,
      resolveTrackVideoId,
    } = core;
    const TRACK_STABLE_MS = 180;
    const MEDIA_SETTLE_MS = 650;
    const RETRY_MS = 300;
    const AV_BOUNDARY_WINDOW_MS = 1500;

    const mediaGate = new MediaSessionGate(MEDIA_SETTLE_MS);
    const mediaHooks = new WeakSet();
    const mediaIds = new WeakMap();
    const lastMediaTimes = new WeakMap();
    const lyricsCache = new Map();
    const hiddenChildren = new Map();

    let nextMediaId = 1;
    let currentMediaSourceToken = "";
    let openMediaBoundary = null;
    let activeTrack = null;
    let candidateTrack = null;
    let candidateSince = 0;
    let loadGeneration = 0;
    let loadingTrackKey = "";
    let renderedTrackKey = "";
    let renderedGeneration = 0;
    let renderedPanel = null;
    let renderedOverlay = null;
    let timings = [];
    let lineEls = [];
    let isSynced = false;
    let activeLine = -1;
    let detectTimer = null;
    let detectDue = 0;
    let confirmTimer = null;
    let confirmDue = 0;
    let ignoreBackwardJumpUntil = 0;
    let avIdentityBridgeUntil = 0;
    let avTransitionPendingUntil = 0;
    let avTransitionEpoch = -1;
    let avBridgeMetadataIdentity = "";
    let adQuarantined = false;
    let repeatOneMediaKey = "";
    let repeatOneEpoch = -1;
    let repeatReservationBlockedThroughEpoch = -1;
    let acceptedChangedTrackKey = "";
    let acceptedChangedTrackEpoch = -1;

    function injectStyles() {
      if (document.getElementById("ytms-lyrics-styles")) return;
      const s = document.createElement("style");
      s.id = "ytms-lyrics-styles";
      s.textContent = `
        /* Always improve YouTube Music's own lyrics, including unsynced songs. */
        ytmusic-description-shelf-renderer .description,
        ytmusic-description-shelf-renderer .description *,
        ytmusic-description-shelf-renderer yt-formatted-string.description,
        ytmusic-description-shelf-renderer yt-formatted-string.description * {
          font-family: 'YouTube Sans', 'Google Sans', Roboto, sans-serif !important;
          font-size: 26px !important;
          font-weight: 800 !important;
          line-height: 1.55 !important;
          letter-spacing: -0.2px !important;
        }
        /* Hide native lyrics ONLY after our replacement has real content. */
        ytmusic-description-shelf-renderer:has(#ytms-lyrics-overlay) .description {
          visibility: hidden !important;
          height: 0 !important;
          overflow: hidden !important;
          position: absolute !important;
        }
        #ytms-lyrics-overlay {
          position: relative; /* lyric offsetTop is relative to this scroller */
          padding: 32px 8px;
          overflow-y: auto;
          max-height: 65vh;
          scroll-behavior: smooth;
          border-radius: 16px;
          mask-image: linear-gradient(to bottom, transparent 0%, black 5%, black 90%, transparent 100%);
          -webkit-mask-image: linear-gradient(to bottom, transparent 0%, black 5%, black 90%, transparent 100%);
        }
        #ytms-lyrics-overlay .ytms-line {
          color: rgba(255,255,255,0.28);
          font-size: 26px;
          font-weight: 800;
          padding: 14px 12px;
          line-height: 1.45;
          border-radius: 8px;
          transition: all 0.4s cubic-bezier(0.4, 0, 0.2, 1);
          cursor: pointer;
          letter-spacing: -0.3px;
        }
        #ytms-lyrics-overlay .ytms-line:hover {
          color: rgba(255,255,255,0.5);
          background: rgba(255, 0, 0, 0.08);
        }
        #ytms-lyrics-overlay .ytms-line.active {
          background: linear-gradient(90deg, #ff0000, #ff4e45, #ff8c00);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
          font-size: 30px;
          font-weight: 800;
          padding: 16px 12px;
          transform: translateX(4px);
          animation: ytms-glow 2s ease-in-out infinite;
        }
        #ytms-lyrics-overlay .ytms-line.past {
          color: rgba(255,255,255,0.4);
        }
        #ytms-lyrics-overlay.nosync .ytms-line {
          color: rgba(255,255,255,0.78);
          font-size: 26px;
          font-weight: 800;
          cursor: default;
        }
        #ytms-lyrics-overlay.nosync .ytms-line:hover {
          background: none;
          color: rgba(255,255,255,0.78);
        }
        @keyframes ytms-glow {
          0%, 100% { text-shadow: 0 0 20px rgba(255,255,255,0.1); }
          50% { text-shadow: 0 0 40px rgba(255,255,255,0.2); }
        }
        #ytms-lyrics-loader {
          display: flex; flex-direction: column; align-items: center;
          justify-content: center; padding: 80px 0; gap: 20px;
        }
        #ytms-lyrics-loader .spinner {
          width: 48px; height: 48px;
          border: 4px solid rgba(255,255,255,0.1);
          border-top-color: #fff; border-radius: 50%;
          animation: ytms-spin 0.8s linear infinite;
        }
        #ytms-lyrics-loader .text {
          color: rgba(255,255,255,0.5); font-size: 15px;
          font-family: 'Google Sans', Roboto, sans-serif;
        }
        @keyframes ytms-spin { to { transform: rotate(360deg); } }
      `;
      document.head.appendChild(s);
    }

    function getPlaybackMode() {
      const toggle = document.querySelector("ytmusic-av-toggle");
      if (toggle) {
        const audioSelected = toggle.getAttribute("is-audio-playback-mode-selected");
        const videoSelected = toggle.getAttribute("is-video-playback-mode-selected");
        if (audioSelected === "true" || audioSelected === "") return "song";
        if (videoSelected === "true" || videoSelected === "") return "video";
      }
      return getMedia()?.tagName.toLowerCase() || "media";
    }

    function isRepeatOneEnabled() {
      const playerBar = document.querySelector("ytmusic-player-bar");
      if (playerBar?.getAttribute("repeat-mode") === "ONE") return true;

      const repeatButton = playerBar?.querySelector(".repeat button, .repeat");
      return /repeat one/i.test([
        repeatButton?.getAttribute("aria-label"),
        repeatButton?.getAttribute("title"),
        repeatButton?.getAttribute("label"),
      ].filter(Boolean).join(" "));
    }

    function getMediaId(media) {
      if (!mediaIds.has(media)) mediaIds.set(media, nextMediaId++);
      return mediaIds.get(media);
    }

    function getMediaToken(media) {
      if (!media) return "";
      return `${getMediaSourceToken(media)}|${getPlaybackMode()}`;
    }

    function getMediaSourceToken(media) {
      if (!media) return "";
      const source = media.currentSrc || media.getAttribute("src") || "no-source";
      return `${getMediaId(media)}|${source}`;
    }

    function getThumbnailVideoId(root) {
      if (!root) return "";
      for (const image of root.querySelectorAll("img")) {
        const videoId = extractVideoId(image.currentSrc || image.src || image.getAttribute("src") || "");
        if (videoId) return videoId;
      }
      return "";
    }

    function isRenderedElement(element) {
      if (!element?.isConnected || element.hidden || element.closest("[hidden]")) return false;
      if (element.getClientRects().length === 0) return false;

      for (let current = element; current instanceof HTMLElement; current = current.parentElement) {
        const style = getComputedStyle(current);
        if (style.display === "none" || style.visibility === "hidden") return false;
      }
      return true;
    }

    function isAdPlaying() {
      const player = document.getElementById("movie_player");
      if (player?.classList.contains("ad-showing")) return true;

      const badge = document.querySelector("ytmusic-player-bar .badge-style-type-ad-stark");
      return isRenderedElement(badge);
    }

    function normalizeArtistIdentity(value) {
      return normalizeText(value)
        .split("•")[0]
        .toLocaleLowerCase()
        .replace(/\s+and\s+/g, " & ")
        .replace(/\s*,\s*/g, ",")
        .replace(/\s*&\s*/g, "&");
    }

    function getMetadataIdentity(title, artist) {
      return `${normalizeText(title).toLocaleLowerCase()}\u241f${normalizeArtistIdentity(artist)}`;
    }

    /** Read id, title and artist from one DOM record to avoid mixed-song snapshots. */
    function getTrackSnapshot() {
      if (isAdPlaying()) return null;

      const urlVideoId = extractVideoId(window.location.href);
      const playerBar = document.querySelector("ytmusic-player-bar");
      const barVideoId = getThumbnailVideoId(playerBar);
      const barTitle = normalizeText(playerBar?.querySelector(".title")?.textContent);
      const barArtist = normalizeText(playerBar?.querySelector(".byline")?.textContent).split("•")[0].trim();
      const selectedItems = Array.from(document.querySelectorAll("ytmusic-player-queue-item[selected]"));
      const selectedItem = selectedItems.find(item => item.getAttribute("play-button-state") === "playing")
        || selectedItems[0]
        || null;

      if (selectedItem) {
        const selectedVideoId = getThumbnailVideoId(selectedItem);
        const title = normalizeText(selectedItem.querySelector(".song-title")?.textContent);
        const artist = normalizeText(selectedItem.querySelector(".byline")?.textContent).split("•")[0].trim();
        const metadataIdentity = getMetadataIdentity(title, artist);
        const isCurrentTrackMetadata = activeTrack
          && getMetadataIdentity(activeTrack.title, activeTrack.artist) === metadataIdentity;
        const allowAvIdentityBridge = (Date.now() <= avIdentityBridgeUntil && isCurrentTrackMetadata)
          || (Boolean(avBridgeMetadataIdentity) && avBridgeMetadataIdentity === metadataIdentity);
        const metadataAgrees = title === barTitle
          && normalizeArtistIdentity(artist) === normalizeArtistIdentity(barArtist);
        const hasIdentityMismatch = Boolean(
          (urlVideoId && barVideoId && urlVideoId !== barVideoId)
          || (selectedVideoId && barVideoId && selectedVideoId !== barVideoId)
          || (selectedVideoId && urlVideoId && selectedVideoId !== urlVideoId)
        );
        const videoId = resolveTrackVideoId({
          urlVideoId,
          barVideoId,
          selectedVideoId,
          // The selected row and player bar already agree on title/artist.
          // Their asset ids may still differ in Song mode, Video mode, or after
          // an automatic Song/Video handoff, so an id mismatch is not by itself
          // evidence that this is a different track.
          allowSelectedMismatch: true,
        });

        // During auto-advance these signals update at different times. Waiting for
        // agreement prevents old metadata from being tagged with the new URL id.
        if (!videoId || !title || !artist) return null;
        if (!metadataAgrees) return null;

        // The selected queue id is the stable song identity. URL/player-bar ids
        // can legitimately be alternate Song/Video assets for that same song.
        const canonicalVideoId = selectedVideoId || videoId;
        const track = {
          videoId: canonicalVideoId,
          title,
          artist,
          mediaKey: canonicalVideoId,
          playbackVideoId: videoId,
          usedAvIdentityBridge: allowAvIdentityBridge && hasIdentityMismatch,
        };
        track.key = makeTrackKey(track);
        return track;
      }

      // Fallback for layouts where the queue is not mounted. Never read player
      // bar metadata while an ad has temporarily replaced it.
      const title = normalizeText(playerBar?.querySelector(".title")?.textContent
        || document.querySelector(".content-info-wrapper .title")?.textContent);
      const artist = normalizeText(playerBar?.querySelector(".byline")?.textContent
        || document.querySelector(".content-info-wrapper .byline")?.textContent)
        .split("•")[0]
        .trim();
      const metadataIdentity = getMetadataIdentity(title, artist);
      const isCurrentTrackMetadata = activeTrack
        && getMetadataIdentity(activeTrack.title, activeTrack.artist) === metadataIdentity;
      const allowAvIdentityBridge = (Date.now() <= avIdentityBridgeUntil && isCurrentTrackMetadata)
        || (Boolean(avBridgeMetadataIdentity) && avBridgeMetadataIdentity === metadataIdentity);
      const videoId = resolveTrackVideoId({
        urlVideoId,
        barVideoId,
        allowSelectedMismatch: allowAvIdentityBridge,
      });
      if (!videoId || !title || !artist) return null;

      const track = {
        videoId,
        title,
        artist,
        mediaKey: videoId,
        playbackVideoId: videoId,
        usedAvIdentityBridge: allowAvIdentityBridge
          && Boolean(urlVideoId && barVideoId && urlVideoId !== barVideoId),
      };
      track.key = makeTrackKey(track);
      return track;
    }

    function playbackIdentityHasMoved() {
      if (!activeTrack || Date.now() <= avIdentityBridgeUntil) return false;

      const urlVideoId = extractVideoId(window.location.href);
      const barVideoId = getThumbnailVideoId(document.querySelector("ytmusic-player-bar"));
      if (!urlVideoId || !barVideoId || urlVideoId !== barVideoId) return false;

      return urlVideoId !== activeTrack.videoId
        && urlVideoId !== activeTrack.playbackVideoId;
    }

    function scheduleDetect(delay = 0) {
      const due = Date.now() + delay;
      if (detectTimer && due >= detectDue) return;
      if (detectTimer) clearTimeout(detectTimer);
      detectDue = due;
      detectTimer = setTimeout(() => {
        detectTimer = null;
        detectDue = 0;
        detectAndLoad();
      }, delay);
    }

    function scheduleConfirm(delay = 0) {
      const due = Date.now() + delay;
      if (confirmTimer && due >= confirmDue) return;
      if (confirmTimer) clearTimeout(confirmTimer);
      confirmDue = due;
      confirmTimer = setTimeout(() => {
        confirmTimer = null;
        confirmDue = 0;
        maybeConfirmMediaSession();
      }, delay);
    }

    async function fetchLRC(title, artist) {
      if (!title) return null;
      const cacheKey = `${title}|${artist}`;
      if (lyricsCache.has(cacheKey)) return lyricsCache.get(cacheKey);
      try {
        const r = await fetch(`https://lrclib.net/api/get?${new URLSearchParams({ track_name: title, artist_name: artist })}`, {
          signal: AbortSignal.timeout(8000),
        });
        if (!r.ok) {
          if (r.status === 404) lyricsCache.set(cacheKey, null);
          return null;
        }
        const d = await r.json();
        let result = null;
        const timed = parseLRC(d.syncedLyrics);
        if (timed.length) result = { timed };
        else if (d.plainLyrics?.trim()) result = { text: d.plainLyrics };
        lyricsCache.set(cacheKey, result);
        return result;
      } catch (e) {}
      return null;
    }

    function restoreHiddenChildren() {
      for (const [element, display] of hiddenChildren) {
        element.style.display = display;
      }
      hiddenChildren.clear();
    }

    function hideNativeChildren(wrapper) {
      for (const child of wrapper.children) {
        if (child.id === "ytms-lyrics-overlay" || child.id === "ytms-lyrics-loader") continue;
        if (!hiddenChildren.has(child)) hiddenChildren.set(child, child.style.display);
        child.style.display = "none";
      }
    }

    function clearLyrics() {
      const overlay = document.getElementById("ytms-lyrics-overlay");
      if (overlay) overlay.scrollTop = 0;
      document.querySelectorAll("#ytms-lyrics-overlay, #ytms-lyrics-loader").forEach(element => element.remove());
      restoreHiddenChildren();
      lineEls = [];
      timings = [];
      activeLine = -1;
      isSynced = false;
      renderedPanel = null;
      renderedOverlay = null;
    }

    function ownsLoad(generation, trackKey) {
      return generation === loadGeneration && activeTrack?.key === trackKey;
    }

    function isVisibleLyricsPanel(element) {
      if (!element?.isConnected || element.hidden || element.closest("[hidden]")) return false;
      if (isRenderedElement(element)) return true;

      // Polymer custom elements sometimes report no own client rect even though
      // their rendered description child is visible.
      return Array.from(element.querySelectorAll(
        ".description, .description *, yt-formatted-string, yt-formatted-string *"
      )).some(isRenderedElement);
    }

    function findLyricsPanel() {
      // Description shelves also occur on album and artist pages. Only mount
      // inside the player tab, once YouTube has actually rendered the shelf.
      return Array.from(document.querySelectorAll(
        "ytmusic-player-page ytmusic-tab-renderer ytmusic-description-shelf-renderer"
      )).find(isVisibleLyricsPanel);
    }

    function canUseRenderedSession(renderTrackKey, mediaKey, generation, media) {
      const session = mediaGate.session;
      return activeTrack?.key === renderTrackKey && mediaGate.isCurrent(
        session,
        mediaKey,
        media,
        generation,
        getMediaToken(media),
        isAdPlaying()
      );
    }

    /** Render lyrics into the panel. Playback is only touched by guarded line clicks. */
    async function loadLyrics(track, panel) {
      const { key: trackKey, mediaKey, title, artist } = track;
      const thisGen = ++loadGeneration;
      loadingTrackKey = trackKey;
      renderedTrackKey = "";
      renderedGeneration = 0;
      mediaGate.invalidate();
      clearLyrics();
      injectStyles();

      const lrcPromise = fetchLRC(title, artist);
      const wrapper = panel.querySelector(".wrapper") || panel;
      const hasNativeText = Array.from(wrapper.querySelectorAll(".description"))
        .some(node => isRenderedElement(node) && node.textContent.trim());

      // If YouTube already supplied lyrics, keep them visible (and bold) while
      // LRCLIB is loading. A loader is only useful when the panel is empty.
      let loader = null;
      if (!hasNativeText) {
        loader = document.createElement("div");
        loader.id = "ytms-lyrics-loader";
        const spinner = document.createElement("div");
        spinner.className = "spinner";
        const label = document.createElement("div");
        label.className = "text";
        label.textContent = "Loading lyrics...";
        loader.append(spinner, label);
        wrapper.appendChild(loader);
      }

      const lrc = await lrcPromise;
      if (!ownsLoad(thisGen, trackKey) || !panel.isConnected || !wrapper.isConnected) {
        loader?.remove();
        if (thisGen === loadGeneration) loadingTrackKey = "";
        return;
      }
      loader?.remove();
      // No provider result: leave YouTube’s live native text and expand control intact.

      const overlay = document.createElement("div");
      overlay.id = "ytms-lyrics-overlay";
      overlay.dataset.trackKey = trackKey;
      const nextLineEls = [];
      const nextTimings = [];
      let nextIsSynced = false;

      if (lrc?.timed) {
        nextIsSynced = true;
        lrc.timed.forEach(item => {
          const div = document.createElement("div");
          div.className = "ytms-line";
          div.textContent = item.text;
          div.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();

            const media = getMedia();
            if (!media) return;
            if (!canUseRenderedSession(trackKey, mediaKey, thisGen, media)) {
              // A ready stream can beat its final metadata/lyrics render. Try
              // the same guarded confirmation used by automatic syncing.
              maybeConfirmMediaSession();
            }
            if (!canUseRenderedSession(trackKey, mediaKey, thisGen, media)) return;

            ignoreBackwardJumpUntil = Date.now() + 1000;
            const lastSeekTime = Number.isFinite(media.duration)
              ? Math.max(0, media.duration - 0.05)
              : item.time;
            media.currentTime = Math.max(0, Math.min(item.time, lastSeekTime));
            if (media.paused) media.play().catch(() => {});
          }, true);
          overlay.appendChild(div);
          nextLineEls.push(div);
          nextTimings.push(item.time);
        });
      }

      if (!nextIsSynced) {
        overlay.classList.add("nosync");
        const fallbackLines = (lrc?.text || "").split("\n").filter(line => line.trim());

        fallbackLines.forEach(line => {
          const div = document.createElement("div");
          div.className = "ytms-line";
          div.textContent = line;
          overlay.appendChild(div);
          nextLineEls.push(div);
        });
      }

      if (!ownsLoad(thisGen, trackKey) || !panel.isConnected || !wrapper.isConnected) return;

      if (nextLineEls.length === 0) {
        restoreHiddenChildren();
        renderedOverlay = null;
      } else {
        hideNativeChildren(wrapper);
        wrapper.appendChild(overlay);
        overlay.scrollTop = 0;
        renderedOverlay = overlay;
      }

      lineEls = nextLineEls;
      timings = nextTimings;
      isSynced = nextIsSynced;
      activeLine = -1;
      renderedPanel = panel;
      renderedTrackKey = trackKey;
      renderedGeneration = thisGen;
      loadingTrackKey = "";

      maybeConfirmMediaSession();
    }

    function invalidateRenderedLyrics(resetCandidate = false) {
      loadGeneration += 1;
      loadingTrackKey = "";
      renderedTrackKey = "";
      renderedGeneration = 0;
      mediaGate.invalidate();
      clearLyrics();

      if (resetCandidate) {
        candidateTrack = null;
        candidateSince = 0;
      }
    }

    function quarantineRenderedSession() {
      if (renderedTrackKey || loadingTrackKey || lineEls.length > 0) {
        invalidateRenderedLyrics(false);
      } else {
        mediaGate.invalidate();
      }
    }

    function handleObservedMediaTransition() {
      const now = Date.now();
      if (now <= avTransitionPendingUntil) {
        // Consume exactly one boundary for the explicit Song/Video request.
        avTransitionPendingUntil = 0;
        avTransitionEpoch = mediaGate.epoch;
      } else {
        avIdentityBridgeUntil = 0;
        avTransitionPendingUntil = 0;
        avTransitionEpoch = -1;
        avBridgeMetadataIdentity = "";
      }
      if (activeTrack) mediaGate.expectTrack(activeTrack.mediaKey);
      invalidateRenderedLyrics(true);
      scheduleDetect(TRACK_STABLE_MS);
      scheduleConfirm(MEDIA_SETTLE_MS + 20);
    }

    function observeMediaIdentity(media) {
      if (!media) {
        return {
          transitioned: false,
          tokenAdopted: false,
          sourceChanged: false,
          firstSource: false,
        };
      }

      const sourceToken = getMediaSourceToken(media);
      const firstSource = !currentMediaSourceToken;
      const sourceChanged = !firstSource && sourceToken !== currentMediaSourceToken;
      const mediaToken = getMediaToken(media);
      const canCoalesce = openMediaBoundary
        && openMediaBoundary.media === media
        && openMediaBoundary.epoch === mediaGate.epoch
        && mediaGate.readyEpoch !== mediaGate.epoch;
      const trailingAvModeChange = !sourceChanged
        && !firstSource
        && mediaToken !== mediaGate.token
        && Date.now() <= avIdentityBridgeUntil
        && avTransitionEpoch === mediaGate.epoch;

      let transitioned = false;
      let tokenAdopted = false;
      if (trailingAvModeChange) {
        tokenAdopted = mediaGate.adoptMediaToken(mediaToken);
      } else if (canCoalesce && mediaToken !== mediaGate.token) {
        if (sourceChanged && openMediaBoundary.sourceAdopted) {
          // A second src/node change before readiness is another real resource
          // (for example B immediately skipped for C), not another event for B.
          transitioned = mediaGate.observeMedia(mediaToken);
        } else {
          tokenAdopted = mediaGate.adoptMediaToken(mediaToken);
        }
      } else {
        transitioned = mediaGate.observeMedia(mediaToken);
      }

      currentMediaSourceToken = sourceToken;
      if (transitioned) {
        openMediaBoundary = {
          media,
          epoch: mediaGate.epoch,
          sourceAdopted: sourceChanged || firstSource,
        };
        lastMediaTimes.delete(media);
        handleObservedMediaTransition();
        if (!sourceChanged
          && !firstSource
          && Date.now() <= avIdentityBridgeUntil
          && activeTrack) {
          scheduleAvModeReadyFallback(
            media,
            mediaGate.epoch,
            sourceToken,
            getMetadataIdentity(activeTrack.title, activeTrack.artist)
          );
        }
      } else if (tokenAdopted && sourceChanged) {
        openMediaBoundary.sourceAdopted = true;
      } else if (tokenAdopted
        && !sourceChanged
        && Date.now() <= avIdentityBridgeUntil
        && activeTrack) {
        scheduleAvModeReadyFallback(
          media,
          mediaGate.epoch,
          sourceToken,
          getMetadataIdentity(activeTrack.title, activeTrack.artist)
        );
      }
      return { transitioned, tokenAdopted, sourceChanged, firstSource };
    }

    function requestMediaTransition() {
      const now = Date.now();
      mediaGate.requireTransition(now);
      repeatReservationBlockedThroughEpoch = Math.max(
        repeatReservationBlockedThroughEpoch,
        mediaGate.requiredEpoch
      );
      repeatOneMediaKey = "";
      repeatOneEpoch = -1;
      invalidateRenderedLyrics(true);
      scheduleDetect(TRACK_STABLE_MS);
      scheduleConfirm(MEDIA_SETTLE_MS + 20);
    }

    function armRepeatOneEpoch() {
      if (!activeTrack
        || adQuarantined
        || isAdPlaying()
        || !isRepeatOneEnabled()
        || mediaGate.epoch <= repeatReservationBlockedThroughEpoch) {
        return;
      }
      repeatOneMediaKey = activeTrack.mediaKey;
      repeatOneEpoch = mediaGate.epoch;
    }

    function beginMediaBoundary(media = getMedia(), allowRepeatOne = false) {
      if (!media?.isConnected || media !== getMedia()) return;
      const observed = observeMediaIdentity(media);
      if (observed.transitioned) {
        if (allowRepeatOne) armRepeatOneEpoch();
        return;
      }
      if (openMediaBoundary
        && openMediaBoundary.media === media
        && openMediaBoundary.epoch === mediaGate.epoch
        && mediaGate.readyEpoch !== mediaGate.epoch) {
        if (allowRepeatOne) armRepeatOneEpoch();
        return;
      }

      const now = Date.now();
      const transitioned = mediaGate.beginTransition(getMediaToken(media), now);
      currentMediaSourceToken = getMediaSourceToken(media);
      if (transitioned) {
        openMediaBoundary = {
          media,
          epoch: mediaGate.epoch,
          sourceAdopted: false,
        };
        lastMediaTimes.delete(media);
        handleObservedMediaTransition();
        if (allowRepeatOne) armRepeatOneEpoch();
      }
    }

    function markMediaReady(media) {
      if (!media?.isConnected || media !== getMedia()) return;
      observeMediaIdentity(media);
      mediaGate.markReady(getMediaToken(media));
      if (openMediaBoundary?.media === media && openMediaBoundary.epoch === mediaGate.epoch) {
        openMediaBoundary = null;
      }
      scheduleDetect(0);
      scheduleConfirm(Math.max(0, mediaGate.notBefore - Date.now() + 5));
    }

    function scheduleAvModeReadyFallback(media, epoch, sourceToken, metadataIdentity) {
      setTimeout(() => {
        if (!media?.isConnected || media !== getMedia()) return;
        if (Date.now() > avIdentityBridgeUntil || isAdPlaying()) return;
        if (mediaGate.epoch !== epoch || mediaGate.readyEpoch === epoch) return;
        if (getMediaSourceToken(media) !== sourceToken || media.readyState < 2) return;
        if (!activeTrack
          || getMetadataIdentity(activeTrack.title, activeTrack.artist) !== metadataIdentity) return;

        // Some Song/Video switches only update the playback mode while reusing
        // the same MediaSource and emit no fresh canplay/playing event. After a
        // full settle window, that same-song mode is safe to resume syncing.
        markMediaReady(media);
      }, MEDIA_SETTLE_MS + 5);
    }

    /** Ads temporarily replace both the stream and player-bar metadata. */
    function updateAdQuarantine() {
      const adPlaying = isAdPlaying();
      if (adPlaying) {
        if (!adQuarantined) {
          adQuarantined = true;
          avIdentityBridgeUntil = 0;
          avTransitionPendingUntil = 0;
          avTransitionEpoch = -1;
          avBridgeMetadataIdentity = "";
          invalidateRenderedLyrics(true);
        }
        return true;
      }

      if (!adQuarantined) return false;

      adQuarantined = false;
      candidateTrack = null;
      candidateSince = 0;

      // Badge/class removal can precede the real content stream. Keep the gate
      // closed until a post-ad src/node/load/reset boundary supplies fresh
      // readiness; an already-ready ad element is never enough.
      mediaGate.requireTransition(Date.now());
      invalidateRenderedLyrics(true);
      scheduleDetect(TRACK_STABLE_MS);
      return false;
    }

    function validateRenderedMount() {
      if (!renderedTrackKey || !renderedPanel) return;
      const overlayInvalid = lineEls.length > 0 && (
        !renderedOverlay?.isConnected
        || !renderedPanel.contains(renderedOverlay)
        || renderedOverlay.dataset.trackKey !== renderedTrackKey
      );
      if (!renderedPanel.isConnected || !isVisibleLyricsPanel(renderedPanel) || overlayInvalid) {
        invalidateRenderedLyrics(false);
        scheduleDetect(RETRY_MS);
      }
    }

    function acceptStableTrack(track) {
      const previousTrack = activeTrack;
      const mediaChanged = !previousTrack || previousTrack.mediaKey !== track.mediaKey;
      const lyricsChanged = !previousTrack || previousTrack.key !== track.key;
      const previousMetadataIdentity = previousTrack
        ? getMetadataIdentity(previousTrack.title, previousTrack.artist)
        : "";
      const metadataIdentity = getMetadataIdentity(track.title, track.artist);
      const metadataChanged = Boolean(previousTrack && previousMetadataIdentity !== metadataIdentity);

      activeTrack = track;
      if (mediaChanged) {
        mediaGate.expectTrack(track.mediaKey);
        acceptedChangedTrackKey = track.key;
        acceptedChangedTrackEpoch = mediaGate.epoch;
      } else if (avTransitionEpoch === mediaGate.epoch
        || (repeatOneEpoch === mediaGate.epoch
          && repeatOneMediaKey === track.mediaKey)) {
        mediaGate.reserveCurrentTrack(track.mediaKey);
      }
      if (lyricsChanged) invalidateRenderedLyrics(false);
      if (metadataChanged) {
        avIdentityBridgeUntil = 0;
        avTransitionPendingUntil = 0;
        avTransitionEpoch = -1;
        avBridgeMetadataIdentity = "";
      } else if (track.usedAvIdentityBridge) {
        avBridgeMetadataIdentity = metadataIdentity;
      }

      validateRenderedMount();
      if (renderedTrackKey !== track.key && loadingTrackKey !== track.key) {
        const panel = findLyricsPanel();
        if (panel) loadLyrics(track, panel);
      }
    }

    /** Require a stable, internally consistent DOM snapshot before fetching. */
    function detectAndLoad() {
      ensureMediaHooks();
      if (updateAdQuarantine()) {
        candidateTrack = null;
        candidateSince = 0;
        scheduleDetect(RETRY_MS);
        return;
      }

      const track = getTrackSnapshot();
      if (!track) {
        if (playbackIdentityHasMoved()) quarantineRenderedSession();
        candidateTrack = null;
        candidateSince = 0;
        scheduleDetect(RETRY_MS);
        return;
      }

      if (activeTrack && activeTrack.mediaKey !== track.mediaKey) {
        quarantineRenderedSession();
      }

      const now = Date.now();
      if (!candidateTrack || candidateTrack.key !== track.key) {
        candidateTrack = track;
        candidateSince = now;
        scheduleDetect(TRACK_STABLE_MS);
        return;
      }
      if (now - candidateSince < TRACK_STABLE_MS) {
        scheduleDetect(TRACK_STABLE_MS - (now - candidateSince));
        return;
      }

      acceptStableTrack(track);
      maybeConfirmMediaSession();
    }

    function resetHighlight(scrollToTop = true) {
      for (const element of lineEls) element.classList.remove("active", "past");
      activeLine = -1;
      if (scrollToTop) {
        const overlay = document.getElementById("ytms-lyrics-overlay");
        if (overlay) overlay.scrollTop = 0;
      }
    }

    function scrollLineInsideOverlay(element) {
      const overlay = document.getElementById("ytms-lyrics-overlay");
      if (!overlay || !element) return;
      const top = Math.max(0, element.offsetTop - (overlay.clientHeight - element.offsetHeight) / 2);
      if (typeof overlay.scrollTo === "function") {
        overlay.scrollTo({ top, behavior: "smooth" });
      } else {
        overlay.scrollTop = top;
      }
    }

    /** Sync only when the rendered track owns the current media epoch. */
    function syncHighlight() {
      if (!isSynced || lineEls.length === 0 || timings.length === 0 || !activeTrack) return;
      const media = getMedia();
      if (!media || !canUseRenderedSession(
        activeTrack.key,
        activeTrack.mediaKey,
        renderedGeneration,
        media
      )) return;

      const currentTime = media.currentTime;
      let index = -1;
      for (let i = timings.length - 1; i >= 0; i--) {
        if (currentTime >= timings[i]) { index = i; break; }
      }

      if (index < 0) {
        if (activeLine !== -1) resetHighlight(true);
        return;
      }
      if (index === activeLine) return;

      for (let i = 0; i < lineEls.length; i++) {
        const element = lineEls[i];
        if (i === index) {
          element.classList.add("active");
          element.classList.remove("past");
        } else if (i < index) {
          element.classList.remove("active");
          element.classList.add("past");
        } else {
          element.classList.remove("active", "past");
        }
      }
      scrollLineInsideOverlay(lineEls[index]);
      activeLine = index;
    }

    function maybeConfirmMediaSession() {
      if (!activeTrack) return;
      if (updateAdQuarantine()) {
        scheduleConfirm(RETRY_MS);
        return;
      }

      const media = getMedia();
      if (!media) return;
      const observed = observeMediaIdentity(media);
      if (observed.transitioned || observed.tokenAdopted) return;

      const now = Date.now();
      let claimed = mediaGate.claimTrack(activeTrack.mediaKey, now, false);

      // On some automatic advances YouTube reuses its media node and does not
      // emit a dependable ready event after the new metadata settles. Recover
      // only for a newly accepted track in this exact epoch; the previous song
      // can never use this path, which preserves stale-click protection.
      if (!claimed
        && acceptedChangedTrackKey === activeTrack.key
        && acceptedChangedTrackEpoch === mediaGate.epoch
        && candidateTrack?.key === activeTrack.key
        && now - candidateSince >= TRACK_STABLE_MS
        && media.readyState >= 2
        && mediaGate.requiredEpoch <= mediaGate.epoch
        && getTrackSnapshot()?.key === activeTrack.key) {
        if (mediaGate.readyEpoch !== mediaGate.epoch) {
          mediaGate.markReady(getMediaToken(media), now);
        }
        mediaGate.reserveCurrentTrack(activeTrack.mediaKey);
        claimed = mediaGate.claimTrack(activeTrack.mediaKey, now, false);
      }

      if (!claimed) {
        if (mediaGate.notBefore > now) {
          scheduleConfirm(mediaGate.notBefore - now + 5);
        }
        return;
      }

      // Reserve the media epoch even for plain/missing lyrics. Otherwise a
      // rapidly skipped third track could accidentally reuse this stream.
      if (!isSynced || renderedTrackKey !== activeTrack.key) return;

      if (canUseRenderedSession(
        activeTrack.key,
        activeTrack.mediaKey,
        renderedGeneration,
        media
      )) {
        syncHighlight();
        return;
      }

      const session = mediaGate.confirm(
        activeTrack.mediaKey,
        media,
        renderedGeneration,
        now,
        false
      );
      if (session) {
        syncHighlight();
      }
    }

    function handleTimeUpdate(media) {
      if (!media?.isConnected || media !== getMedia()) return;
      const currentTime = media.currentTime;

      // A changed src/node/mode discovered by timeupdate is already usable
      // media, but it must not sync until the settle window has elapsed.
      const transition = observeMediaIdentity(media);
      if (transition.transitioned || transition.tokenAdopted) {
        lastMediaTimes.set(media, currentTime);
        if ((transition.sourceChanged || transition.firstSource) && media.readyState >= 2) {
          markMediaReady(media);
        }
        return;
      }

      const previousTime = lastMediaTimes.get(media);
      if (Number.isFinite(previousTime)
        && previousTime - currentTime > 8
        && !media.seeking
        && Date.now() > ignoreBackwardJumpUntil) {
        beginMediaBoundary(media, true);
        lastMediaTimes.set(media, currentTime);
        if (media.readyState >= 2) markMediaReady(media);
        return;
      }
      lastMediaTimes.set(media, currentTime);
      syncHighlight();
    }

    function ensureMediaHooks() {
      const allMedia = Array.from(document.querySelectorAll("video, audio"));
      for (const media of allMedia) {
        if (mediaHooks.has(media)) continue;
        mediaHooks.add(media);

        media.addEventListener("loadstart", () => beginMediaBoundary(media));
        media.addEventListener("emptied", () => beginMediaBoundary(media));
        media.addEventListener("ended", () => beginMediaBoundary(media, true));
        media.addEventListener("loadedmetadata", () => markMediaReady(media));
        media.addEventListener("canplay", () => markMediaReady(media));
        media.addEventListener("playing", () => markMediaReady(media));
        media.addEventListener("timeupdate", () => handleTimeUpdate(media));
        media.addEventListener("seeking", () => {
          if (media.isConnected && media === getMedia()) {
            ignoreBackwardJumpUntil = Date.now() + 1000;
          }
        });
      }

      const media = getMedia();
      if (!media) return;
      const hadToken = Boolean(mediaGate.token);
      const transition = observeMediaIdentity(media);
      if ((!hadToken || ((transition.transitioned || transition.tokenAdopted)
        && transition.sourceChanged))
        && media.readyState >= 2) {
        markMediaReady(media);
      }
    }

    function handlePotentialTrackControl(event) {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest("#ytms-lyrics-overlay")) return;

      const tab = target.closest("tp-yt-paper-tab, [role='tab']");
      if (tab) {
        invalidateRenderedLyrics(false);
        scheduleDetect(200);
        return;
      }

      const avToggle = target.closest("ytmusic-av-toggle button");
      if (avToggle) {
        const now = Date.now();
        avIdentityBridgeUntil = now + 5000;
        avTransitionPendingUntil = now + AV_BOUNDARY_WINDOW_MS;
        avTransitionEpoch = -1;
      }

      const changesMedia = avToggle || target.closest(
        ".next-button, .previous-button, [aria-label='Next'], [aria-label='Previous']"
      );
      const queueItem = target.closest("ytmusic-player-queue-item:not([selected])");
      const queueSelection = queueItem && !target.closest(
        "yt-icon-button, ytmusic-menu-renderer, [aria-label*='menu' i], [aria-label*='more' i]"
      );
      if (!avToggle && (changesMedia || queueSelection)) {
        avIdentityBridgeUntil = 0;
        avTransitionPendingUntil = 0;
        avTransitionEpoch = -1;
        avBridgeMetadataIdentity = "";
      }
      if (changesMedia || queueSelection) requestMediaTransition();
    }

    // ── Start ──
    injectStyles();

    setTimeout(() => {
      ensureMediaHooks();

      const lyricsObserver = new MutationObserver(() => {
        ensureMediaHooks();
        validateRenderedMount();
        scheduleDetect(80);
      });
      lyricsObserver.observe(document.body, { childList: true, subtree: true });

      document.addEventListener("yt-navigate-finish", () => scheduleDetect(150));
      document.addEventListener("click", handlePotentialTrackControl, true);

      detectAndLoad();

      // Rebind replaced media nodes and detect source/mode changes that do not
      // emit a usable SPA event. This is intentionally low-frequency; timeupdate
      // remains the only driver for lyric highlighting.
      setInterval(() => {
        ensureMediaHooks();
        validateRenderedMount();
        const media = getMedia();
        if (media) observeMediaIdentity(media);
        detectAndLoad();
      }, 750);
    }, 300);

  })();

  console.log("[YTPlay] v3.0.3 loaded ✓");
})();
