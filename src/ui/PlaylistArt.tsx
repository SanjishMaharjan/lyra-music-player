import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { View } from 'react-native';
import type { Song } from '../services/library';
import { Artwork } from './Artwork';
import { useTheme, type Theme } from './theme';

export type PlaylistKind = 'liked' | 'recent' | 'user';

/** Built-ins get a symbol tile; user playlists show a 2×2 grid of their first songs. */
export function PlaylistArt({ kind, songs, size }: { kind: PlaylistKind; songs: Song[]; size: number }) {
  const t = useTheme();
  const r = Math.round(size * 0.18);
  if (kind !== 'user' || songs.length === 0) {
    const [a, b, icon] = tile(kind, t);
    return (
      <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: r, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={size * 0.42} color={kind === 'liked' ? t.accentInk : '#fff'} />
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

function tile(kind: PlaylistKind, t: Theme): [string, string, 'heart' | 'time' | 'musical-notes'] {
  if (kind === 'liked') return [t.accent, '#FF7A59', 'heart'];
  if (kind === 'recent') return ['#7C6BFF', '#3A2D8F', 'time'];
  return [t.raised, t.border, 'musical-notes'];
}
