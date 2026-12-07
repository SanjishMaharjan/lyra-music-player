import { scoreMatch } from '../lib/match';

const BASE = 'https://lrclib.net/api';
const HEADERS = {
  'Lrclib-Client': 'LyricsFinder/1.0 (https://github.com/SanjishMaharjan)',
  'User-Agent': 'LyricsFinder/1.0 (https://github.com/SanjishMaharjan)',
};

export interface LrclibRecord {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  instrumental: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

export interface Candidate extends LrclibRecord {
  source: 'lrclib';
  score: number;
}

export interface SongQuery {
  title: string;
  artist?: string;
  album?: string;
  duration?: number;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  const res = await fetch(url, { headers: HEADERS, signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLIB ${res.status}`);
  return (await res.json()) as T;
}

const qs = (o: Record<string, string | number | undefined>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');

function hasLyrics(r: LrclibRecord) {
  return r.instrumental || !!r.syncedLyrics || !!r.plainLyrics;
}

/** Ranked candidates for a song: exact lookup first, then fuzzy search. Synced lyrics are ranked above plain on ties. */
export async function findCandidates(q: SongQuery, signal?: AbortSignal): Promise<Candidate[]> {
  const results = new Map<number, LrclibRecord>();
  if (q.artist && q.duration) {
    const exact = await getJson<LrclibRecord>(
      `${BASE}/get?${qs({ track_name: q.title, artist_name: q.artist, album_name: q.album, duration: Math.round(q.duration) })}`,
      signal,
    );
    if (exact) results.set(exact.id, exact);
  }
  const search = await getJson<LrclibRecord[]>(
    `${BASE}/search?${qs({ track_name: q.title, artist_name: q.artist })}`,
    signal,
  );
  for (const r of search ?? []) results.set(r.id, r);
  if (!results.size && q.artist) {
    // artist tags are often messy ("Artist1, Artist2", "Unknown") — retry with title only
    const loose = await getJson<LrclibRecord[]>(`${BASE}/search?${qs({ q: q.title })}`, signal);
    for (const r of loose ?? []) results.set(r.id, r);
  }
  return [...results.values()]
    .filter(hasLyrics)
    .map((r) => ({ ...r, source: 'lrclib' as const, score: scoreMatch(q, r) }))
    .sort((a, b) => b.score - a.score || Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics))
    .slice(0, 15);
}

/** Free-text search for the manual search box. */
export async function searchText(text: string, signal?: AbortSignal): Promise<Candidate[]> {
  const list = (await getJson<LrclibRecord[]>(`${BASE}/search?${qs({ q: text })}`, signal)) ?? [];
  return list.filter(hasLyrics).map((r) => ({ ...r, source: 'lrclib' as const, score: 0 }));
}

export function lyricsText(c: LrclibRecord, preferSynced: boolean): string | { instrumental: true } {
  if (c.instrumental) return { instrumental: true };
  if (preferSynced && c.syncedLyrics) return c.syncedLyrics;
  return c.plainLyrics || c.syncedLyrics || '';
}
