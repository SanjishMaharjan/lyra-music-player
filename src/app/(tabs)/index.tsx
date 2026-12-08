import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalize } from '../../lib/match';
import { useMusic } from '../../music';
import { addToQueue, playNext, playSongs, shuffleAll, usePlayer } from '../../player';
import { openAddToPlaylist, toast } from '../../ui/overlays';
import type { Song } from '../../services/library';
import { useStore } from '../../store';
import { Artwork } from '../../ui/Artwork';
import { Button, Chip, EmptyState, IconButton, formatDuration, type IconName } from '../../ui/components';
import { Equalizer } from '../../ui/Equalizer';
import { Text, TextInput } from '../../ui/Text';
import { F, radius, space, useTheme } from '../../ui/theme';

type Sort = 'title' | 'artist' | 'folder';
const ROW = 64;

export default function SongsTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const songs = useStore((s) => s.songs);
  const scanning = useStore((s) => s.scanning);
  const scanCount = useStore((s) => s.scanProgress?.songs ?? 0);
  const lastScan = useStore((s) => s.lastScan);
  const scan = useStore((s) => s.scan);
  const [sort, setSort] = useState<Sort>('title');
  const [query, setQuery] = useState('');
  const [menuFor, setMenuFor] = useState<Song | null>(null);
  const q = normalize(useDeferredValue(query));

  useEffect(() => {
    if (!lastScan || Date.now() - lastScan > 10 * 60 * 1000) scan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const searchIndex = useMemo(
    () => new Map(songs.map((s) => [s.id, normalize(`${s.title} ${s.artist ?? ''} ${s.album ?? ''}`)])),
    [songs],
  );

  const sorted = useMemo(() => {
    const key = (s: Song) =>
      sort === 'artist' ? `${s.artist ?? '￿'}\u0000${s.title}` : sort === 'folder' ? `${s.folderName}\u0000${s.title}` : s.title;
    return [...songs].sort((a, b) => key(a).localeCompare(key(b), undefined, { sensitivity: 'base' }));
  }, [songs, sort]);

  const visible = useMemo(() => (q ? sorted.filter((s) => searchIndex.get(s.id)!.includes(q)) : sorted), [sorted, q, searchIndex]);

  const play = useCallback((song: Song) => playSongs(visible, visible.indexOf(song), q ? 'Search' : 'Songs'), [visible, q]);

  const header = (
    <View style={{ gap: space(4), paddingBottom: space(3) }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontSize: 34, fontFamily: F[800], letterSpacing: -1 }}>Songs</Text>
          <Text style={{ color: t.muted, fontSize: 14 }}>
            {scanning ? `Scanning… ${scanCount} found` : `${songs.length} in ${useStore.getState().rootName ?? 'your folder'}`}
          </Text>
        </View>
        <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
      </View>

      <View style={{ flexDirection: 'row', gap: space(2.5) }}>
        <Button style={{ flex: 1 }} label="Shuffle" icon="shuffle" disabled={!visible.length} onPress={() => shuffleAll(visible, q ? 'Search' : 'Songs')} />
        <Button
          style={{ flex: 1 }}
          variant="secondary"
          label="Play"
          icon="play"
          disabled={!visible.length}
          onPress={() => {
            usePlayer.setState({ shuffle: false });
            playSongs(visible, 0, q ? 'Search' : 'Songs');
          }}
        />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, borderRadius: radius.pill, paddingHorizontal: space(4) }}>
        <Ionicons name="search" size={18} color={t.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search songs, artists, albums"
          placeholderTextColor={t.faint}
          style={{ flex: 1, color: t.text, paddingVertical: space(3), paddingHorizontal: space(2.5), fontSize: 15 }}
        />
        {!!query && <IconButton icon="close-circle" size={18} label="Clear search" tint={t.muted} onPress={() => setQuery('')} />}
      </View>

      <View style={{ flexDirection: 'row', gap: space(2) }}>
        <Chip label="Title" active={sort === 'title'} onPress={() => setSort('title')} />
        <Chip label="Artist" active={sort === 'artist'} onPress={() => setSort('artist')} />
        <Chip label="Folder" active={sort === 'folder'} onPress={() => setSort('folder')} />
      </View>
    </View>
  );

  return (
    <>
      <FlatList
        data={visible}
        keyExtractor={(s) => s.id}
        renderItem={({ item }) => <SongRow song={item} onPlay={play} onMenu={setMenuFor} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          scanning ? undefined : songs.length ? (
            <EmptyState icon="search" title="No matches" body={`Nothing in your library matches “${query}”.`} />
          ) : (
            <EmptyState icon="musical-note" title="No songs in this folder" body="Choose the folder that holds your music in Settings." />
          )
        }
        getItemLayout={(_, i) => ({ length: ROW, offset: ROW * i, index: i })}
        contentContainerStyle={{ paddingTop: insets.top + space(4), paddingBottom: space(4), paddingHorizontal: space(3) }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={scan} tintColor={t.accent} colors={[t.accent]} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={14}
        maxToRenderPerBatch={12}
        windowSize={9}
        removeClippedSubviews
      />
      <SongMenu song={menuFor} onClose={() => setMenuFor(null)} />
    </>
  );
}

