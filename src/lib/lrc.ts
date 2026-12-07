export interface LrcLine {
  /** seconds, or null for unsynced text */
  time: number | null;
  text: string;
}

export interface ParsedLyrics {
  synced: boolean;
  lines: LrcLine[];
}

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const META_TAG = /^\[(ti|ar|al|by|offset|length|re|ve|au|#):.*\]$/i;

export function parseLrc(text: string): ParsedLyrics {
  const lines: LrcLine[] = [];
  let synced = false;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (META_TAG.test(line)) continue;
    const times: number[] = [];
    TIME_TAG.lastIndex = 0;
    let m: RegExpExecArray | null;
    let last = 0;
    while ((m = TIME_TAG.exec(line)) && m.index === last) {
      const frac = m[3] ? Number(m[3]) / 10 ** m[3].length : 0;
      times.push(Number(m[1]) * 60 + Number(m[2]) + frac);
      last = TIME_TAG.lastIndex;
    }
    const body = line.slice(last).trim();
    if (times.length) {
      synced = true;
      for (const t of times) lines.push({ time: t, text: body });
    } else {
      lines.push({ time: null, text: body });
    }
  }
  if (synced) {
    const timed = lines.filter((l) => l.time !== null).sort((a, b) => a.time! - b.time!);
    return { synced, lines: timed };
  }
  // trim leading/trailing blank lines
  while (lines.length && !lines[0].text) lines.shift();
  while (lines.length && !lines[lines.length - 1].text) lines.pop();
  return { synced, lines };
}

export function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  const cs = Math.round((s % 1) * 100);
  const whole = Math.floor(s) + (cs === 100 ? 1 : 0);
  return `${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(cs === 100 ? 0 : cs).padStart(2, '0')}`;
}

export interface LrcMeta {
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
}

export const INSTRUMENTAL_LINE = '♪ Instrumental ♪';

/** Build the .lrc file body. Plain lyrics are written without time tags (Mi Music shows them as static text). */
export function toLrc(meta: LrcMeta, lyrics: string | { instrumental: true }): string {
  const head: string[] = [];
  if (meta.title) head.push(`[ti:${meta.title}]`);
  if (meta.artist) head.push(`[ar:${meta.artist}]`);
  if (meta.album) head.push(`[al:${meta.album}]`);
  if (meta.duration) {
    const d = Math.round(meta.duration);
    head.push(`[length:${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}]`);
  }
  head.push('[by:Lyrics Finder]');
  const body =
    typeof lyrics === 'string' ? lyrics.replace(/\r/g, '').trim() : `[00:00.00]${INSTRUMENTAL_LINE}`;
  return head.join('\n') + '\n' + body + '\n';
}

export function isSyncedText(text: string): boolean {
  return parseLrc(text).synced;
}
