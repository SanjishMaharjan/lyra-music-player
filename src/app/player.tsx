import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, FlatList, Linking, Modal, PanResponder, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMusic } from '../music';
import { cycleRepeat, next, previous, removeFromQueue, seekTo, setSleepTimer, skipTo, toggleShuffle, togglePlay, usePlayer } from '../player';
import { Sheet, SheetItem, openAddToPlaylist, toast } from '../ui/overlays';
import { readLrc, type Song } from '../services/library';
import { useStore } from '../store';
import { useChords } from '../services/chords';
import { Artwork } from '../ui/Artwork';
import { ChordStage } from '../ui/ChordStage';
import { Button, IconButton, formatDuration } from '../ui/components';
import { Equalizer } from '../ui/Equalizer';
import { LyricsView } from '../ui/LyricsView';
import { Text } from '../ui/Text';
import { F, radius, space, tintFor, useTheme } from '../ui/theme';

export default function NowPlaying() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const id = usePlayer((s) => s.queue[s.index]);
  const source = usePlayer((s) => s.source);
  const song = useStore((s) => (id ? s.songs.find((x) => x.id === id) : undefined));
  const [lyrics, setLyrics] = useState<string | null>(null);
  const [mode, setMode] = useState<'art' | 'lyrics' | 'chords'>('art');
  const [queueOpen, setQueueOpen] = useState(false);
  const hasChords = useChords((st) => (song ? !!st.has[song.key] : false));
  const [moreOpen, setMoreOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const userPicked = useRef(false);

  // load lyrics for the current song; open on lyrics when the song has them
  useEffect(() => {
    let alive = true;
    setLyrics(null);
    if (song?.lrcUri) {
      readLrc(song.lrcUri)
        .then((txt) => {
          if (!alive) return;
          setLyrics(txt);
          if (!userPicked.current) setMode('lyrics');
        })
        .catch(() => {});
    } else if (!userPicked.current) setMode('art');
    return () => {
      alive = false;
    };
  }, [song?.id, song?.lrcUri]);

  // swipe down to close
  const drag = useRef(new Animated.Value(0)).current;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 14 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
        onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 140 || g.vy > 1.1) router.back();
          else Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
        },
      }),
    [drag],
  );

  if (!song) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space(4), padding: space(8) }}>
        <Text style={{ color: t.text, fontSize: 20, fontFamily: F[700] }}>Nothing is playing</Text>
        <Button label="Go to songs" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  const [tint] = tintFor(song.key);
  const artSize = Math.min(width - space(14), 380);
  const switchMode = (m: 'art' | 'lyrics' | 'chords') => {
    userPicked.current = true;
    setMode(m);
  };

  return (
    <Animated.View style={{ flex: 1, backgroundColor: t.bg, transform: [{ translateY: drag }] }}>
      <LinearGradient
        colors={[tint, t.bg]}
        locations={[0, 0.62]}
        style={{ position: 'absolute', inset: 0, opacity: t.dark ? 0.38 : 0.28 }}
        pointerEvents="none"
      />

      {/* top bar — also the drag handle */}
      <View {...pan.panHandlers} style={{ paddingTop: insets.top + space(1), paddingHorizontal: space(3), flexDirection: 'row', alignItems: 'center' }}>
        <IconButton icon="chevron-down" size={26} label="Close player" onPress={() => router.back()} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ color: t.muted, fontSize: 12.5 }}>Playing from</Text>
          <Text style={{ color: t.text, fontSize: 14, fontFamily: F[700] }}>{source}</Text>
        </View>
        <SleepBadge />
        <IconButton icon="ellipsis-horizontal" size={24} label="More options" onPress={() => setMoreOpen(true)} />
      </View>

      {/* stage */}
      <View style={{ flex: 1, paddingHorizontal: space(6) }}>
        {mode === 'art' ? (
          <View {...pan.panHandlers} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <BreathingArt song={song} size={artSize} />
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingTop: space(3) }}>
              <Pressable onPress={() => switchMode('art')} accessibilityLabel="Show album art">
                <Artwork song={song} size={52} radius={12} />
              </Pressable>
              <TitleBlock song={song} small />
              <LikeButton id={song.id} />
            </View>
            {mode === 'chords' ? <ChordStage song={song} lyrics={lyrics} /> : lyrics ? <StageLyrics text={lyrics} /> : <NoLyrics song={song} />}
          </View>
        )}
      </View>

      {/* controls */}
      <View style={{ paddingHorizontal: space(6), paddingBottom: insets.bottom + space(4), gap: space(4) }}>
        {mode === 'art' && (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space(3) }}>
            <View style={{ flex: 1 }}>
              <TitleBlock song={song} />
            </View>
            <LikeButton id={song.id} />
          </View>
        )}
        <Seekbar />
        <Controls />
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space(1.5) }}>
          <Pill icon="image-outline" label="Cover" active={mode === 'art'} onPress={() => switchMode('art')} />
          <Pill icon="text" label="Lyrics" active={mode === 'lyrics'} onPress={() => switchMode('lyrics')} dot={!!song.lrcUri} />
          <Pill icon="musical-notes" label="Chords" active={mode === 'chords'} onPress={() => switchMode('chords')} dot={hasChords} />
          <Pill icon="list" label="" a11y="Up next" active={false} onPress={() => setQueueOpen(true)} />
        </View>
      </View>

      <QueueSheet visible={queueOpen} onClose={() => setQueueOpen(false)} />

      <Sheet visible={moreOpen} onClose={() => setMoreOpen(false)} title={song.title}>
        <SheetItem icon="add-circle-outline" label="Add to playlist" onPress={() => (setMoreOpen(false), openAddToPlaylist([song.id]))} />
        <SheetItem icon="list" label="Up next" onPress={() => (setMoreOpen(false), setQueueOpen(true))} />
        <SheetItem icon="moon-outline" label="Sleep timer" onPress={() => (setMoreOpen(false), setSleepOpen(true))} />
        <SheetItem icon="create-outline" label="Edit song info" onPress={() => (setMoreOpen(false), router.push({ pathname: '/edit/[id]', params: { id: song.key } }))} />
        <SheetItem
          icon="logo-youtube"
          label="Open in YouTube Music"
          onPress={() => {
            setMoreOpen(false);
            Linking.openURL(`https://music.youtube.com/search?q=${encodeURIComponent(`${song.title} ${song.artist ?? ''}`.trim())}`);
          }}
        />
        <SheetItem
          icon="text-outline"
          label={song.lrcUri ? 'Change lyrics' : 'Find lyrics'}
          onPress={() => (setMoreOpen(false), router.push({ pathname: '/song/[id]', params: { id: song.key } }))}
        />
      </Sheet>

      <SleepSheet visible={sleepOpen} onClose={() => setSleepOpen(false)} />
    </Animated.View>
  );
}