const SongRow = memo(function SongRow({ song, onPlay, onMenu }: { song: Song; onPlay: (s: Song) => void; onMenu: (s: Song) => void }) {
  const t = useTheme();
  const isCurrent = usePlayer((s) => s.queue[s.index] === song.id);
  const playing = usePlayer((s) => s.queue[s.index] === song.id && s.playing);
  return (
    <Pressable
      onPress={() => onPlay(song)}
      onLongPress={() => onMenu(song)}
      delayLongPress={300}
      style={({ pressed }) => ({
        height: ROW,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space(3),
        paddingHorizontal: space(1.5),
        borderRadius: radius.md,
        backgroundColor: pressed ? t.surface : 'transparent',
      })}
    >
      <View>
        <Artwork song={song} size={48} radius={10} />
        {isCurrent && (
          <View style={{ position: 'absolute', inset: 0, borderRadius: 10, backgroundColor: 'rgba(10,6,24,0.55)', alignItems: 'center', justifyContent: 'center' }}>
            <Equalizer playing={playing} color={t.accent} />
          </View>
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: isCurrent ? t.accent : t.text, fontSize: 15.5, fontFamily: F[600] }} numberOfLines={1}>
          {song.title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {song.lrcUri && <Ionicons name="text" size={12} color={t.green} accessibilityLabel="Has lyrics" />}
          <Text style={{ color: t.muted, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>
            {song.artist ?? 'Unknown artist'}
          </Text>
        </View>
      </View>
      <Text style={{ color: t.faint, fontSize: 12.5, fontVariant: ['tabular-nums'] }}>{formatDuration(song.duration)}</Text>
      <IconButton icon="ellipsis-vertical" size={18} tint={t.faint} label={`More options for ${song.title}`} onPress={() => onMenu(song)} />
    </Pressable>
  );
});

function SongMenu({ song, onClose }: { song: Song | null; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const liked = useMusic((s) => (song ? s.liked.includes(song.id) : false));
  const toggleLike = useMusic((s) => s.toggleLike);
  const items: [IconName, string, () => void][] = song
    ? [
        ['play-skip-forward-outline', 'Play next', () => (playNext(song), toast('Playing next'))],
        ['list-outline', 'Add to queue', () => (addToQueue(song), toast('Added to queue'))],
        ['add-circle-outline', 'Add to playlist', () => openAddToPlaylist([song.id])],
        [liked ? 'heart' : 'heart-outline', liked ? 'Remove from liked songs' : 'Like', () => (toggleLike(song.id), toast(liked ? 'Removed from liked songs' : 'Added to liked songs', liked ? 'heart-dislike' : 'heart'))],
        [song.lrcUri ? 'text-outline' : 'search-outline', song.lrcUri ? 'View or change lyrics' : 'Find lyrics', () => router.push({ pathname: '/song/[id]', params: { id: song.key } })],
      ]
    : [];
  return (
    <Modal visible={!!song} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(8,5,20,0.6)', justifyContent: 'flex-end' }}>
        <Pressable style={{ backgroundColor: t.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space(4), paddingBottom: insets.bottom + space(4), gap: space(1) }}>
          {song && (
            <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'center', paddingBottom: space(3) }}>
              <Artwork song={song} size={52} radius={12} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.text, fontFamily: F[700], fontSize: 16 }} numberOfLines={1}>
                  {song.title}
                </Text>
                <Text style={{ color: t.muted }} numberOfLines={1}>
                  {song.artist ?? 'Unknown artist'}
                </Text>
              </View>
            </View>
          )}
          {items.map(([icon, label, action]) => (
            <Pressable
              key={label}
              onPress={() => {
                onClose();
                action();
              }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3.5), paddingVertical: space(3.5), paddingHorizontal: space(2), borderRadius: radius.md, backgroundColor: pressed ? t.raised : 'transparent' })}
            >
              <Ionicons name={icon} size={21} color={t.text} />
              <Text style={{ color: t.text, fontSize: 16, fontFamily: F[500] }}>{label}</Text>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
