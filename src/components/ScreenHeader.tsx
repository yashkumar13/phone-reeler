import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Title bar floating over the feed. */
export function ScreenHeader({ title, subtitle, right, onLongPress }: { title: string; subtitle?: string; right?: React.ReactNode; onLongPress?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.wrap, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
      <View style={styles.row} pointerEvents="box-none">
        <Text style={styles.title} onLongPress={onLongPress}>
          {title}
        </Text>
        <View style={styles.right}>{right}</View>
      </View>
      {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 18, zIndex: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#fff', fontSize: 24, fontWeight: '800', textShadowColor: '#000', textShadowRadius: 6 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  sub: { color: '#ddd', fontSize: 14, marginTop: 4, textShadowColor: '#000', textShadowRadius: 6 },
});
