import { logError } from '../errorLog';
import { cacheGet, cacheSet } from '../localStore';
import type { Reel } from '../types';
import type { IgResponse } from './IgBridge';

type Rest = (path: string, method?: 'GET' | 'POST', body?: Record<string, string>) => Promise<IgResponse>;
type Gql = (name: string, variables: string, fill?: { mediaId: string }) => Promise<IgResponse>;
export type Ig = { rest: Rest; graphql: Gql };

const ok = (r: IgResponse) => r.status >= 200 && r.status < 300 && (!r.json || r.json.status !== 'fail');
const gqlOk = (r: IgResponse) => ok(r) && !/"errors"\s*:\s*\[/.test(r.body) && !/"error"\s*:\s*\d/.test(r.body);

/** Map an Instagram media object to a Reel. Only videos are kept. */
export function toReel(m: any): Reel | null {
  if (!m) return null;
  const video = m.video_versions?.[0]?.url;
  if (!video) return null;
  return {
    // Exact id as text: "pk" is a 64-bit number that JavaScript rounds (…956533 becomes …956500).
    id: String(m.pk_id ?? m.id ?? m.pk).split('_')[0],
    source: 'instagram',
    uri: video,
    thumb: m.image_versions2?.candidates?.[0]?.url,
    title: m.user?.username ?? 'instagram',
    avatar: m.user?.profile_pic_url,
    caption: m.caption?.text ?? '',
    likeCount: m.like_count,
    hasLiked: !!m.has_liked,
    code: m.code,
    audio: m.clips_metadata?.music_info?.music_asset_info?.title ?? (m.clips_metadata?.original_sound_info ? 'Original audio' : undefined),
    createdAt: m.taken_at ? m.taken_at * 1000 : undefined,
  };
}

/** One page of saved posts. Newest saved first. */
export async function fetchSavedPage(ig: Ig, maxId?: string) {
  const q = maxId ? `?max_id=${encodeURIComponent(maxId)}` : '';
  const r = await ig.rest(`/api/v1/feed/saved/posts/${q}`);
  if (!ok(r) || !r.json) throw new Error(`Saved feed failed (${r.status}): ${r.body.slice(0, 120)}`);
  const reels = (r.json.items ?? []).map((it: any) => toReel(it.media)).filter(Boolean) as Reel[];
  return { reels, nextMaxId: r.json.more_available ? (r.json.next_max_id as string) : undefined };
}

/**
 * Like/save through Instagram's own GraphQL mutations (the REST routes are gone: they return 404).
 * The app reads which variables each mutation needs from Instagram's compiled query and fills them.
 */
async function mutate(ig: Ig, label: string, op: string, mediaId: string) {
  const errs: string[] = [];
  const tries: { vars: object; fill?: boolean }[] = [
    { vars: {}, fill: true },
    { vars: { media_id: mediaId, container_module: 'feed_contextual_saved' }, fill: true },
  ];
  for (const t of tries) {
    const r = await ig.graphql(op, JSON.stringify(t.vars), t.fill ? { mediaId } : undefined);
    if (gqlOk(r)) {
      logError(`✓ ${label} success`, r.body.slice(0, 200));
      return true;
    }
    errs.push(`gql ${op} → ${r.status} ${r.body.slice(0, 700)}`);
    if (r.body === 'DOC_ID_MISSING' || r.body === 'TOKENS_MISSING') break;
  }
  logError(label, errs.join(' | '));
  return false;
}

export const setLike = (ig: Ig, mediaId: string, like: boolean) =>
  mutate(ig, like ? 'like' : 'unlike', like ? 'usePolarisLikeMediaXIGLikeMutation' : 'usePolarisLikeMediaXIGUnlikeMutation', mediaId);

export const setSaved = (ig: Ig, mediaId: string, save: boolean) =>
  mutate(ig, save ? 'save' : 'unsave', save ? 'usePolarisSaveMediaSaveMutation' : 'usePolarisSaveMediaUnsaveMutation', mediaId);

/** The reel's separate audio-only track, read from Instagram's stream info (DASH manifest). */
export type AudioTrack = { url: string; sampleRate?: number; channels?: number };
export async function fetchAudioTrack(ig: Ig, mediaId: string): Promise<AudioTrack | null> {
  const r = await ig.rest(`/api/v1/media/${mediaId}/info/`);
  const xml: string | undefined = r.json?.items?.[0]?.video_dash_manifest;
  if (!xml) return null;
  const sets = xml.split(/<AdaptationSet/i).slice(1);
  const audio = sets.find((a) => /contentType="audio"|mimeType="audio\//i.test(a.slice(0, 600)));
  if (!audio) return null;
  const url = audio.match(/<BaseURL>([^<]+)<\/BaseURL>/i)?.[1]
    ?.replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .trim();
  if (!url) return null;
  const rate = audio.match(/audioSamplingRate="(\d+)"/i)?.[1];
  const ch = audio.match(/AudioChannelConfiguration[^>]*value="(\d+)"/i)?.[1];
  return { url, sampleRate: Number(rate) || 44100, channels: Number(ch) || 2 };
}

/** Instagram's own captions (auto-generated CC) for a reel, as plain text, if it has any. */
export async function fetchInstagramCaptions(ig: Ig, mediaId: string): Promise<string | null> {
  const r = await ig.rest(`/api/v1/media/${mediaId}/info/`);
  const m = r.json?.items?.[0];
  const url: string | undefined = m?.video_subtitles_uri ?? m?.subtitles?.[0]?.url ?? m?.caption_uri;
  if (!url) return null;
  try {
    const vtt = await (await fetch(url)).text();
    const lines = vtt
      .split(/\r?\n/)
      .map((l) => l.replace(/<[^>]+>/g, '').trim())
      .filter((l) => l && !/^WEBVTT|^NOTE|^\d+$|-->/.test(l));
    const out: string[] = [];
    for (const l of lines) if (out[out.length - 1] !== l) out.push(l); // captions repeat across cues
    return out.join(' ').replace(/\s+/g, ' ').trim() || null;
  } catch {
    return null;
  }
}

/** Fresh details (and a fresh, unexpired video link) for one reel. */
export async function fetchMediaInfo(ig: Ig, mediaId: string): Promise<Reel | null> {
  const r = await ig.rest(`/api/v1/media/${mediaId}/info/`);
  if (!ok(r) || !r.json) return null;
  return toReel(r.json.items?.[0]);
}

const userIds = new Map<string, string>();
const ALT_USERNAMES: Record<string, string[]> = { freefireindiaofficial: ['indiaofficialfreefire'] };
/** Ids known for certain (the first app had Selena's built in), so no lookup is needed. */
const KNOWN_IDS: Record<string, string> = { selenagomez: '460563723' };

/** Instagram user id for a username: profile lookup, then Instagram search, then known alternate handles. */
export async function userIdFor(ig: Ig, username: string): Promise<string> {
  const hit = KNOWN_IDS[username] ?? userIds.get(username) ?? (await cacheGet<string>(`phonereeler:uid:${username}`));
  if (hit) return hit;
  const errs: string[] = [];
  for (const name of [username, ...(ALT_USERNAMES[username] ?? [])]) {
    // Profile page HTML still carries the id even where the old /api/v1 lookups now 404.
    const h = await ig.rest(`/${encodeURIComponent(name)}/`);
    const m = h.body.match(/profilePage_(\d+)/) ?? h.body.match(/"profile_id":"(\d+)"/) ??
      h.body.match(/"owner":\{"id":"(\d+)"/) ?? h.body.match(/"user_id":"(\d+)"/);
    if (h.status === 200 && m) {
      userIds.set(username, m[1]);
      cacheSet(`phonereeler:uid:${username}`, m[1]);
      return m[1];
    }
    errs.push(`page @${name}: ${h.status}`);
    const p = await ig.rest(`/api/v1/users/web_profile_info/?username=${encodeURIComponent(name)}`);
    let id: string | undefined = p.json?.data?.user?.id;
    if (!id) {
      errs.push(`profile @${name}: ${p.status} ${p.body.slice(0, 120)}`);
      const q = await ig.rest(`/api/v1/web/search/topsearch/?context=blended&query=${encodeURIComponent(name)}&include_reel=false`);
      const users: any[] = q.json?.users ?? [];
      id = users.map((u) => u.user).find((u) => u?.username?.toLowerCase() === name.toLowerCase())?.pk_id
        ?? users.map((u) => u.user).find((u) => u?.username?.toLowerCase() === name.toLowerCase())?.id;
      if (!id) errs.push(`search @${name}: ${q.status} ${q.body.slice(0, 120)}`);
    }
    if (id) {
      userIds.set(username, String(id));
      cacheSet(`phonereeler:uid:${username}`, String(id));
      return String(id);
    }
  }
  logError('share', errs.join(' | '));
  throw new Error(`Could not find @${username}`);
}

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

/** Find the existing DM chat with this account: Primary, General and requests, by username or chat name. */
async function threadFor(ig: Ig, username: string, displayName?: string): Promise<{ threadId: string; userId?: string } | null> {
  const key = `phonereeler:thread:${username}`;
  const cached = await cacheGet<{ threadId: string; userId?: string }>(key);
  if (cached) return cached;
  const want = username.toLowerCase();
  const wantName = displayName?.toLowerCase();
  const sources = [
    '/api/v1/direct_v2/inbox/?persistentBadging=true&limit=50&thread_message_limit=1',
    '/api/v1/direct_v2/inbox/?persistentBadging=true&folder=0&limit=50&thread_message_limit=1',
    '/api/v1/direct_v2/inbox/?persistentBadging=true&folder=1&limit=50&thread_message_limit=1',
    '/api/v1/direct_v2/pending_inbox/?persistentBadging=true&limit=50',
  ];
  for (const src of sources) {
    let cursor: string | undefined;
    for (let page = 0; page < 5; page++) {
      const r = await ig.rest(`${src}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      const inbox = r.json?.inbox;
      const threads: any[] = inbox?.threads ?? [];
      if (!threads.length) {
        if (r.status === 404) { logError('share', `inbox api gone (404)`); return null; }
        if (page === 0) logError('share', `${src.split('?')[0]} ${src.includes('folder') ? src.match(/folder=\d/)?.[0] : ''}: ${r.status} ${r.body.slice(0, 150)}`);
        break;
      }
      for (const t of threads) {
        const users: any[] = t.users ?? [];
        const u = users.find((x) => x.username?.toLowerCase() === want) ??
          (wantName ? users.find((x) => x.full_name?.toLowerCase() === wantName) : undefined);
        const titleHit = wantName && t.thread_title?.toLowerCase() === wantName && users.length <= 1;
        if (u || titleHit) {
          const hit = { threadId: String(t.thread_id), userId: u ? String(u.pk_id ?? u.pk ?? u.id ?? '') || undefined : undefined };
          cacheSet(key, hit);
          return hit;
        }
      }
      if (!inbox?.has_older) break;
      cursor = inbox.oldest_cursor;
    }
  }
  logError('share', `no chat with @${username}${displayName ? ` (${displayName})` : ''} in inbox, General or requests`);
  return null;
}

/** Send a reel into your chat with someone: existing DM thread first, then by their user id. */
export async function shareToUser(ig: Ig, mediaId: string, username: string, displayName?: string) {
  const ctx = uuid();
  const base = {
    media_id: mediaId,
    send_attribution: 'reels_tab',
    client_context: ctx,
    mutation_token: ctx,
    offline_threading_id: `${Date.now()}${Math.floor(Math.random() * 1e6)}`,
    action: 'send_item',
  };
  let target: Record<string, string> | null = null;
  try {
    const uid = await userIdFor(ig, username);
    target = { recipient_users: JSON.stringify([[uid]]) };
  } catch {
    const thread = await threadFor(ig, username, displayName);
    if (thread) target = { thread_ids: JSON.stringify([thread.threadId]) };
  }
  if (!target) return false;
  for (const path of [
    '/api/v1/direct_v2/threads/broadcast/media_share/?media_type=video',
    '/api/v1/direct_v2/threads/broadcast/clip_share/',
  ]) {
    const r = await ig.rest(path, 'POST', { ...base, ...target });
    if (ok(r)) return true;
    logError('share', `${path}: ${r.status} ${r.body.slice(0, 200)}`);
  }
  return false;
}

/** The id an older version stored after rounding (used to keep watch history matching). */
export const roundedId = (id: string) => {
  const n = Number(id);
  return Number.isFinite(n) ? String(n) : id;
};
