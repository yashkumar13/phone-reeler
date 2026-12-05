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
  const near = [first - 1200, first + 1200].filter((t) => t >= 500 && t < dur * 1000);
  const times = [first, ...near, ...spread.filter((t) => t >= 500 && Math.abs(t - first) > 1500)];

  // Keep whole text blocks as sentences, drop junk, and skip near-duplicates seen in other frames.
  const kept: { text: string; words: Set<string> }[] = [];
  let done = 0;
  for (const time of times) {
    try {
      const { uri } = await VideoThumbnails.getThumbnailAsync(videoUri, {
        time,
        quality: 1,
        headers: { Referer: 'https://www.instagram.com/' },
      });
      const blocks = await extractTextFromImage(uri);
      for (const raw of blocks) {
        const text = raw
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l && !isNoise(l))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (!isUseful(text)) continue;
        const words = new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
        const dupe = kept.findIndex((k) => similarity(k.words, words) > 0.6);
        if (dupe >= 0) {
          // Same text in another frame: keep the more complete reading.
          if (text.length > kept[dupe].text.length) kept[dupe] = { text, words };
          continue;
        }
        kept.push({ text, words });
      }
    } catch {
      // a frame can fail (e.g. past the end); keep going
    }
    onProgress?.(++done, times.length);
  }
  return kept.map((k) => k.text).join('\n');
}

/** Share of words two readings have in common (0..1). */
function similarity(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const w of a) if (b.has(w)) common++;
  return common / Math.min(a.size, b.size);
}

/** At least a few real letters, and mostly letters/digits rather than symbols. */
function isUseful(text: string) {
  const letters = (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
  return letters >= 4 && letters / text.length > 0.5;
}

/** Drop watermarks, handles and UI junk that OCR picks up. */
function isNoise(line: string) {
  return (
    /^@[\w.]+$/.test(line) || // handles / watermarks
    /^(reels?|instagram|follow|following|original audio|sponsored|see more|more|like|reply|share)$/i.test(line) ||
    /^\d{1,2}:\d{2}(:\d{2})?$/.test(line) || // timers
    /^[\d.,]+[kKmM]?$/.test(line) || // counters like 85.9K
    /^\W+$/.test(line) ||
    line.length < 2
  );
}

export function buildNote(parts: { caption?: string; screen?: string; speech?: string }) {
  const out: string[] = [];
  if (parts.screen?.trim()) out.push(`On screen:\n${parts.screen.trim()}`);
  if (parts.speech?.trim()) out.push(`Said:\n${parts.speech.trim()}`);
  if (parts.caption?.trim()) out.push(`Caption:\n${parts.caption.trim()}`);
  return out.join('\n\n');
}
