import { Directory, File, Paths } from 'expo-file-system';
import { extOf } from '../lib/names';
import { readPicture, readTags, type Picture } from '../lib/tags';
import { WRITABLE_EXTENSIONS, writeTags, type TagEdit } from '../lib/tagwrite';
import { useStore, type SongOverride } from '../store';
import { invalidateArtwork, removeCustomCover, saveCustomCover } from './artwork';
import type { Song } from './library';

export type EditTarget = 'file' | 'app';

/** Where an edit to this song will be saved, and why. */
export function editTarget(song: Song): { target: EditTarget; reason?: 'no-folder' | 'format' } {
  if (!WRITABLE_EXTENSIONS.includes(extOf(song.fileName))) return { target: 'app', reason: 'format' };
  if (!song.safUri) return { target: 'app', reason: 'no-folder' };
  return { target: 'file' };
}

const MAX_COVER = 4 * 1024 * 1024;

/** Read an image you picked (gallery or file manager) as a cover. */
export async function loadCover(uri: string, mime?: string | null): Promise<Picture> {
  const data = await new File(uri).bytes();
  if (data.length > MAX_COVER) throw new Error('TOO_BIG');
  const isPng = data[0] === 0x89 && data[1] === 0x50;
  return { mime: isPng ? 'image/png' : mime && mime.startsWith('image/') ? mime : 'image/jpeg', data };
}

/**
 * Apply title/artist/album/genre and cover changes.
 * Writes into the music file when possible (MP3/FLAC in a granted folder); a copy of the original
 * is kept in the app cache first. Otherwise the change is stored inside Lyra.
 */
export async function applySongEdit(song: Song, fields: Required<SongOverride>, cover: Picture | null | undefined): Promise<EditTarget> {
  const store = useStore.getState();
  const clean = (v: string) => v.trim() || undefined;
  const info = { title: clean(fields.title ?? '') ?? song.title, artist: clean(fields.artist ?? ''), album: clean(fields.album ?? ''), genre: clean(fields.genre ?? '') };
  const { target } = editTarget(song);

  if (target === 'file') {
    const src = new File(song.safUri!);
    const original = await src.bytes();
    const ext = extOf(song.fileName);
    const edit: TagEdit = { ...info, picture: cover };
    const updated = writeTags(original, ext, edit);

    // check the result reads back correctly before touching the real file
    const read = async (o: number, l: number) => updated.subarray(o, o + l);
    const check = await readTags(read, updated.length, ext);
    if (check.title !== info.title) throw new Error('VERIFY_FAILED');
    if (cover && !(await readPicture(read, updated.length))) throw new Error('VERIFY_FAILED');

    const backups = new Directory(Paths.cache, 'backups');
    if (!backups.exists) backups.create({ intermediates: true });
    const backup = new File(backups, `${song.key}.${ext}`);
    if (backup.exists) backup.delete();
    await backup.write(original);

    try {
      await src.write(updated);
    } catch (e) {
      // put the original back if the write failed part-way
      try {
        await src.write(original);
      } catch {}
      throw e;
    }
    store.setOverride(song.id, null);
    store.patchSong(song.id, { ...info, size: updated.length, mtime: Date.now() });
    if (cover !== undefined) {
      removeCustomCover(song);
      invalidateArtwork(song);
    }
    return 'file';
  }

  store.setOverride(song.id, info);
  store.patchSong(song.id, info);
  if (cover) await saveCustomCover(song, cover.data);
  else if (cover === null) removeCustomCover(song);
  return 'app';
}
