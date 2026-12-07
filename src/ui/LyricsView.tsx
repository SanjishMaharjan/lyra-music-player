import { useEffect, useMemo, useRef } from 'react';
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { parseLrc } from '../lib/lrc';
import { space, useTheme } from './theme';

/**
 * Renders lyrics. For synced lyrics, highlights the current line at `position` (seconds)
 * and keeps it in view; tapping a line calls onSeek.
 */
export function LyricsView({
  text,
  position,
  onSeek,
  maxHeight = 380,
}: {
  text: string;
  position?: number;
  onSeek?: (sec: number) => void;
  maxHeight?: number;
}) {
  const t = useTheme();
  const parsed = useMemo(() => parseLrc(text), [text]);
  const scroll = useRef<ScrollViewInstance>(null);
  const offsets = useRef<number[]>([]);

  const active = useMemo(() => {
    if (!parsed.synced || position === undefined) return -1;
    let idx = -1;
    for (let i = 0; i < parsed.lines.length; i++) {
      if ((parsed.lines[i].time ?? 0) <= position + 0.15) idx = i;
      else break;
    }
    return idx;
  }, [parsed, position]);

  useEffect(() => {
    if (active >= 0 && offsets.current[active] !== undefined) {
      scroll.current?.scrollTo({ y: Math.max(0, offsets.current[active] - maxHeight / 3), animated: true });
    }
  }, [active, maxHeight]);

  if (!parsed.lines.length) {
    return <Text style={{ color: t.muted, fontStyle: 'italic' }}>Empty lyrics</Text>;
  }

  return (
    <ScrollView ref={scroll} style={{ maxHeight }} nestedScrollEnabled showsVerticalScrollIndicator={false}>
      <View style={{ paddingVertical: space(2), gap: parsed.synced ? space(2.5) : space(1) }}>
        {parsed.lines.map((l, i) => {
          const isActive = i === active;
          const past = parsed.synced && active >= 0 && i < active;
          return (
            <Pressable
              key={i}
              disabled={!parsed.synced || !onSeek}
              onPress={() => l.time !== null && onSeek?.(l.time)}
              onLayout={(e) => (offsets.current[i] = e.nativeEvent.layout.y)}
            >
              <Text
                style={{
                  color: isActive ? t.accent : past ? t.faint : parsed.synced ? t.muted : t.text,
                  fontSize: parsed.synced ? (isActive ? 21 : 18) : 16,
                  lineHeight: parsed.synced ? 27 : 24,
                  fontWeight: parsed.synced ? '800' : '500',
                  minHeight: l.text ? undefined : 12,
                }}
              >
                {l.text || (parsed.synced ? '♪' : '')}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