function TitleBlock({ song, small }: { song: Song; small?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flex: small ? 1 : undefined, gap: 2 }}>
      <Text style={{ color: t.text, fontSize: small ? 18 : 26, fontFamily: F[800], letterSpacing: small ? -0.3 : -0.7 }} numberOfLines={small ? 1 : 2}>
        {song.title}
      </Text>
      <Text style={{ color: t.muted, fontSize: small ? 14 : 16.5 }} numberOfLines={1}>
        {song.artist ?? 'Unknown artist'}
        {song.album && !small ? `, ${song.album}` : ''}
      </Text>
    </View>
  );
}

/** Cover art that settles back slightly when paused. */
function BreathingArt({ song, size }: { song: Song; size: number }) {
  const playing = usePlayer((s) => s.playing);
  const scale = useRef(new Animated.Value(playing ? 1 : 0.9)).current;
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) scale.setValue(1);
      else Animated.spring(scale, { toValue: playing ? 1 : 0.9, useNativeDriver: true, speed: 14, bounciness: 6 }).start();
    });
  }, [playing, scale]);
  return (
    <Animated.View style={{ transform: [{ scale }], elevation: 18, shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 24, shadowOffset: { width: 0, height: 14 }, borderRadius: radius.xl }}>
      <Artwork song={song} size={size} radius={radius.xl} priority />
    </Animated.View>
  );
}

function StageLyrics({ text }: { text: string }) {
  const position = usePlayer((s) => s.position);
  return <LyricsView text={text} position={position} onSeek={seekTo} stage />;
}

function NoLyrics({ song }: { song: Song }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: space(4) }}>
      <Text style={{ color: t.faint, fontSize: 27, lineHeight: 33, fontFamily: F[800], letterSpacing: -0.4 }}>No lyrics saved for this song yet.</Text>
      <Button
        label="Find lyrics"
        icon="search"
        variant="secondary"
        style={{ alignSelf: 'flex-start' }}
        onPress={() => router.push({ pathname: '/song/[id]', params: { id: song.key } })}
      />
    </View>
  );
}

