# YTPlay 🎵

YTPlay adds synced lyrics, keyboard shortcuts, and multilingual voice search to YouTube Music’s web player.

## Features

### Keyboard Shortcuts (work without clicking the player first)

| Key | Single Press | Double Press |
|-----|-------------|--------------|
| → Right Arrow | Skip forward 10s | Next song |
| ← Left Arrow | Rewind 10s | Previous song |
| ↑ Up Arrow | Volume up 5% | — |
| ↓ Down Arrow | Volume down 5% | — |
| M | Open voice search | — |

### Voice Search

YouTube Music's website doesn't have voice search (the mobile app does, but not the web). YTPlay adds it.

- Press **M** or click the mic icon next to the search bar
- Speak any song, artist, or album name
- Auto-searches after 1 second of silence
- Pauses the current song while listening (so the mic doesn't pick up music)

### Synced Lyrics

Play a song, expand the player, and open **Lyrics**. When LRCLIB has timestamps for the track, YTPlay highlights the current line and scrolls as the song plays. Click a line to jump to it. When you skip a song or switch between **Song** and **Video**, YTPlay checks that the lyrics belong to the current stream before enabling seeking.

**What changed in 3.0.3:** You can open Lyrics halfway through a song without restarting it. If LRCLIB has only plain text, you can read the lyrics without highlighting. If the lookup fails or finds no match, YTPlay leaves YouTube Music’s own lyrics and expand control alone. Not every song has lyrics or timestamps.

### Multilingual Support

- **Hinglish mode** (default): Recognizes Hindi/Hinglish and transliterates to Roman script for clean search history
- **English mode**: For English and foreign language songs (Spanish, Korean, etc.)
- Toggle with **Space** key while mic is open
- Switch between 10 languages with **Tab** key
- Your preference persists across sessions

### Supported Languages

Hindi, English, Spanish, Korean, Japanese, French, Arabic, Portuguese, German, Chinese

## Installation

1. Clone this repo or download as ZIP
2. Open Chrome → `chrome://extensions`
3. Enable **Developer mode** (toggle in top-right)
4. Click **"Load unpacked"**
5. If you downloaded a ZIP, extract it first. Select the folder containing `manifest.json`.
6. Open [YouTube Music](https://music.youtube.com), or refresh an already-open tab. For future unpacked updates, click **Reload** on the YTPlay extension card and refresh the music tab again.

## Testing

Run `npm test` from the project root (no dependency installation required). For a playback smoke test, open **Lyrics** about 20 seconds into a song with timed lyrics, click an earlier line, then skip to the next track. The highlight should start at the current position, the click should seek to the selected line, and the previous song’s lyrics should not control the new track.

## How It Works

- Runs as a content script on `music.youtube.com`
- Captures keyboard events in the DOM capture phase — no need to click the player bar first
- Uses Chrome's Web Speech API for voice recognition
- Transliterates Devanagari to Roman via Google Translate API (free tier)
- Injects a mic icon next to the search bar for mouse users
- Associates each lyric render with the current song and media-source lifecycle so stale lyrics cannot seek a new stream
- Supports YouTube Music's current shared `<video>` player as well as `<audio>` elements if the site uses one
- Uses `localStorage` to persist language preferences

## Compatibility

- **Browsers**: Chrome, Edge, Brave, Opera, Vivaldi (any Chromium-based browser)
- **OS**: Windows, macOS, Linux
- **Manifest**: V3 (latest Chrome extension standard)

## Tech Stack

- Vanilla JavaScript (zero dependencies)
- Chrome Extension Manifest V3
- Web Speech API
- LRCLIB lyrics API
- Google Translate API (free transliteration endpoint)

## Screenshots

*Coming soon — voice search overlay and keyboard controls in action*

## Why I Built This

YouTube Music's web player lacks keyboard shortcuts that work without focusing the player, and has no voice search (unlike the mobile app). I wanted hands-free control — skip songs, adjust volume, and search by voice without touching the mouse.

So I built YTPlay. Now I control everything with keyboard shortcuts and voice commands.

## License

MIT
