# Phone Reeler 1.1

Expo SDK 58 app: Offline, Saved (Instagram), Notes and Library tabs.

## New in 1.1
- **Download** saved reels into the phone's "Phone Reeler" album (shows in Offline); optional auto-unsave after download.
- **Like / save / share fixed**: tries Instagram's web endpoints first, then falls back to requests learned in **capture mode** (⚡ on the Saved tab). Like/save/share any post once there whenever Instagram changes things.
- **Better notes**: reads on-screen text from 4 to 10 frames spread over the reel, transcribes speech while the reel plays out loud ("Listen to reel"), plus the caption. Editable before saving.
- **Export all** notes in one tap (copies them and opens the share sheet).
- **Draggable seek bar** with time readout.
- New icon.

## Build (from a phone)
1. Push this folder to a GitHub repo.
2. expo.dev → yasxh13s-team / phone-reeler → Connect GitHub → pick the repo.
3. Builds → Build from GitHub → Android, profile **preview** → download the APK.

Code: `src/app` (screens), `src/components`, `src/lib` (storage, download, extract), `src/lib/instagram` (WebView bridge, API, capture).
