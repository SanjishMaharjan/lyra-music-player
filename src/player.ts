import { createAudioPlaylist, setAudioModeAsync, type AudioPlaylist, type AudioPlaylistLoopMode } from 'expo-audio';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { DeckPool } from './lib/deckpool';
import { AHEAD, after, buildWindow, extend } from './lib/window';
import { useMusic } from './music';
import { getArtwork, peekArtwork } from './services/artwork';
import type { Song } from './services/library';
import { useStore } from './store';
import { toast } from './ui/overlays';

export type Repeat = 'off' | 'all' | 'one';

interface PlayerState {
  /** song ids in play order */
  queue: string[];
  /** queue before shuffling, to restore order */
  baseQueue: string[];
  index: number;
  shuffle: boolean;
  repeat: Repeat;
  playing: boolean;
  buffering: boolean;
  position: number;
  duration: number;
  /** where the queue came from, shown in Now Playing */
  source: string;
  /** sleep timer: epoch ms to stop at, 'end' = stop when the current song finishes */
  sleep: number | 'end' | null;
}

export const usePlayer = create<PlayerState>(() => ({
  queue: [],
  baseQueue: [],
  index: 0,
  shuffle: false,
  repeat: 'off',
  playing: false,
  buffering: false,
  position: 0,
  duration: 0,
  source: 'Songs',
  sleep: null,
}));

/*
 * Playback engine.
 *
 * • A "deck" is a native playlist holding only a small window of the queue (a couple of songs
 *   behind, ~24 ahead) — never the whole library — so starting a song is one small native call.
 *   `win[n]` is the queue index of native item n. The window grows as songs play.
 * • The active deck drives the UI, lock screen and native auto-advance, so songs keep changing in
 *   the background even if JavaScript is throttled.
 * • Crossfade: near the end of a song a second, tiny deck starts the next song silently and the
 *   volumes cross over; then the old deck is released.
 * • Songs open through Android's music index (content://media/…) when available, else the folder
 *   link, else the file path. If one way fails, the next is tried; if all fail, Lyra says so and
 *   moves on instead of spinning forever.
 */
interface Deck {
  pl: AudioPlaylist;
  win: number[];
  subs: { remove(): void }[];
}

let main: Deck | null = null;
let fade: { out: Deck; timer: ReturnType<typeof setInterval>; guard: ReturnType<typeof setTimeout> } | null = null;
let lockScreenOn: AudioPlaylist | null = null;
let audioModeSet = false;

// id → song map, rebuilt only when the library array changes
let indexFor: Song[] | null = null;
let songIndex = new Map<string, Song>();
const songById = (id: string | undefined): Song | undefined => {
  if (!id) return undefined;
  const songs = useStore.getState().songs;
  if (songs !== indexFor) {
    songIndex = new Map(songs.map((s) => [s.id, s]));
    indexFor = songs;
  }
  return songIndex.get(id);
};

export const currentSong = (st: PlayerState = usePlayer.getState()) => songById(st.queue[st.index]);

// ---------- which uri to open ----------
const attempt = new Map<string, number>(); // song id → which candidate we're on

function candidates(id: string): string[] {
  const song = songById(id);
  const list: string[] = [];
  if (song?.mediaId) list.push(`content://media/external/audio/media/${song.mediaId}`);
  if (song?.safUri) list.push(song.safUri);
  list.push(id);
  return list;
}

const src = (id: string) => {
  const c = candidates(id);
  return { uri: c[Math.min(attempt.get(id) ?? 0, c.length - 1)] };
};

function shuffled<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

const repeatMode = () => usePlayer.getState().repeat;

// ---------- decks ----------
function makeDeck(): Deck {
  const d: Deck = { pl: createAudioPlaylist({ sources: [], updateInterval: 300, loop: 'none' }), win: [], subs: [] };
  d.subs.push(
    d.pl.addListener('playlistStatusUpdate', (s) => {
      if (d !== main) return;
      const err = (s as { error?: { message?: string } }).error;
      if (err) return void onError(d);
      const qi = d.win[s.currentIndex] ?? usePlayer.getState().index;
      usePlayer.setState({ playing: s.playing, buffering: s.isBuffering, position: s.currentTime, duration: s.duration, index: qi });
      if (s.playing && s.currentTime > 0.3) clearWatchdog();
      maybeStartFade(qi, s.currentTime, s.duration, s.playing);
    }),
    d.pl.addListener('trackChanged', ({ currentIndex }) => {
      if (d !== main) {
        if (fade && fade.out === d) d.pl.pause(); // outgoing deck ran past its song
        return;
      }
      onTrackStarted(d, currentIndex);
    }),
  );
  return d;
}

