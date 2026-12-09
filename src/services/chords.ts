import { Directory, File, Paths } from 'expo-file-system';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ChordSheet } from '../lib/chords';
import { extOf } from '../lib/names';
import { useStore } from '../store';
import type { Song } from './library';
import { debouncedStorage } from './storage';

/** Per-song playing preferences + which songs have chords saved. */
interface ChordState {
  has: Record<string, true>; // song key → sheet saved
  prefs: Record<string, { transpose: number; capo: number }>;
  busy: Record<string, true>; // song key → analysing now (not persisted)
  setPref(key: string, p: Partial<{ transpose: number; capo: number }>): void;
}

export const useChords = create<ChordState>()(
  persist(
    (set) => ({
      has: {},
      prefs: {},
      busy: {},
      setPref(key, p) {
        set((s) => {
          const cur = s.prefs[key] ?? { transpose: 0, capo: 0 };
          return { prefs: { ...s.prefs, [key]: { ...cur, ...p } } };
        });
      },
    }),
    {
      name: 'lyra-chords',
      storage: createJSONStorage(() => debouncedStorage),
      partialize: ({ has, prefs }) => ({ has, prefs }),
    },
  ),
);

const dir = () => {
  const d = new Directory(Paths.document, 'chords');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};
const sheetFile = (key: string) => new File(dir(), `${key}.json`);

export async function loadSheet(song: Song): Promise<ChordSheet | null> {
  const f = sheetFile(song.key);
  if (!f.exists) return null;
  try {
    return JSON.parse(await f.text()) as ChordSheet;
  } catch {
    return null;
  }
}

export function deleteSheet(song: Song) {
  const f = sheetFile(song.key);
  if (f.exists) f.delete();
  useChords.setState((s) => {
    const { [song.key]: _, ...has } = s.has;
    return { has };
  });
}

const MIME: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav' };

export class ChordError extends Error {
  constructor(public kind: 'no-server' | 'unreachable' | 'rejected' | 'too-big' | 'failed', message: string) {
    super(message);
  }
}

const serverUrl = () => useStore.getState().settings.chordServer.trim().replace(/\/+$/, '');

export async function checkServer(): Promise<{ ok: boolean; engine?: string }> {
  const url = serverUrl();
  if (!url) return { ok: false };
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(`${url}/health`, { signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json();
    return { ok: !!j.ok, engine: j.engine };
  } catch {
    return { ok: false };
  }
}

/** Send the song to the chord server and save the chord timeline on the phone. */
export async function detectChords(song: Song): Promise<ChordSheet> {
  const url = serverUrl();
  if (!url) throw new ChordError('no-server', 'Add a chord server in Settings first.');
  useChords.setState((s) => ({ busy: { ...s.busy, [song.key]: true } }));
  try {
    const uri = song.mediaId ? `content://media/external/audio/media/${song.mediaId}` : (song.safUri ?? song.id);
    const form = new FormData();
    // React Native streams the file from its uri
    form.append('file', { uri, name: song.fileName, type: MIME[extOf(song.fileName)] ?? 'audio/mpeg' } as unknown as Blob);
    const token = useStore.getState().settings.chordToken.trim();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4 * 60 * 1000);
    let res: Response;
    try {
      res = await fetch(`${url}/analyze`, { method: 'POST', body: form, headers: token ? { 'X-Lyra-Token': token } : undefined, signal: ctl.signal });
    } catch {
      throw new ChordError('unreachable', 'Couldn’t reach the chord server. Check the address and that it’s running.');
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 401) throw new ChordError('rejected', 'The chord server needs the right access token (Settings → Chords).');
    if (res.status === 413) throw new ChordError('too-big', 'This file is too large for the chord server.');
    if (!res.ok) throw new ChordError('failed', 'The chord server couldn’t analyse this song.');
    const sheet = (await res.json()) as ChordSheet;
    const f = sheetFile(song.key);
    if (f.exists) f.delete();
    f.create();
    await f.write(JSON.stringify({ engine: sheet.engine, key: sheet.key, chords: sheet.chords }));
    useChords.setState((s) => ({ has: { ...s.has, [song.key]: true } }));
    return sheet;
  } finally {
    useChords.setState((s) => {
      const { [song.key]: _, ...busy } = s.busy;
      return { busy };
    });
  }
}
