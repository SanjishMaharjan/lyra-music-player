import { scoreMatch } from '../lib/match';
import { queryFor } from '../lib/names';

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

export class LrclibError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET JSON with retries on network drops, 429 and 5xx. Returns null on 404. */
async function getJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  let lastErr: LrclibError = new LrclibError('Request failed');
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await sleep(800 * 2 ** (attempt - 1) + Math.random() * 400);
    let res: Response;
    try {
      res = await fetch(url, { headers: HEADERS, signal });
    } catch (e) {
      if (signal?.aborted) throw e;
      lastErr = new LrclibError('No internet connection (or LRCLIB unreachable)');
      continue;
    }
    if (res.status === 404) return null;
    if (res.ok) return (await res.json()) as T;
    lastErr = new LrclibError(
      res.status === 429 ? 'LRCLIB is rate-limiting requests — try again in a minute' : `LRCLIB error ${res.status}`,
      res.status,
    );
    if (res.status !== 429 && res.status < 500) break; // 4xx other than 429: retrying won't help
  }
  throw lastErr;
}

const qs = (o: Record<string, string | number | undefined>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');

function hasLyrics(r: LrclibRecord) {
  return r.instrumental || !!r.syncedLyrics || !!r.plainLyrics;
}

/** Ranked candidates for a song: exact lookup first, then fuzzy search. Synced lyrics rank above plain on ties. */
export async function findCandidates(song: SongQuery, signal?: AbortSignal): Promise<Candidate[]> {
  const q = { ...queryFor(song), album: song.album, duration: song.duration };
  const results = new Map<number, LrclibRecord>();

  // Exact lookup is a bonus — a 400 (e.g. missing album) must not sink the whole search.
  if (q.artist && q.duration) {
    try {
      const exact = await getJson<LrclibRecord>(
        `${BASE}/get?${qs({ track_name: q.title, artist_name: q.artist, album_name: q.album, duration: Math.round(q.duration) })}`,
        signal,
      );
      if (exact) results.set(exact.id, exact);
    } catch (e) {
      if (e instanceof LrclibError && (e.status === undefined || e.status === 429)) throw e;
    }
  }

  const search = await getJson<LrclibRecord[]>(`${BASE}/search?${qs({ track_name: q.title, artist_name: q.artist })}`, signal);
  for (const r of search ?? []) results.set(r.id, r);

  if (!results.size) {
    // artist tags are often messy ("Artist1, Artist2", "Unknown") — retry with free text
    const loose = await getJson<LrclibRecord[]>(`${BASE}/search?${qs({ q: q.artist ? `${q.title} ${q.artist}` : q.title })}`, signal);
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
