import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { normalize } from '../lib/match';
import { songKey } from '../lib/names';
import { pickMusicFolder, type Song } from '../services/library';
import { statusOf, useStore } from '../store';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  IconButton,
  ProgressBar,
  StatusBadge,
  formatDuration,
} from '../ui/components';
import { radius, space, useTheme } from '../ui/theme';

type Filter = 'all' | 'missing' | 'review' | 'done';

export default function Home() {
  const rootUri = useStore((s) => s.rootUri);
  return rootUri ? <Library /> : <Onboarding />;
}

function Onboarding() {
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
  };

  return (
    <View style={{ flex: 1, paddingTop: insets.top + space(10), paddingBottom: insets.bottom + space(6), paddingHorizontal: space(6) }}>
      <View style={{ flex: 1, justifyContent: 'center', gap: space(5) }}>
        <View style={{ width: 84, height: 84, borderRadius: 26, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-8deg' }] }}>
          <Ionicons name="musical-notes" size={42} color="#fff" />
        </View>
        <Text style={{ color: t.text, fontSize: 38, fontWeight: '900', letterSpacing: -1, lineHeight: 42 }}>
          Lyrics for{'\n'}every song{'\n'}you own.
        </Text>
        <Text style={{ color: t.muted, fontSize: 16, lineHeight: 24 }}>
          Pick your music folder. Lyrics Finder looks up each song, lets you check the match, and saves a
          <Text style={{ color: t.text, fontWeight: '700' }}> .lrc </Text>
          file beside it — Mi Music shows it automatically, synced line by line.
        </Text>
        <View style={{ gap: space(3), marginTop: space(2) }}>
          {[
            ['folder-open-outline', 'Only reads your songs — never changes them'],
            ['sparkles-outline', 'Synced lyrics from LRCLIB, web search as backup'],
            ['eye-outline', 'You approve anything uncertain before saving'],
          ].map(([icon, text]) => (
            <View key={text} style={{ flexDirection: 'row', gap: space(3), alignItems: 'center' }}>
              <Ionicons name={icon as any} size={20} color={t.accent} />
              <Text style={{ color: t.text, fontSize: 14.5, flex: 1 }}>{text}</Text>
            </View>
          ))}
        </View>
      </View>
      <Button label="Choose music folder" icon="folder-open" onPress={pick} loading={busy} />
      <Text style={{ color: t.faint, fontSize: 12.5, textAlign: 'center', marginTop: space(3) }}>
        Tip: choose the “Music” folder (or wherever your songs live).
      </Text>
    </View>
  );
}

function Library() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { songs, pending, missing, rootName, scanning, scanProgress, batch, lastScan } = useStore(
    useShallow((s) => ({
      songs: s.songs,
      pending: s.pending,
      missing: s.missing,
      rootName: s.rootName,
      scanning: s.scanning,
      scanProgress: s.scanProgress,
      batch: s.batch,
      lastScan: s.lastScan,
    })),
  );
  const scan = useStore((s) => s.scan);
  const findAll = useStore((s) => s.findAll);
  const cancelBatch = useStore((s) => s.cancelBatch);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    // rescan on open if stale (> 10 min) — picks up new downloads
    if (!lastScan || Date.now() - lastScan > 10 * 60 * 1000) scan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = useMemo(() => {
    const c = { all: songs.length, done: 0, review: 0, missing: 0 };
    for (const s of songs) {
      const st = statusOf(s, { pending, missing });
      if (st === 'has') c.done++;
      else if (st === 'found') c.review++;
      else c.missing++;
    }
    return c;
  }, [songs, pending, missing]);

  const visible = useMemo(() => {
    const q = normalize(query);
    return songs.filter((s) => {
      const st = statusOf(s, { pending, missing });
      if (filter === 'done' && st !== 'has') return false;
      if (filter === 'review' && st !== 'found') return false;
      if (filter === 'missing' && (st === 'has' || st === 'found')) return false;
      if (q && !normalize(`${s.title} ${s.artist ?? ''} ${s.fileName}`).includes(q)) return false;
      return true;
    });
  }, [songs, pending, missing, filter, query]);

  const coverage = counts.all ? counts.done / counts.all : 0;
  const toFind = songs.filter((s) => !s.lrcUri && !pending[s.id]).length;

  const header = (
    <View style={{ gap: space(4), paddingBottom: space(3) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontSize: 32, fontWeight: '900', letterSpacing: -0.8 }}>Lyrics</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="folder" size={13} color={t.muted} />
            <Text style={{ color: t.muted, fontSize: 13.5 }} numberOfLines={1}>
              {rootName} · {songs.length} songs
            </Text>
          </View>
        </View>
        <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
      </View>

      {/* Coverage / action card */}
      <Card style={{ gap: space(3.5) }}>
        {scanning ? (
          <View style={{ gap: space(2) }}>
            <Text style={{ color: t.text, fontWeight: '800', fontSize: 16 }}>Scanning your music…</Text>
            <Text style={{ color: t.muted, fontSize: 13 }} numberOfLines={1}>
              {scanProgress?.songs ?? 0} songs in {scanProgress?.folders ?? 0} folders
              {scanProgress?.current ? ` · ${scanProgress.current}` : ''}
            </Text>
            <ProgressBar value={0.35} color={t.faint} />
          </View>
        ) : batch.running ? (
          <View style={{ gap: space(2.5) }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={{ color: t.text, fontWeight: '800', fontSize: 16 }}>Finding lyrics…</Text>
              <Text style={{ color: t.muted, fontWeight: '700' }}>
                {batch.done}/{batch.total}
              </Text>
            </View>
            <ProgressBar value={batch.total ? batch.done / batch.total : 0} />
            <BatchStats />
            <Button label="Stop" variant="secondary" small icon="stop" onPress={cancelBatch} style={{ alignSelf: 'flex-start' }} />
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(4) }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ color: t.text, fontSize: 28, fontWeight: '900' }}>
                  {Math.round(coverage * 100)}%
                  <Text style={{ color: t.muted, fontSize: 14, fontWeight: '600' }}> have lyrics</Text>
                </Text>
                <ProgressBar value={coverage} color={t.green} height={8} />
              </View>
            </View>
            {batch.total > 0 && <BatchStats />}
            {toFind > 0 ? (
              <Button label={`Find lyrics for ${toFind} song${toFind === 1 ? '' : 's'}`} icon="sparkles" onPress={findAll} />
            ) : counts.review > 0 ? (
              <Button label={`Review ${counts.review} match${counts.review === 1 ? '' : 'es'}`} icon="eye" onPress={() => setFilter('review')} />
            ) : songs.length ? (
              <Text style={{ color: t.green, fontWeight: '700' }}>All songs have lyrics 🎉</Text>
            ) : null}
          </>
        )}
      </Card>

      {/* Search */}
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, borderRadius: radius.pill, borderWidth: 1, borderColor: t.border, paddingHorizontal: space(4) }}>
        <Ionicons name="search" size={18} color={t.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search songs, artists"
          placeholderTextColor={t.faint}
          style={{ flex: 1, color: t.text, paddingVertical: space(3), paddingHorizontal: space(2.5), fontSize: 15 }}
        />
        {!!query && <IconButton icon="close-circle" size={18} label="Clear" tint={t.muted} onPress={() => setQuery('')} />}
      </View>

      <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
        <Chip label="All" count={counts.all} active={filter === 'all'} onPress={() => setFilter('all')} />
        <Chip label="Missing" count={counts.missing} active={filter === 'missing'} onPress={() => setFilter('missing')} />
        <Chip label="To review" count={counts.review} active={filter === 'review'} onPress={() => setFilter('review')} />
        <Chip label="Done" count={counts.done} active={filter === 'done'} onPress={() => setFilter('done')} />
      </View>
    </View>
  );

  return (
    <FlatList
      data={visible}
      keyExtractor={(s) => s.id}
      renderItem={({ item }) => <SongRow song={item} />}
      ListHeaderComponent={header}
      ListEmptyComponent={
        scanning ? undefined : songs.length ? (
          <EmptyState icon="filter" title="Nothing here" body="No songs match this filter or search." />
        ) : (
          <EmptyState
            icon="musical-note"
            title="No songs found"
            body="This folder has no mp3, m4a, flac, ogg, opus, wav or aac files. Try choosing another folder in Settings."
          />
        )
      }
      contentContainerStyle={{ paddingTop: insets.top + space(4), paddingBottom: insets.bottom + space(8), paddingHorizontal: space(4) }}
      ItemSeparatorComponent={() => <View style={{ height: space(1.5) }} />}
      refreshControl={<RefreshControl refreshing={false} onRefresh={scan} tintColor={t.accent} colors={[t.accent]} />}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={20}
      windowSize={11}
    />
  );
}

