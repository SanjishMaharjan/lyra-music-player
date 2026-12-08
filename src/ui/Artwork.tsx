import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { Image, View, type StyleProp, type ViewStyle } from 'react-native';
import { useArtwork } from '../services/artwork';
import type { Song } from '../services/library';
import { tintFor } from './theme';

/** Embedded cover art, or a gradient tile derived from the song so every track looks distinct. */
export const Artwork = memo(function Artwork({
  song,
  size,
  radius = 10,
  priority,
  style,
}: {
  song: Song | undefined;
  size: number;
  radius?: number;
  priority?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const uri = useArtwork(song, priority);
  const box = { width: size, height: size, borderRadius: radius, overflow: 'hidden' as const };
  if (uri) {
    return (
      <View style={[box, style]}>
        <Image source={{ uri }} style={{ width: size, height: size }} fadeDuration={150} />
      </View>
    );
  }
  const [a, b] = tintFor(song?.key ?? 'x');
  return (
    <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[box, { alignItems: 'center', justifyContent: 'center' }, style]}>
      <Ionicons name="musical-note" size={size * 0.38} color="rgba(255,255,255,0.85)" />
    </LinearGradient>
  );
});
