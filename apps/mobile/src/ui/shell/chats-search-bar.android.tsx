import { Host, type PrimitiveBaseProps } from '@expo/ui/jetpack-compose';
import { testID } from '@expo/ui/jetpack-compose/modifiers';
import { requireNativeView } from 'expo';
import { useReducedMotion } from 'react-native-reanimated';

import { materialSearchHeight } from '../design/material-search';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { searchAppBar } from '../design/tokens';
import { useStrings } from '../strings';
import type { ChatsSearchBarProps, ChatsSearchResult } from './chats-search-bar';

type NativeSearchBarProps = PrimitiveBaseProps & {
  open: boolean;
  anchorWidth: number;
  anchorHeight: number;
  reduceMotion: boolean;
  placeholder: string;
  closeLabel: string;
  clearLabel: string;
  emptyText: string;
  busy: boolean;
  results: ChatsSearchResult[];
  onQueryChange(event: { nativeEvent: { value: string } }): void;
  onExpandedChange(event: { nativeEvent: { expanded: boolean } }): void;
  onPick(event: { nativeEvent: { key: string } }): void;
};

const NativeSearchBar = requireNativeView<NativeSearchBarProps>(
  'MaterialSearchBar',
  'MaterialSearchBarView',
);

export function ChatsSearchBar(props: ChatsSearchBarProps) {
  const t = useStrings();
  const theme = useDesignTheme();
  const reduced = useReducedMotion();
  const anchorHeight = materialSearchHeight(theme.fontScale);
  return (
    <Host
      {...hostTheme(theme)}
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        width: searchAppBar.anchor,
        height: anchorHeight,
        top: '50%',
        marginTop: -anchorHeight / 2,
      }}
    >
      <NativeSearchBar
        modifiers={[testID('chats-search-bar')]}
        open={props.open}
        anchorWidth={searchAppBar.anchor}
        anchorHeight={anchorHeight}
        reduceMotion={reduced}
        placeholder={props.placeholder}
        closeLabel={t.closeSearch}
        clearLabel={t.activityClearSearch}
        emptyText={t.searchNoResults}
        busy={props.busy}
        results={props.results}
        onQueryChange={(event) => props.onQuery(event.nativeEvent.value)}
        onExpandedChange={(event) => props.onExpanded(event.nativeEvent.expanded)}
        onPick={(event) => props.onPick(event.nativeEvent.key)}
      />
    </Host>
  );
}
