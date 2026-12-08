export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'flac', 'ogg', 'opus', 'wav', 'aac'];

/** Display file name from a file:// or SAF content:// URI (handles %2F-encoded document ids). */
export function nameFromUri(uri: string): string {
  let s = uri.replace(/\/+$/, '');
  try {
    s = decodeURIComponent(s);
  } catch {
    // keep raw
  }
  const cut = Math.max(s.lastIndexOf('/'), s.lastIndexOf(':'));
  return s.slice(cut + 1);
}

export function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}

/** File name without its extension. */
export function baseName(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(0, i) : name;
}

export function isAudio(name: string): boolean {
  return AUDIO_EXTENSIONS.includes(extOf(name));
}

export function isLrc(name: string): boolean {
  return extOf(name) === 'lrc';
}

const NOISE =
  /\s*[([](?:official(?: music| lyrics?| lyrical| audio| hd)? ?(?:video|audio|visuali[sz]er)?|lyrics?(?: video)?|lyrical(?: video)?|audio|hd|hq|4k|full song|video song|mv|visuali[sz]er|explicit|clean)[)\]]/gi;

/** Strip common YouTube-download noise from a title. */
export function cleanTitle(s: string): string {
  return s
    .replace(NOISE, '')
    .replace(/\s*[-|]\s*$/, '')
    .replace(/_/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Guess title/artist from a file name like "01. Artist - Title (Official Video).mp3". */
export function parseFilename(name: string): { title: string; artist?: string } {
  let s = baseName(name).replace(/_/g, ' ');
  s = s.replace(/^\s*\d{1,3}\s*[.\-_)]\s*/, ''); // track number
  const parts = s.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    return { artist: parts[0].trim(), title: cleanTitle(parts.slice(1).join(' - ')) };
  }
  return { title: cleanTitle(s) };
}

/**
 * Short, URL-safe key for a song uri. Content URIs contain "%2F"/"%3A", which the router
 * decodes on the way through, so they can't be used as route params directly.
 */
export function songKey(uri: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < uri.length; i++) {
    const c = uri.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = (Math.imul(h2, 33) + c) | 0;
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}

/**
 * Title/artist to search with: strips "(Official Audio)", "[Lyrics]" etc. from tag titles, and
 * when the artist is unknown, splits titles like "Alter Bridge: Open Your Eyes" or "Artist - Title".
 */
export function queryFor(song: { title: string; artist?: string }): { title: string; artist?: string } {
  const title = cleanTitle(song.title) || song.title;
  if (song.artist) return { title, artist: song.artist };
  const m = /^(.+?)\s*(?:\s[-–—]\s|:\s)\s*(.+)$/.exec(title);
  if (m) return { artist: m[1].trim(), title: cleanTitle(m[2]) };
  return { title };
}

// ---------- Android storage paths ----------
const EXT_STORAGE = 'content://com.android.externalstorage.documents';

/** "primary:Music/a.mp3" → "/storage/emulated/0/Music/a.mp3"; "1A2B-3C4D:x" → "/storage/1A2B-3C4D/x" */
export function docIdToPath(docId: string): string | null {
  const i = docId.indexOf(':');
  if (i < 0) return null;
  const vol = docId.slice(0, i);
  const rel = docId.slice(i + 1).replace(/^\/+/, '');
  const base = vol === 'primary' ? '/storage/emulated/0' : `/storage/${vol}`;
  return rel ? `${base}/${rel}` : base;
}

/** Document id inside a SAF uri (…/document/<id> wins over …/tree/<id>). */
export function safDocId(uri: string): string | null {
  const m = /\/document\/([^/]+)$/.exec(uri) ?? /\/tree\/([^/]+)$/.exec(uri);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

export function isSafUri(uri: string): boolean {
  return uri.startsWith(EXT_STORAGE);
}

/** file:// uri for an absolute path, each segment percent-encoded. */
export function pathToFileUri(path: string): string {
  return 'file://' + path.split('/').map(encodeURIComponent).join('/');
}

/** Absolute path from a file:// uri (decoded). */
export function fileUriToPath(uri: string): string {
  const raw = uri.replace(/^file:\/\//, '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Absolute path for a SAF document uri on external storage. */
export function safUriToPath(uri: string): string | null {
  const id = safDocId(uri);
  return id ? docIdToPath(id) : null;
}

/**
 * Song ids are file:// uris since 1.4 (whole-phone library). Older versions stored SAF uris;
 * convert them so playlists, likes and found lyrics carry over.
 */
export function migrateSongId(id: string): string {
  if (!isSafUri(id)) return id;
  const path = safUriToPath(id);
  return path ? pathToFileUri(path) : id;
}

/** Folder part of an absolute path. */
export function dirOf(path: string): string {
  const i = path.lastIndexOf('/');
  return i > 0 ? path.slice(0, i) : '/';
}
