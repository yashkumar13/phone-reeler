import type { CapturedOp } from '../localStore';
import type { Reel } from '../types';
import type { IgResponse } from './IgBridge';

type Rest = (path: string, method?: 'GET' | 'POST', body?: Record<string, string>) => Promise<IgResponse>;
type Gql = (name: string, docId: string, variables: string) => Promise<IgResponse>;
export type Ig = { rest: Rest; graphql: Gql };

const ok = (r: IgResponse) => r.status >= 200 && r.status < 300 && (!r.json || r.json.status !== 'fail');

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
    caption: m.caption?.text ?? '',
    likeCount: m.like_count,
    hasLiked: !!m.has_liked,
    code: m.code,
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

/** Find a captured GraphQL op by name pattern. */
function findOp(captured: Record<string, CapturedOp>, include: RegExp, exclude?: RegExp) {
  return Object.values(captured)
    .filter((o) => include.test(o.name) && !(exclude && exclude.test(o.name)))
    .sort((a, b) => b.at - a.at)[0];
}

async function viaCaptured(ig: Ig, op: CapturedOp | undefined, mediaId: string) {
  if (!op) return false;
  const r = await ig.graphql(op.name, op.docId, op.variables.split('"__MEDIA__"').join(JSON.stringify(mediaId)));
  return ok(r) && !/"errors"\s*:/.test(r.body);
}

/**
 * Like / unlike. Tries the plain web endpoint first, then the GraphQL request captured from instagram.com.
 */
export async function setLike(ig: Ig, captured: Record<string, CapturedOp>, mediaId: string, like: boolean) {
  const r = await ig.rest(`/api/v1/web/likes/${mediaId}/${like ? 'like' : 'unlike'}/`, 'POST', {});
  if (ok(r)) return true;
  const op = like ? findOp(captured, /like/i, /unlike|comment|liker/i) : findOp(captured, /unlike/i, /comment/i);
  return viaCaptured(ig, op, mediaId);
}

export async function setSaved(ig: Ig, captured: Record<string, CapturedOp>, mediaId: string, save: boolean) {
  const r = await ig.rest(`/api/v1/web/save/${mediaId}/${save ? 'save' : 'unsave'}/`, 'POST', {});
  if (ok(r)) return true;
  const op = save ? findOp(captured, /save/i, /unsave/i) : findOp(captured, /unsave/i);
  return viaCaptured(ig, op, mediaId);
}

export type InboxThread = { threadId: string; name: string; username: string };

export async function fetchInbox(ig: Ig): Promise<InboxThread[]> {
  const r = await ig.rest('/api/v1/direct_v2/inbox/?persistentBadging=true&folder=&limit=40&thread_message_limit=1');
  if (!ok(r) || !r.json) throw new Error(`Inbox failed (${r.status})`);
  return (r.json.inbox?.threads ?? []).map((t: any) => ({
    threadId: String(t.thread_id),
    name: t.thread_title || t.users?.[0]?.full_name || t.users?.[0]?.username || 'Chat',
    username: t.users?.[0]?.username ?? '',
  }));
}

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

/** Send a reel into a DM thread. */
export async function shareToThread(ig: Ig, captured: Record<string, CapturedOp>, mediaId: string, threadId: string) {
  const ctx = uuid();
  const r = await ig.rest('/api/v1/direct_v2/threads/broadcast/media_share/?media_type=video', 'POST', {
    action: 'send_item',
    thread_ids: `[${threadId}]`,
    media_id: mediaId,
    client_context: ctx,
    mutation_token: ctx,
    offline_threading_id: String(Date.now()) + String(Math.floor(Math.random() * 1e6)),
  });
  if (ok(r)) return true;
  const op = findOp(captured, /share|send/i);
  if (!op) return false;
  const vars = op.variables.split('"__MEDIA__"').join(JSON.stringify(mediaId)).replace(/("thread_?(?:fbid|id|key)"\s*:\s*)"[^"]*"/gi, `$1"${threadId}"`);
  const g = await ig.graphql(op.name, op.docId, vars);
  return ok(g) && !/"errors"\s*:/.test(g.body);
}
