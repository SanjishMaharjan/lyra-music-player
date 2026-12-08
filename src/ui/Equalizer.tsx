import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, View } from 'react-native';

/** Three bouncing bars on the playing track. Still when paused or when reduce-motion is on. */
export function Equalizer({ playing, color, height = 16 }: { playing: boolean; color: string; height?: number }) {
  const bars = useRef([0.4, 0.9, 0.6].map((v) => new Animated.Value(v))).current;
  useEffect(() => {
    let loops: Animated.CompositeAnimation[] = [];
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled || !playing || reduce) return;
      loops = bars.map((b, i) =>
        Animated.loop(
          Animated.sequence([
            Animated.timing(b, { toValue: 1, duration: 260 + i * 90, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
            Animated.timing(b, { toValue: 0.25, duration: 300 + i * 70, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          ]),
        ),
      );
      loops.forEach((l) => l.start());
    });
    return () => {
      cancelled = true;
      loops.forEach((l) => l.stop());
    };
  }, [playing, bars]);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2.5, height }}>
      {bars.map((b, i) => (
        <Animated.View key={i} style={{ width: 3.5, height, borderRadius: 2, backgroundColor: color, transform: [{ translateY: height / 2 }, { scaleY: b }, { translateY: -height / 2 }] }} />
      ))}
    </View>
  );
}
