import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Pressable, StyleSheet, Text, View } from 'react-native';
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

export function ReelItem({ reel, active, height, actions, holdPause = false }: { reel: Reel; active: boolean; height: number; actions: ReelActions; holdPause?: boolean }) {
  const { state, set } = useStore();
  const [paused, setPaused] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [controls, setControls] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watchedSent = useRef(false);

  // Lock the video link once a reel starts: a fresh link arriving mid-play must not restart it.
  // Switch only if the current link fails (expired) or playback hasn't really started yet.
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(active ? reel.uri : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const player = useVideoPlayer(src, (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = 0.5;
  });
  const { currentTime } = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  const { status } = useEvent(player, 'statusChange', { status: player.status });

  useEffect(() => {
    if (!active || !src || reel.uri === src) return;
    if (status === 'error' || currentTime < 0.3) setSrc(reel.uri);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reel.uri, status, active]);

  useEffect(() => {
    player.muted = state.muted;
  }, [player, state.muted]);

  useEffect(() => {
    player.playbackRate = state.speed || 1;
  }, [player, state.speed, src]);

  useEffect(() => {
    // holdPause (Extract sheet open) pauses in place without unloading, so nothing restarts.
    if (active && !paused && !holdPause) player.play();
    else player.pause();
  }, [active, paused, player, holdPause]);

  // Keep playing through outside interruptions (gallery save during Download, system dialogs, app switch):
  // if the reel should be playing but the player stopped, start it again.
  const shouldPlay = active && !paused && !holdPause;
  const shouldPlayRef = useRef(shouldPlay);
  shouldPlayRef.current = shouldPlay;
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  useEffect(() => {
    if (!shouldPlay || isPlaying || status !== 'readyToPlay') return;
    const t = setTimeout(() => shouldPlayRef.current && player.play(), 400);
    return () => clearTimeout(t);
  }, [shouldPlay, isPlaying, status, player]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && shouldPlayRef.current) player.play();
    });
    return () => sub.remove();
  }, [player]);

  useEffect(() => {
    if (!active) setPaused(false);
  }, [active]);

  // Counts as watched once it has been on screen for about a second, so it never comes back.
  const duration = player.duration || 0;
  useEffect(() => {
    if (!active || watchedSent.current || !actions.onWatched) return;
    if (currentTime >= 1 || (duration > 0 && currentTime / duration >= 0.5)) {
      watchedSent.current = true;
      actions.onWatched();
    }
  }, [active, currentTime, duration, actions]);

  const caption = reel.caption?.trim();
  const cycleSpeed = () => {
    const i = SPEEDS.indexOf(state.speed || 1);
    set({ speed: SPEEDS[(i + 1) % SPEEDS.length] });
  };
  const toggleMute = () => {
    set((s) => ({ muted: !s.muted }));
    flashControls(paused);
  };

  // Centre controls: always visible while paused, auto-hide 2.5s after a tap while playing.
  function flashControls(isPaused: boolean) {
    setControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (!isPaused) hideTimer.current = setTimeout(() => setControls(false), 2500);
  }
  function togglePlay() {
    const next = !paused;
    setPaused(next);
    flashControls(next);
  }
  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
  }, []);
  useEffect(() => {
    if (!active) setControls(false);
  }, [active]);

  return (
    <View style={[styles.wrap, { height }]}>
      {active ? <VideoView style={StyleSheet.absoluteFill} player={player} contentFit="contain" nativeControls={false} pointerEvents="none" /> : null}
      {/* Tap layer sits above the native video, which would otherwise eat the touches. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={togglePlay} />

      {active && status === 'loading' && <ActivityIndicator style={styles.center} color="#fff" size="large" />}

      {/* Instagram style: centre play/pause button with the volume button above it. */}
      {(paused || controls) && (
        <View style={styles.center} pointerEvents="box-none">
          <Pressable style={styles.muteBtn} onPress={toggleMute} hitSlop={10}>
            <Ionicons name={state.muted ? 'volume-mute' : 'volume-high'} size={22} color="#fff" />
          </Pressable>
          <Pressable style={styles.playBtn} onPress={togglePlay}>
            <Ionicons name={paused ? 'play' : 'pause'} size={38} color="#fff" style={paused ? { marginLeft: 4 } : undefined} />
          </Pressable>
        </View>
      )}

      <View style={styles.side}>
        <Action icon={actions.liked ? 'heart' : 'heart-outline'} color={actions.liked ? '#ff3040' : '#fff'} label={fmt(actions.likeCount ?? reel.likeCount)} onPress={actions.onLike} />
        <Action icon={actions.saved ? 'bookmark' : 'bookmark-outline'} onPress={actions.onSave} />
        <Action icon="document-text-outline" label="Extract" onPress={() => actions.onExtract(player)} />
        {actions.onDownload && <Action icon={actions.downloading ? 'hourglass-outline' : 'arrow-down-circle-outline'} onPress={actions.onDownload} />}
        {actions.onShare && <Action icon="paper-plane-outline" onPress={actions.onShare} />}
        {!paused && <Action icon={state.muted ? 'volume-mute-outline' : 'volume-high-outline'} size={22} onPress={toggleMute} />}
        <Pressable onPress={cycleSpeed} hitSlop={8} style={styles.speed}>
          <Text style={styles.speedText}>{fmtSpeed(state.speed || 1)}</Text>
        </Pressable>
      </View>

      <View style={styles.bottom}>
        <View style={styles.userRow}>
          {reel.avatar ? (
            <Image source={{ uri: reel.avatar }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarEmpty]}>
              <Ionicons name={reel.source === 'instagram' ? 'person' : 'film'} size={15} color="#fff" />
            </View>
          )}
          <Text style={styles.title} numberOfLines={1}>
            {reel.title}
          </Text>
        </View>
        {caption ? (
          <Pressable onPress={() => setExpanded((e) => !e)}>
            <Text style={styles.caption} numberOfLines={expanded ? 10 : 1}>
              {caption}
            </Text>
            {!expanded && caption.length > 40 ? <Text style={styles.more}>more</Text> : null}
          </Pressable>
        ) : null}
        {reel.audio ? (
          <View style={styles.audio}>
            <Ionicons name="musical-notes" size={13} color="#fff" />
            <Text style={styles.audioText} numberOfLines={1}>
              {reel.audio}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.seek}>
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

function Action({ icon, label, color = '#fff', size = 27, onPress }: { icon: keyof typeof Ionicons.glyphMap; label?: string; color?: string; size?: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.action} hitSlop={8}>
      <Ionicons name={icon} size={size} color={color} />
      {label ? <Text style={styles.actionLabel}>{label}</Text> : null}
    </Pressable>
  );
}

