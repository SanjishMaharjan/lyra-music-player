import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { chordIndexAt, chordsForLines, shapeWithCapo, transpose, uniqueChords, type ChordSheet, type LineChord } from '../lib/chords';
import { parseLrc } from '../lib/lrc';
import { seekTo, usePlayer } from '../player';
import { ChordError, detectChords, loadSheet, useChords } from '../services/chords';
import type { Song } from '../services/library';
import { useStore } from '../store';
import { ChordDiagram } from './ChordDiagram';
import { Button } from './components';
import { Text } from './Text';
import { F, radius, space, useTheme } from './theme';

/** Now Playing's Chords view: what to play now, what's next, and chords over the lyrics. */
export function ChordStage({ song, lyrics }: { song: Song; lyrics: string | null }) {
  const t = useTheme();
  const has = useChords((s) => !!s.has[song.key]);
  const busy = useChords((s) => !!s.busy[song.key]);
  const server = useStore((s) => s.settings.chordServer);
  const [sheet, setSheet] = useState<ChordSheet | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSheet(null);
    setError(null);
    if (has) loadSheet(song).then(setSheet);
  }, [song.key, has]);

  const detect = async () => {
    setError(null);
    try {
      setSheet(await detectChords(song));
    } catch (e) {
      setError(e instanceof ChordError ? e.message : 'Something went wrong while finding chords.');
    }
  };

  if (sheet) return <ChordView song={song} sheet={sheet} lyrics={lyrics} onRedo={detect} redoing={busy} />;

  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: space(4) }}>
      {busy ? (
        <>
          <ActivityIndicator color={t.accent} size="large" style={{ alignSelf: 'flex-start' }} />
          <Text style={{ color: t.text, fontSize: 24, lineHeight: 30, fontFamily: F[800] }}>Listening for the chords…</Text>
          <Text style={{ color: t.muted, lineHeight: 21 }}>Usually 10–60 seconds. You can keep listening; the chords appear here when they’re ready.</Text>
        </>
      ) : !server ? (
        <>
          <Text style={{ color: t.faint, fontSize: 27, lineHeight: 33, fontFamily: F[800] }}>Play along with chords.</Text>
          <Text style={{ color: t.muted, lineHeight: 21 }}>
            Lyra finds a song’s chords with a small chord server you run on your laptop or host for free. Add its address in Settings to start.
          </Text>
          <Button label="Set up chords" icon="settings-outline" variant="secondary" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/settings')} />
        </>
      ) : (
        <>
          <Text style={{ color: t.faint, fontSize: 27, lineHeight: 33, fontFamily: F[800] }}>No chords for this song yet.</Text>
          {error && <Text style={{ color: t.red, lineHeight: 21 }}>{error}</Text>}
          <Button label="Find chords" icon="musical-notes" style={{ alignSelf: 'flex-start' }} onPress={detect} />
        </>
      )}
    </View>
  );
}

function ChordView({ song, sheet, lyrics, onRedo, redoing }: { song: Song; sheet: ChordSheet; lyrics: string | null; onRedo: () => void; redoing: boolean }) {
  const t = useTheme();
  const position = usePlayer((s) => s.position);
  const flats = useStore((s) => s.settings.chordFlats);
  const pref = useChords((s) => s.prefs[song.key]) ?? { transpose: 0, capo: 0 };
  const setPref = useChords((s) => s.setPref);
  const show = useCallback((c: string) => shapeWithCapo(transpose(c, pref.transpose, flats), pref.capo, flats), [pref.transpose, pref.capo, flats]);

  const segs = sheet.chords;
  const i = chordIndexAt(segs, position);
  const now = i >= 0 ? segs[i] : null;
  const nextSeg = segs.slice(Math.max(0, i + 1)).find((s) => s.chord !== 'N' && s.chord !== now?.chord);
  const parsed = useMemo(() => (lyrics ? parseLrc(lyrics) : null), [lyrics]);
  const synced = parsed?.synced ? parsed.lines : null;
  const perLine = useMemo(() => (synced ? chordsForLines(synced, segs) : null), [synced, segs]);
  const songKey = sheet.key ? show(sheet.key) : null;

  return (
    <View style={{ flex: 1, gap: space(3) }}>
      {/* now / next */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(4), paddingTop: space(2) }}>
        <ChordDiagram chord={now && now.chord !== 'N' ? show(now.chord) : show(nextSeg?.chord ?? 'C')} width={96} highlight={!!now && now.chord !== 'N'} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: t.accent, fontSize: 44, lineHeight: 48, fontFamily: F[800] }} numberOfLines={1}>
            {now && now.chord !== 'N' ? show(now.chord) : '—'}
          </Text>
          {nextSeg && (
            <Text style={{ color: t.muted, fontSize: 15 }}>
              Next <Text style={{ color: t.text, fontFamily: F[700] }}>{show(nextSeg.chord)}</Text> in {Math.max(0, Math.ceil(nextSeg.start - position))}s
            </Text>
          )}
          {songKey && <Text style={{ color: t.faint, fontSize: 13 }}>Key {songKey}</Text>}
        </View>
      </View>

      {/* transpose + capo */}
      <View style={{ flexDirection: 'row', gap: space(2) }}>
        <Stepper label="Transpose" value={pref.transpose} signed onChange={(v) => setPref(song.key, { transpose: v })} min={-6} max={6} />
        <Stepper label="Capo" value={pref.capo} onChange={(v) => setPref(song.key, { capo: v })} min={0} max={9} />
      </View>

      {/* chords over lyrics, or the chord sequence */}
      {perLine && synced ? (
        <ChordLyrics lines={synced} perLine={perLine} position={position} show={show} />
      ) : (
        <ChordStrip segs={segs} index={i} show={show} />
      )}

      <Pressable onPress={onRedo} disabled={redoing} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: space(1) }}>
        {redoing ? <ActivityIndicator size="small" color={t.muted} /> : <Ionicons name="refresh" size={14} color={t.faint} />}
        <Text style={{ color: t.faint, fontSize: 12.5 }}>
          {redoing ? 'Finding chords again…' : `Detected by ${sheet.engine === 'btc' ? 'the BTC model' : 'the basic detector'} · find again`}
        </Text>
      </Pressable>
    </View>
  );
}

