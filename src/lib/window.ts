/**
 * The native player only ever holds a small window of the queue (a few songs behind, ~25 ahead)
 * instead of the whole library. Each entry maps a position in the native list to a queue index.
 * Native work per tap stays tiny no matter how big the library is.
 */
export const BEHIND = 2;
export const AHEAD = 24;

export type RepeatMode = 'off' | 'all' | 'one';

/** Queue index that follows `i`, or null at the end (wraps when repeating all). */
export function after(i: number, len: number, repeat: RepeatMode): number | null {
  if (len === 0) return null;
  if (i + 1 < len) return i + 1;
  return repeat === 'all' ? 0 : null;
}

/** Window around queue index `at`: returns the queue indices and where `at` sits in it. */
export function buildWindow(len: number, at: number, repeat: RepeatMode, ahead = AHEAD, behind = BEHIND): { win: number[]; pos: number } {
  const win: number[] = [];
  for (let i = Math.max(0, at - behind); i < at; i++) win.push(i);
  const pos = win.length;
  win.push(at);
  extend(win, len, repeat, ahead);
  return { win, pos };
}

/** Append up to `count` following queue indices (stops at the end unless repeating all). */
export function extend(win: number[], len: number, repeat: RepeatMode, count: number): number[] {
  const added: number[] = [];
  let last = win[win.length - 1];
  for (let k = 0; k < count && len > 1; k++) {
    const n = after(last, len, repeat);
    if (n === null) break;
    win.push(n);
    added.push(n);
    last = n;
  }
  return added;
}
