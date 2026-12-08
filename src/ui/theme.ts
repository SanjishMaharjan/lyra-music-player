import { useColorScheme } from 'react-native';
import { useStore } from '../store';

/**
 * "Stage after dark": deep indigo house lights, one amber spotlight.
 * Amber marks what's live — the playing line, the primary action, the current track.
 */
const status = {
  green: '#5FE0A4',
  greenSoft: 'rgba(95,224,164,0.14)',
  lilac: '#B79CFF',
  lilacSoft: 'rgba(183,156,255,0.16)',
  red: '#FF7088',
  redSoft: 'rgba(255,112,136,0.14)',
};

export const dark = {
  ...status,
  dark: true,
  bg: '#15112A',
  surface: '#1E1937',
  raised: '#2A2447',
  border: '#332C55',
  text: '#F4F0FF',
  muted: '#A69FCB',
  faint: '#6E6694',
  accent: '#FFB547',
  accentInk: '#2B1A00',
  accentSoft: 'rgba(255,181,71,0.15)',
};

export const light: Theme = {
  ...status,
  green: '#12A266',
  lilac: '#7451E0',
  red: '#D93556',
  dark: false,
  bg: '#F3F1FA',
  surface: '#FFFFFF',
  raised: '#EAE6F6',
  border: '#DCD6EE',
  text: '#1B1533',
  muted: '#655E86',
  faint: '#A39CC0',
  accent: '#F2A12E',
  accentInk: '#2B1A00',
  accentSoft: 'rgba(242,161,46,0.18)',
};

export type Theme = typeof dark;

export function useTheme(): Theme {
  const sys = useColorScheme();
  const pref = useStore((s) => s.settings.theme);
  const isDark = pref === 'system' ? sys !== 'light' : pref === 'dark';
  return isDark ? dark : light;
}

/** Bricolage Grotesque by weight (custom fonts on Android ignore fontWeight). */
export const F = {
  400: 'BricolageGrotesque_400Regular',
  500: 'BricolageGrotesque_500Medium',
  600: 'BricolageGrotesque_600SemiBold',
  700: 'BricolageGrotesque_700Bold',
  800: 'BricolageGrotesque_800ExtraBold',
} as const;

export const radius = { sm: 10, md: 16, lg: 22, xl: 30, pill: 999 };
export const space = (n: number) => n * 4;

/** Two-colour gradient derived from a string, for songs without cover art. */
export function tintFor(seed: string): [string, string] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  const hue = Math.abs(h) % 360;
  return [`hsl(${hue}, 62%, 58%)`, `hsl(${(hue + 48) % 360}, 58%, 30%)`];
}