/** Really free a native player (destroy() alone leaves the decoder and media session alive). */
function freeDeck(d: Deck) {
  for (const s of d.subs) {
    try {
      s.remove();
    } catch {}
  }
  try {
    d.pl.pause();
    if (lockScreenOn === d.pl) lockScreenOn = null;
    d.pl.destroy();
  } catch {}
  try {
    d.pl.release();
  } catch {}
  if (main === d) main = null;
}

const pool = new DeckPool<Deck>(makeDeck, freeDeck);

/** Stop a deck that's no longer playing and empty it, so it holds no decoder. */
function park(d: Deck | null) {
  if (!d) return;
  try {
    d.pl.pause();
    if (lockScreenOn === d.pl) {
      d.pl.setActiveForLockScreen(false);
      lockScreenOn = null;
    }
    d.pl.clear();
    d.pl.volume = 1;
  } catch {}
  d.win = [];
}

/** Put the window around queue index `at` into deck `d`; returns where `at` sits in it. */
function loadWindow(d: Deck, at: number): number {
  const { queue, repeat } = usePlayer.getState();
  const { win, pos } = buildWindow(queue.length, at, repeat);
  d.pl.pause();
  d.pl.clear();
  d.pl.loop = repeat === 'one' ? 'single' : 'none';
  d.pl.volume = 1;
  for (const i of win) d.pl.add(src(queue[i]));
  d.win = win;
  d.pl.skipTo(pos); // a seek also wakes a deck that had run to the end
  return pos;
}

/** Start queue index `at` on the playing deck. `fresh` swaps in a new native player first (after an error). */
function startAt(at: number, opts: { play?: boolean; seek?: number; fresh?: boolean } = {}) {
  const { queue } = usePlayer.getState();
  if (!queue.length) return;
  cancelFade();
  const d = opts.fresh ? pool.replaceMain() : pool.main();
  main = d;
  const pos = loadWindow(d, at);
  if (opts.seek) d.pl.seekTo(opts.seek).catch(() => {});
  if (opts.play !== false) {
    d.pl.play();
    armWatchdog(d);
  }
  usePlayer.setState({ index: at });
  if (opts.play !== false) markOnce(queue[at]);
  refreshLockScreen();
}

// count each start once, even if the native "track changed" event also fires for it
let lastMarked = { id: '', at: 0 };
function markOnce(id: string | undefined) {
  if (!id || (lastMarked.id === id && Date.now() - lastMarked.at < 5000)) return;
  lastMarked = { id, at: Date.now() };
  useMusic.getState().markPlayed(id);
}

function onTrackStarted(d: Deck, native: number) {
  const qi = d.win[native];
  if (qi === undefined) return;
  usePlayer.setState({ index: qi, position: 0 });
  if (usePlayer.getState().sleep === 'end') {
    d.pl.pause();
    usePlayer.setState({ sleep: null });
  }
  markOnce(usePlayer.getState().queue[qi]);
  // keep the window topped up ahead of the playing song
  if (native >= d.win.length - 6) {
    const { queue } = usePlayer.getState();
    for (const i of extend(d.win, queue.length, repeatMode(), 20)) d.pl.add(src(queue[i]));
  }
  armWatchdog(d);
  refreshLockScreen();
}

/** Re-fill the window after the queue changed (shuffle, play next, remove…), keeping the current song playing. */
function resync() {
  const d = main;
  if (!d) return;
  const { queue, index } = usePlayer.getState();
  const cur = d.pl.currentIndex;
  for (let i = d.pl.trackCount - 1; i > cur; i--) d.pl.remove(i);
  for (let i = cur - 1; i >= 0; i--) d.pl.remove(i);
  d.win = [index];
  for (const i of extend(d.win, queue.length, repeatMode(), AHEAD)) d.pl.add(src(queue[i]));
}

// ---------- failure handling ----------
let watchdog: ReturnType<typeof setTimeout> | null = null;
function clearWatchdog() {
  if (watchdog) clearTimeout(watchdog);
  watchdog = null;
}
/** If a song hasn't started within 8 s, treat it as unplayable rather than spinning forever. */
function armWatchdog(d: Deck) {
  clearWatchdog();
  watchdog = setTimeout(() => {
    if (d !== main) return;
    const st = usePlayer.getState();
    if (!st.playing && st.position < 0.3 && d.pl.isBuffering) onError(d);
  }, 8000);
}

