# Lyrics Finder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Android app that scans a user-picked music folder, finds lyrics (LRCLIB, then user-assisted web extraction) and saves `.lrc` sidecars that Mi Music reads.

**Architecture:** Expo Router app. Pure logic (`src/lib`) is platform-free and unit tested with `node --test` via tsx: tag parsing, filename parsing, LRC parse/format, match scoring, HTML lyrics extraction. Platform adapters (`src/services`) wrap expo-file-system SAF, fetch and storage. UI state in a Zustand store persisted to AsyncStorage.

**Tech Stack:** Expo SDK 58, React Native 0.88, TypeScript, expo-router, expo-file-system (`Directory.pickDirectoryAsync`, `File.open().readBytes`), expo-audio, react-native-webview, zustand, AsyncStorage.

**Spec:** `/home/claude/design/2026-12-07-lyrics-finder-design.md`

## Global Constraints
- Never write to or delete audio files. Only create/overwrite `<basename>.lrc` in the song's own folder.
- Existing `.lrc` is never overwritten without explicit confirmation (setting "overwrite" defaults to false).
- Batch auto-save only when match confidence ≥ 0.85 (title+artist normalized match, |duration Δ| ≤ 3 s).
- LRCLIB requests carry header `Lrclib-Client: LyricsFinder/1.0 (github.com/SanjishMaharjan)`; max 4 concurrent.
- Audio extensions: mp3, m4a, flac, ogg, opus, wav, aac.

## Review Focus
1. Song with no tags and filename "01. Artist - Title (Official Video).mp3" → title/artist cleaned from filename.
2. Song with existing `.lrc` (case-insensitive extension `.LRC`) → status "Has lyrics", excluded from batch.
3. LRCLIB returns `instrumental: true` → treat as found, write `[00:00.00]♪ Instrumental ♪`.
4. Web page with lyrics split by `<br>` inside nested divs plus nav/footer noise → extractor returns the lyric block, not the menu.
5. SAF content URIs with encoded names (`primary%3AMusic%2FA%20B.mp3`) → display name "A B.mp3", sidecar "A B.lrc".

---

### Task 1: Pure logic library + tests
**Files:** `src/lib/{names,lrc,tags,match,extract}.ts`, `tests/*.test.ts`
**Produces:**
- `nameFromUri(uri): string`, `baseName(name): string`, `isAudio(name): boolean`, `parseFilename(name): {title, artist?}`
- `parseLrc(text): {synced: boolean, lines: {time: number|null, text: string}[]}`, `toLrc(meta, lyrics): string`
- `readTags(read: (offset, len) => Promise<Uint8Array>, size: number, ext: string): Promise<Tags>` with `Tags = {title?, artist?, album?, duration?}`
- `normalize(s)`, `scoreMatch(song, candidate): number` (0..1)
- `extractLyricsFromHtml(html): string`
- Steps: tests per Review Focus 1,3(toLrc),4,5 + ID3v2.3 synthetic buffer, FLAC STREAMINFO duration; implement; `npm test` passes; commit.

### Task 2: Services
**Files:** `src/services/{lrclib,library,storage}.ts`
- `lrclib.get(song)`, `lrclib.search(query)` → `LyricsCandidate[]`
- `library.scan(rootUri, onProgress)` → `Song[]` (recursive, detects sibling `.lrc`), `library.saveLrc(song, text, overwrite)`
- Typecheck passes; commit.

### Task 3: Store + screens
**Files:** `src/store.ts`, `src/app/_layout.tsx`, `src/app/index.tsx` (library), `src/app/song/[id].tsx`, `src/app/web.tsx`, `src/app/settings.tsx`, `src/ui/*`
- Onboarding (pick folder), library list with status chips, filter tabs, search, Find-all with progress/cancel; song detail with candidates, synced preview + audio, manual search, edit/paste, save; web search with extract; settings.
- `npx tsc --noEmit` clean; `npx expo export -p android` bundles; commit.
