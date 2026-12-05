import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { migrateOldData } from './migrate';
import type { Note, Reel } from './types';

type State = {
  liked: Record<string, Reel>; // offline likes
  saved: Record<string, Reel>; // offline bookmarks
  watched: Record<string, number>; // instagram media pk -> time watched
  notes: Note[];
  removeAfterShare: boolean;
  muted: boolean;
  speed: number; // playback speed for all reels
  shuffle: boolean;
  offlineAlbum: string | null; // album id, null = all videos
  migrated: boolean;
};

const DEFAULT: State = {
  liked: {},
  saved: {},
  watched: {},
  notes: [],
  removeAfterShare: true,
  muted: false,
  speed: 1,
  shuffle: false,
  offlineAlbum: null,
  migrated: false,
};

const KEY = 'phonereeler:state:v2';

type Ctx = {
  ready: boolean;
  state: State;
  set: (patch: Partial<State> | ((s: State) => Partial<State>)) => void;
};

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(DEFAULT);
  const [ready, setReady] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then(async (raw) => {
        let s: State = raw ? { ...DEFAULT, ...JSON.parse(raw) } : DEFAULT;
        // One time: bring back notes, likes and watch history saved by the old version of the app.
        if (!s.migrated) {
          const old = await migrateOldData().catch(() => null);
          s = {
            ...s,
            migrated: true,
            notes: mergeById([...s.notes, ...(old?.notes ?? [])]),
            watched: { ...(old?.watched ?? {}), ...s.watched },
            liked: { ...(old?.liked ?? {}), ...s.liked },
            saved: { ...(old?.saved ?? {}), ...s.saved },
            muted: old?.muted ?? s.muted,
          };
          AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {});
        }
        setState(s);
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const set = useCallback<Ctx['set']>((patch) => {
    setState((s) => {
      const next = { ...s, ...(typeof patch === 'function' ? patch(s) : patch) };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      }, 300);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ ready, state, set }), [ready, state, set]);
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore outside StoreProvider');
  return ctx;
}

/** Small JSON cache helpers for large lists kept outside the main state. */
export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, value: unknown) {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function mergeById(notes: Note[]) {
  const seen = new Set<string>();
  return notes.filter((n) => (seen.has(n.id) ? false : (seen.add(n.id), true))).sort((a, b) => b.createdAt - a.createdAt);
}