function BatchStats() {
  const t = useTheme();
  const b = useStore((s) => s.batch);
  const items: [string, number, string][] = [
    ['Saved', b.saved, t.green],
    ['To review', b.review, t.amber],
    ['Not found', b.missing, t.red],
  ];
  if (b.failed) items.push(['Errors', b.failed, t.muted]);
  return (
    <View style={{ gap: space(2) }}>
    <View style={{ flexDirection: 'row', gap: space(4), flexWrap: 'wrap' }}>
      {items.map(([label, n, color]) => (
        <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
          <Text style={{ color: t.muted, fontSize: 13 }}>
            <Text style={{ color: t.text, fontWeight: '800' }}>{n}</Text> {label}
          </Text>
        </View>
      ))}
    </View>
    {b.failed > 0 && b.lastError ? (
      <Text style={{ color: t.muted, fontSize: 12.5 }}>
        Last error: {b.lastError}. Songs with errors are tried again next time you tap Find.
      </Text>
    ) : null}
    </View>
  );
}

function SongRow({ song }: { song: Song }) {
  const t = useTheme();
  const status = useStore((s) => statusOf(song, s));
  const pending = useStore((s) => s.pending[song.id]);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/song/[id]', params: { id: songKey(song.id) } })}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space(3),
        padding: space(3),
        borderRadius: radius.md,
        backgroundColor: pressed ? t.raised : t.surface,
      })}
    >
      <StatusBadge status={status} compact />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: t.text, fontSize: 15.5, fontWeight: '700' }} numberOfLines={1}>
          {song.title}
        </Text>
        <Text style={{ color: t.muted, fontSize: 13 }} numberOfLines={1}>
          {[song.artist ?? 'Unknown artist', formatDuration(song.duration)].filter(Boolean).join(' · ')}
          {pending ? `  ·  ${pending.synced ? 'synced' : pending.instrumental ? 'instrumental' : 'plain'} match` : ''}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={t.faint} />
    </Pressable>
  );
}
