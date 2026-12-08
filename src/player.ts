import { createAudioPlaylist, setAudioModeAsync, type AudioPlaylist, type AudioPlaylistLoopMode } from 'expo-audio';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { useMusic } from './music';
import { getArtwork, peekArtwork } from './services/artwork';
import type { Song } from './services/library';
import { useStore } from './store';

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

const LOOP: Record<Repeat, AudioPlaylistLoopMode> = { off: 'none', all: 'all', one: 'single' };

/*
 * Crossfade engine: two decks (native playlists), each holding the whole queue.
 * One deck is "active": it drives the UI, the lock screen and native auto-advance, so skipping
 * and track changes keep working in the background even if JavaScript is throttled.
 * A few seconds before a song ends, the other deck starts the next song silently and the volumes
 * cross over. With crossfade off (0 s), only the active deck is used.
 */
let decks: [AudioPlaylist, AudioPlaylist] | null = null;
let active = 0;
let fade: { out: number; timer: ReturnType<typeof setInterval>; guard: ReturnType<typeof setTimeout> } | null = null;
let lockScreenDeck = -1;

const deck = () => decks?.[active] ?? null;

// id → song map, rebuilt only when the library array changes (lookups used to scan every song)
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

/** What the native player opens: the folder (SAF) link when we have one, which never needs extra permission. */
const src = (id: string) => ({ uri: songById(id)?.safUri ?? id });

function shuffled<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

let audioModeSet = false;

/** Create one deck already holding `ids` — a single native call instead of one per song. */
function makeDeck(n: number, ids: string[]): AudioPlaylist {
  const pl = createAudioPlaylist({ sources: ids.map(src), updateInterval: 250, loop: LOOP[usePlayer.getState().repeat] });
  pl.addListener('playlistStatusUpdate', (s) => {
    if (!decks || decks[n] !== pl || n !== active) return;
    usePlayer.setState({
      playing: s.playing,
      buffering: s.isBuffering,
      position: s.currentTime,
      duration: s.duration,
      index: s.currentIndex >= 0 ? s.currentIndex : usePlayer.getState().index,
    });
    maybeStartFade(s.currentIndex, s.currentTime, s.duration, s.playing);
  });
  pl.addListener('trackChanged', ({ currentIndex }) => {
    if (!decks || decks[n] !== pl) return;
    if (n !== active) {
      // the outgoing deck ran past its song before the fade finished — silence it
      if (fade && fade.out === n) pl.pause();
      return;
    }
    onTrackStarted(currentIndex);
  });
  return pl;
}

function dispose(pl: AudioPlaylist | undefined) {
  if (!pl) return;
  try {
    pl.pause();
    pl.setActiveForLockScreen(false);
  } catch {}
  try {
    pl.destroy();
  } catch {}
}

/**
 * Replace both decks with the new queue. The active deck is built first so playback can start
 * right away; the second (only needed for crossfades) is built a moment later.
 */
let spareTimer: ReturnType<typeof setTimeout> | null = null;
function rebuild(ids: string[]): AudioPlaylist {
  if (spareTimer) clearTimeout(spareTimer);
  dispose(decks?.[0]);
  dispose(decks?.[1]);
  active = 0;
  lockScreenDeck = -1;
  const main = makeDeck(0, ids);
  decks = [main, main]; // spare filled in below
  spareTimer = setTimeout(() => {
    if (!decks || decks[0] !== main) return;
    decks = [main, makeDeck(1, usePlayer.getState().queue)];
  }, 600);
  return main;
}

function onTrackStarted(index: number) {
  usePlayer.setState({ index, position: 0 });
  if (usePlayer.getState().sleep === 'end') {
    deck()?.pause();
    usePlayer.setState({ sleep: null });
  }
  const id = usePlayer.getState().queue[index];
  if (id) useMusic.getState().markPlayed(id);
  refreshLockScreen();
}

function nextIndexFor(index: number): number | null {
  const { queue, repeat } = usePlayer.getState();
  if (repeat === 'one') return null;
  if (index < queue.length - 1) return index + 1;
  return repeat === 'all' && queue.length > 1 ? 0 : null;
}

