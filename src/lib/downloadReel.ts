import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import type { Reel } from './types';

export const ALBUM = 'Phone Reeler';

/** Download an Instagram reel into the phone's "Phone Reeler" album. Returns the new asset id. */
export async function downloadReel(reel: Reel): Promise<string> {
  const perm = await MediaLibrary.requestPermissionsAsync(false, ['video']);
  if (!perm.granted) throw new Error('Storage permission denied');

  const name = `${reel.title.replace(/[^\w.-]/g, '_')}_${reel.code ?? reel.id}.mp4`;
  const target = `${FileSystem.cacheDirectory}${name}`;
  const res = await FileSystem.downloadAsync(reel.uri, target, {
    headers: { Referer: 'https://www.instagram.com/', 'User-Agent': 'Mozilla/5.0' },
  });
  if (res.status !== 200) throw new Error(`Download failed (${res.status})`);

  const asset = await MediaLibrary.createAssetAsync(res.uri);
  const album = await MediaLibrary.getAlbumAsync(ALBUM);
  if (album) await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
  else await MediaLibrary.createAlbumAsync(ALBUM, asset, false);
  FileSystem.deleteAsync(res.uri, { idempotent: true }).catch(() => {});
  return asset.id;
}