function Stepper({ label, value, onChange, min, max, signed }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; signed?: boolean }) {
  const t = useTheme();
  const btn = (icon: 'remove' | 'add', to: number, disabled: boolean) => (
    <Pressable
      onPress={() => !disabled && onChange(to)}
      accessibilityLabel={`${label} ${icon === 'add' ? 'up' : 'down'}`}
      style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: t.raised, opacity: disabled ? 0.4 : 1 }}
    >
      <Ionicons name={icon} size={16} color={t.text} />
    </Pressable>
  );
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.surface, borderRadius: radius.pill, padding: 4, paddingHorizontal: 6 }}>
      {btn('remove', value - 1, value <= min)}
      <View style={{ alignItems: 'center' }}>
        <Text style={{ color: t.muted, fontSize: 11 }}>{label}</Text>
        <Text style={{ color: value ? t.accent : t.text, fontFamily: F[700], fontSize: 14 }}>{signed && value > 0 ? `+${value}` : value === 0 && !signed ? 'Off' : value}</Text>
      </View>
      {btn('add', value + 1, value >= max)}
    </View>
  );
}

/** Synced lyrics with each line's chords sitting above it at the moment they change. */
const ChordLyrics = memo(function ChordLyrics({ lines, perLine, position, show }: { lines: { time: number | null; text: string }[]; perLine: LineChord[][]; position: number; show: (c: string) => string }) {
  const t = useTheme();
  const scroll = useRef<ScrollViewInstance>(null);
  const offsets = useRef<number[]>([]);
  const userAt = useRef(0);
  let active = -1;
  for (let k = 0; k < lines.length; k++) {
    if ((lines[k].time ?? 0) <= position + 0.25) active = k;
    else break;
  }
  useEffect(() => {
    if (active < 0 || Date.now() - userAt.current < 3500) return;
    const y = offsets.current[active];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 90), animated: true });
  }, [active]);

  return (
    <ScrollView ref={scroll} style={{ flex: 1 }} showsVerticalScrollIndicator={false} onScrollBeginDrag={() => (userAt.current = Date.now())} contentContainerStyle={{ paddingBottom: space(30) }}>
      {lines.map((l, k) => {
        const state = k === active ? 'now' : k < active ? 'past' : 'next';
        return (
          <Pressable key={k} onPress={() => l.time !== null && seekTo(l.time)} onLayout={(e) => (offsets.current[k] = e.nativeEvent.layout.y)} style={{ paddingVertical: space(1.5) }}>
            <View style={{ height: 20 }}>
              {perLine[k].map((c, j) => (
                <Text key={j} style={{ position: 'absolute', left: `${c.at * 85}%`, color: state === 'past' ? t.faint : t.accent, fontFamily: F[800], fontSize: 15 }}>
                  {show(c.chord)}
                </Text>
              ))}
            </View>
            <Text style={{ color: state === 'now' ? t.text : state === 'past' ? t.faint : t.muted, fontSize: 20, lineHeight: 26, fontFamily: state === 'now' ? F[800] : F[600] }}>{l.text || '♪'}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
});

/** Without synced lyrics: the chord sequence as tappable chips, current one lit. */
const ChordStrip = memo(function ChordStrip({ segs, index, show }: { segs: { start: number; chord: string }[]; index: number; show: (c: string) => string }) {
  const t = useTheme();
  const chips = segs.map((s, k) => ({ ...s, k })).filter((s) => s.chord !== 'N');
  const shapes = uniqueChords(segs as never);
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space(4), paddingBottom: space(30) }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {chips.map((s) => (
          <Pressable key={s.k} onPress={() => seekTo(s.start)} style={{ paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: radius.sm, backgroundColor: s.k === index ? t.accent : t.surface }}>
            <Text style={{ color: s.k === index ? t.accentInk : t.text, fontFamily: F[700] }}>{show(s.chord)}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ gap: space(2) }}>
        <Text style={{ color: t.muted, fontFamily: F[700] }}>Chords in this song</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(4) }}>
          {shapes.map((c) => (
            <View key={c} style={{ alignItems: 'center', gap: 4 }}>
              <Text style={{ color: t.text, fontFamily: F[800] }}>{show(c)}</Text>
              <ChordDiagram chord={show(c)} width={64} />
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
});
