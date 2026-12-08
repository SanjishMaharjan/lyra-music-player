/**
 * Write title / artist / album / genre / front cover into MP3 (ID3v2) and FLAC files.
 *
 * Safety rules:
 *  - Audio data is copied byte-for-byte; only the tag area changes.
 *  - Frames/blocks we don't edit are kept as they were.
 *  - The new file is never shorter than the original (the tag is padded), so even storage
 *    providers that don't truncate on overwrite can't leave stale bytes behind.
 */
import type { Picture } from './tags';

export interface TagEdit {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  /** undefined = keep existing art, null = remove art, Picture = replace front cover */
  picture?: Picture | null;
}

export const WRITABLE_EXTENSIONS = ['mp3', 'flac'];

const enc = (s: string) => {
  // UTF-8 encode without TextEncoder (not guaranteed on every Hermes build)
  const out: number[] = [];
  for (const ch of s) {
    let cp = ch.codePointAt(0)!;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else {
      cp = Math.min(cp, 0x10ffff);
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    }
  }
  return out;
};
const utf16le = (s: string) => {
  const out = [0xff, 0xfe];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    out.push(c & 255, c >> 8);
  }
  return out;
};
const ascii = (b: Uint8Array, s: number, e: number) => String.fromCharCode(...b.subarray(s, e));
const syncsafe = (b: Uint8Array, o: number) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3];
const u32 = (b: Uint8Array, o: number) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
const be32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const ss32 = (n: number) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];

