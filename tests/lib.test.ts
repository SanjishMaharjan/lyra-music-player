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

test('SAF document uris map to storage paths and file uris', async () => {
  const n = await import('../src/lib/names');
  const saf = 'content://com.android.externalstorage.documents/tree/primary%3AMusic/document/primary%3AMusic%2FHindi%2FTum%20Hi%20Ho.mp3';
  assert.equal(n.safUriToPath(saf), '/storage/emulated/0/Music/Hindi/Tum Hi Ho.mp3');
  assert.equal(n.migrateSongId(saf), 'file:///storage/emulated/0/Music/Hindi/Tum%20Hi%20Ho.mp3');
  assert.equal(n.fileUriToPath(n.migrateSongId(saf)), '/storage/emulated/0/Music/Hindi/Tum Hi Ho.mp3');
  assert.equal(n.docIdToPath('1A2B-3C4D:Songs/x.flac'), '/storage/1A2B-3C4D/Songs/x.flac');
  assert.equal(n.migrateSongId('file:///x.mp3'), 'file:///x.mp3');
  assert.equal(n.safDocId('content://com.android.externalstorage.documents/tree/primary%3AMusic'), 'primary:Music');
});

test('genres: ID3 numeric codes, text, and streaming parser skips big cover art', async () => {
  const t = await import('../src/lib/tags');
  assert.equal(t.cleanGenre('(17)'), 'Rock');
  assert.equal(t.cleanGenre('13'), 'Pop');
  assert.equal(t.cleanGenre('(7)Hip-Hop'), 'Hip-Hop');
  assert.equal(t.cleanGenre('bollywood'), 'Bollywood');
  assert.equal(t.cleanGenre(''), undefined);

  const frame = (id: string, body: number[]) => {
    const n = body.length;
    return [...Buffer.from(id), (n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255, 0, 0, ...body];
  };
  const text = (s: string) => [3, ...Buffer.from(s, 'utf8')];
  const bigArt = frame('APIC', [0, ...Buffer.from('image/jpeg'), 0, 3, 0, ...new Array(300_000).fill(7)]);
  const frames = [...frame('TIT2', text('Sajni')), ...bigArt, ...frame('TCON', text('(13)')), ...frame('TPE1', text('Arijit Singh'))];
  const size = frames.length;
  const file = new Uint8Array([...Buffer.from('ID3'), 3, 0, 0, (size >> 21) & 127, (size >> 14) & 127, (size >> 7) & 127, size & 127, ...frames, 0xff, 0xfb, 0x90, 0, ...new Array(500).fill(0)]);
  let bytesRead = 0;
  const read = async (o: number, l: number) => {
    bytesRead += l;
    return file.subarray(o, o + l);
  };
  const tags = await t.readTags(read, file.length, 'mp3');
  assert.equal(tags.title, 'Sajni');
  assert.equal(tags.artist, 'Arijit Singh');
  assert.equal(tags.genre, 'Pop');
  assert.ok(bytesRead < 120_000, `read ${bytesRead} bytes; cover art should be skipped`);
});

test('writeId3 replaces text + cover, keeps other frames and audio, never shrinks', async () => {
  const { writeId3 } = await import('../src/lib/tagwrite');
  const { readTags, readPicture } = await import('../src/lib/tags');
  const frame = (id: string, body: number[]) => {
    const n = body.length;
    return [...Buffer.from(id), (n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255, 0, 0, ...body];
  };
  const frames = [...frame('TIT2', [3, ...Buffer.from('Old')]), ...frame('COMM', [3, ...Buffer.from('engkeep me')])];
  const size = frames.length + 200; // existing padding
  const audio = [0xff, 0xfb, 0x90, 0x00, ...Array.from({ length: 1000 }, (_, i) => i % 251)];
  const original = new Uint8Array([...Buffer.from('ID3'), 3, 0, 0, (size >> 21) & 127, (size >> 14) & 127, (size >> 7) & 127, size & 127, ...frames, ...new Array(200).fill(0), ...audio]);
  const cover = new Uint8Array([0xff, 0xd8, ...new Array(500).fill(5)]);
  const out = writeId3(original, { title: 'नयाँ गीत', artist: 'Lyra Band', album: 'Live', genre: 'Pop', picture: { mime: 'image/jpeg', data: cover } });
  assert.ok(out.length >= original.length);
  const read = async (o: number, l: number) => out.subarray(o, o + l);
  const tags = await readTags(read, out.length, 'mp3');
  assert.equal(tags.title, 'नयाँ गीत');
  assert.equal(tags.artist, 'Lyra Band');
  assert.equal(tags.genre, 'Pop');
  const pic = await readPicture(read, out.length);
  assert.equal(pic?.data.length, cover.length);
  assert.ok(Buffer.from(out).includes(Buffer.from('keep me')), 'COMM frame kept');
  assert.deepEqual(Array.from(out.subarray(out.length - audio.length)), audio, 'audio untouched');
  // file without any tag
  const bare = new Uint8Array(audio);
  const tagged = writeId3(bare, { title: 'Fresh' });
  assert.equal((await readTags(async (o, l) => tagged.subarray(o, o + l), tagged.length, 'mp3')).title, 'Fresh');
  assert.deepEqual(Array.from(tagged.subarray(tagged.length - audio.length)), audio);
});

test('writeFlac rewrites vorbis comments and picture, keeps STREAMINFO and audio', async () => {
  const { writeFlac } = await import('../src/lib/tagwrite');
  const { readFlac, readPicture } = await import('../src/lib/tags');
  const si = new Uint8Array(34);
  si[10] = (44100 >> 12) & 255; si[11] = (44100 >> 4) & 255; si[12] = (44100 & 15) << 4;
  const total = 44100 * 10;
  si.set([(total >>> 24) & 255, (total >> 16) & 255, (total >> 8) & 255, total & 255], 14);
  const le = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255];
  const c1 = Buffer.from('TITLE=Old'), c2 = Buffer.from('COMMENT=stay');
  const vc = [...le(1), 120, ...le(2), ...le(c1.length), ...c1, ...le(c2.length), ...c2];
  const audio = Array.from({ length: 800 }, (_, i) => (i * 7) % 256);
  const file = new Uint8Array([...Buffer.from('fLaC'), 0, 0, 0, 34, ...si, 4, 0, 0, vc.length, ...vc, 0x81, 0, 0, 100, ...new Array(100).fill(0), ...audio]);
  const cover = new Uint8Array([0x89, 0x50, ...new Array(300).fill(1)]);
  const out = writeFlac(file, { title: 'New', genre: 'Rock', picture: { mime: 'image/png', data: cover } });
  const tags = readFlac(out);
  assert.equal(tags.title, 'New');
  assert.equal(tags.genre, 'Rock');
  assert.equal(Math.round(tags.duration!), 10);
  assert.ok(Buffer.from(out).includes(Buffer.from('COMMENT=stay')));
  const pic = await readPicture(async (o, l) => out.subarray(o, o + l), out.length);
  assert.equal(pic?.mime, 'image/png');
  assert.deepEqual(Array.from(out.subarray(out.length - audio.length)), audio);
});

test('daily mix is stable within a day, changes across days, favours liked, limits artists', async () => {
  const { dailyMix } = await import('../src/lib/mix');
  const songs = Array.from({ length: 120 }, (_, i) => ({ id: `s${i}`, artist: `a${i % 10}`, duration: 200 }));
  const sig = { liked: ['s5', 's17'], playCounts: { s5: 20, s33: 9 }, recent: ['s99'] };
  const d1 = new Date(2026, 11, 8, 9);
  const a = dailyMix(songs, sig, d1).map((s) => s.id);
  const b = dailyMix(songs, sig, new Date(2026, 11, 8, 22)).map((s) => s.id);
  const c = dailyMix(songs, sig, new Date(2026, 11, 9, 9)).map((s) => s.id);
  assert.deepEqual(a, b, 'same day, same mix');
  assert.notDeepEqual(a, c, 'next day, new mix');
  assert.equal(a.length, 25);
  assert.ok(a.includes('s5'), 'liked + most played song is in');
  assert.ok(!a.includes('s99'), 'just-played song is left out');
  const perArtist = new Map<string, number>();
  for (const id of a) {
    const art = songs.find((s) => s.id === id)!.artist;
    perArtist.set(art, (perArtist.get(art) ?? 0) + 1);
  }
  assert.ok(Math.max(...perArtist.values()) <= 3);
});

test('sortSongs: each order, direction, missing values last, alphabetical ties', async () => {
  const { sortSongs, ago } = await import('../src/lib/sort');
  const songs = [
    { id: 'a', title: 'Banana', artist: 'Zed', duration: 200, addedAt: 3 },
    { id: 'b', title: 'apple', artist: 'Amy', duration: 100, addedAt: 9 },
    { id: 'c', title: 'Cherry', duration: 300 },
    { id: 'd', title: 'Track 10', artist: 'Amy', addedAt: 5 },
    { id: 'e', title: 'Track 2', artist: 'Amy', addedAt: 5 },
  ];
  const stats = { playCounts: { a: 5, c: 9, e: 1 }, lastPlayed: { a: 100, e: 300 } };
  const ids = (by: any, desc = false) => sortSongs(songs, by, desc, stats).map((s) => s.id).join('');
  assert.equal(ids('title'), 'baced', 'case-insensitive, numeric-aware');
  assert.equal(ids('title', true), 'decab');
  assert.equal(ids('artist'), 'bedac', 'Amy songs by title, unknown artist last');
  assert.equal(ids('added', true), 'bedac', 'newest first, never-dated last');
  assert.equal(ids('played', true), 'caebd');
  assert.equal(ids('recent', true), 'eabcd');
  assert.equal(ids('duration', true), 'cabed');
  assert.equal(ago(0, 90 * 60000), '2 h ago');
  assert.equal(ago(0, 30 * 3600000), 'yesterday');
});

test('playback window holds a few songs behind and a batch ahead, wrapping on repeat-all', async () => {
  const w = await import('../src/lib/window');
  const a = w.buildWindow(480, 100, 'off', 5, 2);
  assert.deepEqual(a, { win: [98, 99, 100, 101, 102, 103, 104, 105], pos: 2 });
  const end = w.buildWindow(10, 9, 'off', 5, 2);
  assert.deepEqual(end, { win: [7, 8, 9], pos: 2 });
  const wrap = w.buildWindow(10, 9, 'all', 3, 1);
  assert.deepEqual(wrap.win, [8, 9, 0, 1, 2]);
  const first = w.buildWindow(5, 0, 'off', 10, 2);
  assert.deepEqual(first, { win: [0, 1, 2, 3, 4], pos: 0 });
  const win = [3, 4];
  assert.deepEqual(w.extend(win, 6, 'off', 10), [5]);
  assert.equal(w.after(5, 6, 'off'), null);
  assert.equal(w.after(5, 6, 'all'), 0);
  assert.deepEqual(w.buildWindow(1, 0, 'all'), { win: [0], pos: 0 });
});

test('chords: transpose, capo, lookup, lines and guitar shapes', async () => {
  const c = await import('../src/lib/chords');
  assert.equal(c.transpose('C', 2), 'D');
  assert.equal(c.transpose('Am7', -2), 'Gm7');
  assert.equal(c.transpose('Bb', 1), 'B');
  assert.equal(c.transpose('G/B', 5), 'C/E');
  assert.equal(c.transpose('A#', 0, true), 'Bb');
  assert.equal(c.transpose('N', 3), 'N');
  assert.equal(c.shapeWithCapo('A', 2), 'G', 'capo 2: play G shape for A');

  const segs = [
    { start: 0, end: 2, chord: 'N' },
    { start: 2, end: 6, chord: 'C' },
    { start: 6, end: 9, chord: 'G' },
    { start: 9, end: 12, chord: 'Am' },
  ];
  assert.equal(c.chordIndexAt(segs, 6.5), 2);
  assert.equal(c.chordIndexAt(segs, 20), -1);
  const lines = [
    { time: 2, text: 'one' },
    { time: 7, text: 'two' },
    { time: 10, text: 'three' },
  ];
  const per = c.chordsForLines(lines, segs);
  assert.deepEqual(per[0].map((x) => x.chord), ['C', 'G']);
  assert.equal(per[0][1].at, 0.8);
  assert.deepEqual(per[1].map((x) => x.chord), ['G', 'Am']);
  assert.deepEqual(per[2].map((x) => x.chord), ['Am']);
  assert.deepEqual(c.uniqueChords(segs), ['C', 'G', 'Am']);

  assert.deepEqual(c.guitarShape('G')!.frets, [3, 2, 0, 0, 0, 3]);
  assert.deepEqual(c.guitarShape('F'), { frets: [1, 3, 3, 2, 1, 1], barre: 1 });
  assert.deepEqual(c.guitarShape('Bm'), { frets: [-1, 2, 4, 4, 3, 2], barre: 2 });
  assert.equal(c.guitarShape('F#m')!.barre, 2);
  assert.ok(c.guitarShape('C#dim'), 'unusual chords fall back to a basic shape');
});

test('deck pool never keeps more than two native players alive, and releases what it drops', async () => {
  const { DeckPool } = await import('../src/lib/deckpool');
  let alive = 0;
  let made = 0;
  const released: number[] = [];
  const make = () => {
    alive++;
    made++;
    const id = made;
    return { id, release: () => (alive--, released.push(id)) };
  };
  const pool = new DeckPool(make, (d) => d.release());
  // 200 song taps and 200 crossfades
  for (let i = 0; i < 200; i++) {
    const m = pool.main();
    assert.ok(m);
    const spare = pool.spare();
    assert.notEqual(spare, m);
    pool.swap();
    assert.equal(pool.main(), spare);
  }
  assert.equal(made, 2, 'only two players ever created');
  assert.ok(alive <= 2);
  pool.dispose();
  assert.equal(alive, 0, 'everything released on dispose');
  assert.deepEqual(released.sort(), [1, 2]);
  // usable again after dispose
  assert.ok(pool.main());
  assert.equal(made, 3);
});

test('deck pool replaces a broken main player without growing', async () => {
  const { DeckPool } = await import('../src/lib/deckpool');
  let alive = 0;
  let n = 0;
  const pool = new DeckPool(
    () => (alive++, { id: ++n }),
    () => alive--,
  );
  const first = pool.main();
  pool.spare();
  for (let i = 0; i < 50; i++) pool.replaceMain(); // 50 failed songs in a row
  assert.notEqual(pool.main(), first);
  assert.equal(alive, 2, 'still exactly two players');
});
