import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { CenterMessage } from '../../components/CenterMessage';
import { ReelFeed } from '../../components/ReelFeed';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ShareSheet } from '../../components/ShareSheet';
import { downloadReel } from '../../lib/downloadReel';
import { setLike, setSaved, shareToThread } from '../../lib/instagram/api';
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
  const { state, set } = useStore();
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
    const unwatched = saved.reels.filter((r) => !watchedRef.current[r.id]);
    return state.shuffle ? shuffled(unwatched, seed) : unwatched;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.version, state.shuffle, seed]);

  const unwatchedCount = saved.reels.filter((r) => !state.watched[r.id]).length;

  async function unsave(r: Reel, quiet = false) {
    const ok = await setSaved(ig, state.captured, r.id, false);
    if (ok) {
      setUnsaved((u) => ({ ...u, [r.id]: true }));
      removeSavedLocally(r.id);
      if (!quiet) toast('Removed from Instagram Saved');
    } else toast('Could not unsave. Try capture mode (⚡).');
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
        const ok = await setLike(ig, state.captured, r.id, next);
        if (!ok) {
          patchSaved(r.id, { hasLiked: r.hasLiked, likeCount: r.likeCount });
          toast('Like failed. Open capture mode (⚡) and like any post once.');
        }
      },
      onSave: async () => {
        if (unsaved[r.id]) {
          const ok = await setSaved(ig, state.captured, r.id, true);
          if (ok) {
            setUnsaved((u) => {
              const n = { ...u };
              delete n[r.id];
              return n;
            });
            toast('Saved again');
          } else toast('Could not save. Try capture mode (⚡).');
        } else unsave(r);
      },
      onShare: () => setShareReel(r),
      downloading: downloading === r.id,
      onDownload: async () => {
        if (downloading) return;
        setDownloading(r.id);
        try {
          await downloadReel(r);
          toast('Downloaded to Offline');
          if (state.removeAfterDownload) await unsave(r, true);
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
    [byId, ig, state.captured, state.removeAfterDownload, unsaved, downloading, set],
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
        title="Saved Reels"
        subtitle={subtitle}
        right={
          <>
            <Pressable
              style={[styles.pill, state.shuffle && styles.pillOn]}
              onPress={() => {
                setSeed(Date.now() % 2147483647);
                set((s) => ({ shuffle: !s.shuffle }));
                toast(state.shuffle ? 'Newest saved first' : 'Shuffle on');
              }}
            >
              <Ionicons name="shuffle" size={18} color={state.shuffle ? '#000' : '#fff'} />
              <Text style={[styles.pillText, state.shuffle && { color: '#000' }]}>Shuffle</Text>
            </Pressable>
            <Pressable onPress={ig.startCapture} hitSlop={8}>
              <Ionicons name="flash-outline" size={24} color="#fff" />
            </Pressable>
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
          if (!shareReel) return;
          const ok = await shareToThread(ig, state.captured, shareReel.id, t.threadId);
          if (!ok) return toast('Send failed. Try capture mode (⚡): share any post once.');
          toast(`Sent to ${t.label}`);
          if (remove) await unsave(shareReel, true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(60,60,60,0.85)', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7 },
  pillOn: { backgroundColor: '#fff' },
  pillText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
