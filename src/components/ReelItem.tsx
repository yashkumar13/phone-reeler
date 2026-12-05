import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../lib/localStore';
import type { Reel } from '../lib/types';
import { SeekBar } from './SeekBar';

export type ReelActions = {
  liked: boolean;
  saved: boolean;
  onLike: () => void;
  onSave: () => void;
  onExtract: (player: VideoPlayer) => void;
  onShare?: () => void;
  onDownload?: () => void;
  downloading?: boolean;
  likeCount?: number;
  onWatched?: () => void;
};

export function ReelItem({ reel, active, height, actions }: { reel: Reel; active: boolean; height: number; actions: ReelActions }) {
  const { state, set } = useStore();
  const [paused, setPaused] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const watchedSent = useRef(false);

  const player = useVideoPlayer(active ? reel.uri : null, (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = 0.5;
  });
  const { currentTime } = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  const { status } = useEvent(player, 'statusChange', { status: player.status });

  useEffect(() => {
    player.muted = state.muted;
  }, [player, state.muted]);

  useEffect(() => {
    if (active && !paused) player.play();
    else player.pause();
  }, [active, paused, player]);

  useEffect(() => {
    if (!active) setPaused(false);
  }, [active]);

  // Counts as watched after 3s or 70% of the reel, whichever comes first.
  const duration = player.duration || 0;
  useEffect(() => {
    if (!active || watchedSent.current || !actions.onWatched) return;
    if (currentTime >= 3 || (duration > 0 && currentTime / duration >= 0.7)) {
      watchedSent.current = true;
      actions.onWatched();
    }
  }, [active, currentTime, duration, actions]);

  const caption = reel.caption?.trim();

  return (
    <View style={[styles.wrap, { height }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setPaused((p) => !p)}>
        {active ? (
          <VideoView style={StyleSheet.absoluteFill} player={player} contentFit="contain" nativeControls={false} />
        ) : null}
      </Pressable>

      {active && status === 'loading' && <ActivityIndicator style={styles.center} color="#fff" size="large" />}
      {paused && (
        <View style={styles.center} pointerEvents="none">
          <Ionicons name="play" size={72} color="rgba(255,255,255,0.9)" />
        </View>
      )}

      <View style={styles.side}>
        <Action icon={actions.liked ? 'heart' : 'heart-outline'} color={actions.liked ? '#ff3040' : '#fff'} label={fmt(actions.likeCount ?? reel.likeCount)} onPress={actions.onLike} />
        <Action icon={actions.saved ? 'bookmark' : 'bookmark-outline'} onPress={actions.onSave} />
        <Action icon="document-text-outline" label="Extract" onPress={() => actions.onExtract(player)} />
        {actions.onDownload && (
          <Action icon={actions.downloading ? 'hourglass-outline' : 'download-outline'} label="Save" onPress={actions.onDownload} />
        )}
        {actions.onShare && <Action icon="paper-plane-outline" onPress={actions.onShare} />}
        <Action icon={state.muted ? 'volume-mute' : 'volume-high'} onPress={() => set((s) => ({ muted: !s.muted }))} />
      </View>

      <View style={styles.bottom}>
        <Text style={styles.title} numberOfLines={1}>
          {reel.source === 'instagram' ? `@${reel.title}` : reel.title}
        </Text>
        {caption ? (
          <Pressable onPress={() => setExpanded((e) => !e)}>
            <Text style={styles.caption} numberOfLines={expanded ? 12 : 1}>
              {caption}
            </Text>
          </Pressable>
        ) : null}
        <SeekBar
          duration={duration}
          progress={duration ? currentTime / duration : 0}
          onSeek={(f) => {
            if (duration) player.currentTime = f * duration;
          }}
        />
      </View>
    </View>
  );
}

function Action({ icon, label, color = '#fff', onPress }: { icon: keyof typeof Ionicons.glyphMap; label?: string; color?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.action} hitSlop={8}>
      <Ionicons name={icon} size={32} color={color} />
      {label ? <Text style={styles.actionLabel}>{label}</Text> : null}
    </Pressable>
  );
}

function fmt(n?: number) {
  if (n == null) return undefined;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}

const styles = StyleSheet.create({
  wrap: { width: '100%', backgroundColor: '#000' },
  center: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  side: { position: 'absolute', right: 10, bottom: 110, alignItems: 'center', gap: 18 },
  action: { alignItems: 'center' },
  actionLabel: { color: '#fff', fontSize: 12, fontWeight: '600', marginTop: 2 },
  bottom: { position: 'absolute', left: 14, right: 14, bottom: 8 },
  title: { color: '#fff', fontWeight: '700', fontSize: 15, marginRight: 70 },
  caption: { color: '#eee', fontSize: 14, marginTop: 4, marginRight: 70 },
});
