import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Image, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../lib/localStore';
import { toast } from '../../lib/toast';
import type { Note } from '../../lib/types';

function noteHeader(n: Note) {
  return `${n.source === 'instagram' ? '@' : ''}${n.title} · ${new Date(n.createdAt).toLocaleDateString()}`;
}

export default function NotesScreen() {
  const insets = useSafeAreaInsets();
  const { state, set } = useStore();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const notes = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? state.notes.filter((n) => n.text.toLowerCase().includes(t) || n.title.toLowerCase().includes(t)) : state.notes;
  }, [state.notes, q]);

  /** One tap: every note in one text, copied and opened in the share sheet. */
  async function exportAll() {
    if (!state.notes.length) return toast('No notes yet');
    const body =
      `Phone Reeler notes (${state.notes.length})\n\n` +
      state.notes.map((n, i) => `${i + 1}. ${noteHeader(n)}\n${n.text}`).join('\n\n────────\n\n');
    await Clipboard.setStringAsync(body);
    toast('All notes copied');
    Share.share({ title: 'Phone Reeler notes', message: body }).catch(() => {});
  }

  function remove(n: Note) {
    Alert.alert('Delete note?', noteHeader(n), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => set((s) => ({ notes: s.notes.filter((x) => x.id !== n.id) })) },
    ]);
  }

  return (
    <View style={[styles.wrap, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Notes</Text>
        <Pressable style={styles.export} onPress={exportAll} hitSlop={8}>
          <Ionicons name="share-outline" size={24} color="#fff" />
          <Text style={styles.exportText}>Export all</Text>
        </Pressable>
      </View>
      <TextInput style={styles.search} value={q} onChangeText={setQ} placeholder={`Search ${state.notes.length} notes`} placeholderTextColor="#777" />
      <FlatList
        data={notes}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{ gap: 12, paddingBottom: 30 }}
        ListEmptyComponent={<Text style={styles.empty}>Tap Extract on any reel to save its caption, on-screen text and what is said.</Text>}
        renderItem={({ item }) => {
          const expanded = open === item.id;
          return (
            <Pressable style={styles.card} onPress={() => setOpen(expanded ? null : item.id)} onLongPress={() => remove(item)}>
              {item.thumb ? <Image source={{ uri: item.thumb }} style={styles.thumb} /> : <View style={[styles.thumb, styles.thumbEmpty]}><Ionicons name="film-outline" size={26} color="#666" /></View>}
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.source === 'instagram' ? `@${item.title}` : item.title}
                </Text>
                <Text style={styles.cardText} numberOfLines={expanded ? undefined : 2} selectable={expanded}>
                  {item.text}
                </Text>
                <View style={styles.cardFoot}>
                  <Text style={styles.date}>{new Date(item.createdAt).toLocaleDateString()}</Text>
                  {expanded && (
                    <View style={{ flexDirection: 'row', gap: 18 }}>
                      <Pressable onPress={() => Clipboard.setStringAsync(item.text).then(() => toast('Copied'))} hitSlop={8}>
                        <Ionicons name="copy-outline" size={20} color="#ccc" />
                      </Pressable>
                      <Pressable onPress={() => Share.share({ message: item.text })} hitSlop={8}>
                        <Ionicons name="share-social-outline" size={20} color="#ccc" />
                      </Pressable>
                      <Pressable onPress={() => remove(item)} hitSlop={8}>
                        <Ionicons name="trash-outline" size={20} color="#ff6b6b" />
                      </Pressable>
                    </View>
                  )}
                </View>
              </View>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={22} color="#aaa" />
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000', paddingHorizontal: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  title: { color: '#fff', fontSize: 30, fontWeight: '800' },
  export: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  exportText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  search: { backgroundColor: '#1c1c1e', color: '#fff', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, marginBottom: 14 },
  empty: { color: '#888', textAlign: 'center', marginTop: 60, lineHeight: 21, paddingHorizontal: 20 },
  card: { flexDirection: 'row', gap: 14, backgroundColor: '#1c1c1e', borderRadius: 16, padding: 14, alignItems: 'flex-start' },
  thumb: { width: 62, height: 80, borderRadius: 10, backgroundColor: '#333' },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  cardText: { color: '#ddd', fontSize: 14, lineHeight: 20, marginTop: 4 },
  cardFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  date: { color: '#888', fontSize: 13 },
});
