let NON_WORD: RegExp;
try {
  NON_WORD = new RegExp('[^\\p{L}\\p{N}\\p{M}]+', 'gu');
} catch {
  // engines without Unicode property escapes: keep Latin, Latin-1, Devanagari, digits
  NON_WORD = /[^a-z0-9À-ɏऀ-ॿ]+/g;
}

function fold(s: string): string {
  try {
    return s.normalize('NFKD').replace(/[̀-ͯ]/g, '');
  } catch {
    return s;
  }
}

export function normalize(s: string | undefined | null): string {
  return fold((s ?? '').toLowerCase())
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\b(feat|ft|featuring)\b.*$/, ' ')
    .replace(NON_WORD, ' ')
    .trim();
}

function tokens(s: string): Set<string> {
  return new Set(normalize(s).split(' ').filter(Boolean));
}

/** Token overlap (Dice coefficient), 0..1 */
export function similarity(a: string | undefined, b: string | undefined): number {
  const A = tokens(a ?? '');
  const B = tokens(b ?? '');
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const t of A) if (B.has(t)) common++;
  return (2 * common) / (A.size + B.size);
}

export interface MatchSubject {
  title: string;
  artist?: string;
  duration?: number;
}

export interface MatchCandidate {
  trackName: string;
  artistName: string;
  duration?: number;
}

/** Confidence 0..1 that a candidate is the right recording. */
export function scoreMatch(song: MatchSubject, c: MatchCandidate): number {
  const t = similarity(song.title, c.trackName);
  // artist may be unknown — then rely on title + duration
  const a = song.artist ? Math.max(similarity(song.artist, c.artistName), artistContained(song.artist, c.artistName)) : 0.6;
  let d = 0.5;
  if (song.duration && c.duration) {
    const delta = Math.abs(song.duration - c.duration);
    d = delta <= 3 ? 1 : delta <= 8 ? 0.6 : delta <= 20 ? 0.25 : 0;
  }
  return Math.round((t * 0.5 + a * 0.3 + d * 0.2) * 100) / 100;
}

function artistContained(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na || !nb) return 0;
  return na.includes(nb) || nb.includes(na) ? 1 : 0;
}

export const AUTO_SAVE_THRESHOLD = 0.85;

/** Safe to save without the user looking: strong name match and, when both durations are known, within 3 s. */
export function isConfident(song: MatchSubject, c: MatchCandidate): boolean {
  if (song.duration && c.duration && Math.abs(song.duration - c.duration) > 3) return false;
  return scoreMatch(song, c) >= AUTO_SAVE_THRESHOLD;
}
