import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '../../ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { INSTRUMENTAL_LINE, isSyncedText } from '../../lib/lrc';
import { stopForPreview } from '../../player';
import { deleteLrc, readLrc } from '../../services/library';
import { findCandidates, searchText, type Candidate } from '../../services/lrclib';
import { pendingFrom, statusOf, useStore, type PendingLyrics } from '../../store';
import { Button, Card, IconButton, SectionTitle, Skeleton, StatusBadge, Tag, formatDuration } from '../../ui/components';
import { toast } from '../../ui/overlays';
import { LyricsView } from '../../ui/LyricsView';
import { F, radius, space, useTheme } from '../../ui/theme';

type Selection = PendingLyrics & { key: string; source: 'saved' | 'match' | 'edited' };

export default function SongScreen() {
  const { id: key } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const song = useStore((s) => s.songs.find((x) => x.key === key));
  const id = song?.id ?? '';
  const status = useStore((s) => (song ? statusOf(song, s) : 'unknown'));
  const pending = useStore((s) => s.pending[id]);
  const settings = useStore((s) => s.settings);
  const save = useStore((s) => s.save);
  const markRemoved = useStore((s) => s.markRemoved);

  const [saved, setSaved] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingSaved, setLoadingSaved] = useState(!!song?.lrcUri);
  const [editor, setEditor] = useState<string | null>(null);
  const [manual, setManual] = useState('');
  const barWidth = useRef(0);

  // ----- audio preview -----
  const player = useAudioPlayer(song ? { uri: song.safUri ?? song.id } : null);
  const audio = useAudioPlayerStatus(player);
  useEffect(
    () => () => {
      try {
        player.pause();
      } catch {
        // player already released
      }
    },
    [player],
  );
  const seek = useCallback(
    (sec: number) => {
      player.seekTo(Math.max(0, sec - 0.2));
      if (!audio.playing) {
        stopForPreview();
        player.play();
      }
    },
    [player, audio.playing],
  );

  // ----- load saved lyrics -----
  useEffect(() => {
    if (!song?.lrcUri) {
      setSaved(null);
      setLoadingSaved(false);
      return;
    }
    setLoadingSaved(true);
    readLrc(song.lrcUri)
      .then((text) => {
        setSaved(text);
        setSelection({ key: 'saved', source: 'saved', text, synced: isSyncedText(text), label: 'Saved .lrc file', score: 1 });
      })
      .catch(() => setSaved(null))
      .finally(() => setLoadingSaved(false));
  }, [song?.lrcUri]);

  // ----- search -----
  const runSearch = useCallback(
    async (text?: string) => {
      if (!song) return;
      setSearching(true);
      setSearchError(null);
      try {
        const list = text ? await searchText(text) : await findCandidates(song);
        setCandidates(list);
        if (!song.lrcUri && list[0] && !text) {
          setSelection((cur) => cur ?? { ...pendingFrom(list[0], settings.preferSynced), key: `c${list[0].id}`, source: 'match' });
        }
      } catch {
        setSearchError('Couldn’t reach LRCLIB. Check your internet connection and try again.');
      } finally {
        setSearching(false);
      }
    },
    [song, settings.preferSynced],
  );

  useEffect(() => {
    if (!song) return;
    if (pending) setSelection({ ...pending, key: 'pending', source: 'match' });
    if (!song.lrcUri) runSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song?.id]);

  const isSavedSelected = selection?.source === 'saved';

  const doSave = async (overwrite?: boolean) => {
    if (!selection || !song) return;
    setSaving(true);
    try {
      await save(song.id, selection.text, {
        instrumental: selection.instrumental,
        overwrite: overwrite ?? (!!song.lrcUri || settings.overwrite),
      });
      toast(selection.synced ? 'Saved synced lyrics' : 'Saved lyrics', 'checkmark-circle');
    } catch (e) {
      if ((e as Error).message === 'EXISTS') {
        Alert.alert('Lyrics file already exists', 'Replace the existing .lrc file for this song?', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Replace', style: 'destructive', onPress: () => doSave(true) },
        ]);
      } else {
        Alert.alert('Couldn’t save', 'Lyra may have lost access to this folder. Choose the folder again in Settings.');
      }
    } finally {
      setSaving(false);
    }
  };

  const confirmSave = () => {
    if (song?.lrcUri) {
      Alert.alert('Replace saved lyrics?', 'The current .lrc file for this song will be replaced.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Replace', onPress: () => doSave(true) },
      ]);
    } else doSave();
  };

  const remove = () => {
    if (!song?.lrcUri) return;
    Alert.alert('Remove lyrics?', 'Deletes the .lrc file. Your song file is not touched.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteLrc(song.lrcUri!);
            markRemoved(song.id);
            setSelection(null);
            runSearch();
          } catch {
            Alert.alert('Couldn’t remove the file');
          }
        },
      },
    ]);
  };

  const webQuery = useMemo(() => (song ? `${song.title} ${song.artist ?? ''} lyrics`.replace(/\s+/g, ' ').trim() : ''), [song]);

  if (!song) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space(3) }}>
        <Text style={{ color: t.muted }}>This song is no longer in your library.</Text>
        <Button label="Back" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  const position = audio.currentTime;
  const total = audio.duration || song.duration || 0;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: insets.top + space(1), paddingHorizontal: space(2), flexDirection: 'row', alignItems: 'center' }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <View style={{ flex: 1 }} />
        {song.lrcUri && <IconButton icon="trash-outline" label="Remove lyrics" tint={t.red} onPress={remove} />}
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: space(4), paddingBottom: space(36), gap: space(5) }} keyboardShouldPersistTaps="handled">
        {/* Hero */}
        <View style={{ gap: space(2), paddingHorizontal: space(1) }}>
          <StatusBadge status={status} />
          <Text style={{ color: t.text, fontSize: 28, fontFamily: F[800], letterSpacing: -0.5 }}>{song.title}</Text>
          <Text style={{ color: t.muted, fontSize: 15.5 }}>
            {[song.artist ?? 'Unknown artist', song.album].filter(Boolean).join(' · ')}
          </Text>
          <Text style={{ color: t.faint, fontSize: 12.5 }} numberOfLines={1}>
            {song.folderName}/{song.fileName}
          </Text>
          {!song.dirUri && (
            <Pressable onPress={() => router.push('/settings')} style={{ flexDirection: 'row', gap: space(2), backgroundColor: t.surface, borderRadius: radius.md, padding: space(3), marginTop: space(1) }}>
              <Ionicons name="information-circle-outline" size={18} color={t.muted} />
              <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19, flex: 1 }}>
                Lyrics for this song are kept inside Lyra. To save a .lrc file Mi Music can read, add the “{song.folderName}” folder in Settings.
              </Text>
            </Pressable>
          )}
        </View>

        {/* Player strip */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), backgroundColor: t.surface, borderRadius: radius.pill, padding: space(1.5), paddingRight: space(4), borderWidth: 1, borderColor: t.border }}>
          <Pressable
            accessibilityLabel={audio.playing ? 'Pause' : 'Play preview'}
            onPress={() => {
              if (audio.playing) player.pause();
              else {
                stopForPreview();
                player.play();
              }
            }}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name={audio.playing ? 'pause' : 'play'} size={20} color={t.accentInk} style={{ marginLeft: audio.playing ? 0 : 2 }} />
          </Pressable>
          <View style={{ flex: 1, gap: 4 }}>
            <Pressable
              accessibilityLabel="Seek"
              onPress={(e) => {
                if (barWidth.current && total) seek((e.nativeEvent.locationX / barWidth.current) * total);
              }}
              onLayout={(e) => (barWidth.current = e.nativeEvent.layout.width)}
              style={{ height: 18, justifyContent: 'center' }}
            >
              <View style={{ height: 4, borderRadius: 2, backgroundColor: t.raised }}>
                <View style={{ width: `${total ? Math.min(100, (position / total) * 100) : 0}%`, height: 4, borderRadius: 2, backgroundColor: t.accent }} />
              </View>
            </Pressable>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: t.muted, fontSize: 11.5 }}>{formatDuration(position) || '0:00'}</Text>
              <Text style={{ color: t.muted, fontSize: 11.5 }}>{formatDuration(total)}</Text>
            </View>
          </View>
        </View>

        {/* Lyrics preview */}
        <Card style={{ gap: space(3) }}>
          {loadingSaved ? (
            <LyricsSkeleton label="Opening saved lyrics…" />
          ) : selection ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: t.text, fontFamily: F[800], fontSize: 14.5 }} numberOfLines={1}>
                    {selection.source === 'saved' ? 'Saved lyrics' : selection.source === 'edited' ? 'Your edit' : selection.label}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: space(1.5) }}>
                    {selection.instrumental ? (
                      <Tag text="Instrumental" />
                    ) : selection.synced ? (
                      <Tag text="Synced" color={t.green} soft={t.greenSoft} />
                    ) : (
                      <Tag text="Plain" />
                    )}
                    {selection.source === 'match' && <Tag text={`${Math.round(selection.score * 100)}% match`} color={t.lilac} soft={t.lilacSoft} />}
                  </View>
                </View>
                <Button
                  small
                  variant="secondary"
                  icon="create-outline"
                  label="Edit"
                  onPress={() => setEditor(selection.instrumental ? '' : selection.text)}
                />
              </View>
              {selection.instrumental ? (
                <Text style={{ color: t.muted, fontSize: 16 }}>{INSTRUMENTAL_LINE}</Text>
              ) : (
                <LyricsView text={selection.text} position={audio.playing || position > 0 ? position : undefined} onSeek={seek} />
              )}
              {selection.synced && !audio.playing && (
                <Text style={{ color: t.faint, fontSize: 12.5 }}>Press play to check the timing. Tap a line to jump to it.</Text>
              )}
            </>
          ) : searching ? (
            <LyricsSkeleton label="Searching LRCLIB for lyrics…" />
          ) : (
            <View style={{ paddingVertical: space(6), alignItems: 'center', gap: space(2) }}>
              <Ionicons name="search-outline" size={28} color={t.faint} />
              <Text style={{ color: t.text, fontFamily: F[800], fontSize: 16 }}>No lyrics yet</Text>
              <Text style={{ color: t.muted, textAlign: 'center' }}>
                {searchError ?? 'LRCLIB didn’t have this one. Try a different search, the web, or paste them yourself.'}
              </Text>
            </View>
          )}
        </Card>

        {/* Matches */}
        {searching && !candidates?.length && (
          <View style={{ gap: space(2) }}>
            <SectionTitle right={<ActivityIndicator size="small" color={t.accent} />}>Finding matches on LRCLIB…</SectionTitle>
            {[0, 1, 2].map((i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3.5), borderRadius: radius.md, backgroundColor: t.surface }}>
                <Skeleton width={20} height={20} radius={10} />
                <View style={{ flex: 1, gap: 6 }}>
                  <Skeleton width={`${70 - i * 12}%`} height={13} />
                  <Skeleton width={`${45 - i * 6}%`} height={11} />
                </View>
                <Skeleton width={52} height={20} radius={10} />
              </View>
            ))}
          </View>
        )}
        {(candidates?.length ?? 0) > 0 && (
          <View>
            <SectionTitle right={searching ? <ActivityIndicator size="small" color={t.muted} /> : undefined}>
              {candidates!.length} match{candidates!.length === 1 ? '' : 'es'} on LRCLIB
            </SectionTitle>
            <View style={{ gap: space(2) }}>
              {candidates!.map((c) => {
                const key = `c${c.id}`;
                const active = selection?.key === key;
                const durDelta = song.duration && c.duration ? Math.round(c.duration - song.duration) : null;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setSelection({ ...pendingFrom(c, settings.preferSynced), key, source: 'match' })}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space(3),
                      padding: space(3.5),
                      borderRadius: radius.md,
                      backgroundColor: active ? t.accentSoft : t.surface,
                      borderWidth: 1.5,
                      borderColor: active ? t.accent : t.border,
                    }}
                  >
                    <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? t.accent : t.faint} />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={{ color: t.text, fontFamily: F[700] }} numberOfLines={1}>
                        {c.trackName}
                      </Text>
                      <Text style={{ color: t.muted, fontSize: 12.5 }} numberOfLines={1}>
                        {[c.artistName, c.albumName, formatDuration(c.duration)].filter(Boolean).join(' · ')}
                        {durDelta !== null && Math.abs(durDelta) > 3 ? `  (${durDelta > 0 ? '+' : ''}${durDelta}s)` : ''}
                      </Text>
                    </View>
                    {c.instrumental ? <Tag text="Instrumental" /> : c.syncedLyrics ? <Tag text="Synced" color={t.green} soft={t.greenSoft} /> : <Tag text="Plain" />}
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {/* Other ways */}
        <View>
          <SectionTitle>Can’t find the right one?</SectionTitle>
          <Card style={{ gap: space(3) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), backgroundColor: t.raised, borderRadius: radius.pill, paddingLeft: space(4) }}>
              <TextInput
                value={manual}
                onChangeText={setManual}
                placeholder={`e.g. ${song.title}${song.artist ? ' ' + song.artist : ''}`}
                placeholderTextColor={t.faint}
                returnKeyType="search"
                onSubmitEditing={() => manual.trim() && runSearch(manual.trim())}
                style={{ flex: 1, color: t.text, paddingVertical: space(3), fontSize: 15 }}
              />
              <IconButton icon="search" label="Search LRCLIB" tint={t.accent} onPress={() => manual.trim() && runSearch(manual.trim())} />
            </View>
            <View style={{ flexDirection: 'row', gap: space(2) }}>
              <Button
                style={{ flex: 1 }}
                variant="secondary"
                icon="globe-outline"
                label="Search web"
                onPress={() => router.push({ pathname: '/web', params: { id: key, q: webQuery } })}
              />
              <Button style={{ flex: 1 }} variant="secondary" icon="clipboard-outline" label="Paste / type" onPress={() => setEditor('')} />
            </View>
          </Card>
        </View>
      </ScrollView>

      {/* Bottom action bar */}
      {selection && !isSavedSelected && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space(4), paddingBottom: insets.bottom + space(4), backgroundColor: t.bg, borderTopWidth: 1, borderColor: t.border }}>
          <Button
            label={song.lrcUri ? 'Replace saved lyrics' : 'Save lyrics'}
            icon="download-outline"
            loading={saving}
            disabled={!selection.instrumental && !selection.text.trim()}
            onPress={confirmSave}
          />
        </View>
      )}

      <LyricsEditor
        value={editor}
        onClose={() => setEditor(null)}
        onDone={(text) => {
          setEditor(null);
          if (text.trim()) setSelection({ key: `e${Date.now()}`, source: 'edited', text, synced: isSyncedText(text), label: 'Your edit', score: 1 });
        }}
      />
    </View>
  );
}

