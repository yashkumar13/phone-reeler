import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Note, Reel, ShareTarget } from './types';

export type CapturedOp = { name: string; docId: string; variables: string; at: number };

type State = {
  liked: Record<string, Reel>; // offline likes
  saved: Record<string, Reel>; // offline bookmarks
  watched: Record<string, number>; // instagram media pk -> time watched
  notes: Note[];
  shareTargets: ShareTarget[];
  removeAfterShare: boolean;
  removeAfterDownload: boolean;
  muted: boolean;
  shuffle: boolean;
  offlineAlbum: string | null; // album id, null = all videos
  captured: Record<string, CapturedOp>; // graphql ops captured from instagram.com
};

const DEFAULT: State = {
  liked: {},
  saved: {},
  watched: {},
  notes: [],
  shareTargets: [],
  removeAfterShare: true,
  removeAfterDownload: true,
  muted: false,
  shuffle: false,
  offlineAlbum: null,
  captured: {},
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
      .then((raw) => {
        if (raw) setState({ ...DEFAULT, ...JSON.parse(raw) });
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
