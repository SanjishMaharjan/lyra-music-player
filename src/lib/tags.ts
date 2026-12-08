/**
 * Minimal, dependency-free tag reader for the formats people keep on phones.
 * Reads title/artist/album/duration from ID3v2 (+ MP3 frame header for duration),
 * FLAC Vorbis comments + STREAMINFO, Ogg/Opus Vorbis comments, and MP4/M4A atoms.
 */
export interface Tags {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  /** seconds */
  duration?: number;
}

/** Random-access reader: returns up to `length` bytes from `offset`. */
export type ByteReader = (offset: number, length: number) => Promise<Uint8Array>;

const MAX_ID3 = 4 * 1024 * 1024;

export async function readTags(read: ByteReader, size: number, ext: string): Promise<Tags> {
  try {
    const head = await read(0, 64 * 1024);
    if (ascii(head, 0, 3) === 'ID3' || ext === 'mp3') return await readMp3(read, size, head);
    if (ascii(head, 0, 4) === 'fLaC') return readFlac(await read(0, Math.min(size, 1024 * 1024)));
    if (ascii(head, 0, 4) === 'OggS') return readOgg(head);
    if (ascii(head, 4, 8) === 'ftyp') return await readMp4(read, size);
    if (ascii(head, 0, 4) === 'RIFF') return readWav(head);
  } catch {
    // corrupt or unsupported — caller falls back to filename
  }
  return {};
}

// ---------- helpers ----------
function ascii(b: Uint8Array, start: number, end: number): string {
  let s = '';
  for (let i = start; i < end && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}
const u32 = (b: Uint8Array, o: number) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
const u32le = (b: Uint8Array, o: number) => b[o] + (b[o + 1] << 8) + (b[o + 2] << 16) + ((b[o + 3] << 24) >>> 0);
const syncsafe = (b: Uint8Array, o: number) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3];

