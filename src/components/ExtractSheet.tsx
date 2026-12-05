import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import type { VideoPlayer } from 'expo-video';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { buildNote, readOnScreenText } from '../lib/extract';
import { useStore } from '../lib/localStore';
import { toast } from '../lib/toast';
import type { Reel } from '../lib/types';

/**
 * Pulls notes out of a reel from three places: the caption, the text shown on screen (OCR over many
 * frames) and what is said (speech recognition while the reel plays out loud).
 */
export function ExtractSheet({ reel, player, onClose }: { reel: Reel | null; player: VideoPlayer | null; onClose: () => void }) {
  const { state, set } = useStore();
  const [screen, setScreen] = useState('');
  const [speech, setSpeech] = useState('');
  const [interim, setInterim] = useState('');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState('');
  const [listening, setListening] = useState(false);
  const [text, setText] = useState('');
  const [edited, setEdited] = useState(false);
  const listeningRef = useRef(false);
  const wasMuted = useRef(false);

  // Reset and auto-read the screen text when a reel is opened.
  useEffect(() => {
    if (!reel) return;
    setScreen('');
    setSpeech('');
    setInterim('');
    setEdited(false);
    runOcr();
    return () => stopListening();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reel?.id]);

  useEffect(() => {
    if (!edited) setText(buildNote({ caption: reel?.caption, screen, speech }));
  }, [screen, speech, reel?.caption, edited]);

  async function runOcr() {
    if (!reel) return;
    setOcrBusy(true);
    try {
      const out = await readOnScreenText(reel.uri, player?.duration ?? 0, (d, t) => setOcrProgress(`${d}/${t}`));
      setScreen(out);
      if (!out) toast('No text found on screen');
    } catch (e: any) {
      toast(e?.message ?? 'Text reading failed');
    } finally {
      setOcrBusy(false);
      setOcrProgress('');
    }
  }

  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results[0]?.transcript ?? '';
    if (e.isFinal) {
      setSpeech((s) => (s ? `${s} ${t}` : t).trim());
      setInterim('');
    } else setInterim(t);
  });
  useSpeechRecognitionEvent('end', () => {
    // Some Android versions stop after a pause; keep going until the user stops.
    if (listeningRef.current) startRecognizer();
  });
  useSpeechRecognitionEvent('error', (e) => {
    if (e.error === 'no-speech' || e.error === 'speech-timeout') return;
    toast(`Listening: ${e.message || e.error}`);
  });

  function startRecognizer() {
    try {
      ExpoSpeechRecognitionModule.start({ lang: 'en-US', interimResults: true, continuous: true, addsPunctuation: true });
    } catch {}
  }

  async function startListening() {
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) return toast('Microphone permission needed');
    listeningRef.current = true;
    setListening(true);
    if (player) {
      wasMuted.current = player.muted;
      player.muted = false;
      player.currentTime = 0;
      player.play();
    }
    startRecognizer();
    toast('Playing the reel out loud. Keep the volume up.');
  }

  function stopListening() {
    if (!listeningRef.current) return;
    listeningRef.current = false;
    setListening(false);
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {}
    if (player) player.muted = wasMuted.current || state.muted;
  }

  // Stop automatically when the reel loops back to the start.
  useEffect(() => {
    if (!listening || !player) return;
    let last = 0;
    const id = setInterval(() => {
      const t = player.currentTime;
      if (t + 0.5 < last) stopListening();
      last = t;
    }, 500);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening, player]);

  function save() {
    if (!reel || !text.trim()) return toast('Nothing to save');
    set((s) => ({
      notes: [
        { id: `${Date.now()}`, reelId: reel.id, source: reel.source, title: reel.title, thumb: reel.thumb, text: text.trim(), createdAt: Date.now() },
        ...s.notes,
      ],
    }));
    toast('Saved to Notes');
    close();
  }

  function close() {
    stopListening();
    onClose();
  }

  return (
    <Modal visible={!!reel} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={close} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.h}>Extract notes</Text>

          <View style={styles.row}>
            <Chip icon="scan-outline" label={ocrBusy ? `Reading ${ocrProgress}` : 'Read screen again'} busy={ocrBusy} onPress={runOcr} />
            <Chip
              icon={listening ? 'stop-circle-outline' : 'mic-outline'}
              label={listening ? 'Stop listening' : 'Listen to reel'}
              active={listening}
              onPress={listening ? stopListening : startListening}
            />
          </View>
          {listening && <Text style={styles.interim}>{interim || 'Listening…'}</Text>}

          <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
            <TextInput
              style={styles.input}
              multiline
              value={text}
              onChangeText={(t) => {
                setEdited(true);
                setText(t);
              }}
              placeholder="Caption, on-screen text and speech show up here"
              placeholderTextColor="#666"
            />
          </ScrollView>

          <View style={styles.row}>
            <Pressable style={[styles.btn, styles.ghost]} onPress={() => Clipboard.setStringAsync(text).then(() => toast('Copied'))}>
              <Text style={styles.btnText}>Copy</Text>
            </Pressable>
            <Pressable style={styles.btn} onPress={save}>
              <Text style={[styles.btnText, { color: '#000' }]}>Save note</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Chip({ icon, label, onPress, busy, active }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; busy?: boolean; active?: boolean }) {
  return (
    <Pressable style={[styles.chip, active && { backgroundColor: '#ff3040' }]} onPress={onPress} disabled={busy}>
      {busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name={icon} size={18} color="#fff" />}
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: '#1c1c1e', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 28, gap: 12 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#555' },
  h: { color: '#fff', fontSize: 20, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#2c2c2e', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 },
  chipText: { color: '#fff', fontWeight: '600' },
  interim: { color: '#aaa', fontStyle: 'italic' },
  input: { color: '#fff', fontSize: 15, lineHeight: 22, minHeight: 140, textAlignVertical: 'top', backgroundColor: '#111', borderRadius: 12, padding: 12 },
  btn: { flex: 1, backgroundColor: '#fff', borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  ghost: { backgroundColor: '#2c2c2e' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