function maybeStartFade(index: number, time: number, duration: number, playing: boolean) {
  const secs = useStore.getState().settings.crossfade;
  if (!secs || fade || !playing || !decks || !duration) return;
  if (usePlayer.getState().sleep === 'end') return; // stopping after this song: no overlap
  if (duration < secs * 2 + 10) return; // very short tracks just cut
  if (duration - time > secs + 0.4) return;
  const nextIdx = nextIndexFor(index);
  if (nextIdx === null) return;
  startFade(nextIdx, secs);
}

function startFade(nextIdx: number, secs: number) {
  if (!decks || decks[0] === decks[1]) return;
  const out = active;
  const inc = 1 - active;
  const outDeck = decks[out];
  const inDeck = decks[inc];
  try {
    inDeck.volume = 0;
    inDeck.skipTo(nextIdx);
    inDeck.play();
  } catch {
    return;
  }
  active = inc;
  onTrackStarted(nextIdx);

  const started = Date.now();
  const total = secs * 1000;
  const finish = () => {
    if (!fade) return;
    clearInterval(fade.timer);
    clearTimeout(fade.guard);
    try {
      outDeck.pause();
      outDeck.volume = 1;
      inDeck.volume = 1;
    } catch {}
    fade = null;
  };
  const timer = setInterval(() => {
    const x = Math.min(1, (Date.now() - started) / total);
    try {
      // equal-power curve: the combined loudness stays even through the overlap
      inDeck.volume = Math.sin((x * Math.PI) / 2);
      outDeck.volume = Math.cos((x * Math.PI) / 2);
    } catch {}
    if (x >= 1) finish();
  }, 80);
  fade = { out, timer, guard: setTimeout(finish, total + 1500) };
}

/** Any manual control during a fade: finish it instantly so only one song plays. */
function cancelFade() {
  if (!fade || !decks) return;
  clearInterval(fade.timer);
  clearTimeout(fade.guard);
  try {
    decks[fade.out].pause();
    decks[fade.out].volume = 1;
    decks[active].volume = 1;
  } catch {}
  fade = null;
}

async function refreshLockScreen() {
  const song = currentSong();
  const d = deck();
  if (!d || !song || !decks) return;
  const meta = { title: song.title, artist: song.artist ?? 'Unknown artist', albumTitle: song.album };
  const art = peekArtwork(song.key);
  const withArt = art ? { ...meta, artworkUrl: art } : meta;
  try {
    if (lockScreenDeck !== active) {
      if (lockScreenDeck >= 0) decks[lockScreenDeck].setActiveForLockScreen(false);
      d.setActiveForLockScreen(true, withArt, { showNextTrack: true, showPreviousTrack: true });
      lockScreenDeck = active;
    } else d.updateLockScreenMetadata(withArt);
  } catch {}
  if (art === undefined) {
    const uri = await getArtwork(song, true);
    if (uri && currentSong()?.id === song.id) {
      try {
        deck()?.updateLockScreenMetadata({ ...meta, artworkUrl: uri });
      } catch {}
    }
  }
}

function eachDeck(fn: (pl: AudioPlaylist) => void) {
  for (const d of new Set(decks ?? [])) {
    try {
      fn(d);
    } catch {}
  }
}

/** Replace the queue with `songs` and start at `start`. */
export async function playSongs(songs: Song[], start: number, source = 'Songs') {
  if (!songs.length) return;
  cancelFade();
  const ids = songs.map((s) => s.id);
  const { shuffle } = usePlayer.getState();
  let queue = ids;
  let index = start;
  if (shuffle) {
    const first = ids[start];
    queue = [first, ...shuffled(ids.filter((_, i) => i !== start))];
    index = 0;
  }
  // the tapped row lights up immediately; audio starts on the next frame
  usePlayer.setState({ queue, baseQueue: ids, index, position: 0, duration: 0, source, playing: true });
  await new Promise((r) => requestAnimationFrame(r));
  if (usePlayer.getState().queue !== queue) return; // another tap replaced this one
  if (!audioModeSet) {
    audioModeSet = true;
    applyAudioMode();
  }
  const d = rebuild(queue);
  d.skipTo(index);
  d.play();
  useMusic.getState().markPlayed(queue[index]);
  refreshLockScreen();
}

