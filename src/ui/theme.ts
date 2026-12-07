import { useColorScheme } from 'react-native';
import { useStore } from '../store';

const shared = {
  accent: '#FF6B4A',
  accentSoft: 'rgba(255,107,74,0.14)',
  green: '#2FCB7E',
  greenSoft: 'rgba(47,203,126,0.14)',
  amber: '#F5B13D',
  amberSoft: 'rgba(245,177,61,0.16)',
  red: '#FF5468',
  redSoft: 'rgba(255,84,104,0.14)',
};

export const dark = {
  ...shared,
  dark: true,
  bg: '#0D0D11',
  surface: '#16161C',
  raised: '#202028',
  border: '#2A2A34',
  text: '#F3F3F6',
  muted: '#8E8E9C',
  faint: '#5A5A68',
};

export const light = {
  ...shared,
  dark: false,
  bg: '#F6F4F1',
  surface: '#FFFFFF',
  raised: '#EFECE8',
  border: '#E3DFDA',
  text: '#17161A',
  muted: '#6D6A72',
  faint: '#A8A4AC',
};

export type Theme = typeof dark;

export function useTheme(): Theme {
  const sys = useColorScheme();
  const pref = useStore((s) => s.settings.theme);
  const isDark = pref === 'system' ? sys !== 'light' : pref === 'dark';
  return isDark ? dark : light;
}

export const radius = { sm: 10, md: 16, lg: 24, pill: 999 };
export const space = (n: number) => n * 4;
