# Lyra

**A music player for the songs on your phone, with lyrics that keep time.**

Lyra plays the music you already have on your Android phone (no streaming, no account) and finds synced lyrics for your whole library. The line being sung lights up as the song plays.

[**Download the latest APK**](https://github.com/SanjishMaharjan/lyra-music-player/releases/latest) · Android 8+

---

## Features

### Player
- **Background playback** with lock-screen and notification controls (previous, play/pause, next)
- **Now Playing** with large cover art, a draggable seek bar, shuffle, and repeat (all or one)
- **Live lyrics view**: the current line is highlighted and stays in view; tap any line to jump there
- **Queue**: play next, add to queue, skip to or remove songs from Up next
- **Crossfade**: the end of each song fades into the next (0–12 s, 6 s by default)
- **Sleep timer**: 15, 30, 45 or 60 minutes, or stop at the end of the current song
- **Background play setting**: keep music going when you leave the app, or pause automatically
- **Cover art** read from your song files (MP3, M4A, FLAC); songs without art get their own colour tile

### Discover
- **Today's mix**: 25 suggestions that refresh daily, based on what you like and play, with variety built in
- **Recently added**: new downloads on your phone, newest first
- **Genres**: browse by genre (read from your files' tags)
- **Open in YouTube Music**: search the current song in the YouTube Music app

### Chords
- **Play along**: the current chord with a guitar finger diagram, the next chord, and chords above synced lyrics
- **Transpose and capo**, remembered per song; sharps or flats
- Chords come from a small self-hosted **chord server** ([`server/`](server/README.md)) using the BTC model or a lightweight detector; results are saved on the phone

### Playlists
- Create, rename, delete and reorder playlists; add songs from anywhere
- **Liked songs** (heart in the player) and **Recently played**
- Multi-select song picker with search

### Lyrics
- **Find lyrics for your whole library** in one tap from [LRCLIB](https://lrclib.net), matched by title, artist and length
- Confident matches save automatically; the rest wait in **To review** so you can check them first
- Preview a match with the song playing to check the timing before saving
- **Web fallback**: search the web in-app, open a lyrics page, and Lyra extracts the lyrics for you
- Edit or paste lyrics yourself
- Saves standard **`.lrc` files** beside each song, so Mi Music, Poweramp, Musicolet and other players show them too

### Library
- **All music on your phone** via Android's music index, or only the folders you choose
- Scans in the background; you can keep listening and browsing while it runs
- **Edit song info**: title, artist, album, genre, and **cover art** from your photos or files, written into MP3 and FLAC files (a copy of the original is kept first). Other formats keep edits inside Lyra.
- Fast search; sort by title, artist or folder
- **Never deletes your music.** It asks before replacing an existing `.lrc`.

## Install

Download `Lyra-x.y.z.apk` from [Releases](https://github.com/SanjishMaharjan/lyra-music-player/releases) on your phone and tap it. Allow installs from your browser if Android asks.

Every push to `main` builds a new APK automatically with GitHub Actions ([`.github/workflows/build-apk.yml`](.github/workflows/build-apk.yml)).

## Build it yourself

No Android Studio needed. On Linux:

```bash
git clone https://github.com/SanjishMaharjan/lyra-music-player.git
cd lyra-music-player
bash build-apk.sh
```

The script installs Java 17 and the Android command-line SDK if they're missing, builds a release APK, and puts `Lyra-x.y.z.apk` in the project folder.

## Tech

- **React Native + Expo** (SDK 58), TypeScript, Expo Router
- **expo-audio** playlists for background playback and media-session controls
- **expo-file-system** Storage Access Framework for folder access, with no broad storage permission
- **Zustand** state with debounced persistence
- A dependency-free tag and cover-art reader for ID3v2, FLAC, Ogg/Opus, MP4 and WAV (`src/lib/tags.ts`)
- Lyrics extraction from arbitrary HTML (`src/lib/extract.ts`)

```
src/app/        screens: Songs, Playlists, Lyrics tabs, Now Playing, playlist, song review, web, settings, about
src/lib/        pure logic, unit tested: tags, .lrc, matching, HTML extraction, chords, playback window
server/         chord server (FastAPI + BTC / librosa), with its own tests
src/services/   LRCLIB client, folder scanning and saving, cover art cache, storage
src/player.ts   playback engine (queue, shuffle, repeat, sleep timer, lock screen)
src/music.ts    playlists, liked songs, recently played
tests/          node --test unit tests
```

```bash
npm install --legacy-peer-deps
npm test           # unit tests
npm run typecheck
```

## About me

I'm **Sanjish Maharjan**, a software developer from Nepal. I build apps with React and React Native, and I'm interested in AI and computer vision. I made Lyra because I wanted the lyrics for my own music collection to just show up, in time.

- GitHub: [@SanjishMaharjan](https://github.com/SanjishMaharjan)

## Credits

- Lyrics from [LRCLIB](https://lrclib.net), a free, community-run lyrics database
- Typeface: [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque)
