import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { memo, useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalize } from '../../lib/match';
import { useMusic } from '../../music';
import type { Song } from '../../services/library';
import { useStore } from '../../store';
import { Artwork } from '../../ui/Artwork';
import { Button, IconButton } from '../../ui/components';
import { toast } from '../../ui/overlays';
import { Text, TextInput } from '../../ui/Text';
import { F, radius, space, useTheme } from '../../ui/theme';

/** Multi-select songs to add to a playlist. */
export default function AddSongs() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const playlist = useMusic((s) => s.playlists.find((p) => p.id === id));
  const add = useMusic((s) => s.addToPlaylist);
  const songs = useStore((s) => s.songs);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const q = normalize(useDeferredValue(query));
  const already = useMemo(() => new Set(playlist?.songIds ?? []), [playlist]);
  const index = useMemo(() => new Map(songs.map((s) => [s.id, normalize(`${s.title} ${s.artist ?? ''}`)])), [songs]);
  const visible = useMemo(() => {
    const list = q ? songs.filter((s) => index.get(s.id)!.includes(q)) : songs;
    return [...list].sort((a, b) => a.title.localeCompare(b.title));
  }, [songs, q, index]);

  const toggle = (sid: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(sid)) next.delete(sid);
      else next.add(sid);
      return next;
    });

  if (!playlist) return null;
  const n = picked.size;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: insets.top + space(1), paddingHorizontal: space(2), flexDirection: 'row', alignItems: 'center', gap: space(1) }}>
        <IconButton icon="close" label="Cancel" onPress={() => router.back()} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontSize: 18, fontFamily: F[800] }}>Add songs</Text>
          <Text style={{ color: t.muted, fontSize: 13 }} numberOfLines={1}>
            to {playlist.name}
          </Text>
        </View>
      </View>
      <View style={{ margin: space(4), marginBottom: space(2), flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, borderRadius: radius.pill, paddingHorizontal: space(4) }}>
        <Ionicons name="search" size={18} color={t.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search your songs"
          placeholderTextColor={t.faint}
          style={{ flex: 1, color: t.text, paddingVertical: space(3), paddingHorizontal: space(2.5), fontSize: 15 }}
        />
      </View>
      <FlatList
        data={visible}
        keyExtractor={(s) => s.id}
        getItemLayout={(_, i) => ({ length: 60, offset: 60 * i, index: i })}
        contentContainerStyle={{ paddingHorizontal: space(3), paddingBottom: space(28) }}
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => <PickRow song={item} checked={picked.has(item.id)} inPlaylist={already.has(item.id)} onToggle={toggle} />}
        removeClippedSubviews
      />
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space(4), paddingBottom: insets.bottom + space(4), backgroundColor: t.bg, borderTopWidth: 1, borderColor: t.border }}>
        <Button
          label={n ? `Add ${n} song${n === 1 ? '' : 's'}` : 'Select songs to add'}
          icon="add"
          disabled={!n}
          onPress={() => {
            const added = add(id, [...picked]);
            toast(`Added ${added} song${added === 1 ? '' : 's'} to ${playlist.name}`);
            router.back();
          }}
        />
      </View>
    </View>
  );
}

const PickRow = memo(function PickRow({ song, checked, inPlaylist, onToggle }: { song: Song; checked: boolean; inPlaylist: boolean; onToggle: (id: string) => void }) {
  const t = useTheme();
  return (
    <Pressable
      disabled={inPlaylist}
      onPress={() => onToggle(song.id)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: checked || inPlaylist, disabled: inPlaylist }}
      style={({ pressed }) => ({ height: 60, flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(1.5), borderRadius: radius.md, backgroundColor: pressed ? t.surface : 'transparent', opacity: inPlaylist ? 0.5 : 1 })}
    >
      <Artwork song={song} size={44} radius={9} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text, fontFamily: F[600], fontSize: 15 }} numberOfLines={1}>
          {song.title}
        </Text>
        <Text style={{ color: t.muted, fontSize: 12.5 }} numberOfLines={1}>
          {inPlaylist ? 'Already in this playlist' : (song.artist ?? 'Unknown artist')}
        </Text>
      </View>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          borderWidth: 2,
          borderColor: checked || inPlaylist ? t.accent : t.faint,
          backgroundColor: checked || inPlaylist ? t.accent : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {(checked || inPlaylist) && <Ionicons name="checkmark" size={15} color={t.accentInk} />}
      </View>
    </Pressable>
  );
});
