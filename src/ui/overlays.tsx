import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { useMusic } from '../music';
import { useStore } from '../store';
import { Artwork } from './Artwork';
import { Button, type IconName } from './components';
import { Text, TextInput } from './Text';
import { F, radius, space, useTheme } from './theme';

// ---------- global overlay state (one host each, mounted in the root layout) ----------
interface Overlays {
  toast: { id: number; text: string; icon?: IconName } | null;
  addTo: string[] | null; // song ids waiting for a playlist
}
const useOverlays = create<Overlays>(() => ({ toast: null, addTo: null }));

export function toast(text: string, icon: IconName = 'checkmark-circle') {
  useOverlays.setState({ toast: { id: Date.now(), text, icon } });
}
export function openAddToPlaylist(songIds: string[]) {
  useOverlays.setState({ addTo: songIds });
}

// ---------- bottom sheet ----------
export function Sheet({ visible, onClose, children, title }: { visible: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(8,5,20,0.55)' }} accessibilityLabel="Close" />
      <View style={{ maxHeight: '80%', backgroundColor: t.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: space(3), paddingBottom: insets.bottom + space(3) }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: t.border, marginBottom: space(2) }} />
        {title && <Text style={{ color: t.text, fontSize: 20, fontFamily: F[800], paddingHorizontal: space(5), paddingBottom: space(2) }}>{title}</Text>}
        {children}
      </View>
    </Modal>
  );
}

export function SheetItem({ icon, label, onPress, danger, right }: { icon: IconName; label: string; onPress: () => void; danger?: boolean; right?: ReactNode }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3.5), paddingVertical: space(3.5), paddingHorizontal: space(5), backgroundColor: pressed ? t.raised : 'transparent' })}
    >
      <Ionicons name={icon} size={21} color={danger ? t.red : t.text} />
      <Text style={{ flex: 1, color: danger ? t.red : t.text, fontSize: 16, fontFamily: F[500] }}>{label}</Text>
      {right}
    </Pressable>
  );
}

// ---------- name dialog (Android has no Alert.prompt) ----------
export function NameDialog({
  visible,
  title,
  initial = '',
  confirm,
  onCancel,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  initial?: string;
  confirm: string;
  onCancel: () => void;
  onSubmit: (name: string) => void;
}) {
  const t = useTheme();
  const [name, setName] = useState(initial);
  useEffect(() => {
    if (visible) setName(initial);
  }, [visible, initial]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: 'rgba(8,5,20,0.6)', justifyContent: 'center', padding: space(6) }}>
        <View style={{ backgroundColor: t.surface, borderRadius: radius.xl, padding: space(5), gap: space(4) }}>
          <Text style={{ color: t.text, fontSize: 20, fontFamily: F[800] }}>{title}</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            autoFocus
            placeholder="Playlist name"
            placeholderTextColor={t.faint}
            returnKeyType="done"
            maxLength={60}
            onSubmitEditing={() => name.trim() && onSubmit(name.trim())}
            style={{ color: t.text, fontSize: 17, backgroundColor: t.raised, borderRadius: radius.md, paddingHorizontal: space(4), paddingVertical: space(3.5) }}
          />
          <View style={{ flexDirection: 'row', gap: space(2), justifyContent: 'flex-end' }}>
            <Button label="Cancel" variant="ghost" small onPress={onCancel} />
            <Button label={confirm} small disabled={!name.trim()} onPress={() => onSubmit(name.trim())} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------- hosts ----------
export function OverlayHost() {
  return (
    <>
      <AddToPlaylistHost />
      <ToastHost />
    </>
  );
}

function AddToPlaylistHost() {
  const t = useTheme();
  const ids = useOverlays((s) => s.addTo);
  const playlists = useMusic((s) => s.playlists);
  const add = useMusic((s) => s.addToPlaylist);
  const create = useMusic((s) => s.createPlaylist);
  const firstSong = useStore((s) => (ids?.length === 1 ? s.songs.find((x) => x.id === ids[0]) : undefined));
  const [naming, setNaming] = useState(false);
  const close = () => useOverlays.setState({ addTo: null });
  const count = ids?.length ?? 0;

  return (
    <>
      <Sheet visible={!!ids && !naming} onClose={close} title={count === 1 ? 'Add to playlist' : `Add ${count} songs to playlist`}>
        {firstSong && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(5), paddingBottom: space(2) }}>
            <Artwork song={firstSong} size={40} radius={8} />
            <Text style={{ color: t.muted, flex: 1 }} numberOfLines={1}>
              {firstSong.title}
            </Text>
          </View>
        )}
        <ScrollView>
          <SheetItem icon="add-circle-outline" label="New playlist" onPress={() => setNaming(true)} />
          {playlists.map((p) => {
            const already = count === 1 && p.songIds.includes(ids![0]);
            return (
              <SheetItem
                key={p.id}
                icon="musical-notes-outline"
                label={p.name}
                right={<Text style={{ color: t.faint }}>{already ? 'Added' : `${p.songIds.length}`}</Text>}
                onPress={() => {
                  const n = add(p.id, ids!);
                  close();
                  toast(n ? `Added to ${p.name}` : `Already in ${p.name}`, n ? 'checkmark-circle' : 'information-circle');
                }}
              />
            );
          })}
        </ScrollView>
      </Sheet>
      <NameDialog
        visible={!!ids && naming}
        title="New playlist"
        confirm="Create"
        onCancel={() => setNaming(false)}
        onSubmit={(name) => {
          create(name, ids ?? []);
          setNaming(false);
          close();
          toast(`Created ${name}`);
        }}
      />
    </>
  );
}

function ToastHost() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const current = useOverlays((s) => s.toast);
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!current) return;
    y.setValue(0);
    Animated.sequence([
      Animated.spring(y, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 6 }),
      Animated.delay(2200),
      Animated.timing(y, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start(({ finished }) => finished && useOverlays.setState({ toast: null }));
  }, [current, y]);
  if (!current) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={{
        position: 'absolute',
        left: space(5),
        right: space(5),
        top: insets.top + space(3),
        opacity: y,
        transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }],
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2.5), backgroundColor: t.text, borderRadius: radius.pill, paddingVertical: space(3), paddingHorizontal: space(4.5), alignSelf: 'center' }}>
        <Ionicons name={current.icon ?? 'checkmark-circle'} size={18} color={t.dark ? '#12A266' : t.green} />
        <Text style={{ color: t.bg, fontFamily: F[600], fontSize: 14.5 }}>{current.text}</Text>
      </View>
    </Animated.View>
  );
}
