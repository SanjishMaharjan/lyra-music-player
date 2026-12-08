import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { parseLrc } from '../lib/lrc';
import { Text } from './Text';
import { F, space, useTheme } from './theme';

/**
 * Renders lyrics. Synced lyrics highlight the line at `position` (seconds) and keep it in view;
 * tapping a line calls onSeek. `stage` is the large Now Playing treatment.
 */
export function LyricsView({
  text,
  position,
  onSeek,
  maxHeight = 380,
  stage = false,
}: {
  text: string;
  position?: number;
  onSeek?: (sec: number) => void;
  maxHeight?: number;
  stage?: boolean;
}) {
  const t = useTheme();
  const parsed = useMemo(() => parseLrc(text), [text]);
  const scroll = useRef<ScrollViewInstance>(null);
  const offsets = useRef<number[]>([]);
  const viewH = useRef(stage ? 500 : maxHeight);
  const userScrolledAt = useRef(0);
  const setOffset = useCallback((i: number, y: number) => {
    offsets.current[i] = y;
  }, []);

  const active = useMemo(() => {
    if (!parsed.synced || position === undefined) return -1;
    let idx = -1;
    for (let i = 0; i < parsed.lines.length; i++) {
      if ((parsed.lines[i].time ?? 0) <= position + 0.25) idx = i;
      else break;
    }
    return idx;
  }, [parsed, position]);

  useEffect(() => {
    // don't yank the view while the person is reading ahead
    if (Date.now() - userScrolledAt.current < 3500) return;
    if (active >= 0 && offsets.current[active] !== undefined) {
      scroll.current?.scrollTo({ y: Math.max(0, offsets.current[active] - viewH.current * (stage ? 0.32 : 0.33)), animated: true });
    }
  }, [active, stage]);

  if (!parsed.lines.length) {
    return <Text style={{ color: t.muted, fontStyle: 'italic' }}>Empty lyrics</Text>;
  }

  return (
    <ScrollView
      ref={scroll}
      style={stage ? { flex: 1 } : { maxHeight }}
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}
      onLayout={(e) => (viewH.current = e.nativeEvent.layout.height)}
      onScrollBeginDrag={() => (userScrolledAt.current = Date.now())}
      contentContainerStyle={stage ? { paddingTop: space(6), paddingBottom: space(40) } : undefined}
    >
      <View style={{ paddingVertical: space(2), gap: parsed.synced ? (stage ? space(4) : space(2.5)) : space(1) }}>
        {parsed.lines.map((l, i) => (
          <Line
            key={i}
            index={i}
            text={l.text}
            time={l.time}
            synced={parsed.synced}
            state={i === active ? 'now' : parsed.synced && active >= 0 && i < active ? 'past' : 'next'}
            stage={stage}
            onSeek={onSeek}
            onLayout={setOffset}
          />
        ))}
      </View>
    </ScrollView>
  );
}

/** Memoised: only the lines whose state changes re-render as the song plays. */
const Line = memo(function Line({
  index,
  text,
  time,
  synced,
  state,
  stage,
  onSeek,
  onLayout,
}: {
  index: number;
  text: string;
  time: number | null;
  synced: boolean;
  state: 'past' | 'now' | 'next';
  stage: boolean;
  onSeek?: (sec: number) => void;
  onLayout: (index: number, y: number) => void;
}) {
  const t = useTheme();
  const color = !synced ? t.text : state === 'now' ? t.accent : state === 'past' ? t.faint : stage ? t.muted : t.muted;
  const size = stage ? (synced ? 27 : 20) : synced ? (state === 'now' ? 21 : 18) : 16;
  return (
    <Pressable disabled={!synced || !onSeek} onPress={() => time !== null && onSeek?.(time)} onLayout={(e) => onLayout(index, e.nativeEvent.layout.y)}>
      <Text
        style={{
          color,
          fontSize: size,
          lineHeight: size * 1.22,
          letterSpacing: stage ? -0.4 : 0,
          fontFamily: synced ? F[800] : F[500],
          opacity: stage && synced && state === 'next' ? 0.75 : 1,
          minHeight: text ? undefined : 12,
        }}
      >
        {text || (synced ? '♪' : '')}
      </Text>
    </Pressable>
  );
});
