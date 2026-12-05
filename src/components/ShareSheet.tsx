import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useStore } from '../lib/localStore';
import { SHARE_TARGETS } from '../lib/shareTargets';
import type { Reel, ShareTarget } from '../lib/types';

export function ShareSheet({ reel, onClose, onSend }: { reel: Reel | null; onClose: () => void; onSend: (t: ShareTarget, removeFromSaved: boolean) => Promise<boolean> }) {
  const { state, set } = useStore();
  const [sending, setSending] = useState<string | null>(null);

  async function send(t: ShareTarget) {
    if (sending) return;
    setSending(t.id);
    try {
      if (await onSend(t, state.removeAfterShare)) onClose();
    } finally {
      setSending(null);
    }
  }

  return (
    <Modal visible={!!reel} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.h}>Send to</Text>
          {SHARE_TARGETS.map((t) => (
            <Pressable key={t.id} style={styles.target} onPress={() => send(t)}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{t.name[0]}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{t.label}</Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {t.name} · @{t.username}
                </Text>
              </View>
              {sending === t.id ? <ActivityIndicator color="#0095f6" /> : <Ionicons name="paper-plane" size={28} color="#0095f6" />}
            </Pressable>
          ))}
          <View style={styles.sep} />
          <View style={styles.row}>
            <Text style={styles.text}>Also remove from my Saved</Text>
            <Switch value={state.removeAfterShare} onValueChange={(v) => set({ removeAfterShare: v })} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: '#262626', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 18, paddingBottom: 32, gap: 14 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#555' },
  h: { color: '#fff', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  target: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 4 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#3a3a3a', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 22, fontWeight: '700' },
  label: { color: '#fff', fontSize: 16, fontWeight: '700' },
  muted: { color: '#a8a8a8', fontSize: 14 },
  text: { color: '#fff', fontSize: 15 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: '#444' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
