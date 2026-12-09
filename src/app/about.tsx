import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Image, Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AUTHOR } from '../author';
import { Card, IconButton, SectionTitle, type IconName } from '../ui/components';
import { Text } from '../ui/Text';
import { F, radius, space, useTheme } from '../ui/theme';


const FEATURES: { group: string; items: [IconName, string, string][] }[] = [
  {
    group: 'Player',
    items: [
      ['play-circle-outline', 'Background playback', 'Keeps playing with the screen off, with lock-screen and notification controls'],
      ['shuffle', 'Shuffle, repeat and a queue', 'Play next, add to queue, reorder what’s up next'],
      ['git-merge-outline', 'Crossfade', 'The end of each song fades into the next; 0 to 12 seconds'],
      ['moon-outline', 'Sleep timer', '15 to 60 minutes, or stop at the end of a song'],
      ['image-outline', 'Cover art', 'Read straight from your song files'],
    ],
  },
  {
    group: 'Lyrics',
    items: [
      ['musical-notes-outline', 'Guitar chords', 'Chords in time with the song, with finger diagrams, transpose and capo'],
      ['text-outline', 'Synced lyrics', 'The current line lights up as the song plays; tap any line to jump there'],
      ['sparkles-outline', 'Find lyrics for your whole library', 'Matches from LRCLIB by title, artist and length'],
      ['globe-outline', 'Web fallback', 'Pull lyrics from any page when LRCLIB doesn’t have the song'],
      ['document-text-outline', 'Works with Mi Music', 'Saves .lrc files beside your songs, so other players show them too'],
    ],
  },
  {
    group: 'Library',
    items: [
      ['phone-portrait-outline', 'All your music', 'Every song on your phone, not just one folder'],
      ['sunny-outline', 'Today’s mix', 'Fresh suggestions every day from what you like and play'],
      ['sparkles-outline', 'Recently added', 'New downloads, right at the top'],
      ['pricetags-outline', 'Genres', 'Browse your library by genre'],
      ['create-outline', 'Edit song info and covers', 'Title, artist, album, genre and cover art, saved into MP3 and FLAC files'],
      ['albums-outline', 'Playlists', 'Create, rename, reorder; plus Liked songs and Recently played'],
      ['search-outline', 'Fast search and sorting', 'By title, artist or folder'],
      ['shield-checkmark-outline', 'Careful with your files', 'Edits only what you ask, keeps a copy first, and never deletes music'],
    ],
  },
];

export default function About() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version ?? '';

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: insets.top + space(1), paddingHorizontal: space(2) }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space(5), paddingBottom: insets.bottom + space(10), gap: space(7) }}>
        {/* wordmark */}
        <View style={{ gap: space(1), paddingTop: space(2) }}>
          <Text style={{ color: t.accent, fontSize: 64, lineHeight: 68, fontFamily: F[800], letterSpacing: -3 }}>Lyra</Text>
          <Text style={{ color: t.text, fontSize: 18, lineHeight: 26, fontFamily: F[500], maxWidth: 320 }}>
            A music player for the songs on your phone, with lyrics that keep time.
          </Text>
          <Text style={{ color: t.faint, fontSize: 13 }}>Version {version}</Text>
        </View>

        {/* about me */}
        <View>
          <SectionTitle>Made by</SectionTitle>
          <Card style={{ gap: space(4) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3.5) }}>
              <Image source={{ uri: AUTHOR.avatar }} style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: t.raised }} accessibilityIgnoresInvertColors />
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.text, fontSize: 19, fontFamily: F[800] }}>{AUTHOR.name}</Text>
                <Text style={{ color: t.muted, fontSize: 14 }}>Software developer, Nepal</Text>
              </View>
            </View>
            <Text style={{ color: t.text, fontSize: 15, lineHeight: 23 }}>
              I build apps with React and React Native, and I’m interested in AI and computer vision. I made Lyra because I wanted the
              lyrics for my own music collection to just show up, in time, without streaming anything.
            </Text>
            <LinkRow icon="logo-github" title="GitHub" subtitle="github.com/SanjishMaharjan" url={AUTHOR.github} />
            <LinkRow icon="code-slash" title="Source code" subtitle="Lyra on GitHub" url={AUTHOR.repo} />
          </Card>
        </View>

        {/* features */}
        {FEATURES.map((g) => (
          <View key={g.group}>
            <SectionTitle>{g.group}</SectionTitle>
            <View style={{ gap: space(4) }}>
              {g.items.map(([icon, title, body]) => (
                <View key={title} style={{ flexDirection: 'row', gap: space(3.5) }}>
                  <View style={{ width: 36, height: 36, borderRadius: radius.sm, backgroundColor: t.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={icon} size={19} color={t.accent} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: t.text, fontSize: 15.5, fontFamily: F[700] }}>{title}</Text>
                    <Text style={{ color: t.muted, fontSize: 13.5, lineHeight: 19 }}>{body}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ))}

        {/* credits */}
        <View style={{ gap: space(1.5) }}>
          <SectionTitle>Thanks to</SectionTitle>
          <Pressable onPress={() => Linking.openURL('https://lrclib.net')}>
            <Text style={{ color: t.muted, lineHeight: 21 }}>
              <Text style={{ color: t.text, fontFamily: F[600] }}>LRCLIB</Text>, the free community lyrics database
            </Text>
          </Pressable>
          <Text style={{ color: t.muted, lineHeight: 21 }}>
            <Text style={{ color: t.text, fontFamily: F[600] }}>Bricolage Grotesque</Text> typeface, and Expo / React Native
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function LinkRow({ icon, title, subtitle, url }: { icon: IconName; title: string; subtitle: string; url: string }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => Linking.openURL(url)}
      accessibilityRole="link"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), borderRadius: radius.md, backgroundColor: pressed ? t.border : t.raised })}
    >
      <Ionicons name={icon} size={22} color={t.text} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text, fontFamily: F[700] }}>{title}</Text>
        <Text style={{ color: t.muted, fontSize: 12.5 }}>{subtitle}</Text>
      </View>
      <Ionicons name="open-outline" size={18} color={t.muted} />
    </Pressable>
  );
}
