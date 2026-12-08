import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { migrateSongId } from './lib/names';
import { debouncedStorage } from './services/storage';

export interface Playlist {
  id: string;
  name: string;
  /** song ids (content uris), in play order */
  songIds: string[];
  createdAt: number;
  updatedAt: number;
}

/** Built-in lists shown alongside the user's own. */
export const LIKED = 'liked';
export const RECENT = 'recent';
const RECENT_MAX = 60;

interface MusicState {
  playlists: Playlist[];
  liked: string[];
  recent: string[];
  /** song id → times played (for suggestions and sorting) */
  playCounts: Record<string, number>;
  /** song id → when it was last played (ms) */
  lastPlayed: Record<string, number>;
  createPlaylist(name: string, songIds?: string[]): string;
  renamePlaylist(id: string, name: string): void;
  deletePlaylist(id: string): void;
  addToPlaylist(id: string, songIds: string[]): number;
  removeFromPlaylist(id: string, index: number): void;
  movePlaylistSong(id: string, from: number, to: number): void;
  toggleLike(songId: string): void;
  markPlayed(songId: string): void;
  clearRecent(): void;
}

const newId = () => `pl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const useMusic = create<MusicState>()(
  persist(
    (set, get) => ({
      playlists: [],
      liked: [],
      recent: [],
      playCounts: {},
      lastPlayed: {},

      createPlaylist(name, songIds = []) {
        const id = newId();
        const now = Date.now();
        set((s) => ({ playlists: [{ id, name: name.trim() || 'New playlist', songIds: [...new Set(songIds)], createdAt: now, updatedAt: now }, ...s.playlists] }));
        return id;
      },
      renamePlaylist(id, name) {
        set((s) => ({ playlists: s.playlists.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name, updatedAt: Date.now() } : p)) }));
      },
      deletePlaylist(id) {
        set((s) => ({ playlists: s.playlists.filter((p) => p.id !== id) }));
      },
      /** Adds songs not already in the playlist; returns how many were added. */
      addToPlaylist(id, songIds) {
        const p = get().playlists.find((x) => x.id === id);
        if (!p) return 0;
        const have = new Set(p.songIds);
        const fresh = songIds.filter((x) => !have.has(x));
        if (fresh.length)
          set((s) => ({ playlists: s.playlists.map((x) => (x.id === id ? { ...x, songIds: [...x.songIds, ...fresh], updatedAt: Date.now() } : x)) }));
        return fresh.length;
      },
      removeFromPlaylist(id, index) {
        set((s) => ({
          playlists: s.playlists.map((x) => (x.id === id ? { ...x, songIds: x.songIds.filter((_, i) => i !== index), updatedAt: Date.now() } : x)),
        }));
      },
      movePlaylistSong(id, from, to) {
        set((s) => ({
          playlists: s.playlists.map((x) => {
            if (x.id !== id || to < 0 || to >= x.songIds.length) return x;
            const ids = [...x.songIds];
            const [m] = ids.splice(from, 1);
            ids.splice(to, 0, m);
            return { ...x, songIds: ids, updatedAt: Date.now() };
          }),
        }));
      },
      toggleLike(songId) {
        set((s) => ({ liked: s.liked.includes(songId) ? s.liked.filter((x) => x !== songId) : [songId, ...s.liked] }));
      },
      markPlayed(songId) {
        set((s) => ({
          recent: [songId, ...s.recent.filter((x) => x !== songId)].slice(0, RECENT_MAX),
          playCounts: { ...s.playCounts, [songId]: (s.playCounts[songId] ?? 0) + 1 },
          lastPlayed: { ...s.lastPlayed, [songId]: Date.now() },
        }));
      },
      clearRecent() {
        set({ recent: [] });
      },
    }),
    {
      name: 'lyrics-finder-music',
      storage: createJSONStorage(() => debouncedStorage),
      // song ids became file paths in 1.4
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<MusicState>;
        const m = (ids?: string[]) => (ids ?? []).map(migrateSongId);
        return {
          ...current,
          ...p,
          liked: m(p.liked),
          recent: m(p.recent),
          playlists: (p.playlists ?? []).map((pl) => ({ ...pl, songIds: m(pl.songIds) })),
          playCounts: Object.fromEntries(Object.entries(p.playCounts ?? {}).map(([k, v]) => [migrateSongId(k), v])),
          lastPlayed: Object.fromEntries(Object.entries(p.lastPlayed ?? {}).map(([k, v]) => [migrateSongId(k), v])),
        };
      },
    },
  ),
);
