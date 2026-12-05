import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Note, Reel } from './types';

/**
 * The first version of Phone Reeler stored data under keys ending in
 * reel-notes-v1, watch-history-v1, local-reactions-v1 and sound-muted.
 * Their exact shape isn't known, so every field is read defensively.
 */
export async function migrateOldData() {
  const keys = await AsyncStorage.getAllKeys();
  const pick = (part: string) => keys.filter((k) => k.includes(part));
  const read = async (ks: string[]) => {
    const out: any[] = [];
    for (const [, v] of await AsyncStorage.multiGet(ks)) {
      try {
        if (v != null) out.push(JSON.parse(v));
      } catch {
        if (v != null) out.push(v);
      }
    }
    return out;
  };

  const notes: Note[] = [];
  for (const blob of await read(pick('reel-notes'))) {
    for (const n of asList(blob)) {
      const text = str(n.text ?? n.note ?? n.content ?? n.body ?? [n.caption, n.screenText, n.speech].filter(Boolean).join('\n\n'));
      if (!text) continue;
      const createdAt = num(n.createdAt ?? n.created_at ?? n.date ?? n.time ?? n.savedAt) ?? Date.now();
      notes.push({
        id: `old-${str(n.id) || createdAt}`,
        reelId: str(n.reelId ?? n.mediaId ?? n.media_id ?? n.pk ?? n.id),
        source: n.source === 'offline' ? 'offline' : 'instagram',
        title: str(n.username ?? n.user ?? n.title ?? n.owner ?? 'reel').replace(/^@/, ''),
        thumb: str(n.thumb ?? n.thumbnail ?? n.cover ?? n.image) || undefined,
        text,
        createdAt,
      });
    }
  }

  const watched: Record<string, number> = {};
  for (const blob of await read(pick('watch-history'))) {
    if (Array.isArray(blob)) blob.forEach((x) => (watched[str(typeof x === 'object' ? x.id ?? x.pk : x)] = Date.now()));
    else if (blob && typeof blob === 'object')
      for (const [k, v] of Object.entries(blob)) watched[k] = num(typeof v === 'object' ? (v as any).at ?? (v as any).time : v) ?? Date.now();
  }
  delete watched[''];

  const liked: Record<string, Reel> = {};
  const saved: Record<string, Reel> = {};
  for (const blob of await read(pick('local-reactions'))) {
    const add = (m: Record<string, Reel>, x: any) => {
      const id = str(typeof x === 'object' ? x.id : x);
      if (!id) return;
      m[id] = { id, source: 'offline', uri: str(x?.uri ?? x?.localUri), title: str(x?.title ?? x?.filename ?? 'video'), thumb: x?.thumb };
    };
    asList(blob?.liked ?? blob?.likes).forEach((x) => add(liked, x));
    asList(blob?.saved ?? blob?.bookmarks).forEach((x) => add(saved, x));
  }

  let muted: boolean | undefined;
  for (const v of await read(pick('sound-muted'))) muted = v === true || v === 'true' || v === '1';

  return { notes, watched, liked: dropEmptyUri(liked), saved: dropEmptyUri(saved), muted };
}

const str = (v: any) => (v == null ? '' : String(v));
const num = (v: any) => {
  if (v == null) return undefined;
  const n = typeof v === 'number' ? v : Date.parse(v) || Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const asList = (v: any): any[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const dropEmptyUri = (m: Record<string, Reel>) => Object.fromEntries(Object.entries(m).filter(([, r]) => r.uri));
