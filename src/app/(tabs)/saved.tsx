import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { CenterMessage } from '../../components/CenterMessage';
import { ReelFeed } from '../../components/ReelFeed';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ShareSheet } from '../../components/ShareSheet';
import { downloadReel } from '../../lib/downloadReel';
import * as Clipboard from 'expo-clipboard';
import { WebShare, type WebShareHandle } from '../../components/WebShare';
import { fetchMediaInfo, roundedId, setLike, setSaved, shareToUser } from '../../lib/instagram/api';
import { errorLogText, lastError, logError } from '../../lib/errorLog';
import { useIg } from '../../lib/instagram/IgBridge';
import { clearSaved, ensureFresh, loadCache, patchSaved, refreshSaved, removeSavedLocally, useSaved } from '../../lib/instagram/savedFeed';
import { useStore } from '../../lib/localStore';
import { toast } from '../../lib/toast';
import type { Reel } from '../../lib/types';

/** True random shuffle (Fisher-Yates with Math.random) with duplicates removed: each reel appears once. */
function shuffled(ids: string[], _seed?: number) {
  const a = [...new Set(ids)];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function SavedScreen() {
  const ig = useIg();
  const { state, set, ready } = useStore();
  const saved = useSaved();
  const [focused, setFocused] = useState(true);
  const [seed, setSeed] = useState(() => Date.now() % 2147483647);
  const [shareReel, setShareReel] = useState<Reel | null>(null);
  const webShare = useRef<WebShareHandle>(null);
  const sendQueue = useRef<{ reel: Reel; t: any; remove: boolean }[]>([]);
  const sendBusy = useRef(false);
  const restDead = useRef(false);
  const runQueue = useCallback(async () => {
    if (sendBusy.current) return;
    sendBusy.current = true;
    while (sendQueue.current.length) {
      const { reel, t, remove } = sendQueue.current[0];
      let ok = false;
      if (!restDead.current) {
        try { ok = await shareToUser(ig, reel.id, t.username, t.name); } catch (e: any) { logError('share', e?.message ?? 'Send failed'); }
        if (!ok) restDead.current = true; // old route blocked: go straight to the share sheet next time
      }
      if (!ok && reel.code && webShare.current) ok = await webShare.current.send(reel.code, t.username);
      sendQueue.current.shift();
      if (ok) {
        toast(`Sent to ${t.label} ✓`);
        if (remove) await unsaveRef.current?.(reel, true);
      } else showFailure(`Send to ${t.label}`);
    }
    sendBusy.current = false;
  }, [ig]);
  const unsaveRef = useRef<((r: Reel, quiet?: boolean) => Promise<any>) | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState<Record<string, true>>({});
  const watchedRef = useRef(state.watched);
  watchedRef.current = state.watched;

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  useEffect(() => {
    loadCache();
  }, []);

  // Refresh once after login (video links in the cache expire after a while).
  const didRefresh = useRef(false);
  useEffect(() => {
    if (ig.loggedIn && !didRefresh.current) {
      didRefresh.current = true;
      refreshSaved(ig);
    }
  }, [ig.loggedIn, ig]);

  // The feed is a play queue over the WHOLE saved index (first to oldest).
  // Built once, then only appended to as more of the index loads, so it never jumps or runs dry.
  const [queue, setQueue] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const [startAnyway, setStartAnyway] = useState(false);
  // Shuffle waits for the WHOLE saved list (first run only), so the very first reel can be any of them.
  const waitingForAll = false; // never block: start instantly, the rest mixes in as it loads
  const builtFor = useRef<string>('');

  useEffect(() => {
    if (!ready || saved.reels.length === 0 || waitingForAll) return;
    const key = `${state.shuffle}:${seed}`;
    const unwatched = [...new Set(saved.reels.filter((r) => !watchedRef.current[r.id] && !watchedRef.current[roundedId(r.id)]).map((r) => r.id))];
    if (builtFor.current !== key) {
      builtFor.current = key;
      setQueue(state.shuffle ? shuffled(unwatched, seed) : unwatched);
      setActive(0);
      return;
    }
    setQueue((q) => {
      const have = new Set(q);
      const extra = unwatched.filter((id) => !have.has(id));
      if (!extra.length) return q;
      if (state.shuffle) {
        // Mix new arrivals into the part of the queue not watched yet, so randomness covers everything.
        const head = q.slice(0, active + 2);
        return [...head, ...shuffled([...q.slice(active + 2), ...extra], seed)];
      }
      return [...q, ...extra];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, saved.version, state.shuffle, seed, waitingForAll]);

  const byIdAll = useMemo(() => new Map(saved.reels.map((r) => [r.id, r])), [saved.reels]);
  const lastSeen = useRef(new Map<string, Reel>());
  const feed = useMemo(
    () =>
      queue
        .map((id) => {
          const r = byIdAll.get(id) ?? lastSeen.current.get(id); // unsaved reels stay in place
          if (r) lastSeen.current.set(id, r);
          return r;
        })
        .filter(Boolean) as Reel[],
    [queue, byIdAll],
  );

  // Fresh links for the current reel (only swapped in if its link fails) and the next four, fetched ahead.
  useEffect(() => {
    if (ig.loggedIn && feed.length) ensureFresh(ig, feed.slice(active, active + 5));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, feed.length, ig.loggedIn]);

  const unwatchedCount = saved.reels.filter((r) => !state.watched[r.id] && !state.watched[roundedId(r.id)]).length;

  function showFailure(what: string) {
    Alert.alert(`${what} did not reach Instagram`, lastError() || 'No details', [
      { text: 'Copy details', onPress: () => Clipboard.setStringAsync(errorLogText()).then(() => toast('Copied. Paste it to Claude.')) },
      { text: 'OK' },
    ]);
  }

  unsaveRef.current = (r, q) => unsave(r, q);
  async function unsave(r: Reel, quiet = false) {
    const ok = await setSaved(ig, r.id, false);
    if (ok) {
      setUnsaved((u) => ({ ...u, [r.id]: true }));
      removeSavedLocally(r.id);
      if (!quiet) toast('Removed from Instagram Saved');
    } else showFailure('Unsave');
    return ok;
  }

  const byId = useMemo(() => new Map(saved.reels.map((r) => [r.id, r])), [saved.reels]);

  const actionsFor = useCallback(
    (item: Reel) => {
      const r = byId.get(item.id) ?? item;
      return {
      liked: !!r.hasLiked,
      saved: !unsaved[r.id],
      onLike: async () => {
        const next = !r.hasLiked;
        patchSaved(r.id, { hasLiked: next, likeCount: (r.likeCount ?? 0) + (next ? 1 : -1) });
        let ok = await setLike(ig, r.id, next);
        if (ok) {
          // Ask Instagram whether the like really stuck before saying so.
          const info = await fetchMediaInfo(ig, r.id);
          if (info && info.hasLiked !== next) {
            ok = false;
            logError(next ? 'like' : 'unlike', `Instagram replied OK but the reel shows has_liked=${info.hasLiked}`);
          }
        }
        if (ok) {
          toast(next ? '❤ Liked on Instagram' : 'Unliked on Instagram');
        } else {
          patchSaved(r.id, { hasLiked: r.hasLiked, likeCount: r.likeCount });
          showFailure(next ? 'Like' : 'Unlike');
        }
      },
      onSave: async () => {
        if (unsaved[r.id]) {
          const ok = await setSaved(ig, r.id, true);
          if (ok) {
            setUnsaved((u) => {
              const n = { ...u };
              delete n[r.id];
              return n;
            });
            toast('Saved again');
          } else showFailure('Save');
        } else unsave(r);
      },
      onShare: () => setShareReel(r),
      downloading: downloading === r.id,
      onDownload: async () => {
        if (downloading) return;
        setDownloading(r.id);
        try {
          await downloadReel(r);
          const removed = await unsave(r, true);
          toast(removed ? 'Downloaded to Offline and removed from Saved' : 'Downloaded to Offline');
        } catch (e: any) {
          toast(e?.message ?? 'Download failed');
        } finally {
          setDownloading(null);
        }
      },
      onWatched: () => set((s) => ({ watched: { ...s.watched, [r.id]: Date.now() } })),
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [byId, ig, unsaved, downloading, set],
  );

  if (!ig.loggedIn && saved.reels.length === 0) {
    return (
      <CenterMessage
        icon="logo-instagram"
        title="Your saved reels"
        body="Log in to Instagram once. Your saved reels show up here, and likes, saves and shares sync back to Instagram."
        action="Log in to Instagram"
        onAction={ig.showLogin}
      />
    );
  }

  const subtitle = saved.progress || (saved.error ? `⚠ ${saved.error}` : `${unwatchedCount} unwatched of ${saved.reels.length} saved reels`);

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {waitingForAll ? (
        <CenterMessage
          loading={saved.loading}
          icon="shuffle"
          title="Loading all your saved reels"
          body={`${saved.reels.length} loaded so far. Shuffle starts once the whole list is in, so any reel can come first. This only happens once.${saved.error ? `\n\n⚠ ${saved.error}` : ''}`}
          action="Start now with what's loaded"
          onAction={() => setStartAnyway(true)}
        />
      ) : feed.length === 0 ? (
        <CenterMessage
          loading={saved.loading}
          icon="checkmark-done"
          title={saved.loading ? 'Loading saved reels…' : 'All caught up'}
          body={saved.loading ? saved.progress : 'You have watched every saved reel. Clear watch history in Library to see them again.'}
        />
      ) : (
        <ReelFeed reels={feed} actionsFor={actionsFor} focused={focused && !shareReel} onActiveChange={setActive} />
      )}
      <ScreenHeader
        title="Saved"
        subtitle={subtitle}
        onLongPress={() => Clipboard.setStringAsync(errorLogText()).then(() => toast('Error log copied'))}
        right={
          <>
            <View style={styles.seg}>
              {(['newest', 'shuffle'] as const).map((m) => {
                const on = (m === 'shuffle') === state.shuffle;
                return (
                  <Pressable
                    key={m}
                    style={[styles.segBtn, on && styles.segOn]}
                    onPress={() => {
                      if (m === 'shuffle') setSeed(Date.now() % 2147483647); // new order on every tap
                      set({ shuffle: m === 'shuffle' });
                    }}
                  >
                    <Ionicons name={m === 'shuffle' ? 'shuffle' : 'time-outline'} size={15} color={on ? '#000' : '#fff'} />
                    <Text style={[styles.segText, on && { color: '#000' }]}>{m === 'shuffle' ? 'Shuffle' : 'Newest'}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable onPress={() => (ig.loggedIn ? refreshSaved(ig) : ig.showLogin())} onLongPress={() => ig.loggedIn && refreshSaved(ig, { full: true })} hitSlop={8}>
              <Ionicons name="refresh" size={24} color="#fff" />
            </Pressable>
            <Pressable
              hitSlop={8}
              onPress={() =>
                Alert.alert('Log out of Instagram?', 'You can log in again any time.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Log out', style: 'destructive', onPress: () => (ig.logout(), clearSaved()) },
                ])
              }
            >
              <Ionicons name="log-out-outline" size={26} color="#fff" />
            </Pressable>
          </>
        }
      />
      <ShareSheet
        reel={shareReel}
        onClose={() => setShareReel(null)}
        onSend={async (t, remove) => {
          if (!shareReel) return false;
          // Queue it and close at once; sends run one after another in the background.
          sendQueue.current.push({ reel: shareReel, t, remove });
          toast(sendQueue.current.length > 1 ? `Queued for ${t.label} (${sendQueue.current.length} waiting)` : `Sending to ${t.label}…`);
          runQueue();
          return true;
        }}
      />
      <WebShare ref={webShare} />
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { flexDirection: 'row', backgroundColor: 'rgba(40,40,40,0.85)', borderRadius: 18, padding: 3 },
  segBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 15 },
  segOn: { backgroundColor: '#fff' },
  segText: { color: '#fff', fontWeight: '700', fontSize: 13 },
});
