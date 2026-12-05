import { logError } from '../errorLog';
import type { Reel } from '../types';
import type { IgResponse } from './IgBridge';

type Rest = (path: string, method?: 'GET' | 'POST', body?: Record<string, string>) => Promise<IgResponse>;
type Gql = (name: string, variables: string) => Promise<IgResponse>;
export type Ig = { rest: Rest; graphql: Gql };

const ok = (r: IgResponse) => r.status >= 200 && r.status < 300 && (!r.json || r.json.status !== 'fail');
const gqlOk = (r: IgResponse) => ok(r) && !/"errors"\s*:\s*\[/.test(r.body) && !/"error"\s*:\s*\d/.test(r.body);

/** Map an Instagram media object to a Reel. Only videos are kept. */
export function toReel(m: any): Reel | null {
  if (!m) return null;
  const video = m.video_versions?.[0]?.url;
  if (!video) return null;
  return {
    id: String(m.pk ?? m.id).split('_')[0],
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
 * Run one of Instagram's own GraphQL mutations (the same ones instagram.com uses), trying the
 * variable shapes Instagram has used, then the classic web endpoint as a backup.
 */
async function mutate(ig: Ig, label: string, op: string, mediaId: string, restPath: string) {
  const shapes = [
    { media_id: mediaId, container_module: 'saved_collection' },
    { media_id: mediaId },
    { input: { media_id: mediaId, actor_id: '__ACTOR__' } },
  ];
  let last = '';
  for (const v of shapes) {
    const r = await ig.graphql(op, JSON.stringify(v));
    if (gqlOk(r)) return true;
    last = `${r.status} ${r.body.slice(0, 200)}`;
    if (r.body === 'DOC_ID_MISSING' || r.body === 'TOKENS_MISSING') break;
  }
  const rest = await ig.rest(restPath, 'POST', {});
  if (ok(rest)) return true;
  logError(label, `graphql: ${last} | rest: ${rest.status} ${rest.body.slice(0, 200)}`);
  return false;
}

export const setLike = (ig: Ig, mediaId: string, like: boolean) =>
  like
    ? mutate(ig, 'like', 'usePolarisLikeMediaXIGLikeMutation', mediaId, `/api/v1/web/likes/${mediaId}/like/`)
    : mutate(ig, 'unlike', 'usePolarisLikeMediaXIGUnlikeMutation', mediaId, `/api/v1/web/likes/${mediaId}/unlike/`);

export const setSaved = (ig: Ig, mediaId: string, save: boolean) =>
  save
    ? mutate(ig, 'save', 'usePolarisSaveMediaSaveMutation', mediaId, `/api/v1/web/save/${mediaId}/save/`)
    : mutate(ig, 'unsave', 'usePolarisSaveMediaUnsaveMutation', mediaId, `/api/v1/web/save/${mediaId}/unsave/`);

const userIds = new Map<string, string>();

/** Instagram user id for a username (cached). */
export async function userIdFor(ig: Ig, username: string) {
  const hit = userIds.get(username);
  if (hit) return hit;
  const r = await ig.rest(`/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`);
  const id = r.json?.data?.user?.id;
  if (!id) {
    logError('share', `user lookup @${username}: ${r.status} ${r.body.slice(0, 160)}`);
    throw new Error(`Could not find @${username}`);
  }
  userIds.set(username, String(id));
  return String(id);
}

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

/** Send a reel to someone's DMs by username. */
export async function shareToUser(ig: Ig, mediaId: string, username: string) {
  const uid = await userIdFor(ig, username);
  const ctx = uuid();
  const body = {
    recipient_users: JSON.stringify([[uid]]),
    media_id: mediaId,
    send_attribution: 'reels_tab',
    client_context: ctx,
    mutation_token: ctx,
    offline_threading_id: `${Date.now()}${Math.floor(Math.random() * 1e6)}`,
    action: 'send_item',
  };
  for (const path of [
    '/api/v1/direct_v2/threads/broadcast/media_share/?media_type=video',
    '/api/v1/direct_v2/threads/broadcast/clip_share/',
  ]) {
    const r = await ig.rest(path, 'POST', body);
    if (ok(r)) return true;
    logError('share', `${path}: ${r.status} ${r.body.slice(0, 200)}`);
  }
  return false;
}
