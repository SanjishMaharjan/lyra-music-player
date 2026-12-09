import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { isSyncedText, toLrc } from './lib/lrc';
import { isConfident } from './lib/match';
import type { SongSort } from './lib/sort';
import { migrateSongId, songKey } from './lib/names';
import { debouncedStorage } from './services/storage';
import { saveLrc, scanLibrary, type Root, type ScanProgress, type Song, type LyricsStatus } from './services/library';
import { findCandidates, lyricsText, type Candidate } from './services/lrclib';

export type ThemePref = 'system' | 'light' | 'dark';

export type SongOverride = Partial<Pick<Song, 'title' | 'artist' | 'album' | 'genre'>>;

export interface PendingLyrics {
  text: string; // lrc body or plain text
  synced: boolean;
  instrumental?: boolean;
  label: string; // "Artist — Title" of the match
  score: number;
}

export interface Settings {
  preferSynced: boolean;
  overwrite: boolean;
  autoSave: boolean;
  theme: ThemePref;
  /** keep music playing when the app is in the background / screen is off */
  backgroundPlay: boolean;
  /** seconds of overlap between songs; 0 = off */
  crossfade: number;
  /** include every song Android knows about, not just granted folders */
  wholePhone: boolean;
  /** hide clips shorter than this many seconds (ringtones, voice notes) */
  minDuration: number;
  /** how the Songs list is ordered */
  songSort: SongSort;
  songSortDesc: boolean;
  /** chord server address, e.g. http://192.168.1.20:8000 */
  chordServer: string;
  /** optional shared secret for the chord server */
  chordToken: string;
  /** spell chords with flats (Bb) instead of sharps (A#) */
  chordFlats: boolean;
}

export interface BatchState {
  running: boolean;
  total: number;
  done: number;
  saved: number;
  review: number;
  missing: number;
  failed: number;
  /** most recent failure reason, shown under the progress */
  lastError?: string;
}

interface State {
  /** folders granted through the system picker (for .lrc files and editing) */
  roots: Root[];
  /** set once the person finished the welcome screen */
  onboarded: boolean;
  /** song info edits kept inside Lyra (for files Lyra can't write into) */
  overrides: Record<string, SongOverride>;
  songs: Song[];
  pending: Record<string, PendingLyrics>;
  missing: Record<string, true>;
  settings: Settings;
  lastScan?: number;
  // transient
  scanning: boolean;
  scanProgress?: ScanProgress;
  batch: BatchState;
  hydrated: boolean;

  addRoot(root: Root): void;
  removeRoot(uri: string): void;
  finishOnboarding(): void;
  scan(): Promise<void>;
  /** replace one song's info after an edit */
  patchSong(id: string, patch: Partial<Song>): void;
  setOverride(id: string, o: SongOverride | null): void;
  updateSettings(p: Partial<Settings>): void;
  findAll(): Promise<void>;
  cancelBatch(): void;
  /** Save lyrics for a song; returns the new lrc uri. Throws Error('EXISTS') if a file exists and overwrite=false. */
  save(songId: string, body: string, opts?: { overwrite?: boolean; instrumental?: boolean }): Promise<void>;
  markRemoved(songId: string): void;
  reset(): void;
}

const emptyBatch: BatchState = { running: false, total: 0, done: 0, saved: 0, review: 0, missing: 0, failed: 0 };
let batchToken = { cancelled: false };

export const statusOf = (s: Song, st: Pick<State, 'pending' | 'missing'>): LyricsStatus =>
  s.lrcUri ? 'has' : st.pending[s.id] ? 'found' : st.missing[s.id] ? 'missing' : 'unknown';

