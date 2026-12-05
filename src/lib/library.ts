import { useMemo } from 'react';
import { roundedId } from './instagram/api';
import { useSaved } from './instagram/savedFeed';
import { useStore } from './localStore';
import type { Reel } from './types';

export type LibraryTab = 'liked' | 'saved' | 'watched';

/** Reels for a Library tab, newest first. */
export function useLibraryList(tab: LibraryTab): Reel[] {
  const { state } = useStore();
  const saved = useSaved();
  return useMemo(() => {
    if (tab === 'liked') return Object.values(state.liked).reverse();
    if (tab === 'saved') return Object.values(state.saved).reverse();
    const byId = new Map(saved.reels.flatMap((r) => [[r.id, r], [roundedId(r.id), r]] as [string, Reel][]));
    return Object.entries(state.watched)
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => byId.get(id))
      .filter(Boolean) as Reel[];
  }, [tab, state.liked, state.saved, state.watched, saved.reels]);
}
