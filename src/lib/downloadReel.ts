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

  // Save straight into the album. Moving a saved file into it afterwards makes Android
  // ask "Allow Phone Reeler to modify this video?" every time.
  const album = await MediaLibrary.getAlbumAsync(ALBUM);
  let id = '';
  if (album) id = (await MediaLibrary.createAssetAsync(res.uri, album)).id;
  else {
    const created = await MediaLibrary.createAlbumAsync(ALBUM, undefined, undefined, res.uri);
    const first = await MediaLibrary.getAssetsAsync({ album: created, first: 1, mediaType: MediaLibrary.MediaType.video });
    id = first.assets[0]?.id ?? '';
  }
  FileSystem.deleteAsync(res.uri, { idempotent: true }).catch(() => {});
  return id;
}