function concat(parts: (Uint8Array | number[])[], minLength = 0): Uint8Array {
  const len = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(Math.max(len, minLength));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// ---------------- ID3v2 ----------------
const EDITED_ID3 = new Set(['TIT2', 'TPE1', 'TALB', 'TCON']);

export function writeId3(file: Uint8Array, edit: TagEdit): Uint8Array {
  let oldSize = 0;
  let ver = 3;
  const keep: Uint8Array[] = [];
  let existingPics: Uint8Array[] = [];

  if (ascii(file, 0, 3) === 'ID3') {
    const v = file[3];
    const flags = file[5];
    oldSize = syncsafe(file, 6) + 10 + (flags & 0x10 ? 10 : 0);
    if (v === 3 || v === 4) {
      ver = v;
      if (!(flags & 0x80)) {
        // walk frames, keeping the ones we don't edit (skip unsynchronised tags: rare, rebuilt clean)
        let p = 10;
        if (flags & 0x40) p += v === 4 ? syncsafe(file, 10) : u32(file, 10) + 4;
        const end = syncsafe(file, 6) + 10;
        while (p + 10 <= end) {
          const id = ascii(file, p, p + 4);
          if (!/^[A-Z0-9]{4}$/.test(id)) break;
          const len = v === 4 ? syncsafe(file, p + 4) : u32(file, p + 4);
          if (len <= 0 || p + 10 + len > end) break;
          const raw = file.subarray(p, p + 10 + len);
          if (id === 'APIC') existingPics.push(raw);
          else if (!EDITED_ID3.has(id)) keep.push(raw);
          p += 10 + len;
        }
      }
    }
  }
  if (edit.picture !== undefined) existingPics = [];

  const textFrame = (id: string, value: string | undefined) => {
    if (!value) return [];
    const body = ver === 4 ? [3, ...enc(value)] : [1, ...utf16le(value)];
    return [...Array.from(id, (c) => c.charCodeAt(0)), ...(ver === 4 ? ss32(body.length) : be32(body.length)), 0, 0, ...body];
  };
  const pictureFrame = (pic: Picture) => {
    const head = [0, ...Array.from(pic.mime, (c) => c.charCodeAt(0)), 0, 3, 0]; // latin1, mime, front cover, empty description
    const n = head.length + pic.data.length;
    return concat([[...Array.from('APIC', (c) => c.charCodeAt(0)), ...(ver === 4 ? ss32(n) : be32(n)), 0, 0], head, pic.data]);
  };

  const frames = concat([
    textFrame('TIT2', edit.title),
    textFrame('TPE1', edit.artist),
    textFrame('TALB', edit.album),
    textFrame('TCON', edit.genre),
    ...keep,
    ...existingPics,
    ...(edit.picture ? [pictureFrame(edit.picture)] : []),
  ]);
  // pad: at least the old tag size (keeps the file from shrinking), else room for future edits
  let tagSize = Math.max(10 + frames.length + 1024, oldSize);
  if (tagSize > 0x0fffffff) throw new Error('Tag too large');
  const header = [0x49, 0x44, 0x33, ver, 0, 0, ...ss32(tagSize - 10)];
  const tag = concat([header, frames], tagSize);
  return concat([tag, file.subarray(oldSize)]);
}

// ---------------- FLAC ----------------
const EDITED_VORBIS = new Set(['TITLE', 'ARTIST', 'ALBUM', 'GENRE']);

export function writeFlac(file: Uint8Array, edit: TagEdit): Uint8Array {
  if (ascii(file, 0, 4) !== 'fLaC') throw new Error('Not a FLAC file');
  const blocks: { type: number; body: Uint8Array }[] = [];
  let p = 4;
  let vendor = 'Lyra';
  let comments: string[] = [];
  for (;;) {
    if (p + 4 > file.length) throw new Error('Damaged FLAC header');
    const last = file[p] & 0x80;
    const type = file[p] & 0x7f;
    const len = (file[p + 1] << 16) | (file[p + 2] << 8) | file[p + 3];
    const body = file.subarray(p + 4, p + 4 + len);
    if (type === 4) {
      const vl = body[0] | (body[1] << 8) | (body[2] << 16) | (body[3] << 24);
      vendor = utf8(body.subarray(4, 4 + vl));
      let q = 4 + vl;
      const count = body[q] | (body[q + 1] << 8) | (body[q + 2] << 16) | (body[q + 3] << 24);
      q += 4;
      for (let i = 0; i < count && q + 4 <= body.length; i++) {
        const l = body[q] | (body[q + 1] << 8) | (body[q + 2] << 16) | (body[q + 3] << 24);
        comments.push(utf8(body.subarray(q + 4, q + 4 + l)));
        q += 4 + l;
      }
    } else if (type === 1) {
      // padding: dropped, rebuilt below
    } else if (type === 6 && edit.picture !== undefined) {
      // replacing art: drop old pictures
    } else blocks.push({ type, body });
    p += 4 + len;
    if (last) break;
  }
  const audioStart = p;

  comments = comments.filter((c) => !EDITED_VORBIS.has(c.slice(0, Math.max(0, c.indexOf('='))).toUpperCase()));
  for (const [k, v] of [
    ['TITLE', edit.title],
    ['ARTIST', edit.artist],
    ['ALBUM', edit.album],
    ['GENRE', edit.genre],
  ] as const)
    if (v) comments.unshift(`${k}=${v}`);
  const vc = concat([le32(enc(vendor).length), enc(vendor), le32(comments.length), ...comments.flatMap((c) => [le32(enc(c).length), enc(c)])]);
  // STREAMINFO must stay first
  const out = [blocks.find((b) => b.type === 0)!, { type: 4, body: vc }, ...blocks.filter((b) => b.type !== 0)];
  if (edit.picture) {
    const m = enc(edit.picture.mime);
    out.push({ type: 6, body: concat([be32(3), be32(m.length), m, be32(0), be32(0), be32(0), be32(0), be32(0), be32(edit.picture.data.length), edit.picture.data]) });
  }
  const metaLen = out.reduce((n, b) => n + 4 + b.body.length, 0);
  const oldMeta = audioStart - 4;
  const padLen = metaLen + 4 <= oldMeta ? oldMeta - metaLen - 4 : 4096;
  out.push({ type: 1, body: new Uint8Array(padLen) });
  const parts: (Uint8Array | number[])[] = [[0x66, 0x4c, 0x61, 0x43]];
  out.forEach((b, i) => {
    const n = b.body.length;
    parts.push([(i === out.length - 1 ? 0x80 : 0) | b.type, (n >> 16) & 255, (n >> 8) & 255, n & 255], b.body);
  });
  parts.push(file.subarray(audioStart));
  return concat(parts);
}

function utf8(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; ) {
    const c = b[i++];
    let cp = c;
    if (c >= 0xf0) cp = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else if (c >= 0xe0) cp = ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else if (c >= 0xc0) cp = ((c & 31) << 6) | (b[i++] & 63);
    s += String.fromCodePoint(cp);
  }
  return s;
}

export function writeTags(file: Uint8Array, ext: string, edit: TagEdit): Uint8Array {
  if (ext === 'mp3') return writeId3(file, edit);
  if (ext === 'flac') return writeFlac(file, edit);
  throw new Error('UNSUPPORTED');
}
