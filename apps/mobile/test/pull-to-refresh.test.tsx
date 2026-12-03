import { isValidElement, type ReactElement } from 'react';
import { expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ RefreshControl: () => null }));

import { PullToRefresh, type PullToRefreshScrollProps } from '../src/ui/primitives/pull-to-refresh';

function control(offset?: number) {
  let scroll: PullToRefreshScrollProps = {};
  PullToRefresh({
    refreshing: false,
    onRefresh: () => {},
    ...(offset === undefined ? {} : { offset }),
    children: (props) => {
      scroll = props;
      return null as unknown as ReactElement;
    },
  });
  const element = scroll.refreshControl;
  if (!isValidElement(element)) throw new Error('no refresh control');
  return element.props as { progressViewOffset?: number };
}

it('rests the spinner below a floating header when given an offset', () => {
  expect(control(96).progressViewOffset).toBe(96);
  expect(control().progressViewOffset).toBeUndefined();
});
