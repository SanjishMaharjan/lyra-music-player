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

/** Already-extracted art on disk (or a 'none' marker), without touching the song file. */
function cached(song: Song): string | null | undefined {
  const dir = artDir();
  for (const ext of ['jpg', 'png']) {
    const f = new File(dir, `${song.key}.${ext}`);
    if (f.exists) return f.uri;
  }
  return new File(dir, `${song.key}.none`).exists ? null : undefined;
}

function writePic(dir: Directory, song: Song, pic: { mime: string; data: Uint8Array } | null): string | null {
  if (!pic) {
    try {
      new File(dir, `${song.key}.none`).create();
    } catch {}
    return null;
  }
  const f = new File(dir, `${song.key}.${pic.mime.includes('png') ? 'png' : 'jpg'}`);
  f.write(pic.data);
  return f.uri;
}

async function extractAsync(song: Song): Promise<string | null> {
  const hit = cached(song);
  if (hit !== undefined) return hit;
  const dir = artDir();
  let handle: ReturnType<File['open']> | null = null;
  try {
    handle = new File(song.id).open(FileMode.ReadOnly);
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
  useEffect(() => {
    if (!song) return setUri(null);
    let alive = true;
    const known = memory.get(song.key);
    if (known !== undefined) setUri(known);
    else getArtwork(song, priority).then((u) => alive && setUri(u));
    return () => {
      alive = false;
    };
  }, [song?.key, priority]);
  return uri;
}
