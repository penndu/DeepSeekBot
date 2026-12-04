import type { ReactElement } from 'react';
import { RefreshControl, type ScrollViewProps } from 'react-native';

export type PullToRefreshScrollProps = Pick<
  ScrollViewProps,
  'refreshControl' | 'nestedScrollEnabled'
>;

export type PullToRefreshProps = {
  refreshing: boolean;
  onRefresh: () => void;
  offset?: number;
  children: (scroll: PullToRefreshScrollProps) => ReactElement;
};

export function PullToRefresh({ refreshing, onRefresh, offset, children }: PullToRefreshProps) {
  return children({
    refreshControl: (
      <RefreshControl
        refreshing={refreshing}
        onRefresh={onRefresh}
        {...(offset === undefined ? {} : { progressViewOffset: offset })}
      />
    ),
  });
}
