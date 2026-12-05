import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { fetchInbox, type InboxThread } from '../lib/instagram/api';
import { useIg } from '../lib/instagram/IgBridge';
import { useStore } from '../lib/localStore';
import { toast } from '../lib/toast';
import type { Reel, ShareTarget } from '../lib/types';

const DEFAULT_LABELS = ['Movies & series', 'To do & explore'];

export function ShareSheet({ reel, onClose, onSend }: { reel: Reel | null; onClose: () => void; onSend: (t: ShareTarget, removeFromSaved: boolean) => Promise<void> }) {
  const { state, set } = useStore();
  const ig = useIg();
  const [editing, setEditing] = useState(false);
  const [inbox, setInbox] = useState<InboxThread[] | null>(null);
  const [slot, setSlot] = useState(0);
  const [sending, setSending] = useState<string | null>(null);

  async function openEditor() {
    setEditing(true);
    if (!inbox) {
      try {
        setInbox(await fetchInbox(ig));
      } catch (e: any) {
        toast(e?.message ?? 'Could not load chats');
        setInbox([]);
      }
    }
  }

  function pick(t: InboxThread) {
    const targets = [...state.shareTargets];
    const label = targets[slot]?.label ?? DEFAULT_LABELS[slot] ?? `Chat ${slot + 1}`;
    targets[slot] = { id: t.threadId, threadId: t.threadId, name: t.name, username: t.username, label };
    set({ shareTargets: targets });
    toast(`${label} → ${t.name}`);
  }

  function rename(i: number, label: string) {
    const targets = [...state.shareTargets];
    if (targets[i]) targets[i] = { ...targets[i], label };
    set({ shareTargets: targets });
  }

  async function send(t: ShareTarget) {
    setSending(t.id);
    try {
      await onSend(t, state.removeAfterShare);
      onClose();
    } finally {
      setSending(null);
    }
  }

  const slots = Math.max(2, state.shareTargets.length);

  return (
    <Modal visible={!!reel} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          {!editing ? (
            <>
              <Text style={styles.h}>Send to</Text>
              {state.shareTargets.length === 0 && <Text style={styles.muted}>No chats set up yet. Tap Edit chats.</Text>}
              {state.shareTargets.map((t) => (
                <Pressable key={t.id} style={styles.target} onPress={() => send(t)}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{t.name[0]?.toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>{t.label}</Text>
                    <Text style={styles.muted} numberOfLines={1}>
                      {t.name}
                      {t.username ? ` · @${t.username}` : ''}
                    </Text>
                  </View>
                  {sending === t.id ? <ActivityIndicator color="#0095f6" /> : <Ionicons name="paper-plane" size={28} color="#0095f6" />}
                </Pressable>
              ))}
              <View style={styles.sep} />
              <View style={styles.rowBetween}>
                <Text style={styles.text}>Also remove from my Saved</Text>
                <Switch value={state.removeAfterShare} onValueChange={(v) => set({ removeAfterShare: v })} />
              </View>
              <Pressable style={styles.link} onPress={openEditor}>
                <Ionicons name="create-outline" size={22} color="#0095f6" />
                <Text style={styles.linkText}>Edit chats</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.rowBetween}>
                <Text style={styles.h}>Edit chats</Text>
                <Pressable onPress={() => setEditing(false)}>
                  <Text style={styles.linkText}>Done</Text>
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {Array.from({ length: slots + 1 }, (_, i) => (
                  <Pressable key={i} onPress={() => setSlot(i)} style={[styles.slot, slot === i && styles.slotOn]}>
                    <Text style={[styles.text, slot === i && { color: '#000' }]}>
                      {state.shareTargets[i]?.label ?? DEFAULT_LABELS[i] ?? '+ New'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {state.shareTargets[slot] && (
                <TextInput style={styles.input} value={state.shareTargets[slot].label} onChangeText={(v) => rename(slot, v)} placeholder="Label" placeholderTextColor="#666" />
              )}
              <Text style={styles.muted}>Pick the chat for this slot:</Text>
              {inbox === null ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <FlatList
                  style={{ maxHeight: 300 }}
                  data={inbox}
                  keyExtractor={(t) => t.threadId}
                  renderItem={({ item }) => (
                    <Pressable style={styles.target} onPress={() => pick(item)}>
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{item.name[0]?.toUpperCase()}</Text>
                      </View>
                      <Text style={[styles.text, { flex: 1 }]} numberOfLines={1}>
                        {item.name} {item.username ? `· @${item.username}` : ''}
                      </Text>
                      {state.shareTargets[slot]?.threadId === item.threadId && <Ionicons name="checkmark" size={22} color="#0095f6" />}
                    </Pressable>
                  )}
                />
              )}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: '#1c1c1e', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 30, gap: 12 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#555' },
  h: { color: '#fff', fontSize: 22, fontWeight: '700' },
  target: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#333', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 22, fontWeight: '700' },
  label: { color: '#fff', fontSize: 18, fontWeight: '700' },
  muted: { color: '#999', fontSize: 14 },
  text: { color: '#fff', fontSize: 15 },
  sep: { height: 1, backgroundColor: '#333' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  linkText: { color: '#0095f6', fontSize: 17, fontWeight: '600' },
  slot: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: '#2c2c2e' },
  slotOn: { backgroundColor: '#fff' },
  input: { color: '#fff', backgroundColor: '#111', borderRadius: 10, padding: 10, fontSize: 15 },
});
