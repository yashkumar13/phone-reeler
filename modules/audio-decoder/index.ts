import { requireOptionalNativeModule } from 'expo-modules-core';

type AudioDecoder = {
  /** Decode any audio file Android can read (m4a/aac/mp4) to a 16 kHz mono 16-bit WAV. Returns the WAV file uri. */
  toWav16kMono(inputUri: string, outputPath: string): Promise<string>;
};

/** null in builds made before this module existed (or in Expo Go). */
export const AudioDecoder = requireOptionalNativeModule<AudioDecoder>('AudioDecoder');
