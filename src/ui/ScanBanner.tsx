import { ActivityIndicator, View } from 'react-native';
import { useStore } from '../store';
import { ProgressBar } from './components';
import { Text } from './Text';
import { F, radius, space, useTheme } from './theme';

/** Small, non-blocking status while the library updates. Everything else keeps working. */
export function ScanBanner() {
  const t = useTheme();
  const scanning = useStore((s) => s.scanning);
  const p = useStore((s) => s.scanProgress);
  if (!scanning) return null;
  const label =
    !p || p.phase === 'folders'
      ? 'Checking your folders…'
      : p.phase === 'phone'
        ? `Finding music on your phone… ${p.done}${p.total ? ` of ${p.total}` : ''}`
        : `Reading song details… ${p.done} of ${p.total}`;
  const ratio = p && p.total ? p.done / p.total : 0;
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.surface, borderRadius: radius.md, padding: space(3), gap: space(2) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
        <ActivityIndicator size="small" color={t.accent} />
        <Text style={{ color: t.text, fontSize: 13.5, fontFamily: F[600], flex: 1 }} numberOfLines={1}>
          {label}
        </Text>
      </View>
      {ratio > 0 && <ProgressBar value={ratio} height={4} />}
      <Text style={{ color: t.faint, fontSize: 12 }}>You can keep listening and browsing while this runs.</Text>
    </View>
  );
}
