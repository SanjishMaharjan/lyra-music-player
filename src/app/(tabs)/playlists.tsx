import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ADDED, MIX, useCollection } from '../../collections';
import { LIKED, RECENT, useMusic } from '../../music';
import type { Song } from '../../services/library';
import { useStore } from '../../store';
import { Button, IconButton, totalLength } from '../../ui/components';
import { NameDialog, toast } from '../../ui/overlays';
import { PlaylistArt, type PlaylistKind } from '../../ui/PlaylistArt';
import { Text } from '../../ui/Text';
import { F, radius, space, useTheme } from '../../ui/theme';

export default function PlaylistsTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const playlists = useMusic((s) => s.playlists);
  const liked = useMusic((s) => s.liked);
  const recent = useMusic((s) => s.recent);
  const create = useMusic((s) => s.createPlaylist);
  const songs = useStore((s) => s.songs);
  const byId = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const resolve = (ids: string[]) => ids.map((id) => byId.get(id)).filter(Boolean) as Song[];
  const [naming, setNaming] = useState(false);

  const mix = useCollection(MIX);
  const added = useCollection(ADDED);
  const rows: { id: string; name: string; kind: PlaylistKind; songs: Song[] }[] = [
    { id: MIX, name: 'Today’s mix', kind: 'mix', songs: mix.songs },
    ...(added.songs.length ? [{ id: ADDED, name: 'Recently added', kind: 'added' as const, songs: added.songs }] : []),
    { id: LIKED, name: 'Liked songs', kind: 'liked', songs: resolve(liked) },
    { id: RECENT, name: 'Recently played', kind: 'recent', songs: resolve(recent) },
    ...playlists.map((p) => ({ id: p.id, name: p.name, kind: 'user' as const, songs: resolve(p.songIds) })),
  ];

  return (
    <>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ paddingTop: insets.top + space(4), paddingHorizontal: space(3), paddingBottom: space(6) }}
        ListHeaderComponent={
          <View style={{ gap: space(4), paddingBottom: space(4), paddingHorizontal: space(1) }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.text, fontSize: 34, fontFamily: F[800], letterSpacing: -1 }}>Playlists</Text>
                <Text style={{ color: t.muted, fontSize: 14 }}>
                  {playlists.length === 0 ? 'Make your first one below' : `${playlists.length} of yours`}
                </Text>
              </View>
              <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
            </View>
            <Button label="New playlist" icon="add" onPress={() => setNaming(true)} />
          </View>
        }
        renderItem={({ item, index }) => (
          <>
            {index === rows.length - playlists.length && playlists.length > 0 && (
              <Text style={{ color: t.muted, fontSize: 15, fontFamily: F[700], paddingHorizontal: space(2), paddingTop: space(5), paddingBottom: space(2) }}>Your playlists</Text>
            )}
            <Pressable
              onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: item.id } })}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3.5), padding: space(2), borderRadius: radius.md, backgroundColor: pressed ? t.surface : 'transparent' })}
            >
              <PlaylistArt kind={item.kind} songs={item.songs} size={60} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: t.text, fontSize: 16.5, fontFamily: F[700] }} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={{ color: t.muted, fontSize: 13 }}>
                  {item.songs.length === 0 ? 'Empty' : `${item.songs.length} song${item.songs.length === 1 ? '' : 's'}, ${totalLength(item.songs)}`}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={t.faint} />
            </Pressable>
          </>
        )}
        ListFooterComponent={
          playlists.length === 0 ? (
            <View style={{ padding: space(5), marginTop: space(4), borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: t.border, gap: space(2) }}>
              <Text style={{ color: t.text, fontSize: 16, fontFamily: F[700] }}>No playlists yet</Text>
              <Text style={{ color: t.muted, lineHeight: 21 }}>
                Tap New playlist, or long-press any song and choose Add to playlist. Tap the heart in the player to fill Liked songs.
              </Text>
            </View>
          ) : undefined
        }
      />
      <NameDialog
        visible={naming}
        title="New playlist"
        confirm="Create"
        onCancel={() => setNaming(false)}
        onSubmit={(name) => {
          const id = create(name);
          setNaming(false);
          toast(`Created ${name}`);
          router.push({ pathname: '/playlist/add', params: { id } });
        }}
      />
    </>
  );
}