export function pendingFrom(c: Candidate, preferSynced: boolean): PendingLyrics {
  const l = lyricsText(c, preferSynced);
  const instrumental = typeof l !== 'string';
  const text = instrumental ? '' : l;
  return {
    text,
    synced: !instrumental && isSyncedText(text),
    instrumental,
    label: `${c.artistName} — ${c.trackName}`,
    score: c.score,
  };
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      songs: [],
      pending: {},
      missing: {},
      roots: [],
      onboarded: false,
      overrides: {},
      settings: {
        preferSynced: true,
        overwrite: false,
        autoSave: true,
        theme: 'system',
        backgroundPlay: true,
        crossfade: 6,
        wholePhone: true,
        minDuration: 30,
        songSort: 'title',
        songSortDesc: false,
        chordServer: '',
        chordToken: '',
        chordFlats: false,
      },
      scanning: false,
      batch: emptyBatch,
      hydrated: false,

      addRoot(root) {
        if (get().roots.some((r) => r.uri === root.uri)) return;
        set({ roots: [...get().roots, root] });
      },

      removeRoot(uri) {
        set({ roots: get().roots.filter((r) => r.uri !== uri) });
      },

      finishOnboarding() {
        set({ onboarded: true });
      },

      async scan() {
        if (get().scanning) return;
        const { roots, songs, settings } = get();
        set({ scanning: true, scanProgress: { phase: 'folders', done: 0, total: 0 } });
        let lastUpdate = 0;
        try {
          const known = new Map(songs.map((s) => [s.id, s]));
          const result = await scanLibrary({
            roots,
            usePhone: settings.wholePhone,
            minDuration: settings.minDuration,
            known,
            // throttle progress so the list doesn't re-render for every file
            onProgress: (p) => {
              const now = Date.now();
              if (now - lastUpdate > 250) {
                lastUpdate = now;
                set({ scanProgress: p });
              }
            },
          });
          const ov = get().overrides;
          for (let i = 0; i < result.length; i++) if (ov[result[i].id]) result[i] = { ...result[i], ...ov[result[i].id] };
          result.sort((a, b) => a.title.localeCompare(b.title));
          const ids = new Set(result.map((s) => s.id));
          const keep = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => ids.has(k)));
          set({ songs: result, pending: keep(get().pending), missing: keep(get().missing), lastScan: Date.now() });
        } finally {
          set({ scanning: false, scanProgress: undefined });
        }
      },

      patchSong(id, patch) {
        set((st) => ({ songs: st.songs.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
      },

      setOverride(id, o) {
        set((st) => {
          const { [id]: _, ...rest } = st.overrides;
          return { overrides: o ? { ...rest, [id]: o } : rest };
        });
      },

      updateSettings(p) {
        set({ settings: { ...get().settings, ...p } });
      },

      async findAll() {
        if (get().batch.running) return;
        const targets = get().songs.filter((s) => !s.lrcUri && !get().pending[s.id]);
        batchToken = { cancelled: false };
        const token = batchToken;
        set({ batch: { ...emptyBatch, running: true, total: targets.length } });
        const bump = (k: keyof BatchState) =>
          set((st) => ({ batch: { ...st.batch, [k]: (st.batch[k] as number) + 1 } }));

        let i = 0;
        const worker = async () => {
          while (i < targets.length && !token.cancelled) {
            const song = targets[i++];
            let top: Candidate | undefined;
            try {
              top = (await findCandidates(song))[0];
            } catch (e) {
              set((st) => ({ batch: { ...st.batch, lastError: (e as Error).message } }));
              bump('failed');
              bump('done');
              continue;
            }
            const { settings } = get();
            const found = top ? pendingFrom(top, settings.preferSynced) : null;
            if (!top || !found) {
              set((st) => ({ missing: { ...st.missing, [song.id]: true } }));
              bump('missing');
            } else {
              let saved = false;
              if (settings.autoSave && isConfident(song, top)) {
                try {
                  await get().save(song.id, found.text, { instrumental: found.instrumental });
                  saved = true;
                  bump('saved');
                } catch (e) {
                  // e.g. an .lrc appeared since the last scan — keep it for review instead of losing it
                  set((st) => ({ batch: { ...st.batch, lastError: `Couldn’t save “${song.title}”: ${(e as Error).message}` } }));
                }
              }
              if (!saved) {
                set((st) => {
                  const { [song.id]: _, ...missing } = st.missing;
                  return { pending: { ...st.pending, [song.id]: found }, missing };
                });
                bump('review');
              }
            }
            bump('done');
          }
        };
        // 2 at a time: kind to LRCLIB and to patchy mobile connections
        await Promise.all([worker(), worker()]);
        set((st) => ({ batch: { ...st.batch, running: false } }));
      },

      cancelBatch() {
        batchToken.cancelled = true;
      },

      async save(songId, body, opts) {
        const song = get().songs.find((s) => s.id === songId);
        if (!song) throw new Error('Song not found');
        const content = toLrc(
          { title: song.title, artist: song.artist, album: song.album, duration: song.duration },
          opts?.instrumental ? { instrumental: true } : body,
        );
        const { uri, inApp } = await saveLrc(song, content, opts?.overwrite ?? get().settings.overwrite);
        set((st) => {
          const { [songId]: _p, ...pending } = st.pending;
          const { [songId]: _m, ...missing } = st.missing;
          return { songs: st.songs.map((s) => (s.id === songId ? { ...s, lrcUri: uri, lrcInApp: inApp } : s)), pending, missing };
        });
      },

      markRemoved(songId) {
        set((st) => ({ songs: st.songs.map((s) => (s.id === songId ? { ...s, lrcUri: undefined } : s)) }));
      },

      reset() {
        set({ roots: [], onboarded: false, songs: [], pending: {}, missing: {}, lastScan: undefined });
      },
    }),
    {
      name: 'lyrics-finder',
      storage: createJSONStorage(() => debouncedStorage),
      // older versions didn't store a route key per song
      // 1.4 moved song ids from folder (SAF) uris to file paths and from one folder to several
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State> & { rootUri?: string; rootName?: string };
        const remap = <T,>(r: Record<string, T> | undefined) =>
          Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [migrateSongId(k), v]));
        const songs = (p.songs ?? []).map((s) => {
          if (!s.id.startsWith('content://')) return s.key ? s : { ...s, key: songKey(s.id) };
          const id = migrateSongId(s.id);
          return { ...s, id, key: songKey(id), safUri: s.safUri ?? s.id, addedAt: s.addedAt ?? 0 };
        });
        const roots = p.roots ?? (p.rootUri ? [{ uri: p.rootUri, name: p.rootName ?? 'Music' }] : []);
        // 1.4.2 plays songs through Android's music index: rescan once so every song gets its index id
        const needsRescan = songs.some((s) => !s.mediaId && !s.safUri);
        return {
          ...current,
          ...p,
          lastScan: needsRescan ? undefined : p.lastScan,
          roots,
          onboarded: p.onboarded ?? !!p.rootUri,
          settings: { ...current.settings, ...p.settings },
          songs,
          pending: remap(p.pending),
          missing: remap(p.missing),
        };
      },
      partialize: ({ roots, onboarded, overrides, songs, pending, missing, settings, lastScan }) => ({
        roots,
        onboarded,
        overrides,
        songs,
        pending,
        missing,
        settings,
        lastScan,
      }),
      onRehydrateStorage: () => () => useStore.setState({ hydrated: true }),
    },
  ),
);
