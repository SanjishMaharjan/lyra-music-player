import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Alert, Linking, Pressable, ScrollView, Switch, View } from 'react-native';
import { Text } from '../ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { AUTHOR } from '../author';
import { pickMusicFolder } from '../services/library';
import { useStore, type ThemePref } from '../store';
import { Card, IconButton, SectionTitle, type IconName } from '../ui/components';
import { F, radius, space, useTheme } from '../ui/theme';

export default function Settings() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const rootName = useStore((s) => s.rootName);
  const songs = useStore((s) => s.songs.length);
  const setRoot = useStore((s) => s.setRoot);
  const scan = useStore((s) => s.scan);
  const reset = useStore((s) => s.reset);

  const changeFolder = async () => {
    const dir = await pickMusicFolder();
    if (!dir) return;
    setRoot(dir.uri, dir.name);
    router.back();
    scan();
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: insets.top + space(1), paddingHorizontal: space(2), flexDirection: 'row', alignItems: 'center' }}>
        <IconButton icon="chevron-down" label="Close" onPress={() => router.back()} />
        <Text style={{ color: t.text, fontSize: 20, fontFamily: F[800], marginLeft: space(1) }}>Settings</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: space(4), paddingBottom: insets.bottom + space(10), gap: space(6) }}>
        <View>
          <SectionTitle>Music folder</SectionTitle>
          <Card style={{ padding: 0 }}>
            <Row icon="folder" title={rootName ?? 'None'} subtitle={`${songs} songs`} />
            <Divider />
            <Row icon="refresh" title="Rescan folder" subtitle="Pick up new songs and .lrc files" onPress={() => { scan(); router.back(); }} />
            <Divider />
            <Row icon="swap-horizontal" title="Choose a different folder" onPress={changeFolder} />
          </Card>
        </View>

        <View>
          <SectionTitle>Player</SectionTitle>
          <Card style={{ padding: 0 }}>
            <Row
              icon="phone-portrait-outline"
              title="Keep playing in the background"
              subtitle={settings.backgroundPlay ? 'Music keeps going with the screen off or in other apps' : 'Music pauses when you leave the app'}
              right={<Switch value={settings.backgroundPlay} onValueChange={(v) => update({ backgroundPlay: v })} trackColor={{ true: t.accent }} thumbColor="#fff" />}
            />
            <Divider />
            <Row icon="moon-outline" title="Sleep timer" subtitle="Open the player and tap ⋯ to set one" />
          </Card>
        </View>

        <View>
          <SectionTitle>Finding lyrics</SectionTitle>
          <Card style={{ padding: 0 }}>
            <Row
              icon="time-outline"
              title="Prefer synced lyrics"
              subtitle="Lines scroll with the song in Mi Music"
              right={<Switch value={settings.preferSynced} onValueChange={(v) => update({ preferSynced: v })} trackColor={{ true: t.accent }} thumbColor="#fff" />}
            />
            <Divider />
            <Row
              icon="flash-outline"
              title="Auto-save confident matches"
              subtitle="When title, artist and length all match. Others wait for your review."
              right={<Switch value={settings.autoSave} onValueChange={(v) => update({ autoSave: v })} trackColor={{ true: t.accent }} thumbColor="#fff" />}
            />
            <Divider />
            <Row
              icon="copy-outline"
              title="Replace existing .lrc without asking"
              subtitle="Off: you’ll be asked first"
              right={<Switch value={settings.overwrite} onValueChange={(v) => update({ overwrite: v })} trackColor={{ true: t.red }} thumbColor="#fff" />}
            />
          </Card>
        </View>

        <View>
          <SectionTitle>Appearance</SectionTitle>
          <View style={{ flexDirection: 'row', backgroundColor: t.surface, borderRadius: radius.pill, padding: 4, borderWidth: 1, borderColor: t.border }}>
            {(['system', 'light', 'dark'] as ThemePref[]).map((p) => (
              <Pressable
                key={p}
                onPress={() => update({ theme: p })}
                style={{ flex: 1, paddingVertical: space(2.5), borderRadius: radius.pill, backgroundColor: settings.theme === p ? t.text : 'transparent', alignItems: 'center' }}
              >
                <Text style={{ color: settings.theme === p ? t.bg : t.text, fontFamily: F[700], textTransform: 'capitalize' }}>{p}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View>
          <SectionTitle>About</SectionTitle>
          <Card style={{ padding: 0 }}>
            <Row icon="musical-notes" title="About Lyra" subtitle={`Version ${Constants.expoConfig?.version ?? ''}, features and credits`} onPress={() => router.push('/about')} />
            <Divider />
            <Row icon="logo-github" title={`Made by ${AUTHOR.name}`} subtitle="github.com/SanjishMaharjan" onPress={() => Linking.openURL(AUTHOR.github)} />
            <Divider />
            <Row icon="heart-outline" title="Lyrics by LRCLIB" subtitle="Free, community-run lyrics database" onPress={() => Linking.openURL('https://lrclib.net')} />
            <Divider />
            <Row
              icon="trash-bin-outline"
              title="Forget folder & cache"
              subtitle="Your songs and .lrc files stay on the phone"
              danger
              onPress={() =>
                Alert.alert('Forget everything?', 'The app will forget your folder and search results. No files are deleted.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Forget', style: 'destructive', onPress: () => { reset(); router.back(); } },
                ])
              }
            />
          </Card>
        </View>
      </ScrollView>
    </View>
  );
}

function Row({ icon, title, subtitle, right, onPress, danger }: { icon: IconName; title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; danger?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(4), backgroundColor: pressed ? t.raised : 'transparent', borderRadius: radius.lg })}
    >
      <Ionicons name={icon} size={20} color={danger ? t.red : t.accent} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: danger ? t.red : t.text, fontFamily: F[700], fontSize: 15 }}>{title}</Text>
        {subtitle && <Text style={{ color: t.muted, fontSize: 12.5 }}>{subtitle}</Text>}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={t.faint} /> : null)}
    </Pressable>
  );
}

function Divider() {
  const t = useTheme();
  return <View style={{ height: 1, backgroundColor: t.border, marginLeft: space(13) }} />;
}