function onError(d: Deck) {
  clearWatchdog();
  const { queue, index } = usePlayer.getState();
  const id = queue[index];
  if (!id) return;
  const tried = attempt.get(id) ?? 0;
  if (tried + 1 < candidates(id).length) {
    // try the next way of opening this file
    attempt.set(id, tried + 1);
    startAt(index, { fresh: true });
    return;
  }
  const song = songById(id);
  toast(`Couldn’t play “${song?.title ?? 'this song'}”`, 'alert-circle');
  const n = after(index, queue.length, repeatMode() === 'one' ? 'off' : repeatMode());
  if (n !== null && n !== index) startAt(n, { fresh: true });
  else {
    d.pl.pause();
    usePlayer.setState({ playing: false, buffering: false });
  }
}

// ---------- crossfade ----------
function maybeStartFade(qi: number, time: number, duration: number, playing: boolean) {
  const secs = useStore.getState().settings.crossfade;
  if (!secs || fade || !playing || !main || !duration) return;
  if (usePlayer.getState().sleep === 'end') return;
  if (duration < secs * 2 + 10) return;
  if (duration - time > secs + 0.4) return;
  const { queue, repeat } = usePlayer.getState();
  if (repeat === 'one') return;
  const n = after(qi, queue.length, repeat);
  if (n === null) return;
  startFade(n, secs);
}

function startFade(nextQi: number, secs: number) {
  const out = main;
  if (!out) return;
  const inc = pool.spare();
  let pos: number;
  try {
    pos = loadWindow(inc, nextQi);
    inc.pl.volume = 0;
    inc.pl.play();
  } catch {
    park(inc);
    return;
  }
  pool.swap();
  main = inc;
  onTrackStarted(inc, pos);

  const started = Date.now();
  const total = secs * 1000;
  const finish = () => {
    if (!fade) return;
    clearInterval(fade.timer);
    clearTimeout(fade.guard);
    try {
      inc.pl.volume = 1;
    } catch {}
    park(fade.out);
    fade = null;
  };
  const timer = setInterval(() => {
    const x = Math.min(1, (Date.now() - started) / total);
    try {
      // equal-power curve keeps loudness even through the overlap
      inc.pl.volume = Math.sin((x * Math.PI) / 2);
      out.pl.volume = Math.cos((x * Math.PI) / 2);
    } catch {}
    if (x >= 1) finish();
  }, 80);
  fade = { out, timer, guard: setTimeout(finish, total + 1500) };
}

/** Any manual control during a fade finishes it instantly. */
function cancelFade() {
  if (!fade) return;
  clearInterval(fade.timer);
  clearTimeout(fade.guard);
  park(fade.out);
  try {
    if (main) main.pl.volume = 1;
  } catch {}
  fade = null;
}

// ---------- lock screen ----------
async function refreshLockScreen() {
  const song = currentSong();
  const d = main;
  if (!d || !song) return;
  const meta = { title: song.title, artist: song.artist ?? 'Unknown artist', albumTitle: song.album };
  const art = peekArtwork(song.key);
  const withArt = art ? { ...meta, artworkUrl: art } : meta;
  try {
    if (lockScreenOn !== d.pl) {
      d.pl.setActiveForLockScreen(true, withArt, { showNextTrack: true, showPreviousTrack: true });
      lockScreenOn = d.pl;
    } else d.pl.updateLockScreenMetadata(withArt);
  } catch {}
  if (art === undefined) {
    const uri = await getArtwork(song, true);
    if (uri && currentSong()?.id === song.id && main === d) {
      try {
        d.pl.updateLockScreenMetadata({ ...meta, artworkUrl: uri });
      } catch {}
    }
  }
}

// ---------- public controls ----------
/** Replace the queue with `songs` and start at `start`. */
export async function playSongs(songs: Song[], start: number, source = 'Songs') {
  if (!songs.length) return;
  const ids = songs.map((s) => s.id);
  const { shuffle } = usePlayer.getState();
  let queue = ids;
  let index = Math.max(0, start);
  if (shuffle) {
    const first = ids[index];
    queue = [first, ...shuffled(ids.filter((_, i) => i !== index))];
    index = 0;
  }
  // the tapped row lights up immediately; audio starts on the next frame
  usePlayer.setState({ queue, baseQueue: ids, index, position: 0, duration: 0, source, buffering: true });
  await new Promise((r) => requestAnimationFrame(r));
  if (usePlayer.getState().queue !== queue) return; // a newer tap replaced this one
  if (!audioModeSet) {
    audioModeSet = true;
    await applyAudioMode();
  }
  startAt(index);
}

export async function shuffleAll(songs: Song[], source = 'Songs') {
  usePlayer.setState({ shuffle: true });
  await playSongs(songs, Math.floor(Math.random() * songs.length), source);
}

export function togglePlay() {
  const d = main;
  if (!d) {
    // nothing loaded yet (e.g. app restarted): start the remembered queue
    if (usePlayer.getState().queue.length) startAt(usePlayer.getState().index);
    return;
  }
  cancelFade();
  if (d.pl.playing) d.pl.pause();
  else {
    d.pl.play();
    armWatchdog(d);
  }
}

