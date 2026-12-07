# Lyrics Finder

Android app that finds lyrics for the songs on your phone and saves them as `.lrc` files
next to each song, so Mi Music (and Poweramp, Musicolet, …) shows them, synced line by line.

## Features
- Pick your music folder once; scans subfolders and reads title/artist/album/length from tags
  (MP3, M4A, FLAC, OGG/Opus, WAV), falling back to the file name.
- **Find all**: looks up every song without lyrics on [LRCLIB](https://lrclib.net). Confident matches
  (title + artist + length within 3 s) are saved automatically; the rest wait in **To review**.
- Song screen: preview the song with lyrics highlighting in time, pick from other matches, search by hand,
  paste or edit lyrics.
- **Search web**: opens a search in the app; open a lyrics page (or select the lyrics) and tap
  **Use lyrics from this page**, check the text, then save.
- Never changes your music files. Asks before replacing an existing `.lrc`.

## Install on your phone

The app uses native modules, so it needs its own build (Expo Go won't do).

**Easiest — EAS cloud build (no Android Studio):**
```bash
npm install --legacy-peer-deps
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview
```
Open the link it gives you on your phone and install the APK.

**Local build (Android Studio + USB debugging on):**
```bash
npm install --legacy-peer-deps
npx expo run:android --variant release
```

**Developing:** `npx eas-cli build -p android --profile development` once, install it, then `npx expo start`.

## First run
1. Tap **Choose music folder** and pick the folder with your songs (e.g. `Music`). Android doesn't
   allow picking the whole storage or `Download` root, so pick a folder inside.
2. Tap **Find lyrics for N songs**.
3. Open **To review** and **Missing** to handle the rest.
4. In Mi Music, open a song's lyrics view. If new lyrics don't show, force-stop Mi Music and reopen it.

## Project layout
```
src/lib/        pure logic, unit tested (tags, .lrc, matching, web extraction)
src/services/   LRCLIB client, folder scanning and saving (expo-file-system SAF)
src/store.ts    app state (zustand, persisted)
src/app/        screens (expo-router): library, song/[id], web, settings
tests/          node --test unit tests
```

```bash
npm test          # unit tests
npm run typecheck
```
