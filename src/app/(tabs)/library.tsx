import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { checkUpdateManually, versionLabel } from '../../lib/appUpdate';
import { errorLogText } from '../../lib/errorLog';
import { useLibraryList, type LibraryTab } from '../../lib/library';
import { toast } from '../../lib/toast';
import { useStore } from '../../lib/localStore';

const TABS: { key: LibraryTab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'liked', label: 'Liked', icon: 'heart' },
  { key: 'saved', label: 'Saved', icon: 'bookmark' },
  { key: 'watched', label: 'Watched', icon: 'eye' },
];

const EMPTY: Record<LibraryTab, [string, string]> = {
  liked: ['No liked videos yet', 'Tap the heart on a reel in Offline Reels and it shows up here.'],
  saved: ['No saved videos yet', 'Tap the bookmark on a reel in Offline Reels and it shows up here.'],
  watched: ['Nothing watched yet', "Reels you watch in the Saved tab are listed here, and they won't show up in the feed again."],
};

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { set } = useStore();
  const [tab, setTab] = useState<LibraryTab>('liked');
  const lists = { liked: useLibraryList('liked'), saved: useLibraryList('saved'), watched: useLibraryList('watched') };
  const items = lists[tab];
  const counts = useMemo(() => ({ liked: lists.liked.length, saved: lists.saved.length, watched: lists.watched.length }), [lists.liked.length, lists.saved.length, lists.watched.length]);

  return (
    <View style={[styles.wrap, { paddingTop: insets.top + 8 }]}>
      <View style={styles.headRow}>
        <Text style={styles.title}>Library</Text>
        <Pressable style={styles.logBtn} onPress={() => Clipboard.setStringAsync(errorLogText()).then(() => toast('Error log copied. Paste it to Claude.'))}>
          <Ionicons name="bug-outline" size={18} color="#fff" />
          <Text style={styles.logText}>Copy error log</Text>
        </Pressable>
      </View>
      <View style={styles.versionRow}>
        <Text style={styles.version}>{versionLabel()}</Text>
        <Pressable
          style={styles.logBtn}
          onPress={async () => {
            toast('Checking for updates…');
            Alert.alert('App update', await checkUpdateManually());
          }}
        >
          <Ionicons name="cloud-download-outline" size={18} color="#fff" />
          <Text style={styles.logText}>Check for updates</Text>
        </Pressable>
      </View>
      <View style={styles.chips}>
        {TABS.map((t) => (
          <Pressable key={t.key} style={[styles.chip, tab === t.key && styles.chipOn]} onPress={() => setTab(t.key)}>
            <Ionicons name={t.icon} size={20} color={tab === t.key ? '#000' : '#fff'} />
            <Text style={[styles.chipText, tab === t.key && { color: '#000' }]}>
              {t.label} ({counts[t.key]})
            </Text>
          </Pressable>
        ))}
      </View>
      {tab === 'watched' && items.length > 0 && (
        <Pressable
          style={styles.clear}
          onPress={() =>
            Alert.alert('Clear watch history?', 'All watched reels come back into your Saved feed.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Clear', style: 'destructive', onPress: () => set({ watched: {} }) },
            ])
          }
        >
          <Ionicons name="refresh-circle-outline" size={20} color="#ff6b6b" />
          <Text style={{ color: '#ff6b6b', fontWeight: '600' }}>Clear watch history</Text>
        </Pressable>
      )}
      {items.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name={TABS.find((t) => t.key === tab)!.icon} size={64} color="#fff" />
          <Text style={styles.emptyTitle}>{EMPTY[tab][0]}</Text>
          <Text style={styles.emptyBody}>{EMPTY[tab][1]}</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          numColumns={3}
          keyExtractor={(r) => `${r.source}:${r.id}`}
          columnWrapperStyle={{ gap: 3 }}
          contentContainerStyle={{ gap: 3, paddingBottom: 20 }}
          renderItem={({ item, index }) => (
            <Pressable style={styles.cell} onPress={() => router.push({ pathname: '/player', params: { list: tab, index: String(index) } })}>
              {item.thumb ? (
                <Image source={{ uri: item.thumb }} style={StyleSheet.absoluteFill} />
              ) : (
                <View style={[StyleSheet.absoluteFill, styles.noThumb]}>
                  <Ionicons name="film-outline" size={28} color="#666" />
                </View>
              )}
              <Text style={styles.cellText} numberOfLines={1}>
                {item.title}
              </Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000', paddingHorizontal: 12 },
  title: { color: '#fff', fontSize: 30, fontWeight: '800', marginLeft: 4 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#2c2c2e', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 },
  logText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  version: { color: '#777', fontSize: 12, marginLeft: 4, flex: 1 },
  versionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, marginBottom: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#2c2c2e', borderRadius: 24, paddingHorizontal: 16, paddingVertical: 10 },
  chipOn: { backgroundColor: '#fff' },
  chipText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  clear: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10, marginLeft: 4 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 30 },
  emptyTitle: { color: '#fff', fontSize: 22, fontWeight: '800' },
  emptyBody: { color: '#999', textAlign: 'center', fontSize: 15, lineHeight: 21 },
  cell: { flex: 1 / 3, aspectRatio: 9 / 16, backgroundColor: '#1c1c1e', borderRadius: 4, overflow: 'hidden', justifyContent: 'flex-end' },
  noThumb: { alignItems: 'center', justifyContent: 'center' },
  cellText: { color: '#fff', fontSize: 11, padding: 4, backgroundColor: 'rgba(0,0,0,0.45)' },
});
