import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { next, togglePlay, usePlayer } from '../player';
import { useStore } from '../store';
import { Artwork } from './Artwork';
import { Text } from './Text';
import { F, radius, space, useTheme } from './theme';

/** Docked above the tab bar while something is queued. Tap to open Now Playing. */
export function MiniPlayer() {
  const t = useTheme();
  const id = usePlayer((s) => s.queue[s.index]);
  const playing = usePlayer((s) => s.playing);
  const song = useStore((s) => (id ? s.songs.find((x) => x.id === id) : undefined));
  if (!song) return null;

  return (
    <Pressable
      onPress={() => router.push('/player')}
      accessibilityLabel={`Now playing ${song.title}. Open player`}
      style={{
        marginHorizontal: space(2.5),
        marginBottom: space(2),
        backgroundColor: t.raised,
        borderRadius: radius.md,
        overflow: 'hidden',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(2), paddingRight: space(1) }}>
        <Artwork song={song} size={44} radius={10} priority />
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontFamily: F[700], fontSize: 14.5 }} numberOfLines={1}>
            {song.title}
          </Text>
          <Text style={{ color: t.muted, fontSize: 12.5 }} numberOfLines={1}>
            {song.artist ?? 'Unknown artist'}
          </Text>
        </View>
        <Pressable onPress={togglePlay} hitSlop={8} accessibilityLabel={playing ? 'Pause' : 'Play'} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={playing ? 'pause' : 'play'} size={26} color={t.text} />
        </Pressable>
        <Pressable onPress={next} hitSlop={8} accessibilityLabel="Next song" style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="play-forward" size={22} color={t.text} />
        </Pressable>
      </View>
      <MiniProgress />
    </Pressable>
  );
}

/** Isolated so twice-a-second position updates only re-render this bar. */
function MiniProgress() {
  const t = useTheme();
  const ratio = usePlayer((s) => (s.duration ? Math.min(1, s.position / s.duration) : 0));
  return (
    <View style={{ height: 2, backgroundColor: t.border }}>
      <View style={{ height: 2, width: `${ratio * 100}%`, backgroundColor: t.accent }} />
    </View>
  );
}

