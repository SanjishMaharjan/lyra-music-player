import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './Text';
import type { LyricsStatus } from '../services/library';
import { F, radius, space, useTheme, type Theme } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Button({
  label,
  icon,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
  small,
}: {
  label: string;
  icon?: IconName;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const t = useTheme();
  const bg =
    variant === 'primary' ? t.accent : variant === 'secondary' ? t.raised : variant === 'danger' ? t.redSoft : 'transparent';
  const fg = variant === 'primary' ? t.accentInk : variant === 'danger' ? t.red : variant === 'ghost' ? t.accent : t.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || loading}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: radius.pill,
          paddingVertical: small ? space(2) : space(3.5),
          paddingHorizontal: small ? space(3.5) : space(5),
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space(2),
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : icon ? (
        <Ionicons name={icon} size={small ? 16 : 19} color={fg} />
      ) : null}
      <Text style={{ color: fg, fontFamily: F[700], fontSize: small ? 13 : 15.5 }}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  tint,
  size = 22,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  tint?: string;
  size?: number;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityLabel={label}
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 42,
        height: 42,
        borderRadius: 21,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? t.raised : 'transparent',
      })}
    >
      <Ionicons name={icon} size={size} color={tint ?? t.text} />
    </Pressable>
  );
}

export const STATUS_META: Record<LyricsStatus, { label: string; icon: IconName; color: (t: Theme) => string; soft: (t: Theme) => string }> = {
  has: { label: 'Has lyrics', icon: 'checkmark-circle', color: (t) => t.green, soft: (t) => t.greenSoft },
  found: { label: 'To review', icon: 'sparkles', color: (t) => t.lilac, soft: (t) => t.lilacSoft },
  missing: { label: 'Not found', icon: 'close-circle', color: (t) => t.red, soft: (t) => t.redSoft },
  unknown: { label: 'No lyrics', icon: 'ellipse-outline', color: (t) => t.faint, soft: (t) => t.raised },
};

export function StatusBadge({ status, compact }: { status: LyricsStatus; compact?: boolean }) {
  const t = useTheme();
  const m = STATUS_META[status];
  if (compact) {
    return (
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: m.soft(t), alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={m.icon} size={18} color={m.color(t)} />
      </View>
    );
  }
  return (
    <View style={[styles.badge, { backgroundColor: m.soft(t) }]}>
      <Ionicons name={m.icon} size={14} color={m.color(t)} />
      <Text style={{ color: m.color(t), fontFamily: F[700], fontSize: 12.5 }}>{m.label}</Text>
    </View>
  );
}

export function Tag({ text, color, soft }: { text: string; color?: string; soft?: string }) {
  const t = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: soft ?? t.raised }]}>
      <Text style={{ color: color ?? t.muted, fontFamily: F[700], fontSize: 12 }}>{text}</Text>
    </View>
  );
}

export function Chip({ label, active, count, onPress }: { label: string; active: boolean; count?: number; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: space(3.5),
        paddingVertical: space(2),
        borderRadius: radius.pill,
        backgroundColor: active ? t.text : t.surface,
        borderWidth: 1,
        borderColor: active ? t.text : t.border,
        flexDirection: 'row',
        gap: 6,
        alignItems: 'center',
      }}
    >
      <Text style={{ color: active ? t.bg : t.text, fontFamily: F[600], fontSize: 13.5 }}>{label}</Text>
      {count !== undefined && (
        <Text style={{ color: active ? t.bg : t.muted, fontFamily: F[700], fontSize: 12, opacity: 0.8 }}>{count}</Text>
      )}
    </Pressable>
  );
}

export function ProgressBar({ value, color, height = 6 }: { value: number; color?: string; height?: number }) {
  const t = useTheme();
  return (
    <View style={{ height, borderRadius: height, backgroundColor: t.raised, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: '100%', backgroundColor: color ?? t.accent, borderRadius: height }} />
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View style={[{ backgroundColor: t.surface, borderRadius: radius.lg, padding: space(4), borderWidth: 1, borderColor: t.border }, style]}>
      {children}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space(2.5) }}>
      <Text style={{ color: t.muted, fontSize: 15, fontFamily: F[700] }}>
        {children}
      </Text>
      {right}
    </View>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: space(12), paddingHorizontal: space(8), gap: space(3) }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: t.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={32} color={t.accent} />
      </View>
      <Text style={{ color: t.text, fontSize: 18, fontFamily: F[800], textAlign: 'center' }}>{title}</Text>
      <Text style={{ color: t.muted, fontSize: 14.5, textAlign: 'center', lineHeight: 21 }}>{body}</Text>
      {action}
    </View>
  );
}

/** "1 h 12 min" / "34 min" total for a list of songs. */
export function totalLength(songs: { duration?: number }[]): string {
  const sec = songs.reduce((n, s) => n + (s.duration ?? 0), 0);
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

export function formatDuration(sec?: number): string {
  if (!sec) return '';
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
});

/** Placeholder block that gently pulses while content loads (still when reduce-motion is on). */
export function Skeleton({ width, height, radius: r = 8, style }: { width: number | `${number}%`; height: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const pulse = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 0.5, duration: 650, useNativeDriver: true }),
        ]),
      );
      loop.start();
    });
    return () => loop?.stop();
  }, [pulse]);
  return <Animated.View style={[{ width, height, borderRadius: r, backgroundColor: t.raised, opacity: pulse }, style]} />;
}
