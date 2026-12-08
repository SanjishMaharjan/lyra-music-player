import { router } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UNKNOWN_GENRE, genreId, genresOf } from '../../collections';
import { useStore } from '../../store';
import { IconButton } from '../../ui/components';
import { PlaylistArt } from '../../ui/PlaylistArt';
import { Text } from '../../ui/Text';
import { F, radius, space, useTheme } from '../../ui/theme';

export default function GenresTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const songs = useStore((s) => s.songs);
  const genres = useMemo(() => genresOf(songs), [songs]);
  const tile = (width - space(3) * 2 - space(3)) / 2;
  const unknown = genres.find((g) => g.name === UNKNOWN_GENRE)?.songs.length ?? 0;

  return (
    <FlatList
      data={genres}
      keyExtractor={(g) => g.name}
      numColumns={2}
      columnWrapperStyle={{ gap: space(3) }}
      contentContainerStyle={{ paddingTop: insets.top + space(4), paddingHorizontal: space(3), paddingBottom: space(6), gap: space(4) }}
      ListHeaderComponent={
        <View style={{ paddingHorizontal: space(1), gap: space(1), paddingBottom: space(1) }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.text, fontSize: 34, fontFamily: F[800], letterSpacing: -1 }}>Genres</Text>
              <Text style={{ color: t.muted, fontSize: 14 }}>
                {genres.length - (unknown ? 1 : 0)} genres across {songs.length} songs
              </Text>
            </View>
            <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
          </View>
          {unknown > songs.length / 2 && songs.length > 0 && (
            <Text style={{ color: t.faint, fontSize: 13, lineHeight: 19, marginTop: space(2) }}>
              Most of your songs have no genre in their file. Long-press a song and choose Edit song info to add one.
            </Text>
          )}
        </View>
      }
      renderItem={({ item }) => (
        <Pressable
          onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: genreId(item.name) } })}
          style={({ pressed }) => ({ width: tile, gap: space(2), opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}
          accessibilityLabel={`${item.name}, ${item.songs.length} songs`}
        >
          {item.name === UNKNOWN_GENRE ? (
            <View style={{ width: tile, height: tile, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: t.border, padding: space(3), justifyContent: 'flex-end' }}>
              <Text style={{ color: t.muted, fontSize: 17, fontFamily: F[700] }}>No genre</Text>
            </View>
          ) : (
            <PlaylistArt kind="genre" name={item.name} songs={item.songs} size={tile} />
          )}
          <Text style={{ color: t.muted, fontSize: 13, paddingHorizontal: space(0.5) }}>
            {item.songs.length} song{item.songs.length === 1 ? '' : 's'}
          </Text>
        </Pressable>
      )}
    />
  );
}