function LyricsEditor({ value, onClose, onDone }: { value: string | null; onClose: () => void; onDone: (t: string) => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  useEffect(() => {
    if (value !== null) setText(value);
  }, [value]);
  return (
    <Modal visible={value !== null} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + space(2) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(2), gap: space(1) }}>
          <IconButton icon="close" label="Cancel" onPress={onClose} />
          <Text style={{ flex: 1, color: t.text, fontFamily: F[800], fontSize: 17 }}>Edit lyrics</Text>
          <Button small label="Use these" icon="checkmark" onPress={() => onDone(text)} disabled={!text.trim()} />
        </View>
        <Text style={{ color: t.muted, fontSize: 13, paddingHorizontal: space(5), paddingVertical: space(2) }}>
          Paste or type lyrics. Keep lines like [01:23.45] to stay synced.
        </Text>
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          autoFocus={!value}
          textAlignVertical="top"
          placeholder="Paste lyrics here…"
          placeholderTextColor={t.faint}
          style={{
            flex: 1,
            color: t.text,
            fontSize: 15.5,
            lineHeight: 23,
            margin: space(4),
            marginBottom: insets.bottom + space(4),
            padding: space(4),
            backgroundColor: t.surface,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: t.border,
          }}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}

function LyricsSkeleton({ label }: { label: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: space(3), paddingVertical: space(2) }} accessibilityLabel={label} accessibilityRole="progressbar">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
        <ActivityIndicator size="small" color={t.accent} />
        <Text style={{ color: t.muted, fontSize: 13.5 }}>{label}</Text>
      </View>
      {[82, 64, 90, 55, 74, 40].map((w, i) => (
        <Skeleton key={i} width={`${w}%`} height={16} />
      ))}
    </View>
  );
}
