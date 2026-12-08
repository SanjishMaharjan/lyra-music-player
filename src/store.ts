import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { isSyncedText, toLrc } from './lib/lrc';
import { isConfident } from './lib/match';
import { songKey } from './lib/names';
import { debouncedStorage } from './services/storage';
import { saveLrc, scanLibrary, type ScanProgress, type Song, type LyricsStatus } from './services/library';
import { findCandidates, lyricsText, type Candidate } from './services/lrclib';

export type ThemePref = 'system' | 'light' | 'dark';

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
  rootUri?: string;
  rootName?: string;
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

  setRoot(uri: string, name: string): void;
  scan(): Promise<void>;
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
      settings: { preferSynced: true, overwrite: false, autoSave: true, theme: 'system', backgroundPlay: true },
      scanning: false,
      batch: emptyBatch,
      hydrated: false,

      setRoot(uri, name) {
        set({ rootUri: uri, rootName: name, songs: [], pending: {}, missing: {} });
      },

      async scan() {
        const { rootUri, songs } = get();
        if (!rootUri || get().scanning) return;
        set({ scanning: true, scanProgress: { folders: 0, songs: 0 } });
        try {
          const known = new Map(songs.map((s) => [s.id, s]));
          const result = await scanLibrary(rootUri, known, (p) => set({ scanProgress: p }));
          result.sort((a, b) => a.title.localeCompare(b.title));
          const ids = new Set(result.map((s) => s.id));
          const keep = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => ids.has(k)));
          set({ songs: result, pending: keep(get().pending), missing: keep(get().missing), lastScan: Date.now() });
        } finally {
          set({ scanning: false, scanProgress: undefined });
        }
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
        const uri = await saveLrc(song, content, opts?.overwrite ?? get().settings.overwrite);
        set((st) => {
          const { [songId]: _p, ...pending } = st.pending;
          const { [songId]: _m, ...missing } = st.missing;
          return { songs: st.songs.map((s) => (s.id === songId ? { ...s, lrcUri: uri } : s)), pending, missing };
        });
      },

      markRemoved(songId) {
        set((st) => ({ songs: st.songs.map((s) => (s.id === songId ? { ...s, lrcUri: undefined } : s)) }));
      },

      reset() {
        set({ rootUri: undefined, rootName: undefined, songs: [], pending: {}, missing: {}, lastScan: undefined });
      },
    }),
    {
      name: 'lyrics-finder',
      storage: createJSONStorage(() => debouncedStorage),
      // older versions didn't store a route key per song
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>;
        return {
          ...current,
          ...p,
          settings: { ...current.settings, ...p.settings },
          songs: (p.songs ?? []).map((s) => (s.key ? s : { ...s, key: songKey(s.id) })),
        };
      },
      partialize: ({ rootUri, rootName, songs, pending, missing, settings, lastScan }) => ({
        rootUri,
        rootName,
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
