import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameFromUri, parseFilename, baseName, isAudio, isLrc } from '../src/lib/names';
import { parseLrc, toLrc, formatTime, INSTRUMENTAL_LINE } from '../src/lib/lrc';
import { scoreMatch, isConfident, normalize } from '../src/lib/match';
import { readTags, parseId3Frames, readFlac, mp3Duration } from '../src/lib/tags';
import { extractLyricsFromHtml } from '../src/lib/extract';

test('nameFromUri decodes SAF document ids', () => {
  const uri =
    'content://com.android.externalstorage.documents/tree/primary%3AMusic/document/primary%3AMusic%2FBollywood%2FA%20B.mp3';
  assert.equal(nameFromUri(uri), 'A B.mp3');
  assert.equal(baseName('A B.mp3') + '.lrc', 'A B.lrc');
  assert.equal(nameFromUri('file:///sdcard/Music/x.flac'), 'x.flac');
});

test('extension checks are case-insensitive', () => {
  assert.ok(isLrc('Song.LRC'));
  assert.ok(isAudio('Song.MP3'));
  assert.ok(!isAudio('cover.jpg'));
});

test('parseFilename strips track numbers and video noise', () => {
  assert.deepEqual(parseFilename('01. Arijit Singh - Tum Hi Ho (Official Video).mp3'), {
    artist: 'Arijit Singh',
    title: 'Tum Hi Ho',
  });
  assert.deepEqual(parseFilename('Sajni [Lyrics].mp3'), { title: 'Sajni' });
});

test('parseLrc handles synced, multi-tag and plain lyrics', () => {
  const s = parseLrc('[ti:x]\n[00:01.50]one\n[00:10.00][00:20.00]chorus\n');
  assert.equal(s.synced, true);
  assert.deepEqual(
    s.lines.map((l) => [l.time, l.text]),
    [
      [1.5, 'one'],
      [10, 'chorus'],
      [20, 'chorus'],
    ],
  );
  const p = parseLrc('\nline a\nline b\n\n');
  assert.equal(p.synced, false);
  assert.deepEqual(p.lines.map((l) => l.text), ['line a', 'line b']);
});

test('formatTime', () => {
  assert.equal(formatTime(75.5), '01:15.50');
  assert.equal(formatTime(0), '00:00.00');
});

test('toLrc writes header and instrumental marker', () => {
  const out = toLrc({ title: 'T', artist: 'A', duration: 185 }, { instrumental: true });
  assert.match(out, /^\[ti:T\]\n\[ar:A\]\n\[length:3:05\]/);
  assert.ok(out.includes(`[00:00.00]${INSTRUMENTAL_LINE}`));
  assert.ok(toLrc({}, '[00:01.00]hi\r\n').endsWith('[00:01.00]hi\n'));
});

test('match scoring', () => {
  assert.equal(normalize('Tum Hi Ho (From "Aashiqui 2")'), 'tum hi ho');
  const song = { title: 'Tum Hi Ho', artist: 'Arijit Singh', duration: 262 };
  const good = { trackName: 'Tum Hi Ho', artistName: 'Arijit Singh', duration: 261 };
  assert.ok(isConfident(song, good));
  assert.ok(!isConfident(song, { ...good, duration: 300 }));
  assert.ok(scoreMatch(song, { trackName: 'Other Song', artistName: 'Someone', duration: 100 }) < 0.3);
  assert.ok(!isConfident({ title: 'Tum Hi Ho' }, good), 'unknown artist never auto-saves');
});

function id3Frame(id: string, text: string): number[] {
  const body = [3, ...Buffer.from(text, 'utf8')];
  const len = body.length;
  return [...Buffer.from(id), (len >> 24) & 255, (len >> 16) & 255, (len >> 8) & 255, len & 255, 0, 0, ...body];
}

test('ID3v2.3 frames', () => {
  const frames = [...id3Frame('TIT2', 'Sajni'), ...id3Frame('TPE1', 'Arijit Singh'), ...id3Frame('TLEN', '170000')];
  const size = frames.length;
  const head = [...Buffer.from('ID3'), 3, 0, 0, (size >> 21) & 127, (size >> 14) & 127, (size >> 7) & 127, size & 127];
  const tags = parseId3Frames(new Uint8Array([...head, ...frames]), 3, 0);
  assert.deepEqual(tags, { title: 'Sajni', artist: 'Arijit Singh', duration: 170 });
});

test('MP3 CBR duration estimate and Xing frames', () => {
  // MPEG1 Layer III 128kbps 44.1kHz stereo
  const hdr = [0xff, 0xfb, 0x90, 0x00];
  assert.equal(Math.round(mp3Duration(new Uint8Array([...hdr, ...new Array(64).fill(0)]), 16000 * 180)!), 180);
  const xing = new Uint8Array(200);
  xing.set(hdr, 0);
  xing.set(Buffer.from('Xing'), 36);
  xing[43] = 1; // frames flag
  const frames = 7656; // ≈ 200 s
  xing.set([(frames >> 24) & 255, (frames >> 16) & 255, (frames >> 8) & 255, frames & 255], 44);
  assert.equal(Math.round(mp3Duration(xing, 1)!), 200);
});

