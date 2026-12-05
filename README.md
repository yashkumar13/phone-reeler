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

## 1.2
- No capture mode: like/save use Instagram's own requests (ids read from the logged-in page), web endpoints as backup.
- Send goes straight to Selena Gomez (Movies & series) and Garena Free Fire India (To do & explore).
- Download always removes the reel from Saved.
- Shuffle | Newest switch; Instagram-style player (tap to pause, mute button above play, lower right-side buttons).
- Old notes, likes and watch history are imported from the first version's storage.
- In-app updates (expo-updates): every push to main publishes an update via `.eas/workflows/publish-update.yml`; installed preview builds pick it up on launch, data kept.
- Long-press the "Saved" title to copy the Instagram error log.