const SPEEDS = [1, 1.25, 1.5, 1.75, 2];
const fmtSpeed = (v: number) => `${v}x`;

function fmt(n?: number) {
  if (n == null) return undefined;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}

const styles = StyleSheet.create({
  wrap: { width: '100%', backgroundColor: '#000' },
  center: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', gap: 18 },
  playBtn: { width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  muteBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  // Kept low on the right so the thumb reaches every button.
  side: { position: 'absolute', right: 8, bottom: 34, alignItems: 'center', gap: 16 },
  action: { alignItems: 'center', minWidth: 44 },
  actionLabel: { color: '#fff', fontSize: 12, fontWeight: '600', marginTop: 3 },
  bottom: { position: 'absolute', left: 12, right: 70, bottom: 30, gap: 6 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  avatarEmpty: { backgroundColor: '#333', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontWeight: '700', fontSize: 14, flexShrink: 1 },
  caption: { color: '#fff', fontSize: 14, lineHeight: 19 },
  more: { color: '#bbb', fontSize: 14 },
  audio: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  audioText: { color: '#fff', fontSize: 13, flexShrink: 1 },
  seek: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  speed: { minWidth: 44, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 12, borderWidth: 1.5, borderColor: '#fff', alignItems: 'center' },
  speedText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});
