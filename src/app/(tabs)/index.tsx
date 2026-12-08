import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalize } from '../../lib/match';
import { SORTS, ago, sortSongs } from '../../lib/sort';
import { ADDED, MIX, recentlyAdded, useCollection } from '../../collections';
import { useMusic } from '../../music';
import { PlaylistArt } from '../../ui/PlaylistArt';
import { addToQueue, playNext, playSongs, shuffleAll, usePlayer } from '../../player';
import { openAddToPlaylist, toast } from '../../ui/overlays';
import type { Song } from '../../services/library';
import { useStore } from '../../store';
import { Artwork } from '../../ui/Artwork';
import { Button, Chip, EmptyState, IconButton, formatDuration, type IconName } from '../../ui/components';
import { Equalizer } from '../../ui/Equalizer';
import { ScanBanner } from '../../ui/ScanBanner';
import { AccessPrompt } from '../../ui/AccessPrompt';
import { Text, TextInput } from '../../ui/Text';
import { F, radius, space, useTheme } from '../../ui/theme';

const ROW = 64;
const EMPTY: Record<string, number> = {};

export default function SongsTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const songs = useStore((s) => s.songs);
  const scanning = useStore((s) => s.scanning);
  const lastScan = useStore((s) => s.lastScan);
  const scan = useStore((s) => s.scan);
  const sort = useStore((s) => s.settings.songSort);
  const desc = useStore((s) => s.settings.songSortDesc);
  const update = useStore((s) => s.updateSettings);
  // play stats only matter for the play-based orders; avoid re-sorting on every song otherwise
  const needsStats = sort === 'played' || sort === 'recent';
  const playCounts = useMusic((s) => (needsStats ? s.playCounts : EMPTY));
  const lastPlayed = useMusic((s) => (needsStats ? s.lastPlayed : EMPTY));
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

  const sorted = useMemo(() => sortSongs(songs, sort, desc, { playCounts, lastPlayed }), [songs, sort, desc, playCounts, lastPlayed]);

  const visible = useMemo(() => (q ? sorted.filter((s) => searchIndex.get(s.id)!.includes(q)) : sorted), [sorted, q, searchIndex]);

  const play = useCallback((song: Song) => playSongs(visible, visible.indexOf(song), q ? 'Search' : 'Songs'), [visible, q]);

  const header = (
    <View style={{ gap: space(4), paddingBottom: space(3) }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontSize: 34, fontFamily: F[800], letterSpacing: -1 }}>Songs</Text>
          <Text style={{ color: t.muted, fontSize: 14 }}>
            {songs.length} songs
          </Text>
        </View>
        {scanning ? (
          <View style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={t.accent} />
          </View>
        ) : (
          <IconButton icon="refresh" label="Rescan music" onPress={scan} />
        )}
        <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
      </View>

      <ScanBanner />
      <AccessPrompt />

      <ForYou />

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

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: space(2) }}>
          {SORTS.map((o) => (
            <Chip key={o.key} label={o.label} active={sort === o.key} onPress={() => update({ songSort: o.key, songSortDesc: sort === o.key ? desc : o.desc })} />
          ))}
        </ScrollView>
        <Pressable
          onPress={() => update({ songSortDesc: !desc })}
          accessibilityLabel={desc ? 'Sorted descending. Switch to ascending' : 'Sorted ascending. Switch to descending'}
          style={({ pressed }) => ({ width: 40, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.raised : t.surface })}
        >
          <Ionicons name={desc ? 'arrow-down' : 'arrow-up'} size={18} color={t.text} />
        </Pressable>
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
            <EmptyState icon="musical-note" title="No songs found yet" body="Allow access to your music, or add the folder your songs are in, from Settings." />
          )
        }
        getItemLayout={(_, i) => ({ length: ROW, offset: ROW * i, index: i })}
        contentContainerStyle={{ paddingTop: insets.top + space(4), paddingBottom: space(4), paddingHorizontal: space(3) }}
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
      // native ripple: instant touch feedback without a JS re-render
      android_ripple={{ color: t.raised, foreground: false }}
      unstable_pressDelay={0}
      style={{ height: ROW, flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(1.5), borderRadius: radius.md, overflow: 'hidden' }}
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
      <SortMeta song={song} />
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
        ['create-outline', 'Edit song info', () => router.push({ pathname: '/edit/[id]', params: { id: song.key } })],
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

/** Today's mix + Recently added, side by side at the top of Songs. */
function ForYou() {
  const t = useTheme();
  const mix = useCollection(MIX);
  const songs = useStore((s) => s.songs);
  const added = useMemo(() => recentlyAdded(songs), [songs]);
  if (songs.length < 8) return null;
  const card = (id: string, kind: 'mix' | 'added', title: string, sub: string, list: Song[]) => (
    <Pressable
      key={id}
      onPress={() => router.push({ pathname: '/playlist/[id]', params: { id } })}
      style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(2), borderRadius: radius.md, backgroundColor: pressed ? t.raised : t.surface })}
    >
      <PlaylistArt kind={kind} songs={list} size={54} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text, fontFamily: F[700], fontSize: 14.5 }} numberOfLines={1}>
          {title}
        </Text>
        <Text style={{ color: t.muted, fontSize: 12.5 }} numberOfLines={1}>
          {sub}
        </Text>
      </View>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', gap: space(2.5) }}>
      {card(MIX, 'mix', 'Today’s mix', `${mix.songs.length} picks for you`, mix.songs)}
      {added.length > 0 && card(ADDED, 'added', 'Recently added', `${added.length} new`, added)}
    </View>
  );
}

/** Right-hand detail that matches the current order: plays, last played, date added, or length. */
const SortMeta = memo(function SortMeta({ song }: { song: Song }) {
  const t = useTheme();
  const sort = useStore((s) => s.settings.songSort);
  const plays = useMusic((s) => (sort === 'played' ? (s.playCounts[song.id] ?? 0) : 0));
  const last = useMusic((s) => (sort === 'recent' ? s.lastPlayed[song.id] : undefined));
  const text =
    sort === 'played'
      ? plays
        ? `${plays} play${plays === 1 ? '' : 's'}`
        : ''
      : sort === 'recent'
        ? last
          ? ago(last)
          : ''
        : sort === 'added'
          ? song.addedAt
            ? ago(song.addedAt)
            : ''
          : formatDuration(song.duration);
  return <Text style={{ color: t.faint, fontSize: 12.5, fontVariant: ['tabular-nums'] }}>{text}</Text>;
});
