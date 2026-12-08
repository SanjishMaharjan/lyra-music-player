export type SongSort = 'title' | 'artist' | 'album' | 'added' | 'played' | 'recent' | 'duration' | 'folder';

export interface SortableSong {
  id: string;
  title: string;
  artist?: string;
  album?: string;
  folderName?: string;
  duration?: number;
  addedAt?: number;
}

export interface PlayStats {
  playCounts: Record<string, number>;
  lastPlayed: Record<string, number>;
}

export const SORTS: { key: SongSort; label: string; desc: boolean }[] = [
  { key: 'title', label: 'A–Z', desc: false },
  { key: 'added', label: 'Recently added', desc: true },
  { key: 'recent', label: 'Recently played', desc: true },
  { key: 'played', label: 'Most played', desc: true },
  { key: 'artist', label: 'Artist', desc: false },
  { key: 'album', label: 'Album', desc: false },
  { key: 'duration', label: 'Length', desc: true },
  { key: 'folder', label: 'Folder', desc: false },
];

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
/** Missing values always sink to the bottom, whichever direction you sort. */
const LAST = Symbol('last');

function keyOf(s: SortableSong, by: SongSort, stats: PlayStats): string | number | typeof LAST {
  switch (by) {
    case 'title':
      return s.title;
    case 'artist':
      return s.artist ?? LAST;
    case 'album':
      return s.album ?? LAST;
    case 'folder':
      return s.folderName ?? LAST;
    case 'duration':
      return s.duration ?? LAST;
    case 'added':
      return s.addedAt || LAST;
    case 'played':
      return stats.playCounts[s.id] || LAST;
    case 'recent':
      return stats.lastPlayed[s.id] || LAST;
  }
}

export function sortSongs<T extends SortableSong>(songs: T[], by: SongSort, desc: boolean, stats: PlayStats): T[] {
  const keyed = songs.map((s) => ({ s, k: keyOf(s, by, stats) }));
  const dir = desc ? -1 : 1;
  keyed.sort((a, b) => {
    if (a.k === LAST || b.k === LAST) {
      if (a.k !== b.k) return a.k === LAST ? 1 : -1;
    } else {
      const c = typeof a.k === 'number' && typeof b.k === 'number' ? a.k - b.k : collator.compare(String(a.k), String(b.k));
      if (c) return c * dir;
    }
    return collator.compare(a.s.title, b.s.title); // ties: alphabetical
  });
  return keyed.map((x) => x.s);
}

/** "3 min ago", "5 h ago", "yesterday", "12 days ago", "Mar 2025" */
export function ago(ms: number, now = Date.now()): string {
  const d = Math.max(0, now - ms);
  const min = Math.round(d / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days === 1) return 'yesterday';
  if (days < 45) return `${days} days ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}