export async function shuffleAll(songs: Song[], source = 'Songs') {
  usePlayer.setState({ shuffle: true });
  await playSongs(songs, Math.floor(Math.random() * songs.length), source);
}

export function togglePlay() {
  const d = deck();
  if (!d) return;
  cancelFade();
  if (d.playing) d.pause();
  else d.play();
}

export function pause() {
  cancelFade();
  deck()?.pause();
}

export function next() {
  const d = deck();
  if (!d) return;
  cancelFade();
  const nextIdx = nextIndexFor(usePlayer.getState().index) ?? (usePlayer.getState().repeat === 'one' ? usePlayer.getState().index + 1 : null);
  if (nextIdx === null || nextIdx >= usePlayer.getState().queue.length) return;
  d.skipTo(nextIdx);
  d.play();
}

export function previous() {
  const d = deck();
  if (!d) return;
  cancelFade();
  if (usePlayer.getState().position > 3 || usePlayer.getState().index === 0) d.seekTo(0);
  else {
    d.skipTo(usePlayer.getState().index - 1);
    d.play();
  }
}

export function seekTo(sec: number) {
  cancelFade();
  deck()?.seekTo(Math.max(0, sec));
  usePlayer.setState({ position: sec });
}

export function skipTo(index: number) {
  cancelFade();
  deck()?.skipTo(index);
  deck()?.play();
}

export function cycleRepeat() {
  const order: Repeat[] = ['off', 'all', 'one'];
  const repeat = order[(order.indexOf(usePlayer.getState().repeat) + 1) % 3];
  usePlayer.setState({ repeat });
  eachDeck((pl) => (pl.loop = LOOP[repeat]));
}

/** Turn shuffle on/off, keeping the current song playing from where it is. */
export function toggleShuffle() {
  const st = usePlayer.getState();
  const shuffle = !st.shuffle;
  const current = st.queue[st.index];
  if (!decks || !current) return usePlayer.setState({ shuffle });
  cancelFade();
  const rest = shuffle ? shuffled(st.queue.filter((id) => id !== current)) : st.baseQueue.slice(st.baseQueue.indexOf(current) + 1);
  const before = shuffle ? [] : st.baseQueue.slice(0, Math.max(0, st.baseQueue.indexOf(current)));
  const queue = [...before, current, ...rest];
  const wasPlaying = deck()?.playing ?? st.playing;
  const at = st.position;
  usePlayer.setState({ shuffle, queue, index: before.length });
  const d = rebuild(queue);
  d.skipTo(before.length);
  d.seekTo(at).catch(() => {});
  if (wasPlaying) d.play();
  refreshLockScreen();
}

export function playNext(song: Song) {
  const st = usePlayer.getState();
  if (!decks || !st.queue.length) return playSongs([song], 0);
  const at = st.index + 1;
  eachDeck((pl) => pl.insert(src(song.id), at));
  const queue = [...st.queue];
  queue.splice(at, 0, song.id);
  usePlayer.setState({ queue });
}

export function addToQueue(song: Song) {
  const st = usePlayer.getState();
  if (!decks || !st.queue.length) return playSongs([song], 0);
  eachDeck((pl) => pl.add(src(song.id)));
  usePlayer.setState({ queue: [...st.queue, song.id], baseQueue: [...st.baseQueue, song.id] });
}

export function removeFromQueue(index: number) {
  const st = usePlayer.getState();
  if (!decks || index === st.index) return;
  cancelFade();
  eachDeck((pl) => pl.remove(index));
  const queue = st.queue.filter((_, i) => i !== index);
  usePlayer.setState({ queue, index: index < st.index ? st.index - 1 : st.index });
}

/** Stop the full player (e.g. before the lyrics screen previews a song). */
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
