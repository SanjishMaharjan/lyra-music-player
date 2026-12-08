import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { View } from 'react-native';
import type { Song } from '../services/library';
import { Artwork } from './Artwork';
import { Text } from './Text';
import { F, tintFor, useTheme, type Theme } from './theme';

export type PlaylistKind = 'liked' | 'recent' | 'user' | 'genre' | 'added' | 'mix';

/** Built-ins get a symbol tile; user playlists show a 2×2 grid of their first songs. */
export function PlaylistArt({ kind, songs, size, name }: { kind: PlaylistKind; songs: Song[]; size: number; name?: string }) {
  const t = useTheme();
  const r = Math.round(size * 0.18);
  if (kind === 'genre') {
    const [a, b] = tintFor(name ?? 'genre');
    return (
      <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: r, padding: size * 0.1, justifyContent: 'flex-end' }}>
        <Text style={{ color: '#fff', fontSize: Math.max(13, size * 0.16), lineHeight: Math.max(15, size * 0.18), fontFamily: F[800] }} numberOfLines={2}>
          {name}
        </Text>
      </LinearGradient>
    );
  }
  if (kind === 'mix' && songs.length >= 4) {
    // mosaic with an amber band, so it reads as "made for you"
    const half = size / 2;
    return (
      <View style={{ width: size, height: size, borderRadius: r, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {songs.slice(0, 4).map((s) => (
            <Artwork key={s.id} song={s} size={half} radius={0} />
          ))}
        </View>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: t.accent, paddingVertical: size * 0.04, alignItems: 'center' }}>
          <Ionicons name="sunny" size={size * 0.14} color={t.accentInk} />
        </View>
      </View>
    );
  }
  if (kind !== 'user' || songs.length === 0) {
    const [a, b, icon] = tile(kind, t);
    return (
      <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: r, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={size * 0.42} color={kind === 'liked' || kind === 'mix' ? t.accentInk : '#fff'} />
      </LinearGradient>
    );
  }
  if (songs.length < 4) return <Artwork song={songs[0]} size={size} radius={r} />;
  const half = size / 2;
  return (
    <View style={{ width: size, height: size, borderRadius: r, overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap' }}>
      {songs.slice(0, 4).map((s) => (
        <Artwork key={s.id} song={s} size={half} radius={0} />
      ))}
    </View>
  );
}

function tile(kind: PlaylistKind, t: Theme): [string, string, 'heart' | 'time' | 'musical-notes' | 'sparkles' | 'sunny'] {
  if (kind === 'liked') return [t.accent, '#FF7A59', 'heart'];
  if (kind === 'recent') return ['#7C6BFF', '#3A2D8F', 'time'];
  if (kind === 'added') return ['#2FCB9E', '#16675A', 'sparkles'];
  if (kind === 'mix') return [t.accent, '#C46A1C', 'sunny'];
  return [t.raised, t.border, 'musical-notes'];
}
