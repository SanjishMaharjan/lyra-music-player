import { File, FileMode, Paths, Directory } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { readPicture } from '../lib/tags';
import type { Song } from './library';

/**
 * Cover art is pulled out of the song file once, written to the app cache and reused.
 * Work is queued one file at a time so scrolling never fights with decoding.
 */
const memory = new Map<string, string | null>();
const waiting = new Map<string, ((uri: string | null) => void)[]>();
const queue: Song[] = [];
let busy = false;

const artDir = () => {
  const d = new Directory(Paths.cache, 'art');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

/** Covers you picked for songs whose files Lyra can't edit. These win over embedded art. */
export const customCoverDir = () => {
  const d = new Directory(Paths.document, 'covers');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

/**
 * File names carry a version ("<key>.<v>.jpg") so the image cache never shows an old cover after
 * a change. Directory listings are indexed once instead of checked per song.
 */
let index: Map<string, string> | null = null; // "art:key" / "cover:key" → file uri or 'none'
function getIndex() {
  if (index) return index;
  index = new Map();
  for (const [prefix, dir] of [['art', artDir()], ['cover', customCoverDir()]] as const) {
    for (const e of dir.list()) {
      if (!(e instanceof File)) continue;
      const name = e.uri.slice(e.uri.lastIndexOf('/') + 1);
      const key = name.split('.')[0];
      index.set(`${prefix}:${key}`, name.endsWith('.none') ? 'none' : e.uri);
    }
  }
  return index;
}

/** Already-extracted art on disk (or a 'none' marker), without touching the song file. */
function cached(song: Song): string | null | undefined {
  const idx = getIndex();
  const custom = idx.get(`cover:${song.key}`);
  if (custom) return custom;
  const art = idx.get(`art:${song.key}`);
  return art === 'none' ? null : art;
}

/** Save a cover you picked for a song Lyra can't write into. */
export async function saveCustomCover(song: Song, data: Uint8Array) {
  removeFiles(customCoverDir(), song.key);
  const f = new File(customCoverDir(), `${song.key}.${Date.now().toString(36)}.jpg`);
  await f.write(data);
  getIndex().set(`cover:${song.key}`, f.uri);
  invalidateArtwork(song, false);
}

export function removeCustomCover(song: Song) {
  removeFiles(customCoverDir(), song.key);
  getIndex().delete(`cover:${song.key}`);
  invalidateArtwork(song, false);
}

function removeFiles(dir: Directory, key: string) {
  for (const e of dir.list()) {
    if (e instanceof File && e.uri.slice(e.uri.lastIndexOf('/') + 1).startsWith(`${key}.`)) {
      try {
        e.delete();
      } catch {}
    }
  }
}

async function writePic(dir: Directory, song: Song, pic: { mime: string; data: Uint8Array } | null): Promise<string | null> {
  if (!pic) {
    try {
      new File(dir, `${song.key}.none`).create();
      getIndex().set(`art:${song.key}`, 'none');
    } catch {}
    return null;
  }
  const f = new File(dir, `${song.key}.${Date.now().toString(36)}.${pic.mime.includes('png') ? 'png' : 'jpg'}`);
  await f.write(pic.data);
  getIndex().set(`art:${song.key}`, f.uri);
  return f.uri;
}

async function extractAsync(song: Song): Promise<string | null> {
  const hit = cached(song);
  if (hit !== undefined) return hit;
  const dir = artDir();
  let handle: ReturnType<File['open']> | null = null;
  try {
    handle = new File(song.safUri ?? song.id).open(FileMode.ReadOnly);
    const h = handle;
    const pic = await readPicture(async (o, l) => {
      h.offset = o;
      return h.readBytes(Math.max(0, Math.min(l, song.size - o)));
    }, song.size);
    return writePic(dir, song, pic);
  } catch {
    return null;
  } finally {
    try {
      handle?.close();
    } catch {}
  }
}

async function pump() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    const song = queue.shift()!;
    if (memory.has(song.key)) continue;
    const uri = await extractAsync(song);
    memory.set(song.key, uri);
    for (const cb of waiting.get(song.key) ?? []) cb(uri);
    waiting.delete(song.key);
    await new Promise((r) => setTimeout(r, 16)); // yield a frame
  }
  busy = false;
}

export function getArtwork(song: Song, priority = false): Promise<string | null> {
  if (memory.has(song.key)) return Promise.resolve(memory.get(song.key)!);
  return new Promise((resolve) => {
    waiting.set(song.key, [...(waiting.get(song.key) ?? []), resolve]);
    if (priority) queue.unshift(song);
    else queue.push(song);
    pump();
  });
}

export function peekArtwork(key: string): string | null | undefined {
  return memory.get(key);
}

/** Cover art uri for a song (null = none / not yet known). */
export function useArtwork(song: Song | undefined, priority = false): string | null {
  const [uri, setUri] = useState<string | null>(() => (song ? (memory.get(song.key) ?? null) : null));
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!song) return;
    return onArtworkChange((k) => k === song.key && setVersion((v) => v + 1));
  }, [song?.key]);
  useEffect(() => {
    if (!song) return setUri(null);
    let alive = true;
    const known = memory.get(song.key);
    if (known !== undefined) setUri(known);
    else getArtwork(song, priority).then((u) => alive && setUri(u));
    return () => {
      alive = false;
    };
  }, [song?.key, priority, version]);
  return uri;
}

/** Forget cached art for a song (after its cover changed) and refresh anything showing it. */
export function invalidateArtwork(song: Song, dropExtracted = true) {
  memory.delete(song.key);
  if (dropExtracted) {
    removeFiles(artDir(), song.key);
    getIndex().delete(`art:${song.key}`);
  }
  for (const l of listeners) l(song.key);
}

const listeners = new Set<(key: string) => void>();
export function onArtworkChange(fn: (key: string) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
