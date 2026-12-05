/** Last few Instagram errors, kept in memory so they can be copied and sent for debugging. */
const entries: string[] = [];

export function logError(where: string, detail: string) {
  entries.unshift(`[${new Date().toLocaleTimeString()}] ${where}: ${detail}`);
  if (entries.length > 30) entries.length = 30;
}

export const errorLogText = () => entries.join('\n\n') || 'No errors logged.';

export const lastError = () => entries[0]?.slice(0, 900) ?? '';
