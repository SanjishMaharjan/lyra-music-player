import { router, useLocalSearchParams } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCollection } from '../../collections';
import { useMusic } from '../../music';
import { addToQueue, playNext, playSongs, shuffleAll, usePlayer } from '../../player';
import type { Song } from '../../services/library';
import { useStore } from '../../store';
import { Artwork } from '../../ui/Artwork';
import { Button, EmptyState, IconButton, formatDuration, totalLength } from '../../ui/components';
import { Equalizer } from '../../ui/Equalizer';
import { NameDialog, Sheet, SheetItem, openAddToPlaylist, toast } from '../../ui/overlays';
import { PlaylistArt } from '../../ui/PlaylistArt';
import { Text } from '../../ui/Text';
import { F, radius, space, useTheme } from '../../ui/theme';

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const col = useCollection(id);
  const kind = col.kind;
  const ids = col.ids;
  const playlist = useMusic((s) => s.playlists.find((p) => p.id === id));
  const music = useMusic();
  const songsAll = useStore((s) => s.songs);
  const byId = useMemo(() => new Map(songsAll.map((s) => [s.id, s])), [songsAll]);
  // keep the playlist index alongside each song so remove/move target the right entry
  const entries = useMemo(() => ids.map((sid, i) => ({ i, song: byId.get(sid) })).filter((e): e is { i: number; song: Song } => !!e.song), [ids, byId]);
  const songs = useMemo(() => entries.map((e) => e.song), [entries]);
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [songMenu, setSongMenu] = useState<{ song: Song; i: number } | null>(null);

  const name = col.name;
  const missing = ids.length - entries.length;

  if (kind === 'user' && !playlist) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space(3) }}>
        <Text style={{ color: t.muted }}>This playlist was deleted.</Text>
        <Button label="Back" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  const removeAt = (i: number, song: Song) => {
    if (kind === 'liked') music.toggleLike(song.id);
    else if (kind === 'user') music.removeFromPlaylist(id, i);
  };

  const header = (
    <View style={{ gap: space(5), paddingBottom: space(4) }}>
      <View style={{ flexDirection: 'row', gap: space(4), alignItems: 'flex-end' }}>
        <PlaylistArt kind={kind} songs={songs} size={132} name={name} />
        <View style={{ flex: 1, gap: space(1) }}>
          <Text style={{ color: t.text, fontSize: 28, lineHeight: 32, fontFamily: F[800], letterSpacing: -0.8 }} numberOfLines={3}>
            {name}
          </Text>
          {kind === 'mix' && <Text style={{ color: t.accent, fontSize: 13.5, fontFamily: F[600] }}>New picks every day, from what you like and play</Text>}
          {kind === 'added' && <Text style={{ color: t.accent, fontSize: 13.5, fontFamily: F[600] }}>New on your phone in the last 45 days</Text>}
          <Text style={{ color: t.muted, fontSize: 14 }}>
            {songs.length} song{songs.length === 1 ? '' : 's'}
            {songs.length ? `, ${totalLength(songs)}` : ''}
          </Text>
        </View>
      </View>
      {songs.length > 0 && (
        <View style={{ flexDirection: 'row', gap: space(2.5) }}>
          <Button
            style={{ flex: 1 }}
            label="Play"
            icon="play"
            onPress={() => {
              usePlayer.setState({ shuffle: false });
              playSongs(songs, 0, name);
            }}
          />
          <Button style={{ flex: 1 }} variant="secondary" label="Shuffle" icon="shuffle" onPress={() => shuffleAll(songs, name)} />
        </View>
      )}
      {kind === 'user' && (
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <Button small variant="secondary" icon="add" label="Add songs" onPress={() => router.push({ pathname: '/playlist/add', params: { id } })} />
          {songs.length > 1 && (
            <Button small variant={editing ? 'primary' : 'secondary'} icon={editing ? 'checkmark' : 'swap-vertical'} label={editing ? 'Done' : 'Reorder'} onPress={() => setEditing(!editing)} />
          )}
        </View>
      )}
      {missing > 0 && (
        <Text style={{ color: t.faint, fontSize: 13 }}>
          {missing} song{missing === 1 ? ' is' : 's are'} no longer in your music folder.
        </Text>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: insets.top + space(1), paddingHorizontal: space(2), flexDirection: 'row', alignItems: 'center' }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <View style={{ flex: 1 }} />
        {kind === 'user' && <IconButton icon="ellipsis-horizontal" label="Playlist options" onPress={() => setMenu(true)} />}
        {kind === 'recent' && songs.length > 0 && (
          <Button small variant="ghost" label="Clear" onPress={() => Alert.alert('Clear recently played?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: music.clearRecent }])} />
        )}
      </View>

      <FlatList
        data={entries}
        keyExtractor={(e) => `${e.i}:${e.song.id}`}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingHorizontal: space(4), paddingBottom: insets.bottom + space(8) }}
        getItemLayout={(_, i) => ({ length: 62, offset: 62 * i, index: i })}
        ListEmptyComponent={
          kind === 'liked' ? (
            <EmptyState icon="heart-outline" title="No liked songs yet" body="Tap the heart in the player to save songs you love here." />
          ) : kind === 'recent' ? (
            <EmptyState icon="time-outline" title="Nothing played yet" body="Songs you play show up here." />
          ) : kind === 'added' ? (
            <EmptyState icon="sparkles-outline" title="No new songs lately" body="Songs you download or copy to your phone show up here after the next scan." />
          ) : kind === 'mix' || kind === 'genre' ? (
            <EmptyState icon="musical-notes-outline" title="Nothing here yet" body="Play a few songs and come back." />
          ) : (
            <EmptyState icon="musical-notes-outline" title="This playlist is empty" body="Add songs from your library to get started." action={<Button label="Add songs" icon="add" onPress={() => router.push({ pathname: '/playlist/add', params: { id } })} />} />
          )
        }
        renderItem={({ item, index }) => (
          <Row
            song={item.song}
            editing={editing}
            first={index === 0}
            last={index === entries.length - 1}
            onPlay={() => playSongs(songs, index, name)}
            onMenu={() => setSongMenu({ song: item.song, i: item.i })}
            onUp={() => music.movePlaylistSong(id, item.i, item.i - 1)}
            onDown={() => music.movePlaylistSong(id, item.i, item.i + 1)}
          />
        )}
      />

      <Sheet visible={menu} onClose={() => setMenu(false)} title={name}>
        <SheetItem icon="add" label="Add songs" onPress={() => (setMenu(false), router.push({ pathname: '/playlist/add', params: { id } }))} />
        <SheetItem icon="list" label="Add all to queue" onPress={() => (setMenu(false), songs.forEach(addToQueue), toast(`Queued ${songs.length} songs`))} />
        <SheetItem icon="pencil" label="Rename" onPress={() => (setMenu(false), setRenaming(true))} />
        <SheetItem
          icon="trash-outline"
          label="Delete playlist"
          danger
          onPress={() => {
            setMenu(false);
            Alert.alert(`Delete “${name}”?`, 'The songs stay in your library.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  router.back();
                  music.deletePlaylist(id);
                  toast(`Deleted ${name}`, 'trash');
                },
              },
            ]);
          }}
        />
      </Sheet>

      <Sheet visible={!!songMenu} onClose={() => setSongMenu(null)} title={songMenu?.song.title}>
        {songMenu && (
          <>
            <SheetItem icon="play-skip-forward-outline" label="Play next" onPress={() => (playNext(songMenu.song), setSongMenu(null), toast('Playing next'))} />
            <SheetItem icon="list-outline" label="Add to queue" onPress={() => (addToQueue(songMenu.song), setSongMenu(null), toast('Added to queue'))} />
            <SheetItem icon="add-circle-outline" label="Add to another playlist" onPress={() => (setSongMenu(null), openAddToPlaylist([songMenu.song.id]))} />
            <SheetItem icon="create-outline" label="Edit song info" onPress={() => (setSongMenu(null), router.push({ pathname: '/edit/[id]', params: { id: songMenu.song.key } }))} />
            {(kind === 'liked' || kind === 'user') && (
              <SheetItem icon="remove-circle-outline" label={kind === 'liked' ? 'Remove from liked songs' : 'Remove from this playlist'} danger onPress={() => (removeAt(songMenu.i, songMenu.song), setSongMenu(null))} />
            )}
          </>
        )}
      </Sheet>

      <NameDialog
        visible={renaming}
        title="Rename playlist"
        initial={name}
        confirm="Rename"
        onCancel={() => setRenaming(false)}
        onSubmit={(n) => {
          music.renamePlaylist(id, n);
          setRenaming(false);
        }}
      />
    </View>
  );
}