export function pause() {
  cancelFade();
  main?.pl.pause();
}

function goTo(target: number) {
  const d = main;
  if (!d) return startAt(target);
  cancelFade();
  const native = d.win.indexOf(target, Math.max(0, d.pl.currentIndex - 3));
  if (native >= 0 && native < d.pl.trackCount) {
    d.pl.skipTo(native);
    d.pl.play();
    armWatchdog(d);
  } else startAt(target);
}

export function next() {
  const { index, queue, repeat } = usePlayer.getState();
  const n = after(index, queue.length, repeat === 'one' ? 'all' : repeat);
  if (n === null) return;
  goTo(n);
}

export function previous() {
  const st = usePlayer.getState();
  if (st.position > 3 || (st.index === 0 && st.repeat !== 'all')) return seekTo(0);
  goTo(st.index === 0 ? st.queue.length - 1 : st.index - 1);
}

export function seekTo(sec: number) {
  cancelFade();
  main?.pl.seekTo(Math.max(0, sec)).catch(() => {});
  usePlayer.setState({ position: sec });
}

export function skipTo(index: number) {
  goTo(index);
}

export function cycleRepeat() {
  const order: Repeat[] = ['off', 'all', 'one'];
  const repeat = order[(order.indexOf(usePlayer.getState().repeat) + 1) % 3];
  usePlayer.setState({ repeat });
  if (main) {
    main.pl.loop = repeat === 'one' ? 'single' : 'none';
    resync(); // wrap-around items appear/disappear with repeat-all
  }
}

/** Turn shuffle on/off; the current song keeps playing. */
export function toggleShuffle() {
  const st = usePlayer.getState();
  const shuffle = !st.shuffle;
  const current = st.queue[st.index];
  if (!current) return usePlayer.setState({ shuffle });
  cancelFade();
  const rest = shuffle ? shuffled(st.queue.filter((id) => id !== current)) : st.baseQueue.slice(st.baseQueue.indexOf(current) + 1);
  const before = shuffle ? [] : st.baseQueue.slice(0, Math.max(0, st.baseQueue.indexOf(current)));
  usePlayer.setState({ shuffle, queue: [...before, current, ...rest], index: before.length });
  resync();
}

export function playNext(song: Song) {
  const st = usePlayer.getState();
  if (!st.queue.length) return playSongs([song], 0);
  const queue = [...st.queue];
  queue.splice(st.index + 1, 0, song.id);
  usePlayer.setState({ queue });
  resync();
}

export function addToQueue(song: Song) {
  const st = usePlayer.getState();
  if (!st.queue.length) return playSongs([song], 0);
  usePlayer.setState({ queue: [...st.queue, song.id], baseQueue: [...st.baseQueue, song.id] });
  // only touch the native list if the new song falls inside the loaded window
  if (main && st.queue.length - st.index <= AHEAD) resync();
}

export function removeFromQueue(index: number) {
  const st = usePlayer.getState();
  if (index === st.index) return;
  const queue = st.queue.filter((_, i) => i !== index);
  usePlayer.setState({ queue, index: index < st.index ? st.index - 1 : st.index });
  resync();
}

/** Pause the full player (e.g. before the lyrics screen previews a song). */
export function stopForPreview() {
  pause();
}

// ---------- background playback ----------
async function applyAudioMode() {
  const background = useStore.getState().settings.backgroundPlay;
  await setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: background,
    interruptionMode: 'doNotMix',
  }).catch(() => {});
}

let lastBackground = useStore.getState().settings.backgroundPlay;
useStore.subscribe((s) => {
  if (s.settings.backgroundPlay !== lastBackground) {
    lastBackground = s.settings.backgroundPlay;
    if (audioModeSet) applyAudioMode();
  }
});

AppState.addEventListener('change', (state) => {
  if (state === 'background' && !useStore.getState().settings.backgroundPlay) pause();
});

// ---------- sleep timer ----------
let sleepTimer: ReturnType<typeof setTimeout> | null = null;

/** minutes from now, 'end' for end of the current song, or null to cancel. */
export function setSleepTimer(choice: number | 'end' | null) {
  if (sleepTimer) clearTimeout(sleepTimer);
  sleepTimer = null;
  if (choice === null || choice === 'end') return usePlayer.setState({ sleep: choice });
  const at = Date.now() + choice * 60_000;
  usePlayer.setState({ sleep: at });
  sleepTimer = setTimeout(() => {
    pause();
    usePlayer.setState({ sleep: null });
  }, choice * 60_000);
}
