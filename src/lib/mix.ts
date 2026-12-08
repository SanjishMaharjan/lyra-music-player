/**
 * "Today's mix": a daily suggestion that changes at midnight and stays the same all day.
 * Leans toward songs and artists you like or play often, mixes in ones you haven't heard lately,
 * keeps any one artist from taking over, and skips what you just played.
 */
export interface MixSong {
  id: string;
  artist?: string;
  duration?: number;
}

export interface MixSignals {
  liked: string[];
  playCounts: Record<string, number>;
  recent: string[];
}

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function rng(seedText: string) {
  let a = 0;
  for (let i = 0; i < seedText.length; i++) a = (Math.imul(a, 31) + seedText.charCodeAt(i)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dailyMix<T extends MixSong>(songs: T[], sig: MixSignals, date: Date, size = 25): T[] {
  if (!songs.length) return [];
  const rand = rng(dayKey(date));
  const liked = new Set(sig.liked);
  const justPlayed = new Set(sig.recent.slice(0, 15));
  const artistScore = new Map<string, number>();
  for (const s of songs) {
    if (!s.artist) continue;
    const w = (liked.has(s.id) ? 2 : 0) + Math.log1p(sig.playCounts[s.id] ?? 0);
    if (w) artistScore.set(s.artist, (artistScore.get(s.artist) ?? 0) + w);
  }
  const maxArtist = Math.max(1, ...artistScore.values());

  const scored = songs
    .filter((s) => !s.duration || s.duration >= 45)
    .map((s) => {
      let score = rand() * 1.2; // variety
      if (liked.has(s.id)) score += 1;
      score += Math.min(1, Math.log1p(sig.playCounts[s.id] ?? 0) / 3) * 0.6;
      if (s.artist) score += ((artistScore.get(s.artist) ?? 0) / maxArtist) * 0.7;
      if (justPlayed.has(s.id)) score -= 1.5;
      return { s, score };
    })
    .sort((a, b) => b.score - a.score);

  const perArtist = new Map<string, number>();
  const picked: T[] = [];
  for (const { s } of scored) {
    const a = s.artist ?? `__${s.id}`;
    if ((perArtist.get(a) ?? 0) >= 3) continue;
    perArtist.set(a, (perArtist.get(a) ?? 0) + 1);
    picked.push(s);
    if (picked.length >= size) break;
  }
  // stable daily shuffle of the picks
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }
  return picked;
}
