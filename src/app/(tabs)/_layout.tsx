import { Ionicons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { useEffect } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../store';
import { MiniPlayer } from '../../ui/MiniPlayer';
import { Text } from '../../ui/Text';
import { F, space, useTheme, type Theme } from '../../ui/theme';
import type { IconName } from '../../ui/components';

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const onboarded = useStore((s) => s.onboarded);

  // quietly pick up new downloads when you come back to the app
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const { lastScan, scanning, scan } = useStore.getState();
      if (state === 'active' && !scanning && (!lastScan || Date.now() - lastScan > 15 * 60 * 1000)) scan();
    });
    return () => sub.remove();
  }, []);

  if (!onboarded) return <Redirect href="/welcome" />;

  return (
    <Tabs style={{ flex: 1, backgroundColor: t.bg }}>
      <TabSlot style={{ flex: 1 }} />
      <MiniPlayer />
      <TabList
        style={{
          flexDirection: 'row',
          backgroundColor: t.bg,
          borderTopWidth: 1,
          borderTopColor: t.border,
          paddingBottom: insets.bottom,
        }}
      >
        <TabTrigger name="index" href="/" asChild>
          <TabButton icon="musical-notes" label="Songs" t={t} />
        </TabTrigger>
        <TabTrigger name="genres" href="/genres" asChild>
          <TabButton icon="pricetags" label="Genres" t={t} />
        </TabTrigger>
        <TabTrigger name="playlists" href="/playlists" asChild>
          <TabButton icon="albums" label="Playlists" t={t} />
        </TabTrigger>
        <TabTrigger name="lyrics" href="/lyrics" asChild>
          <TabButton icon="text" label="Lyrics" t={t} />
        </TabTrigger>
      </TabList>
    </Tabs>
  );
}

function TabButton({ icon, label, isFocused, t, ref: _ref, ...props }: TabTriggerSlotProps & { icon: IconName; label: string; t: Theme }) {
  const color = isFocused ? t.accent : t.faint;
  return (
    <Pressable {...props} accessibilityRole="tab" accessibilityState={{ selected: isFocused }} style={{ flex: 1, alignItems: 'center', paddingTop: space(2.5), paddingBottom: space(2), gap: 3 }}>
      <Ionicons name={isFocused ? icon : (`${icon}-outline` as IconName)} size={22} color={color} />
      <Text style={{ color, fontSize: 12, fontFamily: isFocused ? F[700] : F[500] }}>{label}</Text>
      <View style={{ position: 'absolute', top: 0, width: 28, height: 3, borderRadius: 2, backgroundColor: isFocused ? t.accent : 'transparent' }} />
    </Pressable>
  );
}
