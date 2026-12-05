export type ReelSource = 'offline' | 'instagram';

/** One playable reel, from the phone or from Instagram saved posts. */
export type Reel = {
  id: string; // offline: asset id, instagram: media pk
  source: ReelSource;
  uri: string; // playable video url / file uri
  thumb?: string;
  title: string; // username or file name
  avatar?: string;
  audio?: string;
  caption?: string;
  likeCount?: number;
  hasLiked?: boolean;
  code?: string; // instagram shortcode
  createdAt?: number;
  fetchedAt?: number;
};

export type Note = {
  id: string;
  reelId: string;
  source: ReelSource;
  title: string;
  thumb?: string;
  text: string;
  createdAt: number;
};

export type ShareTarget = {
  id: string;
  label: string; // "Movies & series"
  name: string; // display name
  username: string;
};
