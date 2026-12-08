import { useMemo } from 'react';
import { dailyMix, dayKey } from './lib/mix';
import { LIKED, RECENT, useMusic } from './music';
import type { Song } from './services/library';
import { useStore } from './store';

export const ADDED = 'added';
export const MIX = 'mix';
export const genreId = (g: string) => `genre:${g}`;
export const UNKNOWN_GENRE = 'Unknown genre';

export type CollectionKind = 'liked' | 'recent' | 'user' | 'genre' | 'added' | 'mix';

const ADDED_WINDOW = 45 * 24 * 3600 * 1000;

/** Songs recently added to the phone, newest first (ignores the very first library scan). */
export function recentlyAdded(songs: Song[], now = Date.now()): Song[] {
  return songs
    .filter((s) => (s.addedAt ?? 0) > 0 && now - (s.addedAt ?? 0) < ADDED_WINDOW)
    .sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0))
    .slice(0, 100);
}

export function genresOf(songs: Song[]): { name: string; songs: Song[] }[] {
  const map = new Map<string, Song[]>();
  for (const s of songs) {
    const g = s.genre || UNKNOWN_GENRE;
    if (!map.has(g)) map.set(g, []);
    map.get(g)!.push(s);
  }
  return [...map.entries()]
    .map(([name, list]) => ({ name, songs: list }))
    .sort((a, b) => (a.name === UNKNOWN_GENRE ? 1 : b.name === UNKNOWN_GENRE ? -1 : b.songs.length - a.songs.length));
}

// Today's mix is fixed for the day: computed once per day (or when the library changes), so
// playing songs doesn't reshuffle it and doesn't cost work on every track change.
let mixCache: { day: string; songs: Song[]; list: Song[] } | null = null;
export function todaysMix(songs: Song[]): Song[] {
  const day = dayKey(new Date());
  if (mixCache && mixCache.day === day && mixCache.songs === songs) return mixCache.list;
  const { liked, playCounts, recent } = useMusic.getState();
  const list = dailyMix(songs, { liked, playCounts, recent }, new Date());
  mixCache = { day, songs, list };
  return list;
}

/** Resolve any list (playlist, liked, recent, genre, recently added, today's mix) to songs. */
export function useCollection(id: string): { kind: CollectionKind; name: string; songs: Song[]; ids: string[]; editable: boolean } {
  const songs = useStore((s) => s.songs);
  const liked = useMusic((s) => s.liked);
  const recent = useMusic((s) => s.recent);
  const playlist = useMusic((s) => s.playlists.find((p) => p.id === id));
  return useMemo(() => {
    const byId = new Map(songs.map((s) => [s.id, s]));
    const resolve = (ids: string[]) => ids.map((x) => byId.get(x)).filter((x): x is Song => !!x);
    if (id === LIKED) return { kind: 'liked' as const, name: 'Liked songs', songs: resolve(liked), ids: liked, editable: true };
    if (id === RECENT) return { kind: 'recent' as const, name: 'Recently played', songs: resolve(recent), ids: recent, editable: false };
    if (id === ADDED) {
      const list = recentlyAdded(songs);
      return { kind: 'added' as const, name: 'Recently added', songs: list, ids: list.map((s) => s.id), editable: false };
    }
    if (id === MIX) {
      const list = todaysMix(songs);
      return { kind: 'mix' as const, name: 'Today’s mix', songs: list, ids: list.map((s) => s.id), editable: false };
    }
    if (id.startsWith('genre:')) {
      const g = id.slice(6);
      const list = songs.filter((s) => (s.genre || UNKNOWN_GENRE) === g);
      return { kind: 'genre' as const, name: g, songs: list, ids: list.map((s) => s.id), editable: false };
    }
    const ids = playlist?.songIds ?? [];
    return { kind: 'user' as const, name: playlist?.name ?? '', songs: resolve(ids), ids, editable: true };
  }, [id, songs, liked, recent, playlist]);
}
