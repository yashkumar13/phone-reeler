import { extractTextFromImage, isSupported } from 'expo-text-extractor';
import * as VideoThumbnails from 'expo-video-thumbnails';

/**
 * Read the text shown on screen across the whole reel, not just one frame.
 * Grabs frames spread over the video, runs on-device OCR on each and merges unique lines in order.
 */
export async function readOnScreenText(
  videoUri: string,
  durationSec: number,
  onProgress?: (done: number, total: number) => void,
  atSec = 0,
): Promise<string> {
  if (!isSupported) throw new Error('Text reading is not supported on this phone');
  const dur = Math.max(1, durationSec || 15);
  const count = Math.min(8, Math.max(3, Math.round(dur / 4)));
  // First the exact frame you paused on, then frames spread over the reel (skipping the black first 0.5s).
  const spread = Array.from({ length: count }, (_, i) => Math.round(((i + 0.5) * dur * 1000) / count));
  const first = Math.max(500, Math.round(atSec * 1000));
  const times = [first, ...spread.filter((t) => t >= 500 && Math.abs(t - first) > 700)];

  const seen = new Set<string>();
  const lines: string[] = [];
  let done = 0;
  for (const time of times) {
    try {
      const { uri } = await VideoThumbnails.getThumbnailAsync(videoUri, {
        time,
        quality: 0.9,
        headers: { Referer: 'https://www.instagram.com/' },
      });
      const texts = await extractTextFromImage(uri);
      for (const block of texts) {
        for (const raw of block.split('\n')) {
          const line = raw.trim();
          const key = line.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
          if (key.length < 3 || seen.has(key) || isNoise(line)) continue;
          seen.add(key);
          lines.push(line);
        }
      }
    } catch {
      // a frame can fail (e.g. past the end); keep going
    }
    onProgress?.(++done, times.length);
  }
  return lines.join('\n');
}

/** Drop watermarks, handles and UI junk that OCR picks up. */
function isNoise(line: string) {
  return /^@\w+$/.test(line) || /^(reels?|instagram|follow|original audio)$/i.test(line) || /^\W+$/.test(line);
}

export function buildNote(parts: { caption?: string; screen?: string; speech?: string }) {
  const out: string[] = [];
  if (parts.screen?.trim()) out.push(`On screen:\n${parts.screen.trim()}`);
  if (parts.speech?.trim()) out.push(`Said:\n${parts.speech.trim()}`);
  if (parts.caption?.trim()) out.push(`Caption:\n${parts.caption.trim()}`);
  return out.join('\n\n');
}