/** UTF-8 decode without relying on TextDecoder (not available in every Hermes build). */
export function utf8(b: Uint8Array): string {
  let out = '';
  for (let i = 0; i < b.length; ) {
    const c = b[i++];
    let cp: number;
    if (c < 0x80) cp = c;
    else if (c >= 0xc0 && c < 0xe0) cp = ((c & 0x1f) << 6) | (b[i++] & 0x3f);
    else if (c >= 0xe0 && c < 0xf0) cp = ((c & 0x0f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f);
    else if (c >= 0xf0) cp = ((c & 0x07) << 18) | ((b[i++] & 0x3f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f);
    else cp = 0xfffd;
    out += String.fromCodePoint(cp > 0x10ffff ? 0xfffd : cp);
  }
  return out;
}
function latin1(b: Uint8Array): string {
  let s = '';
  for (const c of b) s += String.fromCharCode(c);
  return s;
}
function utf16(b: Uint8Array, le: boolean): string {
  let s = '';
  for (let i = 0; i + 1 < b.length; i += 2) {
    const c = le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1];
    s += String.fromCharCode(c);
  }
  return s;
}
const clean = (s: string) => s.replace(/\u0000+$/g, '').replace(/^﻿/, '').split('\u0000')[0].trim() || undefined;

const ID3V1_GENRES = ["Blues", "Classic Rock", "Country", "Dance", "Disco", "Funk", "Grunge", "Hip-Hop", "Jazz", "Metal", "New Age", "Oldies", "Other", "Pop", "R&B", "Rap", "Reggae", "Rock", "Techno", "Industrial", "Alternative", "Ska", "Death Metal", "Pranks", "Soundtrack", "Euro-Techno", "Ambient", "Trip-Hop", "Vocal", "Jazz+Funk", "Fusion", "Trance", "Classical", "Instrumental", "Acid", "House", "Game", "Sound Clip", "Gospel", "Noise", "Alternative Rock", "Bass", "Soul", "Punk", "Space", "Meditative", "Instrumental Pop", "Instrumental Rock", "Ethnic", "Gothic", "Darkwave", "Techno-Industrial", "Electronic", "Pop-Folk", "Eurodance", "Dream", "Southern Rock", "Comedy", "Cult", "Gangsta", "Top 40", "Christian Rap", "Pop/Funk", "Jungle", "Native American", "Cabaret", "New Wave", "Psychedelic", "Rave", "Showtunes", "Trailer", "Lo-Fi", "Tribal", "Acid Punk", "Acid Jazz", "Polka", "Retro", "Musical", "Rock & Roll", "Hard Rock", "Folk", "Folk-Rock", "National Folk", "Swing", "Fast Fusion", "Bebop", "Latin", "Revival", "Celtic", "Bluegrass", "Avantgarde", "Gothic Rock", "Progressive Rock", "Psychedelic Rock", "Symphonic Rock", "Slow Rock", "Big Band", "Chorus", "Easy Listening", "Acoustic", "Humour", "Speech", "Chanson", "Opera", "Chamber Music", "Sonata", "Symphony", "Booty Bass", "Primus", "Porn Groove", "Satire", "Slow Jam", "Club", "Tango", "Samba", "Folklore", "Ballad", "Power Ballad", "Rhythmic Soul", "Freestyle", "Duet", "Punk Rock", "Drum Solo", "A Cappella", "Euro-House", "Dance Hall", "Goa", "Drum & Bass", "Club-House", "Hardcore", "Terror", "Indie", "BritPop", "Afro-Punk", "Polsk Punk", "Beat", "Christian Gangsta Rap", "Heavy Metal", "Black Metal", "Crossover", "Contemporary Christian", "Christian Rock", "Merengue", "Salsa", "Thrash Metal", "Anime", "JPop", "Synthpop"];

/** "(17)", "17", "(17)Rock", "Rock" → "Rock"; multiple values keep the first. */
export function cleanGenre(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let g = raw.split(/\u0000|;|\//)[0].trim();
  const m = /^\((\d+)\)(.*)$/.exec(g) ?? /^(\d+)()$/.exec(g);
  if (m) g = m[2].trim() || ID3V1_GENRES[Number(m[1])] || '';
  if (/^\(?(RX|CR)\)?$/i.test(g)) return undefined;
  return g ? g.replace(/\b\w/g, (c) => c.toUpperCase()) : undefined;
}

// ---------- MP3 / ID3v2 ----------
async function readMp3(read: ByteReader, size: number, head: Uint8Array): Promise<Tags> {
  const tags: Tags = {};
  let audioStart = 0;
  if (ascii(head, 0, 3) === 'ID3') {
    const ver = head[3];
    const flags = head[5];
    const tagSize = syncsafe(head, 6) + 10 + (flags & 0x10 ? 10 : 0);
    audioStart = tagSize;
    if (tagSize <= head.length) Object.assign(tags, parseId3Frames(head, ver, flags));
    else Object.assign(tags, await streamId3Frames(read, ver, flags, syncsafe(head, 6) + 10, head));
  }
  if (!tags.duration) {
    const frameArea = await read(audioStart, 4096);
    const d = mp3Duration(frameArea, size - audioStart);
    if (d) tags.duration = d;
  }
  return tags;
}

function decodeId3Text(b: Uint8Array): string | undefined {
  const enc = b[0];
  const data = b.subarray(1);
  if (enc === 0) return clean(latin1(data));
  if (enc === 1) {
    const le = data[0] === 0xff && data[1] === 0xfe;
    const be = data[0] === 0xfe && data[1] === 0xff;
    return clean(utf16(le || be ? data.subarray(2) : data, !be));
  }
  if (enc === 2) return clean(utf16(data, false));
  return clean(utf8(data));
}

const WANTED = new Set(['TIT2', 'TT2', 'TPE1', 'TP1', 'TALB', 'TAL', 'TCON', 'TCO', 'TLEN', 'TLE']);

/**
 * Parse a large ID3 tag frame by frame, only reading the text frames we need. Cover art can make
 * tags several MB; skipping it keeps scanning fast and the UI responsive.
 */
export async function streamId3Frames(read: ByteReader, ver: number, flags: number, end: number, head: Uint8Array): Promise<Tags> {
  if (ver < 3 || flags & 0x80) return parseId3Frames(await read(0, Math.min(end, MAX_ID3)), ver, flags); // v2.2 / unsynchronised: rare, parse whole
  let p = 10;
  if (flags & 0x40) p += ver === 4 ? syncsafe(head, 10) : u32(head, 10) + 4;
  const picks: { id: string; body: Uint8Array }[] = [];
  for (let i = 0; i < 512 && p + 10 <= end; i++) {
    const h = p + 10 <= head.length ? head.subarray(p, p + 10) : await read(p, 10);
    const id = ascii(h, 0, 4);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const len = ver === 4 ? syncsafe(h, 4) : u32(h, 4);
    if (len <= 0 || p + 10 + len > end) break;
    if (WANTED.has(id) && len < 64 * 1024) {
      const body = p + 10 + len <= head.length ? head.subarray(p + 10, p + 10 + len) : await read(p + 10, len);
      picks.push({ id, body });
    }
    p += 10 + len;
  }
  // re-use the buffer parser on a synthetic tag holding just the picked frames
  const frames = picks.flatMap(({ id, body }) => {
    const n = body.length;
    const size = ver === 4 ? [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127] : [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
    return [...Array.from(id, (c) => c.charCodeAt(0)), ...size, 0, 0, ...body];
  });
  const total = frames.length;
  const tag = new Uint8Array([0x49, 0x44, 0x33, ver, 0, 0, (total >> 21) & 127, (total >> 14) & 127, (total >> 7) & 127, total & 127, ...frames]);
  return parseId3Frames(tag, ver, 0);
}

export function parseId3Frames(buf: Uint8Array, ver: number, flags: number): Tags {
  const tags: Tags = {};
  let p = 10;
  if (flags & 0x40) {
    // extended header
    p += ver === 4 ? syncsafe(buf, 10) : u32(buf, 10) + 4;
  }
  const end = Math.min(buf.length, syncsafe(buf, 6) + 10);
  const idLen = ver === 2 ? 3 : 4;
  const hdrLen = ver === 2 ? 6 : 10;
  while (p + hdrLen <= end) {
    const id = ascii(buf, p, p + idLen);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    const len =
      ver === 2
        ? (buf[p + 3] << 16) | (buf[p + 4] << 8) | buf[p + 5]
        : ver === 4
          ? syncsafe(buf, p + 4)
          : u32(buf, p + 4);
    const body = buf.subarray(p + hdrLen, p + hdrLen + len);
    p += hdrLen + len;
    if (len <= 0) break;
    switch (id) {
      case 'TIT2':
      case 'TT2':
        tags.title ??= decodeId3Text(body);
        break;
      case 'TPE1':
      case 'TP1':
        tags.artist ??= decodeId3Text(body);
        break;
      case 'TALB':
      case 'TAL':
        tags.album ??= decodeId3Text(body);
        break;
      case 'TCON':
      case 'TCO':
        tags.genre ??= cleanGenre(decodeId3Text(body));
        break;
      case 'TLEN':
      case 'TLE': {
        const ms = Number(decodeId3Text(body));
        if (ms > 0) tags.duration = ms / 1000;
        break;
      }
    }
  }
  return tags;
}

const BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Duration from the first MPEG frame: Xing/Info/VBRI frame count, otherwise CBR estimate. */
export function mp3Duration(b: Uint8Array, audioBytes: number): number | undefined {
  for (let i = 0; i + 4 < b.length; i++) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) continue;
    const version = (b[i + 1] >> 3) & 3; // 3=V1, 2=V2, 0=V2.5
    const layer = (b[i + 1] >> 1) & 3; // 1 = Layer III
    const brIdx = b[i + 2] >> 4;
    const srIdx = (b[i + 2] >> 2) & 3;
    if (version === 1 || layer !== 1 || brIdx === 0 || brIdx === 15 || srIdx === 3) continue;
    const sampleRate = RATES[version][srIdx];
    const bitrate = (version === 3 ? BITRATES_V1_L3 : BITRATES_V2_L3)[brIdx] * 1000;
    const mono = b[i + 3] >> 6 === 3;
    const samplesPerFrame = version === 3 ? 1152 : 576;
    const sideInfo = version === 3 ? (mono ? 17 : 32) : mono ? 9 : 17;
    const x = i + 4 + sideInfo;
    const tag = ascii(b, x, x + 4);
    if ((tag === 'Xing' || tag === 'Info') && b[x + 7] & 1) {
      const frames = u32(b, x + 8);
      if (frames) return (frames * samplesPerFrame) / sampleRate;
    }
    const v = i + 36;
    if (ascii(b, v, v + 4) === 'VBRI') {
      const frames = u32(b, v + 14);
      if (frames) return (frames * samplesPerFrame) / sampleRate;
    }
    return audioBytes > 0 ? (audioBytes * 8) / bitrate : undefined;
  }
  return undefined;
}

// ---------- Vorbis comments (FLAC / Ogg) ----------
function vorbisComments(b: Uint8Array, o: number, tags: Tags): void {
  const vendorLen = u32le(b, o);
  let p = o + 4 + vendorLen;
  const count = u32le(b, p);
  p += 4;
  for (let i = 0; i < count && p + 4 <= b.length; i++) {
    const len = u32le(b, p);
    const s = utf8(b.subarray(p + 4, p + 4 + len));
    p += 4 + len;
    const eq = s.indexOf('=');
    if (eq < 0) continue;
    const key = s.slice(0, eq).toUpperCase();
    const val = s.slice(eq + 1).trim();
    if (!val) continue;
    if (key === 'TITLE') tags.title ??= val;
    else if (key === 'ARTIST') tags.artist ??= val;
    else if (key === 'ALBUM') tags.album ??= val;
    else if (key === 'GENRE') tags.genre ??= cleanGenre(val);
  }
}

export function readFlac(b: Uint8Array): Tags {
  const tags: Tags = {};
  let p = 4;
  for (;;) {
    if (p + 4 > b.length) break;
    const last = b[p] & 0x80;
    const type = b[p] & 0x7f;
    const len = (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3];
    const d = p + 4;
    if (type === 0) {
      const sampleRate = (b[d + 10] << 12) | (b[d + 11] << 4) | (b[d + 12] >> 4);
      const total = (b[d + 13] & 0x0f) * 2 ** 32 + u32(b, d + 14);
      if (sampleRate && total) tags.duration = total / sampleRate;
    } else if (type === 4 && d + len <= b.length) {
      vorbisComments(b, d, tags);
    }
    p = d + len;
    if (last) break;
  }
  return tags;
}

function readOgg(b: Uint8Array): Tags {
  const tags: Tags = {};
  const s = latin1(b);
  let i = s.indexOf('\u0003vorbis');
  let start = i >= 0 ? i + 7 : -1;
  if (start < 0) {
    i = s.indexOf('OpusTags');
    start = i >= 0 ? i + 8 : -1;
  }
  if (start >= 0) vorbisComments(b, start, tags);
  return tags;
}

// ---------- MP4 / M4A ----------
async function readMp4(read: ByteReader, size: number): Promise<Tags> {
  // find top-level moov (may be at the end of the file)
  let p = 0;
  while (p + 8 <= size) {
    const h = await read(p, 16);
    let len = u32(h, 0);
    const type = ascii(h, 4, 8);
    if (len === 1) len = u32(h, 8) * 2 ** 32 + u32(h, 12);
    else if (len === 0) len = size - p;
    if (len < 8) break;
    if (type === 'moov') {
      const moov = await read(p, Math.min(len, 8 * 1024 * 1024));
      return parseMoov(moov);
    }
    p += len;
  }
  return {};
}

function children(b: Uint8Array, start: number, end: number, cb: (type: string, s: number, e: number) => void) {
  let p = start;
  while (p + 8 <= end) {
    const len = u32(b, p);
    if (len < 8 || p + len > end) break;
    cb(ascii(b, p + 4, p + 8), p + 8, p + len);
    p += len;
  }
}

export function parseMoov(b: Uint8Array): Tags {
  const tags: Tags = {};
  children(b, 8, b.length, (type, s, e) => {
    if (type === 'mvhd') {
      const v = b[s];
      const scale = v === 1 ? u32(b, s + 20) : u32(b, s + 12);
      const dur = v === 1 ? u32(b, s + 24) * 2 ** 32 + u32(b, s + 28) : u32(b, s + 16);
      if (scale) tags.duration = dur / scale;
    }
    if (type === 'udta') {
      children(b, s, e, (t2, s2, e2) => {
        if (t2 !== 'meta') return;
        children(b, s2 + 4, e2, (t3, s3, e3) => {
          if (t3 !== 'ilst') return;
          children(b, s3, e3, (key, s4, e4) => {
            children(b, s4, e4, (dt, s5, e5) => {
              if (dt !== 'data') return;
              const val = utf8(b.subarray(s5 + 8, e5)).trim();
              if (key === '©nam') tags.title ??= val;
              else if (key === '©ART' || key === 'aART') tags.artist ??= val;
              else if (key === '©alb') tags.album ??= val;
            });
          });
        });
      });
    }
  });
  return tags;
}

// ---------- WAV ----------
function readWav(b: Uint8Array): Tags {
  const tags: Tags = {};
  let byteRate = 0;
  let p = 12;
  while (p + 8 <= b.length) {
    const id = ascii(b, p, p + 4);
    const len = u32le(b, p + 4);
    if (id === 'fmt ') byteRate = u32le(b, p + 16);
    if (id === 'data' && byteRate) tags.duration = len / byteRate;
    if (id === 'LIST' && ascii(b, p + 8, p + 12) === 'INFO') {
      let q = p + 12;
      while (q + 8 <= p + 8 + len) {
        const k = ascii(b, q, q + 4);
        const l = u32le(b, q + 4);
        const v = clean(utf8(b.subarray(q + 8, q + 8 + l)));
        if (k === 'INAM') tags.title ??= v;
        if (k === 'IART') tags.artist ??= v;
        if (k === 'IPRD') tags.album ??= v;
        q += 8 + l + (l & 1);
      }
    }
    p += 8 + len + (len & 1);
  }
  return tags;
}

// ---------- embedded cover art ----------
export interface Picture {
  mime: string;
  data: Uint8Array;
}

const MAX_PICTURE = 6 * 1024 * 1024;

function sniffMime(d: Uint8Array, fallback = 'image/jpeg'): string {
  if (d[0] === 0x89 && d[1] === 0x50) return 'image/png';
  if (d[0] === 0xff && d[1] === 0xd8) return 'image/jpeg';
  return fallback;
}

/** Front cover (or first picture) embedded in ID3v2, FLAC or MP4 files. */
export async function readPicture(read: ByteReader, size: number): Promise<Picture | null> {
  try {
    const head = await read(0, 16 * 1024);
    if (ascii(head, 0, 3) === 'ID3') {
      const tagSize = syncsafe(head, 6) + 10;
      return id3Picture(await read(0, Math.min(tagSize, MAX_PICTURE + 64 * 1024)), head[3], head[5]);
    }
    if (ascii(head, 0, 4) === 'fLaC') return flacPicture(read);
    if (ascii(head, 4, 8) === 'ftyp') return mp4Picture(read, size);
  } catch {
    // no art
  }
  return null;
}

export function id3Picture(buf: Uint8Array, ver: number, flags: number): Picture | null {
  let p = 10;
  if (flags & 0x40) p += ver === 4 ? syncsafe(buf, 10) : u32(buf, 10) + 4;
  const end = Math.min(buf.length, syncsafe(buf, 6) + 10);
  const idLen = ver === 2 ? 3 : 4;
  const hdrLen = ver === 2 ? 6 : 10;
  let first: Picture | null = null;
  while (p + hdrLen <= end) {
    const id = ascii(buf, p, p + idLen);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    const len =
      ver === 2 ? (buf[p + 3] << 16) | (buf[p + 4] << 8) | buf[p + 5] : ver === 4 ? syncsafe(buf, p + 4) : u32(buf, p + 4);
    if (len <= 0) break;
    if (id === 'APIC' || id === 'PIC') {
      const b = buf.subarray(p + hdrLen, p + hdrLen + len);
      const enc = b[0];
      let q = 1;
      let mime = 'image/jpeg';
      if (id === 'PIC') q += 3;
      else {
        const z = b.indexOf(0, q);
        mime = ascii(b, q, z) || mime;
        q = z + 1;
      }
      const picType = b[q++];
      // skip description (null-terminated; UTF-16 uses a double null)
      if (enc === 1 || enc === 2) {
        while (q + 1 < b.length && !(b[q] === 0 && b[q + 1] === 0)) q += 2;
        q += 2;
      } else {
        while (q < b.length && b[q] !== 0) q++;
        q += 1;
      }
      const data = b.subarray(q);
      if (data.length > 100) {
        const pic = { mime: sniffMime(data, mime.includes('/') ? mime : `image/${mime.toLowerCase()}`), data };
        if (picType === 3) return pic; // front cover
        first ??= pic;
      }
    }
    p += hdrLen + len;
  }
  return first;
}

async function flacPicture(read: ByteReader): Promise<Picture | null> {
  let p = 4;
  for (let i = 0; i < 64; i++) {
    const h = await read(p, 4);
    if (h.length < 4) return null;
    const last = h[0] & 0x80;
    const type = h[0] & 0x7f;
    const len = (h[1] << 16) | (h[2] << 8) | h[3];
    if (type === 6 && len < MAX_PICTURE) {
      const b = await read(p + 4, len);
      let q = 4;
      const mimeLen = u32(b, q);
      const mime = ascii(b, q + 4, q + 4 + mimeLen);
      q += 4 + mimeLen;
      q += 4 + u32(b, q); // description
      q += 16; // width, height, depth, colours
      const dataLen = u32(b, q);
      const data = b.subarray(q + 4, q + 4 + dataLen);
      return { mime: sniffMime(data, mime || 'image/jpeg'), data };
    }
    p += 4 + len;
    if (last) break;
  }
  return null;
}

async function mp4Picture(read: ByteReader, size: number): Promise<Picture | null> {
  let p = 0;
  while (p + 8 <= size) {
    const h = await read(p, 16);
    let len = u32(h, 0);
    if (len === 1) len = u32(h, 8) * 2 ** 32 + u32(h, 12);
    else if (len === 0) len = size - p;
    if (len < 8) break;
    if (ascii(h, 4, 8) === 'moov') {
      const moov = await read(p, Math.min(len, 12 * 1024 * 1024));
      let pic: Picture | null = null;
      const walk = (s: number, e: number, path: string[]) =>
        children(moov, s, e, (type, cs, ce) => {
          if (pic) return;
          if (type === 'meta') return walk(cs + 4, ce, [...path, type]);
          if (['udta', 'ilst', 'covr'].includes(type)) return walk(cs, ce, [...path, type]);
          if (type === 'data' && path[path.length - 1] === 'covr') {
            const data = moov.subarray(cs + 8, ce);
            pic = { mime: sniffMime(data), data };
          }
        });
      walk(8, moov.length, ['moov']);
      return pic;
    }
    p += len;
  }
  return null;
}
