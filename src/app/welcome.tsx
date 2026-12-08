import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pickMusicFolder } from '../services/library';
import { useStore } from '../store';
import { Button } from '../ui/components';
import { Text } from '../ui/Text';
import { F, space, useTheme } from '../ui/theme';

export default function Welcome() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const setRoot = useStore((s) => s.setRoot);
  const scan = useStore((s) => s.scan);
  const [busy, setBusy] = useState(false);

  const pick = async () => {
    setBusy(true);
    const dir = await pickMusicFolder();
    setBusy(false);
    if (!dir) return;
    setRoot(dir.uri, dir.name);
    scan();
    router.replace('/');
  };

  return (
    <View style={{ flex: 1, paddingTop: insets.top + space(14), paddingBottom: insets.bottom + space(6), paddingHorizontal: space(6) }}>
      <View style={{ flex: 1, gap: space(6) }}>
        <Text style={{ color: t.text, fontSize: 22, fontFamily: F[800], letterSpacing: -0.5 }}>Lyra</Text>
        {/* stacked lyric lines: the last one lit, like the playing line */}
        <View style={{ gap: space(1) }}>
          {['Every song you own,', 'every word', 'in time.'].map((line, i) => (
            <Text
              key={line}
              style={{
                color: i === 2 ? t.accent : i === 1 ? t.text : t.faint,
                fontSize: 44,
                lineHeight: 48,
                letterSpacing: -1.5,
                fontFamily: F[800],
              }}
            >
              {line}
            </Text>
          ))}
        </View>
        <Text style={{ color: t.muted, fontSize: 17, lineHeight: 26, maxWidth: 340 }}>
          A music player for the songs on your phone. Lyra finds synced lyrics for your library and lights up each line as
          it’s sung.
        </Text>
        <View style={{ gap: space(3.5) }}>
          {(
            [
              ['play-circle-outline', 'Plays in the background, with lock-screen controls'],
              ['text-outline', 'Finds synced lyrics for your whole library'],
              ['shield-checkmark-outline', 'Never changes your song files'],
            ] as const
          ).map(([icon, text]) => (
            <View key={text} style={{ flexDirection: 'row', gap: space(3), alignItems: 'center' }}>
              <Ionicons name={icon} size={20} color={t.accent} />
              <Text style={{ color: t.text, fontSize: 15, flex: 1 }}>{text}</Text>
            </View>
          ))}
        </View>
      </View>
      <Button label="Choose your music folder" icon="folder-open" onPress={pick} loading={busy} />
      <Text style={{ color: t.faint, fontSize: 13, textAlign: 'center', marginTop: space(3) }}>
        Pick the folder your songs are in, such as Music.
      </Text>
    </View>
  );
}