const Row = memo(function Row({
  song,
  editing,
  first,
  last,
  onPlay,
  onMenu,
  onUp,
  onDown,
}: {
  song: Song;
  editing: boolean;
  first: boolean;
  last: boolean;
  onPlay: () => void;
  onMenu: () => void;
  onUp: () => void;
  onDown: () => void;
}) {
  const t = useTheme();
  const isCurrent = usePlayer((s) => s.queue[s.index] === song.id);
  const playing = usePlayer((s) => s.queue[s.index] === song.id && s.playing);
  return (
    <Pressable
      onPress={editing ? undefined : onPlay}
      onLongPress={editing ? undefined : onMenu}
      style={({ pressed }) => ({ height: 62, flexDirection: 'row', alignItems: 'center', gap: space(3), borderRadius: radius.md, backgroundColor: pressed && !editing ? t.surface : 'transparent' })}
    >
      <View>
        <Artwork song={song} size={46} radius={9} />
        {isCurrent && (
          <View style={{ position: 'absolute', inset: 0, borderRadius: 9, backgroundColor: 'rgba(10,6,24,0.55)', alignItems: 'center', justifyContent: 'center' }}>
            <Equalizer playing={playing} color={t.accent} />
          </View>
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: isCurrent ? t.accent : t.text, fontSize: 15.5, fontFamily: F[600] }} numberOfLines={1}>
          {song.title}
        </Text>
        <Text style={{ color: t.muted, fontSize: 13 }} numberOfLines={1}>
          {song.artist ?? 'Unknown artist'}
        </Text>
      </View>
      {editing ? (
        <>
          <IconButton icon="arrow-up" size={20} tint={first ? t.border : t.text} label={`Move ${song.title} up`} onPress={() => !first && onUp()} />
          <IconButton icon="arrow-down" size={20} tint={last ? t.border : t.text} label={`Move ${song.title} down`} onPress={() => !last && onDown()} />
        </>
      ) : (
        <>
          <Text style={{ color: t.faint, fontSize: 12.5, fontVariant: ['tabular-nums'] }}>{formatDuration(song.duration)}</Text>
          <IconButton icon="ellipsis-vertical" size={18} tint={t.faint} label={`Options for ${song.title}`} onPress={onMenu} />
        </>
      )}
    </Pressable>
  );
});

