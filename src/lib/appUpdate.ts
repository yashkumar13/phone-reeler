import * as Updates from 'expo-updates';
import { toast } from './toast';
import { UPDATE_VERSION } from './version';

/** Check for an in-app update on launch and apply it right away, so one reopen is enough. */
export async function applyUpdateNow() {
  if (__DEV__ || !Updates.isEnabled) return;
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return;
    toast('Updating Phone Reeler…');
    await Updates.fetchUpdateAsync();
    await Updates.reloadAsync();
  } catch {}
}

export function versionLabel() {
  const id = Updates.updateId ? Updates.updateId.slice(0, 8) : 'built-in';
  const when = Updates.createdAt ? Updates.createdAt.toLocaleString() : '';
  return `Version ${UPDATE_VERSION} · update ${id}${when ? ` · ${when}` : ''}`;
}

/** Manual "Check for updates": installs one if there is one, and says exactly what happened. */
export async function checkUpdateManually(): Promise<string> {
  const info = `Runtime ${Updates.runtimeVersion ?? '?'} · channel ${Updates.channel ?? '?'} · ${versionLabel()}`;
  if (!Updates.isEnabled) return `Updates are off in this build.\n${info}`;
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return `You're on the latest update.\n${info}`;
    await Updates.fetchUpdateAsync();
    setTimeout(() => Updates.reloadAsync().catch(() => {}), 800);
    return `Update downloaded. Restarting…\n${info}`;
  } catch (e: any) {
    return `Update check failed: ${e?.message ?? e}\n${info}`;
  }
}
