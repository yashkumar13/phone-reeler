import { useSyncExternalStore } from 'react';
import { cacheGet, cacheSet } from '../localStore';
import type { Reel } from '../types';
import { fetchSavedPage, type Ig } from './api';

/** All saved Instagram reels, loaded page by page and cached on the phone. Shared by every screen. */
type S = { reels: Reel[]; loading: boolean; progress: string; error: string | null; version: number };

const CACHE = 'phonereeler:saved:v2';
let s: S = { reels: [], loading: false, progress: '', error: null, version: 0 };
const subs = new Set<() => void>();
const emit = (patch: Partial<S>) => {
  s = { ...s, ...patch };
  subs.forEach((f) => f());
};

let loadedCache = false;
export async function loadCache() {
  if (loadedCache) return;
  loadedCache = true;
  const cached = await cacheGet<Reel[]>(CACHE);
  if (cached?.length && !s.reels.length) emit({ reels: cached, version: s.version + 1 });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fetch every page of saved posts. Video links expire, so a refresh replaces the whole list. */
export async function refreshSaved(ig: Ig) {
  if (s.loading) return;
  emit({ loading: true, error: null, progress: '' });
  const all: Reel[] = [];
  const seen = new Set<string>();
  let maxId: string | undefined;
  let page = 0;
  try {
    do {
      let attempt = 0;
      let res: Awaited<ReturnType<typeof fetchSavedPage>> | null = null;
      while (!res) {
        try {
          res = await fetchSavedPage(ig, maxId);
        } catch (e) {
          if (++attempt >= 3) throw e;
          await sleep(2000 * attempt);
        }
      }
      for (const r of res.reels) if (!seen.has(r.id)) (seen.add(r.id), all.push(r));
      maxId = res.nextMaxId;
      page++;
      emit({ progress: `Loading saved… ${all.length}` });
      // First page shows up right away so you can start watching.
      if (page === 1 && !s.reels.length) emit({ reels: [...all], version: s.version + 1 });
      if (maxId) await sleep(700);
    } while (maxId);
    emit({ reels: all, version: s.version + 1, progress: '' });
    cacheSet(CACHE, all);
  } catch (e: any) {
    emit({ error: e?.message ?? 'Failed to load saved reels', progress: '' });
    if (all.length > s.reels.length) emit({ reels: all, version: s.version + 1 });
  } finally {
    emit({ loading: false });
  }
}

export function removeSavedLocally(id: string) {
  const reels = s.reels.filter((r) => r.id !== id);
  emit({ reels }); // version unchanged: the open feed keeps its order
  cacheSet(CACHE, reels);
}

export function patchSaved(id: string, patch: Partial<Reel>) {
  emit({ reels: s.reels.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
}

export function clearSaved() {
  emit({ reels: [], version: s.version + 1 });
  cacheSet(CACHE, []);
}

export function useSaved() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => s,
  );
}
