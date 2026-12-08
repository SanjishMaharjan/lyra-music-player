import { Directory, File, FileMode } from 'expo-file-system';
import { baseName, extOf, isAudio, isLrc, nameFromUri, parseFilename, songKey } from '../lib/names';
import { readTags } from '../lib/tags';

export type LyricsStatus = 'has' | 'found' | 'missing' | 'unknown';

export interface Song {
  /** content:// uri of the audio file — also the stable id */
  id: string;
  /** short url-safe id for routes */
  key: string;
  fileName: string;
  /** folder uri (SAF) where the .lrc goes */
  dirUri: string;
  folderName: string;
  title: string;
  artist?: string;
  album?: string;
  duration?: number;
  size: number;
  /** uri of the sibling .lrc, when present */
  lrcUri?: string;
}

export async function pickMusicFolder(): Promise<{ uri: string; name: string } | null> {
  try {
    const dir = await Directory.pickDirectoryAsync();
    return { uri: dir.uri, name: nameFromUri(dir.uri) || 'Music' };
  } catch {
    return null; // cancelled
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0));

export interface ScanProgress {
  folders: number;
  songs: number;
  current?: string;
}

/**
 * Walk the folder tree. `known` lets us skip re-reading tags for files we already parsed
 * (same uri + size).
 */
export async function scanLibrary(
  rootUri: string,
  known: Map<string, Song>,
  onProgress: (p: ScanProgress) => void,
  signal?: { cancelled: boolean },
): Promise<Song[]> {
  const songs: Song[] = [];
  const queue: Directory[] = [new Directory(rootUri)];
  let folders = 0;
  while (queue.length) {
    if (signal?.cancelled) break;
    const dir = queue.shift()!;
    folders++;
    let entries: (File | Directory)[] = [];
    try {
      entries = dir.list();
    } catch {
      continue; // unreadable folder
    }
    const folderName = nameFromUri(dir.uri);
    const lrcByBase = new Map<string, string>();
    const audio: File[] = [];
    for (const e of entries) {
      if (e instanceof Directory) {
        const n = nameFromUri(e.uri);
        if (!n.startsWith('.')) queue.push(e);
        continue;
      }
      const n = nameFromUri(e.uri);
      if (isLrc(n)) lrcByBase.set(baseName(n).toLowerCase(), e.uri);
      else if (isAudio(n)) audio.push(e);
    }
    for (const f of audio) {
      if (signal?.cancelled) break;
      const fileName = nameFromUri(f.uri);
      let size = 0;
      try {
        size = f.size ?? 0;
      } catch {}
      const lrcUri = lrcByBase.get(baseName(fileName).toLowerCase());
      const prev = known.get(f.uri);
      if (prev && prev.size === size) {
        songs.push({ ...prev, lrcUri, dirUri: dir.uri, folderName });
      } else {
        songs.push(await readSong(f, fileName, size, dir.uri, folderName, lrcUri));
      }
      onProgress({ folders, songs: songs.length, current: fileName });
      if (songs.length % 4 === 0) await tick();
    }
    onProgress({ folders, songs: songs.length });
    await tick();
  }
  return songs;
}

async function readSong(
  f: File,
  fileName: string,
  size: number,
  dirUri: string,
  folderName: string,
  lrcUri?: string,
): Promise<Song> {
  const guess = parseFilename(fileName);
  let tags: Awaited<ReturnType<typeof readTags>> = {};
  let handle: ReturnType<File['open']> | null = null;
  try {
    handle = f.open(FileMode.ReadOnly);
    const h = handle;
    tags = await readTags(
      async (offset, length) => {
        h.offset = offset;
        return h.readBytes(Math.max(0, Math.min(length, size - offset)));
      },
      size,
      extOf(fileName),
    );
  } catch {
    // unreadable — filename guess only
  } finally {
    try {
      handle?.close();
    } catch {}
  }
  const junkArtist = (a?: string) => (!a || /^(unknown|<unknown>|various artists?)$/i.test(a) ? undefined : a);
  return {
    id: f.uri,
    key: songKey(f.uri),
    fileName,
    dirUri,
    folderName,
    title: tags.title || guess.title,
    artist: junkArtist(tags.artist) || guess.artist,
    album: tags.album,
    duration: tags.duration ? Math.round(tags.duration) : undefined,
    size,
    lrcUri,
  };
}

export async function readLrc(uri: string): Promise<string> {
  return new File(uri).text();
}

/**
 * Write "<song base name>.lrc" next to the song. Uses application/octet-stream so Android's
 * document provider doesn't append ".txt". Existing file is replaced only when `overwrite`.
 */
export async function saveLrc(song: Song, content: string, overwrite: boolean): Promise<string> {
  const name = baseName(song.fileName) + '.lrc';
  const dir = new Directory(song.dirUri);
  const existing =
    song.lrcUri ??
    dir
      .list()
      .find((e) => e instanceof File && nameFromUri(e.uri).toLowerCase() === name.toLowerCase())?.uri;
  if (existing) {
    if (!overwrite) throw new Error('EXISTS');
    // delete + recreate: some providers don't truncate on rewrite
    new File(existing).delete();
  }
  const file = dir.createFile(name, 'application/octet-stream');
  await file.write(content);
  return file.uri;
}

export async function deleteLrc(uri: string): Promise<void> {
  new File(uri).delete();
}
