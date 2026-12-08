import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import type { StateStorage } from 'zustand/middleware';

/**
 * AsyncStorage with debounced writes. The store changes many times per second during scans and
 * lyric searches; serialising hundreds of songs + lyrics on every change is what made the UI stutter.
 * Writes are coalesced (latest value wins) and flushed when the app goes to the background.
 */
const pending = new Map<string, string>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  const entries = [...pending.entries()];
  pending.clear();
  if (entries.length) await AsyncStorage.multiSet(entries);
}

AppState.addEventListener('change', (s) => {
  if (s !== 'active') flush();
});

export const debouncedStorage: StateStorage = {
  getItem: (name) => pending.get(name) ?? AsyncStorage.getItem(name),
  setItem: (name, value) => {
    pending.set(name, value);
    if (!timer) timer = setTimeout(flush, 1500);
  },
  removeItem: async (name) => {
    pending.delete(name);
    await AsyncStorage.removeItem(name);
  },
};