function Seekbar() {
  const t = useTheme();
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const [dragAt, setDragAt] = useState<number | null>(null);
  const width = useRef(1);
  const startX = useRef(0);
  const dur = useRef(0);
  dur.current = duration;

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          startX.current = e.nativeEvent.locationX;
          setDragAt(clamp(startX.current / width.current) * dur.current);
        },
        onPanResponderMove: (_, g) => setDragAt(clamp((startX.current + g.dx) / width.current) * dur.current),
        onPanResponderRelease: (_, g) => {
          seekTo(clamp((startX.current + g.dx) / width.current) * dur.current);
          setDragAt(null);
        },
        onPanResponderTerminate: () => setDragAt(null),
      }),
    [],
  );

  const shown = dragAt ?? position;
  const ratio = duration ? clamp(shown / duration) : 0;
  return (
    <View>
      <View
        {...responder.panHandlers}
        onLayout={(e) => (width.current = e.nativeEvent.layout.width || 1)}
        accessibilityRole="adjustable"
        accessibilityLabel="Song position"
        accessibilityValue={{ text: `${formatDuration(shown) || '0:00'} of ${formatDuration(duration)}` }}
        style={{ height: 28, justifyContent: 'center' }}
      >
        <View style={{ height: dragAt !== null ? 8 : 5, borderRadius: 4, backgroundColor: t.border, overflow: 'hidden' }}>
          <View style={{ width: `${ratio * 100}%`, height: '100%', backgroundColor: t.text }} />
        </View>
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: `${ratio * 100}%`, marginLeft: -8, width: 16, height: 16, borderRadius: 8, backgroundColor: t.text, transform: [{ scale: dragAt !== null ? 1.2 : 1 }] }}
        />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: t.muted, fontSize: 12.5, fontVariant: ['tabular-nums'] }}>{formatDuration(shown) || '0:00'}</Text>
        <Text style={{ color: t.muted, fontSize: 12.5, fontVariant: ['tabular-nums'] }}>-{formatDuration(Math.max(0, duration - shown)) || '0:00'}</Text>
      </View>
    </View>
  );
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));

function Controls() {
  const t = useTheme();
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const press = useRef(new Animated.Value(1)).current;
  const bump = () =>
    Animated.sequence([
      Animated.timing(press, { toValue: 0.9, duration: 70, useNativeDriver: true }),
      Animated.spring(press, { toValue: 1, useNativeDriver: true, speed: 30 }),
    ]).start();

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <IconButton icon="shuffle" size={24} label={shuffle ? 'Shuffle on' : 'Shuffle off'} tint={shuffle ? t.accent : t.muted} onPress={toggleShuffle} />
      <IconButton icon="play-skip-back" size={30} label="Previous" onPress={previous} />
      <Pressable
        accessibilityLabel={playing ? 'Pause' : 'Play'}
        onPress={() => {
          bump();
          togglePlay();
        }}
      >
        <Animated.View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: press }] }}>
          {buffering && !playing ? (
            <Equalizer playing color={t.accentInk} height={22} />
          ) : (
            <Ionicons name={playing ? 'pause' : 'play'} size={34} color={t.accentInk} style={{ marginLeft: playing ? 0 : 4 }} />
          )}
        </Animated.View>
      </Pressable>
      <IconButton icon="play-skip-forward" size={30} label="Next" onPress={next} />
      <View>
        <IconButton icon="repeat" size={24} label={`Repeat ${repeat}`} tint={repeat === 'off' ? t.muted : t.accent} onPress={cycleRepeat} />
        {repeat === 'one' && (
          <View pointerEvents="none" style={{ position: 'absolute', right: 4, top: 4, minWidth: 14, height: 14, borderRadius: 7, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: t.accentInk, fontSize: 9, fontFamily: F[800] }}>1</Text>
          </View>
        )}
      </View>
    </View>
  );
}

function Pill({ icon, label, a11y, active, onPress, dot }: { icon: 'text' | 'list' | 'image-outline' | 'musical-notes'; label: string; a11y?: string; active: boolean; onPress: () => void; dot?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: space(3.5),
        paddingVertical: space(2),
        borderRadius: radius.pill,
        backgroundColor: active ? t.text : pressed ? t.raised : 'transparent',
      })}
    >
      <Ionicons name={icon} size={15} color={active ? t.bg : t.muted} />
      {!!label && <Text style={{ color: active ? t.bg : t.muted, fontSize: 13.5, fontFamily: F[600] }}>{label}</Text>}
      {dot && !active && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.green }} />}
    </Pressable>
  );
}

function QueueSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const songs = useStore((s) => s.songs);
  const byId = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const upcoming = useMemo(() => queue.map((id, i) => ({ i, song: byId.get(id) })).filter((x) => x.i > index && x.song), [queue, index, byId]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(8,5,20,0.55)' }} />
      <View style={{ height: '72%', backgroundColor: t.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: space(3) }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: t.border }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(5), paddingTop: space(3), paddingBottom: space(2) }}>
          <Text style={{ flex: 1, color: t.text, fontSize: 22, fontFamily: F[800] }}>Up next</Text>
          <Text style={{ color: t.muted }}>{upcoming.length} songs</Text>
        </View>
        <FlatList
          data={upcoming}
          keyExtractor={(x) => `${x.i}`}
          getItemLayout={(_, i) => ({ length: 60, offset: 60 * i, index: i })}
          contentContainerStyle={{ paddingHorizontal: space(3), paddingBottom: insets.bottom + space(4) }}
          ListEmptyComponent={<Text style={{ color: t.muted, padding: space(5) }}>This is the last song in the queue.</Text>}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => skipTo(item.i)}
              style={({ pressed }) => ({ height: 60, flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(2), borderRadius: radius.md, backgroundColor: pressed ? t.raised : 'transparent' })}
            >
              <Artwork song={item.song!} size={42} radius={8} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.text, fontFamily: F[600] }} numberOfLines={1}>
                  {item.song!.title}
                </Text>
                <Text style={{ color: t.muted, fontSize: 12.5 }} numberOfLines={1}>
                  {item.song!.artist ?? 'Unknown artist'}
                </Text>
              </View>
              <IconButton icon="close" size={18} tint={t.faint} label={`Remove ${item.song!.title} from queue`} onPress={() => removeFromQueue(item.i)} />
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}

function LikeButton({ id }: { id: string }) {
  const t = useTheme();
  const liked = useMusic((s) => s.liked.includes(id));
  const toggle = useMusic((s) => s.toggleLike);
  const scale = useRef(new Animated.Value(1)).current;
  return (
    <Pressable
      hitSlop={10}
      accessibilityLabel={liked ? 'Remove from liked songs' : 'Like'}
      accessibilityState={{ selected: liked }}
      onPress={() => {
        toggle(id);
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.3, duration: 90, useNativeDriver: true }),
          Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 24 }),
        ]).start();
      }}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons name={liked ? 'heart' : 'heart-outline'} size={28} color={liked ? t.accent : t.muted} />
      </Animated.View>
    </Pressable>
  );
}

function SleepBadge() {
  const t = useTheme();
  const sleep = usePlayer((s) => s.sleep);
  const [, tick] = useState(0);
  useEffect(() => {
    if (typeof sleep !== 'number') return;
    const i = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(i);
  }, [sleep]);
  if (sleep === null) return null;
  const label = sleep === 'end' ? 'End of song' : `${Math.max(1, Math.ceil((sleep - Date.now()) / 60_000))} min`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space(2.5), paddingVertical: 5, borderRadius: radius.pill, backgroundColor: t.accentSoft, marginRight: space(1) }}>
      <Ionicons name="moon" size={12} color={t.accent} />
      <Text style={{ color: t.accent, fontSize: 12, fontFamily: F[700] }}>{label}</Text>
    </View>
  );
}

function SleepSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const sleep = usePlayer((s) => s.sleep);
  const pick = (v: number | 'end' | null, msg: string) => {
    setSleepTimer(v);
    onClose();
    toast(msg, v === null ? 'close-circle' : 'moon');
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Sleep timer">
      {[15, 30, 45, 60].map((m) => (
        <SheetItem key={m} icon="time-outline" label={`${m} minutes`} onPress={() => pick(m, `Music stops in ${m} minutes`)} />
      ))}
      <SheetItem icon="musical-note-outline" label="End of this song" onPress={() => pick('end', 'Music stops after this song')} />
      {sleep !== null && <SheetItem icon="close-circle-outline" label="Turn off timer" danger onPress={() => pick(null, 'Sleep timer off')} />}
      <Text style={{ color: t.faint, fontSize: 12.5, paddingHorizontal: space(5), paddingTop: space(2) }}>Playback pauses when the timer ends.</Text>
    </Sheet>
  );
}
