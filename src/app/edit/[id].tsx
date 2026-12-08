import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Picture } from '../../lib/tags';
import { pickMusicFolder } from '../../services/library';
import { applySongEdit, editTarget, loadCover } from '../../services/tagedit';
import { useStore } from '../../store';
import { Artwork } from '../../ui/Artwork';
import { Button, Chip, IconButton } from '../../ui/components';
import { toast } from '../../ui/overlays';
import { Text, TextInput } from '../../ui/Text';
import { F, radius, space, useTheme } from '../../ui/theme';

export default function EditSong() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const song = useStore((s) => s.songs.find((x) => x.key === id));
  const allGenres = useStore((s) => s.songs);
  const addRoot = useStore((s) => s.addRoot);
  const scan = useStore((s) => s.scan);
  const [title, setTitle] = useState(song?.title ?? '');
  const [artist, setArtist] = useState(song?.artist ?? '');
  const [album, setAlbum] = useState(song?.album ?? '');
  const [genre, setGenre] = useState(song?.genre ?? '');
  const [cover, setCover] = useState<{ pic: Picture; uri: string } | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const genres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of allGenres) if (s.genre) counts.set(s.genre, (counts.get(s.genre) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([g]) => g);
  }, [allGenres]);

  if (!song) return null;
  const where = editTarget(song);
  const changed =
    cover !== undefined || title !== song.title || artist !== (song.artist ?? '') || album !== (song.album ?? '') || genre !== (song.genre ?? '');

  const pickPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85 });
    if (res.canceled || !res.assets[0]) return;
    await applyImage(res.assets[0].uri, res.assets[0].mimeType);
  };
  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true });
    if (res.canceled || !res.assets[0]) return;
    await applyImage(res.assets[0].uri, res.assets[0].mimeType);
  };
  const applyImage = async (uri: string, mime?: string | null) => {
    try {
      setCover({ pic: await loadCover(uri, mime), uri });
    } catch (e) {
      Alert.alert(
        (e as Error).message === 'TOO_BIG' ? 'That image is too large' : 'Couldn’t open that image',
        (e as Error).message === 'TOO_BIG' ? 'Choose an image under 4 MB, or pick it from Photos where you can crop it.' : 'Try a JPG or PNG image.',
      );
    }
  };

  const save = async () => {
    if (!title.trim()) return Alert.alert('Add a title', 'Every song needs a title.');
    setSaving(true);
    try {
      const target = await applySongEdit(song, { title, artist, album, genre }, cover === undefined ? undefined : (cover?.pic ?? null));
      toast(target === 'file' ? 'Saved to the music file' : 'Saved in Lyra');
      router.back();
    } catch (e) {
      const msg = (e as Error).message;
      Alert.alert(
        'Couldn’t save changes',
        msg === 'VERIFY_FAILED'
          ? 'Lyra checked the new file before saving and something didn’t match, so your file was left unchanged.'
          : 'Your file wasn’t changed. Lyra may have lost access to this folder; add it again in Settings.',
      );
    } finally {
      setSaving(false);
    }
  };

  const grantFolder = async () => {
    const dir = await pickMusicFolder();
    if (!dir) return;
    addRoot(dir);
    await scan();
    toast('Folder added');
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <View style={{ paddingTop: insets.top + space(1), paddingHorizontal: space(2), flexDirection: 'row', alignItems: 'center', gap: space(1) }}>
        <IconButton icon="close" label="Cancel" onPress={() => router.back()} />
        <Text style={{ flex: 1, color: t.text, fontSize: 18, fontFamily: F[800] }}>Edit song info</Text>
        <Button small label="Save" icon="checkmark" loading={saving} disabled={!changed} onPress={save} />
      </View>
      <ScrollView contentContainerStyle={{ padding: space(5), gap: space(5), paddingBottom: insets.bottom + space(10) }} keyboardShouldPersistTaps="handled">
        {/* cover */}
        <View style={{ flexDirection: 'row', gap: space(4), alignItems: 'center' }}>
          {cover ? (
            <Image source={{ uri: cover.uri }} style={{ width: 120, height: 120, borderRadius: radius.lg }} />
          ) : cover === null ? (
            <View style={{ width: 120, height: 120, borderRadius: radius.lg, backgroundColor: t.raised, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="image-outline" size={32} color={t.faint} />
            </View>
          ) : (
            <Artwork song={song} size={120} radius={radius.lg} priority />
          )}
          <View style={{ flex: 1, gap: space(2) }}>
            <Button small variant="secondary" icon="images-outline" label="From photos" onPress={pickPhoto} />
            <Button small variant="secondary" icon="folder-open-outline" label="From files" onPress={pickFile} />
            <Button small variant="ghost" icon="trash-outline" label="Remove cover" onPress={() => setCover(null)} />
          </View>
        </View>

        <Field label="Title" value={title} onChange={setTitle} />
        <Field label="Artist" value={artist} onChange={setArtist} placeholder="Unknown artist" />
        <Field label="Album" value={album} onChange={setAlbum} />
        <View style={{ gap: space(2) }}>
          <Field label="Genre" value={genre} onChange={setGenre} placeholder="e.g. Pop, Lok Dohori, Rock" />
          {genres.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }} keyboardShouldPersistTaps="handled">
              {genres.map((g) => (
                <Chip key={g} label={g} active={genre === g} onPress={() => setGenre(g)} />
              ))}
            </ScrollView>
          )}
        </View>

        {/* where it saves */}
        <View style={{ flexDirection: 'row', gap: space(3), backgroundColor: t.surface, borderRadius: radius.md, padding: space(4) }}>
          <Ionicons name={where.target === 'file' ? 'document-text-outline' : 'phone-portrait-outline'} size={20} color={t.accent} />
          <View style={{ flex: 1, gap: space(2) }}>
            <Text style={{ color: t.text, lineHeight: 21 }}>
              {where.target === 'file'
                ? 'Changes are written into the music file, so Mi Music and other players show them too. Lyra keeps a copy of the original first.'
                : where.reason === 'format'
                  ? `Lyra can write into MP3 and FLAC files. This is a ${song.fileName.split('.').pop()?.toUpperCase()} file, so changes are kept in Lyra.`
                  : `Lyra can’t edit files in “${song.folderName}” yet, so changes are kept in Lyra. Add the folder to write into the file.`}
            </Text>
            {where.reason === 'no-folder' && <Button small variant="secondary" icon="folder-open" label={`Add “${song.folderName}” folder`} onPress={grantFolder} style={{ alignSelf: 'flex-start' }} />}
          </View>
        </View>
        <Text style={{ color: t.faint, fontSize: 12.5 }}>{song.fileName}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: space(1.5) }}>
      <Text style={{ color: t.muted, fontSize: 13.5, fontFamily: F[600] }}>{label}</Text>
      <Pressable>
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={t.faint}
          accessibilityLabel={label}
          style={{ color: t.text, fontSize: 16.5, backgroundColor: t.surface, borderRadius: radius.md, paddingHorizontal: space(4), paddingVertical: space(3.5), borderWidth: 1, borderColor: t.border }}
        />
      </Pressable>
    </View>
  );
}
