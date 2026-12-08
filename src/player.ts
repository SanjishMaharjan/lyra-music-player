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

let playlist: AudioPlaylist | null = null;
let lockScreenOn = false;

const songById = (id: string | undefined): Song | undefined =>
  id ? useStore.getState().songs.find((s) => s.id === id) : undefined;

export const currentSong = (st: PlayerState = usePlayer.getState()) => songById(st.queue[st.index]);

function shuffled<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

async function ensurePlaylist(): Promise<AudioPlaylist> {
  if (playlist) return playlist;
  await applyAudioMode();
  const pl = createAudioPlaylist({ sources: [], updateInterval: 500, loop: LOOP[usePlayer.getState().repeat] });
  pl.addListener('playlistStatusUpdate', (s) => {
    usePlayer.setState({
      playing: s.playing,
      buffering: s.isBuffering,
      position: s.currentTime,
      duration: s.duration,
      index: s.currentIndex >= 0 ? s.currentIndex : usePlayer.getState().index,
    });
  });
  pl.addListener('trackChanged', ({ currentIndex }) => {
    usePlayer.setState({ index: currentIndex, position: 0 });
    if (usePlayer.getState().sleep === 'end') {
      pl.pause();
      usePlayer.setState({ sleep: null });
    }
    const id = usePlayer.getState().queue[currentIndex];
    if (id) useMusic.getState().markPlayed(id);
    refreshLockScreen();
  });
  playlist = pl;
  return pl;
}

async function refreshLockScreen() {
  const song = currentSong();
  if (!playlist || !song) return;
  const meta = { title: song.title, artist: song.artist ?? 'Unknown artist', albumTitle: song.album };
  const art = peekArtwork(song.key);
  const withArt = art ? { ...meta, artworkUrl: art } : meta;
  try {
    if (!lockScreenOn) {
      playlist.setActiveForLockScreen(true, withArt, { showNextTrack: true, showPreviousTrack: true });
      lockScreenOn = true;
    } else playlist.updateLockScreenMetadata(withArt);
  } catch {}
  if (art === undefined) {
    const uri = await getArtwork(song, true);
    if (uri && currentSong()?.id === song.id) {
      try {
        playlist.updateLockScreenMetadata({ ...meta, artworkUrl: uri });
      } catch {}
    }
  }
}

function load(pl: AudioPlaylist, ids: string[]) {
  pl.clear();
  for (const id of ids) pl.add({ uri: id });
}

/** Replace the queue with `songs` and start at `start`. */
export async function playSongs(songs: Song[], start: number, source = 'Songs') {
  if (!songs.length) return;
  const pl = await ensurePlaylist();
  const ids = songs.map((s) => s.id);
  const { shuffle } = usePlayer.getState();
  let queue = ids;
  let index = start;
  if (shuffle) {
    const first = ids[start];
    queue = [first, ...shuffled(ids.filter((_, i) => i !== start))];
    index = 0;
  }
  usePlayer.setState({ queue, baseQueue: ids, index, position: 0, source });
  load(pl, queue);
  pl.skipTo(index);
  pl.play();
  useMusic.getState().markPlayed(queue[index]);
  refreshLockScreen();
}

export async function shuffleAll(songs: Song[], source = 'Songs') {
  usePlayer.setState({ shuffle: true });
  await playSongs(songs, Math.floor(Math.random() * songs.length), source);
}

export function togglePlay() {
  if (!playlist) return;
  if (playlist.playing) playlist.pause();
  else playlist.play();
}

export function pause() {
  playlist?.pause();
}

export function next() {
  const { index, queue, repeat } = usePlayer.getState();
  if (!playlist) return;
  if (index >= queue.length - 1) {
    if (repeat === 'off') return;
    playlist.skipTo(0);
  } else playlist.next();
}

export function previous() {
  if (!playlist) return;
  if (usePlayer.getState().position > 3 || usePlayer.getState().index === 0) playlist.seekTo(0);
  else playlist.previous();
}

export function seekTo(sec: number) {
  playlist?.seekTo(Math.max(0, sec));
  usePlayer.setState({ position: sec });
}

export function skipTo(index: number) {
  playlist?.skipTo(index);
  playlist?.play();
}

export function cycleRepeat() {
  const order: Repeat[] = ['off', 'all', 'one'];
  const repeat = order[(order.indexOf(usePlayer.getState().repeat) + 1) % 3];
  usePlayer.setState({ repeat });
  if (playlist) playlist.loop = LOOP[repeat];
}

/** Turn shuffle on/off without interrupting the current song. */
export function toggleShuffle() {
  const st = usePlayer.getState();
  const shuffle = !st.shuffle;
  const current = st.queue[st.index];
  if (!playlist || !current) return usePlayer.setState({ shuffle });
  const rest = shuffle
    ? shuffled(st.queue.filter((id) => id !== current))
    : st.baseQueue.slice(st.baseQueue.indexOf(current) + 1);
  const before = shuffle ? [] : st.baseQueue.slice(0, Math.max(0, st.baseQueue.indexOf(current)));
  // remove everything except the playing track, then rebuild around it
  for (let i = st.queue.length - 1; i >= 0; i--) if (i !== st.index) playlist.remove(i);
  before.forEach((id, i) => playlist!.insert({ uri: id }, i));
  rest.forEach((id) => playlist!.add({ uri: id }));
  usePlayer.setState({ shuffle, queue: [...before, current, ...rest], index: before.length });
}

export function playNext(song: Song) {
  const st = usePlayer.getState();
  if (!playlist || !st.queue.length) return playSongs([song], 0);
  const at = st.index + 1;
  playlist.insert({ uri: song.id }, at);
  const queue = [...st.queue];
  queue.splice(at, 0, song.id);
  usePlayer.setState({ queue });
}

export function addToQueue(song: Song) {
  const st = usePlayer.getState();
  if (!playlist || !st.queue.length) return playSongs([song], 0);
  playlist.add({ uri: song.id });
  usePlayer.setState({ queue: [...st.queue, song.id], baseQueue: [...st.baseQueue, song.id] });
}

export function removeFromQueue(index: number) {
  const st = usePlayer.getState();
  if (!playlist || index === st.index) return;
  playlist.remove(index);
  const queue = st.queue.filter((_, i) => i !== index);
  usePlayer.setState({ queue, index: index < st.index ? st.index - 1 : st.index });
}

/** Stop the full player (e.g. before the lyrics screen previews a song). */
export function stopForPreview() {
  playlist?.pause();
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
    if (playlist) applyAudioMode();
  }
});

AppState.addEventListener('change', (state) => {
  if (state === 'background' && !useStore.getState().settings.backgroundPlay) playlist?.pause();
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
    playlist?.pause();
    usePlayer.setState({ sleep: null });
  }, choice * 60_000);
}
