import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library/legacy';
import {
  baseName,
  cleanTitle,
  dirOf,
  extOf,
  fileUriToPath,
  isAudio,
  isLrc,
  nameFromUri,
  parseFilename,
  pathToFileUri,
  safUriToPath,
  songKey,
} from '../lib/names';
import { readTags, type ByteReader } from '../lib/tags';

export type LyricsStatus = 'has' | 'found' | 'missing' | 'unknown';

export interface Song {
  /** file:// uri of the audio file — the stable id and what the player plays */
  id: string;
  /** short url-safe id for routes and caches */
  key: string;
  fileName: string;
  /** absolute path, e.g. /storage/emulated/0/Music/x.mp3 */
  path?: string;
  folderName: string;
  title: string;
  artist?: string;
  album?: string;
  genre?: string;
  duration?: number;
  size: number;
  /** when the file arrived on the phone (ms); drives Recently added */
  addedAt?: number;
  /** file modification time (ms), used to notice edited files */
  mtime?: number;
  /** Android music index id: playback opens content://media/external/audio/media/<id> */
  mediaId?: string;
  /** writable SAF uri of the song, when it sits inside a folder you've granted */
  safUri?: string;
  /** SAF uri of the song's folder (where .lrc files are created) */
  dirUri?: string;
  /** .lrc beside the song (SAF), or lyrics kept inside the app */
  lrcUri?: string;
  lrcInApp?: boolean;
}

export interface Root {
  uri: string;
  name: string;
}

export async function pickMusicFolder(): Promise<Root | null> {
  try {
    const dir = await Directory.pickDirectoryAsync();
    return { uri: dir.uri, name: nameFromUri(dir.uri) || 'Music' };
  } catch {
    return null; // cancelled
  }
}

// ---------- permission for the whole-phone index ----------
export async function hasMusicPermission(): Promise<boolean> {
  try {
    const p = await MediaLibrary.getPermissionsAsync(false, ['audio']);
    return p.granted;
  } catch {
    return false;
  }
}

export async function requestMusicPermission(): Promise<boolean> {
  try {
    const p = await MediaLibrary.requestPermissionsAsync(false, ['audio']);
    return p.granted;
  } catch {
    return false;
  }
}

/** Yield to the UI so scanning never freezes taps, scrolling or playback controls. */
const yieldFrame = () => new Promise((r) => setTimeout(r, 0));

export interface ScanProgress {
  phase: 'folders' | 'phone' | 'tags';
  done: number;
  total: number;
  current?: string;
}

interface Found {
  path: string;
  mediaId?: string;
  id: string;
  fileName: string;
  folderName: string;
  duration?: number;
  addedAt?: number;
  mtime?: number;
  safUri?: string;
  dirUri?: string;
  lrcUri?: string;
  size?: number;
}

/**
 * Build the library from the phone's music index (when allowed) plus any folders you've granted.
 * Known files (same path and modification time/size) reuse their stored info, so a rescan only
 * reads tags for new or changed songs. Yields to the UI between every file.
 */
export async function scanLibrary(opts: {
  roots: Root[];
  usePhone: boolean;
  minDuration: number;
  known: Map<string, Song>;
  onProgress: (p: ScanProgress) => void;
  signal?: { cancelled: boolean };
}): Promise<Song[]> {
  const { roots, usePhone, minDuration, known, onProgress, signal } = opts;
  const byPath = new Map<string, Found>();

  // 1. granted folders: writable uris, .lrc files, and songs the index might miss (.nomedia folders)
  let dirs = 0;
  for (const root of roots) {
    const queue: Directory[] = [new Directory(root.uri)];
    while (queue.length && !signal?.cancelled) {
      const dir = queue.shift()!;
      dirs++;
      let entries: (File | Directory)[] = [];
      try {
        entries = dir.list();
      } catch {
        continue;
      }
      const lrcs = new Map<string, string>();
      const audio: File[] = [];
      for (const e of entries) {
        const n = nameFromUri(e.uri);
        if (e instanceof Directory) {
          if (!n.startsWith('.')) queue.push(e);
        } else if (isLrc(n)) lrcs.set(baseName(n).toLowerCase(), e.uri);
        else if (isAudio(n)) audio.push(e);
      }
      for (const f of audio) {
        const path = safUriToPath(f.uri);
        if (!path) continue;
        const fileName = nameFromUri(f.uri);
        byPath.set(path.toLowerCase(), {
          path,
          id: pathToFileUri(path),
          fileName,
          folderName: nameFromUri(dir.uri),
          safUri: f.uri,
          dirUri: dir.uri,
          lrcUri: lrcs.get(baseName(fileName).toLowerCase()),
        });
      }
      onProgress({ phase: 'folders', done: dirs, total: 0 });
      await yieldFrame();
    }
  }

  // 2. the phone's music index
  if (usePhone && (await hasMusicPermission())) {
    let after: string | undefined;
    let seen = 0;
    for (let page = 0; page < 200 && !signal?.cancelled; page++) {
      const res = await MediaLibrary.getAssetsAsync({ mediaType: 'audio', first: 400, after, sortBy: ['creationTime'] });
      for (const a of res.assets) {
        const path = fileUriToPath(a.uri);
        if (!isAudio(a.filename)) continue;
        if (a.duration && a.duration < minDuration) continue; // ringtones, voice notes, notification sounds
        const k = path.toLowerCase();
        const prev = byPath.get(k);
        byPath.set(k, {
          ...prev,
          path,
          mediaId: a.id,
          id: pathToFileUri(path),
          fileName: a.filename,
          folderName: prev?.folderName ?? nameFromUri(dirOf(path)),
          duration: a.duration || undefined,
          addedAt: a.creationTime || undefined,
          mtime: a.modificationTime || undefined,
        });
      }
      seen += res.assets.length;
      onProgress({ phase: 'phone', done: seen, total: res.totalCount });
      await yieldFrame();
      if (!res.hasNextPage) break;
      after = res.endCursor;
    }
  }

  // 3. tags for new/changed songs
  const found = [...byPath.values()];
  const songs: Song[] = [];
  const now = Date.now();
  const firstScan = known.size === 0;
  for (let i = 0; i < found.length && !signal?.cancelled; i++) {
    const f = found[i];
    const prev = known.get(f.id);
    const changed = !prev || (f.mtime && prev.mtime && f.mtime !== prev.mtime);
    let song: Song;
    if (prev && !changed) {
      song = { ...prev, mediaId: f.mediaId, safUri: f.safUri, dirUri: f.dirUri, lrcUri: f.lrcUri ?? (prev.lrcInApp ? prev.lrcUri : undefined), folderName: f.folderName };
    } else {
      song = await readSong(f);
      if (prev) song = { ...song, addedAt: prev.addedAt ?? song.addedAt, lrcUri: song.lrcUri ?? (prev.lrcInApp ? prev.lrcUri : undefined), lrcInApp: !song.lrcUri && prev.lrcInApp };
    }
    song.addedAt ??= firstScan ? 0 : now; // songs found in the very first scan aren't "new"
    if (!song.lrcUri) {
      const inApp = appLyricsFile(song.key);
      if (inApp.exists) {
        song.lrcUri = inApp.uri;
        song.lrcInApp = true;
      }
    } else if (f.lrcUri) song.lrcInApp = false;
    songs.push(song);
    if (i % 6 === 0) {
      onProgress({ phase: 'tags', done: i + 1, total: found.length, current: f.fileName });
      await yieldFrame();
    }
  }
  return songs;
}

