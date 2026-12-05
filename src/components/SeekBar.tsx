import React, { useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';

const fmt = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/**
 * Instagram-style scrubber: thin line while playing, grows with a thumb and time readout while you drag.
 * Tap anywhere on it to jump, or drag to scrub.
 */
export function SeekBar({ progress, duration, onSeek }: { progress: number; duration: number; onSeek: (fraction: number) => void }) {
  const bar = useRef<any>(null);
  const width = useRef(1);
  const left = useRef(0);
  const [drag, setDrag] = useState<number | null>(null);
  const cb = useRef({ onSeek });
  cb.current.onSeek = onSeek;

  const at = (pageX: number) => Math.min(1, Math.max(0, (pageX - left.current) / width.current));

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 2,
      // Don't let the vertical feed steal a horizontal scrub.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        bar.current?.measureInWindow((x: number, _y: number, w: number) => {
          left.current = x;
          width.current = w || 1;
        });
        setDrag(at(e.nativeEvent.pageX));
      },
      onPanResponderMove: (e) => setDrag(at(e.nativeEvent.pageX)),
      onPanResponderRelease: (e) => {
        cb.current.onSeek(at(e.nativeEvent.pageX));
        setDrag(null);
      },
      onPanResponderTerminate: () => setDrag(null),
    }),
  ).current;

  const shown = drag ?? progress;
  const pct = `${Math.min(100, Math.max(0, shown * 100))}%` as const;

  return (
    <View>
      {drag !== null && duration > 0 && (
        <Text style={styles.time}>
          {fmt(drag * duration)} / {fmt(duration)}
        </Text>
      )}
      <View
        style={styles.hit}
        ref={bar}
        onLayout={() =>
          bar.current?.measureInWindow((x: number, _y: number, w: number) => {
            left.current = x;
            width.current = w || 1;
          })
        }
        {...pan.panHandlers}
      >
        <View style={[styles.track, drag !== null && styles.trackBig]}>
          <View style={[styles.fill, { width: pct }]} />
        </View>
        {drag !== null && <View style={[styles.thumb, { left: pct }]} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { height: 28, justifyContent: 'center' },
  track: { height: 3, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 2, overflow: 'hidden' },
  trackBig: { height: 6, borderRadius: 3 },
  fill: { height: '100%', backgroundColor: '#fff' },
  thumb: { position: 'absolute', width: 16, height: 16, borderRadius: 8, backgroundColor: '#fff', marginLeft: -8, top: 6 },
  time: { color: '#fff', fontSize: 22, fontWeight: '700', textAlign: 'center', marginBottom: 8, textShadowColor: '#000', textShadowRadius: 8 },
});
