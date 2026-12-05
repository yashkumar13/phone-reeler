import { Ionicons } from '@expo/vector-icons';
import * as MediaLibrary from 'expo-media-library/legacy';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { CenterMessage } from '../../components/CenterMessage';
import { ReelFeed } from '../../components/ReelFeed';
import { ScreenHeader } from '../../components/ScreenHeader';
import { ALBUM } from '../../lib/downloadReel';
import { useStore } from '../../lib/localStore';
import type { Reel } from '../../lib/types';

const toReel = (a: MediaLibrary.Asset): Reel => ({
  id: a.id,
  source: 'offline',
  uri: a.uri,
  title: a.filename,
  createdAt: a.creationTime,
});

export default function OfflineScreen() {
  const { state, set, ready } = useStore();
  const [perm, requestPerm] = MediaLibrary.usePermissions({ granularPermissions: ['video'] });
  const [albums, setAlbums] = useState<MediaLibrary.Album[]>([]);
  const [reels, setReels] = useState<Reel[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [picker, setPicker] = useState(false);
  const [focused, setFocused] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const load = useCallback(
    async (reset: boolean) => {
      if (!perm?.granted) return;
      setLoading(true);
      try {
        const page = await MediaLibrary.getAssetsAsync({
          mediaType: MediaLibrary.MediaType.video,
          sortBy: [[MediaLibrary.SortBy.creationTime, false]],
          first: 40,
          after: reset ? undefined : cursor,
          album: state.offlineAlbum ?? undefined,
        });
        const next = page.assets.map(toReel);
        setReels((r) => (reset ? next : [...r, ...next]));
        setCursor(page.endCursor);
        setHasMore(page.hasNextPage);
      } finally {
        setLoading(false);
      }
    },
    [perm?.granted, cursor, state.offlineAlbum],
  );

  // Pick the "Phone Reeler" album by default the first time it exists.
  useEffect(() => {
    if (!perm?.granted || !ready) return;
    MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true }).then((list) => {
      setAlbums(list.filter((a) => a.assetCount > 0));
      if (state.offlineAlbum === null) {
        const mine = list.find((a) => a.title === ALBUM);
        if (mine) set({ offlineAlbum: mine.id });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perm?.granted, ready]);

  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perm?.granted, state.offlineAlbum]);

  const actionsFor = useCallback(
    (r: Reel) => ({
      liked: !!state.liked[r.id],
      saved: !!state.saved[r.id],
      onLike: () =>
        set((s) => {
          const liked = { ...s.liked };
          if (liked[r.id]) delete liked[r.id];
          else liked[r.id] = r;
          return { liked };
        }),
      onSave: () =>
        set((s) => {
          const saved = { ...s.saved };
          if (saved[r.id]) delete saved[r.id];
          else saved[r.id] = r;
          return { saved };
        }),
    }),
    [state.liked, state.saved, set],
  );

  if (!perm) return <CenterMessage loading title="Loading…" />;
  if (!perm.granted)
    return <CenterMessage icon="film-outline" title="Play your downloaded reels" body="Allow access to your videos to watch them here." action="Allow access" onAction={requestPerm} />;

  const albumName = state.offlineAlbum ? albums.find((a) => a.id === state.offlineAlbum)?.title ?? ALBUM : 'All videos';

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {reels.length === 0 && !loading ? (
        <CenterMessage icon="film-outline" title="No videos here" body={`Nothing in "${albumName}" yet. Download reels from the Saved tab or pick another album.`} />
      ) : (
        <ReelFeed reels={reels} actionsFor={actionsFor} focused={focused} onEndReached={() => hasMore && !loading && load(false)} />
      )}
      <ScreenHeader
        title="Offline Reels"
        right={
          <>
            <Pressable style={styles.pill} onPress={() => setPicker(true)}>
              <Text style={styles.pillText} numberOfLines={1}>
                {albumName}
              </Text>
              <Ionicons name="chevron-down" size={18} color="#fff" />
            </Pressable>
            <Pressable onPress={() => load(true)} hitSlop={10}>
              <Ionicons name="refresh" size={26} color="#fff" />
            </Pressable>
          </>
        }
      />
      <Modal visible={picker} transparent animationType="fade" onRequestClose={() => setPicker(false)}>
        <Pressable style={styles.backdrop} onPress={() => setPicker(false)}>
          <View style={styles.menu}>
            <FlatList
              data={[{ id: '', title: 'All videos', assetCount: 0 } as MediaLibrary.Album, ...albums]}
              keyExtractor={(a) => a.id || 'all'}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.menuItem}
                  onPress={() => {
                    set({ offlineAlbum: item.id || null });
                    setPicker(false);
                  }}
                >
                  <Text style={styles.menuText}>{item.title}</Text>
                  {item.assetCount ? <Text style={styles.count}>{item.assetCount}</Text> : null}
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, maxWidth: 170 },
  pillText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 30 },
  menu: { backgroundColor: '#1c1c1e', borderRadius: 16, maxHeight: '70%', paddingVertical: 6 },
  menuItem: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14 },
  menuText: { color: '#fff', fontSize: 16 },
  count: { color: '#888', fontSize: 15 },
});
