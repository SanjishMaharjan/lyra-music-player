/**
 * Chords for Lyra: a timeline of chords (from the chord server), transposing, capo, guitar
 * shapes, and lining chords up with synced lyric lines.
 */
import type { LrcLine } from './lrc';

export interface ChordSeg {
  start: number;
  end: number;
  /** "C", "Am", "F#7", "Dm7", "N" (no chord) */
  chord: string;
}

export interface ChordSheet {
  engine: string;
  key: string | null;
  chords: ChordSeg[];
}

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const FLAT_IN: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C' };

export function parseChord(name: string): { root: number; suffix: string; bass?: number } | null {
  const m = /^([A-G](?:#|b)?)(.*?)(?:\/([A-G](?:#|b)?))?$/.exec(name.trim());
  if (!m) return null;
  const idx = (n: string) => SHARPS.indexOf(FLAT_IN[n] ?? n);
  const root = idx(m[1]);
  if (root < 0) return null;
  const bass = m[3] ? idx(m[3]) : undefined;
  return { root, suffix: m[2], bass: bass !== undefined && bass >= 0 ? bass : undefined };
}

/** Shift a chord by semitones; `flats` spells it with b instead of #. "N" stays "N". */
export function transpose(name: string, semitones: number, flats = false): string {
  const p = parseChord(name);
  if (!p) return name;
  const names = flats ? FLATS : SHARPS;
  const shift = (i: number) => names[(((i + semitones) % 12) + 12) % 12];
  return shift(p.root) + p.suffix + (p.bass !== undefined ? '/' + shift(p.bass) : '');
}

/** With a capo on fret N you play shapes N semitones lower than what sounds. */
export const shapeWithCapo = (sounding: string, capo: number, flats = false) => transpose(sounding, -capo, flats);

/** Index of the chord playing at time t (binary search), or -1. */
export function chordIndexAt(segs: ChordSeg[], t: number): number {
  let lo = 0;
  let hi = segs.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segs[mid].start <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans >= 0 && t < segs[ans].end + 0.05 ? ans : -1;
}

export interface LineChord {
  chord: string;
  /** 0..1 — where in the line the chord comes in (by time) */
  at: number;
}

/**
 * For each synced lyric line, the chords that sound during it: the one already playing when the
 * line starts, then every change before the next line. Repeats and "N" are skipped.
 */
export function chordsForLines(lines: LrcLine[], segs: ChordSeg[]): LineChord[][] {
  return lines.map((line, i) => {
    if (line.time === null) return [];
    const start = line.time;
    const end = lines[i + 1]?.time ?? start + 6;
    const span = Math.max(0.5, end - start);
    const out: LineChord[] = [];
    const first = chordIndexAt(segs, start + 0.05);
    if (first >= 0 && segs[first].chord !== 'N') out.push({ chord: segs[first].chord, at: 0 });
    for (let k = first + 1; k < segs.length && segs[k].start < end - 0.15; k++) {
      if (k < 0) continue;
      const c = segs[k].chord;
      if (c === 'N' || c === out[out.length - 1]?.chord) continue;
      out.push({ chord: c, at: Math.min(0.95, Math.max(0, (segs[k].start - start) / span)) });
    }
    return out;
  });
}

/** Distinct chords in order of first appearance (for the "chords in this song" strip). */
export function uniqueChords(segs: ChordSeg[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of segs) if (s.chord !== 'N' && !seen.has(s.chord)) seen.add(s.chord) && out.push(s.chord);
  return out;
}

// ---------------------------------------------------------------- guitar shapes
/** Frets low E → high e; -1 = muted, 0 = open. `base` = lowest fretted position shown. */
export interface GuitarShape {
  frets: number[];
  barre?: number;
}

const OPEN: Record<string, number[]> = {
  C: [-1, 3, 2, 0, 1, 0],
  D: [-1, -1, 0, 2, 3, 2],
  E: [0, 2, 2, 1, 0, 0],
  G: [3, 2, 0, 0, 0, 3],
  A: [-1, 0, 2, 2, 2, 0],
  Am: [-1, 0, 2, 2, 1, 0],
  Em: [0, 2, 2, 0, 0, 0],
  Dm: [-1, -1, 0, 2, 3, 1],
  A7: [-1, 0, 2, 0, 2, 0],
  B7: [-1, 2, 1, 2, 0, 2],
  C7: [-1, 3, 2, 3, 1, 0],
  D7: [-1, -1, 0, 2, 1, 2],
  E7: [0, 2, 0, 1, 0, 0],
  G7: [3, 2, 0, 0, 0, 1],
  Am7: [-1, 0, 2, 0, 1, 0],
  Em7: [0, 2, 0, 0, 0, 0],
  Dm7: [-1, -1, 0, 2, 1, 1],
  Cmaj7: [-1, 3, 2, 0, 0, 0],
  Fmaj7: [-1, -1, 3, 2, 1, 0],
  Dsus2: [-1, -1, 0, 2, 3, 0],
  Dsus4: [-1, -1, 0, 2, 3, 3],
  Asus2: [-1, 0, 2, 2, 0, 0],
  Asus4: [-1, 0, 2, 2, 3, 0],
  Esus4: [0, 2, 2, 2, 0, 0],
};

// barre shapes relative to the barre fret: E-shape (root on 6th string), A-shape (root on 5th)
const E_SHAPE: Record<string, number[]> = { '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], maj7: [0, -1, 1, 1, 0, -1] };
const A_SHAPE: Record<string, number[]> = { '': [-1, 0, 2, 2, 2, 0], m: [-1, 0, 2, 2, 1, 0], '7': [-1, 0, 2, 0, 2, 0], m7: [-1, 0, 2, 0, 1, 0], maj7: [-1, 0, 2, 1, 2, 0], sus2: [-1, 0, 2, 2, 0, 0], sus4: [-1, 0, 2, 2, 3, 0] };

/** A playable guitar shape for a chord name (open shape when one exists, else the lowest barre). */
export function guitarShape(name: string): GuitarShape | null {
  if (OPEN[name]) return { frets: OPEN[name] };
  const p = parseChord(name);
  if (!p) return null;
  // reduce unusual qualities to the nearest family we have shapes for
  let q = p.suffix;
  if (!(q in E_SHAPE) && !(q in A_SHAPE)) q = q.startsWith('m') && !q.startsWith('maj') ? 'm' : '';
  const plain = SHARPS[p.root] + q;
  if (OPEN[plain]) return { frets: OPEN[plain] };
  const options: GuitarShape[] = [];
  const eFret = (p.root - 4 + 12) % 12 || 12; // E string root
  const aFret = (p.root - 9 + 12) % 12 || 12; // A string root
  if (E_SHAPE[q]) options.push({ frets: E_SHAPE[q].map((f) => (f < 0 ? -1 : f + eFret)), barre: eFret });
  if (A_SHAPE[q]) options.push({ frets: A_SHAPE[q].map((f) => (f < 0 ? -1 : f + aFret)), barre: aFret });
  options.sort((a, b) => (a.barre ?? 0) - (b.barre ?? 0));
  return options[0] ?? null;
}
