import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import { AudioEncodingAndroid, ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import type { VideoPlayer } from 'expo-video';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { buildNote, readOnScreenText } from '../lib/extract';
import { AudioDecoder } from '../../modules/audio-decoder';
import { fetchAudioTrack, fetchInstagramCaptions } from '../lib/instagram/api';
import { useIg } from '../lib/instagram/IgBridge';
import { useStore } from '../lib/localStore';
import { toast } from '../lib/toast';
import type { Reel } from '../lib/types';

/**
 * Pulls notes out of a reel from three places: the caption, the text shown on screen (OCR over many
 * frames) and what is said (speech recognition while the reel plays out loud).
 */
export function ExtractSheet({ reel, player, atSec = 0, onClose }: { reel: Reel | null; player: VideoPlayer | null; atSec?: number; onClose: () => void }) {
  const { state, set } = useStore();
  const ig = useIg();
  const [lang, setLang] = useState<'en-US' | 'hi-IN'>('en-US');
  const [audioBusy, setAudioBusy] = useState(false);
  const fileMode = useRef(false);
  const fileJob = useRef<{ uri: string; onDevice: boolean } | null>(null);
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
      const out = await readOnScreenText(reel.uri, player?.duration ?? 0, (d, t) => setOcrProgress(`${d}/${t}`), atSec);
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
    if (fileMode.current) {
      fileMode.current = false;
      setAudioBusy(false);
      return;
    }
    // Some Android versions stop after a pause; keep going until the user stops.
    if (listeningRef.current) startRecognizer();
  });
  useSpeechRecognitionEvent('error', (e) => {
    if (fileMode.current) {
      fileMode.current = false;
      const job = fileJob.current;
      if (job && !job.onDevice) {
        // Online recognizer refused the file: try the phone's on-device recognizer once.
        startFile(job.uri, true);
        return;
      }
      setAudioBusy(false);
      toast(`Couldn't transcribe the audio (${e.message || e.error}). Using the mic instead…`);
      startListening();
      return;
    }
    if (e.error === 'no-speech' || e.error === 'speech-timeout') return;
    toast(`Listening: ${e.message || e.error}`);
  });

  /** Silent transcription: download the reel's audio-only track and feed the file to speech recognition. */
  async function transcribeAudio() {
    if (!reel || audioBusy) return;
    if (reel.source !== 'instagram') return startListening();
    setAudioBusy(true);
    // 1) Instagram's own auto-generated captions: free, accurate, instant.
    try {
      const cc = await fetchInstagramCaptions(ig, reel.id);
      if (cc) {
        setSpeech(cc);
        setAudioBusy(false);
        toast('Transcript from Instagram captions');
        return;
      }
    } catch {}
    // 2) No captions: decode the reel's own audio track on the phone and transcribe that file (no mic).
    try {
      if (!AudioDecoder) throw new Error('needs the new APK');
      const track = await fetchAudioTrack(ig, reel.id);
      if (!track) throw new Error('No separate audio track for this reel');
      const m4a = await FileSystem.downloadAsync(track.url, `${FileSystem.cacheDirectory}audio_${reel.id}.m4a`);
      if (m4a.status !== 200) throw new Error(`Audio download failed (${m4a.status})`);
      const wav = await AudioDecoder.toWav16kMono(m4a.uri, `${FileSystem.cacheDirectory}audio_${reel.id}.wav`);
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) throw new Error('Speech permission needed');
      startFile(wav, false);
    } catch (e: any) {
      fileMode.current = false;
      setAudioBusy(false);
      toast(`No captions, and the audio couldn't be read (${e?.message ?? 'error'}). Using the mic instead…`);
      startListening();
    }
  }

  function startFile(uri: string, onDevice: boolean) {
    fileJob.current = { uri, onDevice };
    fileMode.current = true;
    try {
      ExpoSpeechRecognitionModule.start({
        lang,
        interimResults: true,
        continuous: true,
        addsPunctuation: true,
        requiresOnDeviceRecognition: onDevice,
        audioSource: { uri, audioChannels: 1, sampleRate: 16000, audioEncoding: AudioEncodingAndroid.ENCODING_PCM_16BIT },
      });
    } catch (e: any) {
      fileMode.current = false;
      setAudioBusy(false);
      toast(`Couldn't start transcription (${e?.message ?? e}). Using the mic instead…`);
      startListening();
    }
  }

  function startRecognizer() {
    try {
      ExpoSpeechRecognitionModule.start({ lang, interimResults: true, continuous: true, addsPunctuation: true });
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
            {reel?.source === 'instagram' && (
              <Chip icon="text-outline" label={audioBusy ? 'Transcribing…' : 'Transcribe'} busy={audioBusy} onPress={transcribeAudio} />
            )}
            <Chip
              icon={listening ? 'stop-circle-outline' : 'mic-outline'}
              label={listening ? 'Stop' : 'Listen (mic)'}
              active={listening}
              onPress={listening ? stopListening : startListening}
            />
          </View>
          <View style={styles.row}>
            {(['en-US', 'hi-IN'] as const).map((l) => (
              <Pressable key={l} onPress={() => setLang(l)} style={[styles.lang, lang === l && styles.langOn]}>
                <Text style={[styles.chipText, lang === l && { color: '#000' }]}>{l === 'en-US' ? 'English' : 'हिंदी'}</Text>
              </Pressable>
            ))}
          </View>
          {(listening || audioBusy) && <Text style={styles.interim}>{interim || (audioBusy ? 'Transcribing the audio…' : 'Listening…')}</Text>}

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
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#2c2c2e', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 },
  chipText: { color: '#fff', fontWeight: '600' },
  lang: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, backgroundColor: '#2c2c2e' },
  langOn: { backgroundColor: '#fff' },
  interim: { color: '#aaa', fontStyle: 'italic' },
  input: { color: '#fff', fontSize: 15, lineHeight: 22, minHeight: 140, textAlignVertical: 'top', backgroundColor: '#111', borderRadius: 12, padding: 12 },
  btn: { flex: 1, backgroundColor: '#fff', borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  ghost: { backgroundColor: '#2c2c2e' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
