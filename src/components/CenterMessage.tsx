import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

export function CenterMessage({ icon, title, body, loading, action, onAction }: {
  icon?: keyof typeof Ionicons.glyphMap; title: string; body?: string; loading?: boolean; action?: string; onAction?: () => void;
}) {
  return (
    <View style={styles.wrap}>
      {loading ? <ActivityIndicator size="large" color="#fff" /> : icon ? <Ionicons name={icon} size={64} color="#fff" /> : null}
      <Text style={styles.title}>{title}</Text>
      {body ? <Text style={styles.body}>{body}</Text> : null}
      {action && onAction ? (
        <Pressable style={styles.btn} onPress={onAction}>
          <Text style={styles.btnText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: '#000' },
  title: { color: '#fff', fontSize: 22, fontWeight: '800', textAlign: 'center' },
  body: { color: '#999', fontSize: 15, textAlign: 'center', lineHeight: 21 },
  btn: { marginTop: 8, backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 22, paddingVertical: 12 },
  btnText: { color: '#000', fontWeight: '700', fontSize: 15 },
});
