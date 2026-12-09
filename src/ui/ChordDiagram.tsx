import { memo } from 'react';
import { View } from 'react-native';
import { guitarShape } from '../lib/chords';
import { Text } from './Text';
import { F, useTheme } from './theme';

/** Guitar chord box: strings left (low E) → right (high e), frets top → bottom. */
export const ChordDiagram = memo(function ChordDiagram({ chord, width = 120, highlight }: { chord: string; width?: number; highlight?: boolean }) {
  const t = useTheme();
  const shape = guitarShape(chord);
  const color = highlight ? t.accent : t.text;
  if (!shape) {
    return (
      <View style={{ width, alignItems: 'center' }}>
        <Text style={{ color, fontFamily: F[800], fontSize: width * 0.2 }}>{chord}</Text>
        <Text style={{ color: t.faint, fontSize: 11 }}>No diagram</Text>
      </View>
    );
  }
  const fretted = shape.frets.filter((f) => f > 0);
  const minF = fretted.length ? Math.min(...fretted) : 1;
  const maxF = fretted.length ? Math.max(...fretted) : 1;
  const start = maxF <= 4 ? 1 : minF; // show from the nut when the shape fits in 4 frets
  const rows = Math.max(4, maxF - start + 1);
  const gap = width / 6;
  const gridW = gap * 5;
  const rowH = gap * 1.15;
  const dot = gap * 0.62;

  return (
    <View accessibilityLabel={`${chord} chord: ${shape.frets.map((f) => (f < 0 ? 'x' : f)).join(' ')}`} style={{ width, alignItems: 'center' }}>
      {/* open / muted markers */}
      <View style={{ flexDirection: 'row', width: gridW + gap, justifyContent: 'space-between', marginBottom: 3 }}>
        {shape.frets.map((f, i) => (
          <Text key={i} style={{ width: gap, textAlign: 'center', color: t.muted, fontSize: gap * 0.55, fontFamily: F[700] }}>
            {f < 0 ? '×' : f === 0 ? '○' : ' '}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ width: gridW, height: rowH * rows }}>
          {/* nut or top fret */}
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: start === 1 ? 4 : 1.5, backgroundColor: t.text, borderRadius: 1 }} />
          {Array.from({ length: rows }, (_, r) => (
            <View key={r} style={{ position: 'absolute', left: 0, right: 0, top: rowH * (r + 1), height: 1.5, backgroundColor: t.border }} />
          ))}
          {Array.from({ length: 6 }, (_, s) => (
            <View key={s} style={{ position: 'absolute', top: 0, bottom: 0, left: gap * s - 0.75, width: 1.5, backgroundColor: t.muted }} />
          ))}
          {/* barre */}
          {shape.barre && shape.barre >= start && (
            <View
              style={{
                position: 'absolute',
                top: rowH * (shape.barre - start) + (rowH - dot) / 2,
                left: gap * shape.frets.findIndex((f) => f === shape.barre) - dot / 2,
                right: dot / -2,
                height: dot,
                borderRadius: dot / 2,
                backgroundColor: color,
              }}
            />
          )}
          {shape.frets.map((f, s) =>
            f > 0 ? (
              <View
                key={s}
                style={{ position: 'absolute', width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color, left: gap * s - dot / 2, top: rowH * (f - start) + (rowH - dot) / 2 }}
              />
            ) : null,
          )}
        </View>
        {start > 1 && <Text style={{ color: t.muted, fontSize: gap * 0.5, marginLeft: 4, marginTop: rowH * 0.25 }}>{start}fr</Text>}
      </View>
    </View>
  );
});