async function readSong(f: Found): Promise<Song> {
  const guess = parseFilename(f.fileName);
  let tags: Awaited<ReturnType<typeof readTags>> = {};
  let size = f.size ?? 0;
  let handle: ReturnType<File['open']> | null = null;
  try {
    const file = new File(f.safUri ?? f.id);
    size = file.size ?? size;
    handle = file.open(FileMode.ReadOnly);
    tags = await readTags(readerFor(handle, size), size, extOf(f.fileName));
  } catch {
    // unreadable — filename guess only
  } finally {
    try {
      handle?.close();
    } catch {}
  }
  const junkArtist = (a?: string) => (!a || /^(unknown|<unknown>|various artists?)$/i.test(a) ? undefined : a);
  return {
    id: f.id,
    key: songKey(f.id),
    mediaId: f.mediaId,
    fileName: f.fileName,
    path: f.path,
    folderName: f.folderName,
    title: (tags.title && cleanTitle(tags.title)) || tags.title || guess.title,
    artist: dedupeArtists(junkArtist(tags.artist)) || guess.artist,
    album: tags.album,
    genre: tags.genre,
    duration: f.duration ? Math.round(f.duration) : tags.duration ? Math.round(tags.duration) : undefined,
    size,
    addedAt: f.addedAt,
    mtime: f.mtime,
    safUri: f.safUri,
    dirUri: f.dirUri,
    lrcUri: f.lrcUri,
  };
}

/** "Billie Eilish, Billie Eilish" → "Billie Eilish" */
function dedupeArtists(a?: string): string | undefined {
  if (!a) return a;
  const parts = a.split(/\s*[,;/&]\s*|\s+feat\.?\s+/i).filter(Boolean);
  const seen = new Set<string>();
  const out = parts.filter((p) => {
    const k = p.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return out.length === parts.length ? a : out.join(', ');
}

export function readerFor(handle: ReturnType<File['open']>, size: number): ByteReader {
  return async (offset, length) => {
    handle.offset = offset;
    return handle.readBytes(Math.max(0, Math.min(length, size - offset)));
  };
}

// ---------- lyrics files ----------
function appLyricsDir() {
  const d = new Directory(Paths.document, 'lyrics');
  if (!d.exists) d.create({ intermediates: true });
  return d;
}
const appLyricsFile = (key: string) => new File(appLyricsDir(), `${key}.lrc`);

export async function readLrc(uri: string): Promise<string> {
  return new File(uri).text();
}

/**
 * Save lyrics. Songs in a granted folder get "<song>.lrc" beside them (so Mi Music shows them);
 * other songs keep their lyrics inside Lyra. Uses application/octet-stream so Android's document
 * provider doesn't append ".txt". An existing file is replaced only when `overwrite`.
 */
export async function saveLrc(song: Song, content: string, overwrite: boolean): Promise<{ uri: string; inApp: boolean }> {
  if (!song.dirUri) {
    const f = appLyricsFile(song.key);
    if (f.exists && !overwrite && !song.lrcInApp) throw new Error('EXISTS');
    if (f.exists) f.delete();
    f.create();
    await f.write(content);
    return { uri: f.uri, inApp: true };
  }
  const name = baseName(song.fileName) + '.lrc';
  const dir = new Directory(song.dirUri);
  const existing =
    (song.lrcInApp ? undefined : song.lrcUri) ??
    dir.list().find((e) => e instanceof File && nameFromUri(e.uri).toLowerCase() === name.toLowerCase())?.uri;
  if (existing) {
    if (!overwrite) throw new Error('EXISTS');
    new File(existing).delete(); // delete + recreate: some providers don't truncate on rewrite
  }
  const file = dir.createFile(name, 'application/octet-stream');
  await file.write(content);
  return { uri: file.uri, inApp: false };
}

export async function deleteLrc(uri: string): Promise<void> {
  new File(uri).delete();
}
