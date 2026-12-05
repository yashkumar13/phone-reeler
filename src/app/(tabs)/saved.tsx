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
import { setLike, setSaved, shareToUser } from '../../lib/instagram/api';
import { errorLogText, lastError } from '../../lib/errorLog';
import { useIg } from '../../lib/instagram/IgBridge';
import { clearSaved, loadCache, patchSaved, refreshSaved, removeSavedLocally, useSaved } from '../../lib/instagram/savedFeed';
import { useStore } from '../../lib/localStore';
import { toast } from '../../lib/toast';
import type { Reel } from '../../lib/types';

function shuffled<T>(arr: T[], seed: number) {
  const a = [...arr];
  let x = seed || 1;
  for (let i = a.length - 1; i > 0; i--) {
    x = (x * 16807) % 2147483647;
    const j = x % (i + 1);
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

  // The feed order is fixed when the list loads or shuffle changes, so watching doesn't reshuffle it.
  const feed = useMemo(() => {
    // Wait for stored data, otherwise the watched list is still empty and watched reels slip back in.
    if (!ready) return [];
    const unwatched = saved.reels.filter((r) => !watchedRef.current[r.id]);
    return state.shuffle ? shuffled(unwatched, seed) : unwatched;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, saved.version, state.shuffle, seed]);

  const unwatchedCount = saved.reels.filter((r) => !state.watched[r.id]).length;

  function showFailure(what: string) {
    Alert.alert(`${what} did not reach Instagram`, lastError() || 'No details', [
      { text: 'Copy details', onPress: () => Clipboard.setStringAsync(errorLogText()).then(() => toast('Copied. Paste it to Claude.')) },
      { text: 'OK' },
    ]);
  }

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
        const ok = await setLike(ig, r.id, next);
        if (!ok) {
          patchSaved(r.id, { hasLiked: r.hasLiked, likeCount: r.likeCount });
          showFailure('Like');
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
      {feed.length === 0 ? (
        <CenterMessage
          loading={saved.loading}
          icon="checkmark-done"
          title={saved.loading ? 'Loading saved reels…' : 'All caught up'}
          body={saved.loading ? saved.progress : 'You have watched every saved reel. Clear watch history in Library to see them again.'}
        />
      ) : (
        <ReelFeed reels={feed} actionsFor={actionsFor} focused={focused && !shareReel} />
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
            <Pressable onPress={() => (ig.loggedIn ? refreshSaved(ig) : ig.showLogin())} hitSlop={8}>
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
          try {
            const ok = await shareToUser(ig, shareReel.id, t.username);
            if (!ok) {
              toast('Send failed');
              return false;
            }
          } catch (e: any) {
            toast(e?.message ?? 'Send failed');
            return false;
          }
          toast(`Sent to ${t.label}`);
          if (remove) await unsave(shareReel, true);
          return true;
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { flexDirection: 'row', backgroundColor: 'rgba(40,40,40,0.85)', borderRadius: 18, padding: 3 },
  segBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 15 },
  segOn: { backgroundColor: '#fff' },
  segText: { color: '#fff', fontWeight: '700', fontSize: 13 },
});
