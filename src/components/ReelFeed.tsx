import type { VideoPlayer } from 'expo-video';
import React, { useCallback, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';

type ViewToken = { index?: number | null; isViewable: boolean };
import type { Reel } from '../lib/types';
import { ExtractSheet } from './ExtractSheet';
import { ReelItem, type ReelActions } from './ReelItem';

type Props = {
  reels: Reel[];
  actionsFor: (reel: Reel) => Omit<ReelActions, 'onExtract'>;
  onEndReached?: () => void;
  focused: boolean;
  onActiveChange?: (index: number) => void;
};

/** Full-screen vertical pager. Only the visible reel loads and plays. */
export function ReelFeed({ reels, actionsFor, onEndReached, focused, onActiveChange }: Props) {
  const [height, setHeight] = useState(0);
  const [active, setActive] = useState(0);
  const [extract, setExtract] = useState<{ reel: Reel; player: VideoPlayer; atSec: number } | null>(null);

  const cbRef = useRef(onActiveChange);
  cbRef.current = onActiveChange;
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems.find((v) => v.isViewable);
    if (first?.index != null) {
      setActive(first.index);
      cbRef.current?.(first.index);
    }
  }).current;

  const render = useCallback(
    ({ item, index }: { item: Reel; index: number }) => (
      <ReelItem
        reel={item}
        height={height}
        active={index === active}
        // Leaving the tab or opening Extract pauses in place; the reel stays loaded and resumes where it was.
        holdPause={!focused || !!extract}
        actions={{ ...actionsFor(item), onExtract: (player) => {
          player.pause();
          setExtract({ reel: item, player, atSec: player.currentTime || 0 });
        } }}
      />
    ),
    [height, active, focused, actionsFor, extract],
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {height > 0 && (
        <FlatList
          data={reels}
          keyExtractor={(r) => `${r.source}:${r.id}`}
          renderItem={render}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 80 }}
          windowSize={3}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          removeClippedSubviews
          onEndReached={onEndReached}
          onEndReachedThreshold={3}
          decelerationRate="fast"
        />
      )}
      <ExtractSheet reel={extract?.reel ?? null} player={extract?.player ?? null} atSec={extract?.atSec ?? 0} onClose={() => setExtract(null)} />
    </View>
  );
}
