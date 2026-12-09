import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Linking, Pressable, ScrollView, Switch, View } from 'react-native';
import { Text, TextInput } from '../ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { AUTHOR } from '../author';
import { checkServer } from '../services/chords';
import { pickMusicFolder, requestMusicPermission } from '../services/library';
import { useStore, type ThemePref } from '../store';
import { Button, Card, IconButton, SectionTitle, type IconName } from '../ui/components';
import { F, radius, space, useTheme } from '../ui/theme';

export default function Settings() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const roots = useStore((s) => s.roots);
  const songs = useStore((s) => s.songs.length);
  const scanning = useStore((s) => s.scanning);
  const addRoot = useStore((s) => s.addRoot);
  const removeRoot = useStore((s) => s.removeRoot);
  const scan = useStore((s) => s.scan);
  const reset = useStore((s) => s.reset);

  const addFolder = async () => {
    const dir = await pickMusicFolder();
    if (!dir) return;
    addRoot(dir);
    scan();
  };

  const toggleWholePhone = async (on: boolean) => {
    if (on && !(await requestMusicPermission())) {
      Alert.alert('Music access is off', 'Allow “Music and audio” for Lyra in Android Settings to include every song on your phone.');
      return;
    }
    update({ wholePhone: on });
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
          <SectionTitle>Library</SectionTitle>
          <Card style={{ padding: 0 }}>
            <Row
              icon="phone-portrait-outline"
              title="All music on this phone"
              subtitle={settings.wholePhone ? `${songs} songs from every folder` : 'Off: only the folders below'}
              right={<Switch value={settings.wholePhone} onValueChange={toggleWholePhone} trackColor={{ true: t.accent }} thumbColor="#fff" />}
            />
            <Divider />
            <Row
              icon="cut-outline"
              title="Hide short clips"
              subtitle="Skip ringtones and voice notes under 30 seconds"
              right={
                <Switch
                  value={settings.minDuration > 0}
                  onValueChange={(v) => {
                    update({ minDuration: v ? 30 : 0 });
                    scan();
                  }}
                  trackColor={{ true: t.accent }}
                  thumbColor="#fff"
                />
              }
            />
            <Divider />
            <Row
              icon="refresh"
              title={scanning ? 'Rescanning…' : 'Rescan now'}
              subtitle="Find new songs and lyrics files. Runs in the background."
              onPress={scanning ? undefined : scan}
            />
          </Card>
        </View>

        <View>
          <SectionTitle>Folders for lyrics and editing</SectionTitle>
          <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19, marginTop: -space(1), marginBottom: space(2.5) }}>
            Lyra saves .lrc files and edits song info only inside folders you add here. Songs elsewhere keep their lyrics inside Lyra.
          </Text>
          <Card style={{ padding: 0 }}>
            {roots.map((r) => (
              <View key={r.uri}>
                <Row
                  icon="folder"
                  title={r.name}
                  right={
                    <IconButton
                      icon="close"
                      size={18}
                      tint={t.faint}
                      label={`Remove ${r.name}`}
                      onPress={() =>
                        Alert.alert(`Remove ${r.name}?`, 'Lyra stops saving lyrics there. No files are deleted.', [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Remove', style: 'destructive', onPress: () => (removeRoot(r.uri), scan()) },
                        ])
                      }
                    />
                  }
                />
                <Divider />
              </View>
            ))}
            <Row icon="add" title="Add a folder" subtitle="e.g. Music, Download" onPress={addFolder} />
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
            <View style={{ padding: space(4), gap: space(3) }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
                <Ionicons name="git-merge-outline" size={20} color={t.accent} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: t.text, fontFamily: F[700], fontSize: 15 }}>Crossfade</Text>
                  <Text style={{ color: t.muted, fontSize: 12.5 }}>
                    {settings.crossfade ? `The end of each song fades into the next over ${settings.crossfade} seconds` : 'Off: songs change with a clean cut'}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), paddingLeft: space(8) }}>
                {[0, 2, 4, 6, 8, 10, 12].map((sec) => (
                  <Pressable
                    key={sec}
                    onPress={() => update({ crossfade: sec })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: settings.crossfade === sec }}
                    style={{
                      minWidth: 44,
                      paddingVertical: space(2),
                      paddingHorizontal: space(3),
                      borderRadius: radius.pill,
                      alignItems: 'center',
                      backgroundColor: settings.crossfade === sec ? t.accent : t.raised,
                    }}
                  >
                    <Text style={{ color: settings.crossfade === sec ? t.accentInk : t.text, fontFamily: F[700], fontSize: 13.5 }}>{sec === 0 ? 'Off' : `${sec}s`}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <Divider />
            <Row icon="moon-outline" title="Sleep timer" subtitle="Open the player and tap ⋯ to set one" />
          </Card>
        </View>

        <ChordSettings />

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

function ChordSettings() {
  const t = useTheme();
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const [server, setServer] = useState(settings.chordServer);
  const [token, setToken] = useState(settings.chordToken);
  const [status, setStatus] = useState<'idle' | 'checking' | 'ok' | 'fail'>('idle');
  const [engine, setEngine] = useState<string | undefined>();

  const save = () => update({ chordServer: server.trim(), chordToken: token.trim() });
  const test = async () => {
    save();
    setStatus('checking');
    const r = await checkServer();
    setEngine(r.engine);
    setStatus(r.ok ? 'ok' : 'fail');
  };
  const input = { color: t.text, fontSize: 15, backgroundColor: t.raised, borderRadius: radius.md, paddingHorizontal: space(3.5), paddingVertical: space(3) };

  return (
    <View>
      <SectionTitle>Chords</SectionTitle>
      <Card style={{ gap: space(3) }}>
        <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>
          Lyra finds chords with a small chord server you run on your laptop or host for free (see server/README.md in the project).
        </Text>
        <TextInput
          value={server}
          onChangeText={setServer}
          onBlur={save}
          placeholder="Server address, e.g. http://192.168.1.20:8000"
          placeholderTextColor={t.faint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel="Chord server address"
          style={input}
        />
        <TextInput
          value={token}
          onChangeText={setToken}
          onBlur={save}
          placeholder="Access token (optional)"
          placeholderTextColor={t.faint}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          accessibilityLabel="Chord server access token"
          style={input}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
          <Button small variant="secondary" icon="pulse" label="Test connection" loading={status === 'checking'} disabled={!server.trim()} onPress={test} />
          {status === 'ok' && <Text style={{ color: t.green, flex: 1 }}>Connected{engine ? ` (${engine})` : ''}</Text>}
          {status === 'fail' && <Text style={{ color: t.red, flex: 1 }}>Can’t reach it. Same Wi-Fi? Server running?</Text>}
        </View>
      </Card>
      <Card style={{ padding: 0, marginTop: space(3) }}>
        <Row
          icon="text-outline"
          title="Show flats (B♭) instead of sharps (A♯)"
          right={<Switch value={settings.chordFlats} onValueChange={(v) => update({ chordFlats: v })} trackColor={{ true: t.accent }} thumbColor="#fff" />}
        />
      </Card>
    </View>
  );
}
