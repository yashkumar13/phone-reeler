import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReelFeed } from '../components/ReelFeed';
import { useLibraryList, type LibraryTab } from '../lib/library';
import { useStore } from '../lib/localStore';
import type { Reel } from '../lib/types';

/** Plays a Library list starting from the tapped reel. */
export default function PlayerScreen() {
  const { list = 'liked', index = '0' } = useLocalSearchParams<{ list: LibraryTab; index: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { state, set } = useStore();
  const all = useLibraryList(list);
  const reels = useMemo(() => all.slice(Number(index) || 0), [all, index]);

  const toggle = useCallback(
    (key: 'liked' | 'saved', r: Reel) =>
      set((s) => {
        const m = { ...s[key] };
        if (m[r.id]) delete m[r.id];
        else m[r.id] = r;
        return { [key]: m };
      }),
    [set],
  );

  const actionsFor = useCallback(
    (r: Reel) => ({
      liked: r.source === 'offline' ? !!state.liked[r.id] : !!r.hasLiked,
      saved: r.source === 'offline' ? !!state.saved[r.id] : true,
      onLike: () => r.source === 'offline' && toggle('liked', r),
      onSave: () => r.source === 'offline' && toggle('saved', r),
    }),
    [state.liked, state.saved, toggle],
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <ReelFeed reels={reels} actionsFor={actionsFor} focused />
      <Pressable style={[styles.back, { top: insets.top + 10 }]} onPress={() => router.back()} hitSlop={10}>
        <Ionicons name="chevron-back" size={30} color="#fff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({ back: { position: 'absolute', left: 12 } });