test('FLAC STREAMINFO + vorbis comments', () => {
  const si = new Uint8Array(34);
  const rate = 44100;
  const total = rate * 200;
  si[10] = (rate >> 12) & 255;
  si[11] = (rate >> 4) & 255;
  si[12] = (rate & 15) << 4;
  si.set([(total >>> 24) & 255, (total >> 16) & 255, (total >> 8) & 255, total & 255], 14);
  const vendor = Buffer.from('x');
  const c = Buffer.from('TITLE=Hello');
  const le = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255];
  const vc = [...le(vendor.length), ...vendor, ...le(1), ...le(c.length), ...c];
  const buf = new Uint8Array([
    ...Buffer.from('fLaC'),
    0, 0, 0, 34, ...si,
    0x84, 0, 0, vc.length, ...vc,
  ]);
  assert.deepEqual(readFlac(buf), { duration: 200, title: 'Hello' });
});

test('readTags never throws on garbage', async () => {
  const junk = new Uint8Array(100).fill(7);
  assert.deepEqual(await readTags(async () => junk, 100, 'm4a'), {});
});

test('extract: genius-style containers', () => {
  const html = `<html><body><nav><a>Home</a><a>Sign in</a></nav>
  <div data-lyrics-container="true">[Verse 1]<br>Line one here<br>Line two there<br><a href="#">Line three linked</a></div>
  <div class="ad">Buy now</div>
  <div data-lyrics-container="true">Line four<br>Line five<br>Line six</div>
  <footer>Copyright 2026</footer></body></html>`;
  const out = extractLyricsFromHtml(html);
  assert.ok(out.startsWith('[Verse 1]\nLine one here'));
  assert.ok(out.includes('Line three linked'));
  assert.ok(out.includes('Line six'));
  assert.ok(!out.includes('Sign in'));
  assert.ok(!out.includes('Buy now'));
});

test('extract: generic page picks lyric block over menu', () => {
  const lyric = Array.from({ length: 12 }, (_, i) => `Mero mann ko kura ${i}`).join('<br>\n');
  const html = `<body>
    <div class="menu"><ul><li>Home</li><li>Nepali Songs</li><li>Hindi Songs</li><li>Privacy</li><li>Subscribe</li></ul></div>
    <div class="post"><h1>Song title</h1><div class="entry"><p>${lyric}</p></div></div>
    <div class="related"><p>Some long paragraph of text about the singer and how the song was recorded in a studio last year with many musicians who played.</p></div>
  </body>`;
  const out = extractLyricsFromHtml(html);
  assert.ok(out.includes('Mero mann ko kura 0'));
  assert.ok(out.includes('Mero mann ko kura 11'));
  assert.ok(!out.includes('Privacy'));
});

test('Devanagari titles survive normalization and utf8 decoding', async () => {
  const { utf8 } = await import('../src/lib/tags');
  assert.equal(utf8(new Uint8Array(Buffer.from('सजनी — ♪ 😀', 'utf8'))), 'सजनी — ♪ 😀');
  assert.equal(normalize('सजनी (Live)'), 'सजनी');
  assert.ok(scoreMatch({ title: 'सजनी', artist: 'Arijit' }, { trackName: 'सजनी', artistName: 'Arijit' }) > 0.85);
});

test('songKey is URL-safe and stable for SAF uris', async () => {
  const { songKey } = await import('../src/lib/names');
  const a = 'content://com.android.externalstorage.documents/tree/primary%3AMusic/document/primary%3AMusic%2FA%20B.mp3';
  const b = a.replace('A%20B', 'A%20C');
  assert.match(songKey(a), /^[a-z0-9]+$/);
  assert.equal(songKey(a), songKey(a));
  assert.notEqual(songKey(a), songKey(b));
});

test('queryFor cleans tag titles and splits "Artist: Title" when artist is unknown', async () => {
  const { queryFor } = await import('../src/lib/names');
  assert.deepEqual(queryFor({ title: 'A LOT (Official Audio)', artist: 'John K' }), { title: 'A LOT', artist: 'John K' });
  assert.deepEqual(queryFor({ title: 'Afterglow [Official Lyric Video]', artist: 'Ed Sheeran' }), { title: 'Afterglow', artist: 'Ed Sheeran' });
  assert.deepEqual(queryFor({ title: 'Anson Seabra(Lyrics)', artist: 'X' }), { title: 'Anson Seabra', artist: 'X' });
  assert.deepEqual(queryFor({ title: 'Alter Bridge: Open Your Eyes (Official Video)' }), { artist: 'Alter Bridge', title: 'Open Your Eyes' });
});

test('ID3 APIC front cover is extracted', async () => {
  const { id3Picture } = await import('../src/lib/tags');
  const img = new Uint8Array([0xff, 0xd8, ...new Array(200).fill(9)]);
  const body = [0, ...Buffer.from('image/jpeg'), 0, 3, ...Buffer.from('cover'), 0, ...img];
  const len = body.length;
  const frame = [...Buffer.from('APIC'), (len >> 24) & 255, (len >> 16) & 255, (len >> 8) & 255, len & 255, 0, 0, ...body];
  const size = frame.length;
  const head = [...Buffer.from('ID3'), 3, 0, 0, (size >> 21) & 127, (size >> 14) & 127, (size >> 7) & 127, size & 127];
  const pic = id3Picture(new Uint8Array([...head, ...frame]), 3, 0)!;
  assert.equal(pic.mime, 'image/jpeg');
  assert.equal(pic.data.length, img.length);
  assert.equal(pic.data[0], 0xff);
});
