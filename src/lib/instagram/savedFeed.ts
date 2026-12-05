import { useSyncExternalStore } from 'react';
import { cacheGet, cacheSet } from '../localStore';
import type { Reel } from '../types';
import { fetchMediaInfo, fetchSavedPage, type Ig } from './api';

/**
 * Index of ALL saved reels, kept on the phone (like the first app's "saved-index").
 * - Opens instantly from the stored index, so shuffle covers every saved reel, oldest to newest.
 * - Refresh only fetches new saves from the top until it meets reels it already knows.
 * - The first run walks every page once; reels become watchable as pages arrive.
 * - Video links expire, so the reels about to play get a fresh link just in time.
 */
type S = { reels: Reel[]; loading: boolean; progress: string; error: string | null; version: number; complete: boolean };

// v4: ids are exact now (older indexes held rounded ids), so the index is rebuilt once.
const CACHE = 'phonereeler:saved-index:v4';
const COMPLETE = 'phonereeler:saved-index-complete:v4';
let s: S = { reels: [], loading: false, progress: '', error: null, version: 0, complete: false };
const subs = new Set<() => void>();
const emit = (patch: Partial<S>) => {
  s = { ...s, ...patch };
  subs.forEach((f) => f());
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let loaded = false;
export async function loadCache() {
  if (loaded) return;
  loaded = true;
  let [cached, complete] = await Promise.all([cacheGet<Reel[]>(CACHE), cacheGet<boolean>(COMPLETE)]);
  if (!complete) {
    // Reuse the list an older version already saved on the phone. Its ids were rounded,
    // but each reel's shortcode holds the exact id, so they are rebuilt instantly: no reload.
    for (const key of ['phonereeler:saved-index:v3', 'phonereeler:saved:v2']) {
      const old = await cacheGet<Reel[]>(key);
      if (old && old.length > Math.max(50, cached?.length ?? 0)) {
        const fixed = old.map((r) => (r.code ? { ...r, id: idFromShortcode(r.code) ?? r.id } : r));
        // Keep any reels the partial new index already found (newest saves), then the rest.
        const seen = new Set((cached ?? []).map((r) => r.id));
        cached = [...(cached ?? []), ...fixed.filter((r) => !seen.has(r.id))];
        complete = true;
        cacheSet(CACHE, cached);
        cacheSet(COMPLETE, true);
        break;
      }
    }
  }
  if (cached?.length) cached = cached.filter((r, i, a) => a.findIndex((x) => x.id === r.id) === i);
  if (cached?.length) emit({ reels: cached, complete: !!complete, version: s.version + 1 });
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function persist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => cacheSet(CACHE, s.reels), 1500);
}

async function page(ig: Ig, maxId?: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchSavedPage(ig, maxId);
    } catch (e) {
      if (attempt >= 3) throw e;
      await sleep(2000 * attempt);
    }
  }
}

/**
 * Sync with Instagram. Quick mode stops at the first page that has only known reels.
 * Full mode walks every page (first run, or when the index never finished).
 */
export async function refreshSaved(ig: Ig, opts: { full?: boolean } = {}) {
  if (s.loading) return;
  await loadCache();
  const full = opts.full || !s.complete;
  emit({ loading: true, error: null, progress: full ? `Loading saved… ${s.reels.length}` : '' });

  const known = new Map(s.reels.map((r) => [r.id, r]));
  const seenNow = new Set<string>();
  const fresh: Reel[] = []; // in Instagram's order (newest saved first)
  let maxId: string | undefined;
  try {
    do {
      const res = await page(ig, maxId);
      let newOnPage = 0;
      for (const r of res.reels) {
        if (seenNow.has(r.id)) continue;
        seenNow.add(r.id);
        if (!known.has(r.id)) newOnPage++;
        fresh.push({ ...known.get(r.id), ...r, fetchedAt: Date.now() });
      }
      maxId = res.nextMaxId;
      if (full) {
        // Grow the index as pages arrive: new and refreshed reels first, the rest keep their place.
        const merged = [...fresh, ...s.reels.filter((r) => !seenNow.has(r.id))];
        emit({ reels: merged, version: s.version + 1, progress: `Loading saved… ${seenNow.size}` });
        persist();
      } else if (newOnPage === 0) break; // reached reels we already have
      if (maxId) await sleep(full ? 150 : 300);
    } while (maxId);

    if (full) {
      // Finished the whole list: drop reels that are no longer saved on Instagram.
      emit({ reels: fresh, complete: true, version: s.version + 1, progress: '' });
      cacheSet(COMPLETE, true);
    } else {
      emit({ reels: [...fresh, ...s.reels.filter((r) => !seenNow.has(r.id))], version: s.version + 1, progress: '' });
    }
    persist();
  } catch (e: any) {
    emit({ error: e?.message ?? 'Failed to load saved reels', progress: '' });
  } finally {
    emit({ loading: false });
  }
}

/** Instagram video links carry an expiry (oe=hex seconds). */
function linkExpired(r: Reel) {
  const m = r.uri.match(/[?&]oe=([0-9a-f]+)/i);
  if (m) return parseInt(m[1], 16) * 1000 < Date.now() + 10 * 60 * 1000;
  return !r.fetchedAt || Date.now() - r.fetchedAt > 6 * 3600 * 1000;
}

const inflight = new Set<string>();
/** Make sure these reels have working video links (call for the current reel and the next few). */
export async function ensureFresh(ig: Ig, reels: Reel[]) {
  for (const r of reels) {
    if (!r || inflight.has(r.id) || !linkExpired(r)) continue;
    inflight.add(r.id);
    try {
      const info = await fetchMediaInfo(ig, r.id);
      // Only the video link and thumbnail: never overwrite like state the user just changed.
      if (info) patchSaved(r.id, { uri: info.uri, thumb: info.thumb ?? r.thumb, fetchedAt: Date.now() });
    } finally {
      inflight.delete(r.id);
    }
  }
}

export function removeSavedLocally(id: string) {
  emit({ reels: s.reels.filter((r) => r.id !== id) }); // no version bump: the open feed keeps its order
  persist();
}

export function patchSaved(id: string, patch: Partial<Reel>) {
  emit({ reels: s.reels.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  persist();
}

export function clearSaved() {
  emit({ reels: [], complete: false, version: s.version + 1 });
  cacheSet(CACHE, []);
  cacheSet(COMPLETE, false);
}

export function useSaved() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => s,
  );
}

/** Exact media id from an Instagram shortcode (base64-style alphabet). */
function idFromShortcode(code: string): string | null {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  try {
    let id = BigInt(0);
    const base = BigInt(64);
    for (const ch of code.slice(0, 11)) {
      const v = alphabet.indexOf(ch);
      if (v < 0) return null;
      id = id * base + BigInt(v);
    }
    return id.toString();
  } catch {
    return null;
  }
}
