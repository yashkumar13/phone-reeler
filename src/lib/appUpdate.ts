import * as Updates from 'expo-updates';
import { toast } from './toast';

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
  return `Update ${id}${when ? ` · ${when}` : ''}`;
}
