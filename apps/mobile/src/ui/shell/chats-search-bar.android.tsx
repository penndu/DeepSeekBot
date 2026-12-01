import { Host, type PrimitiveBaseProps } from '@expo/ui/jetpack-compose';
import { testID } from '@expo/ui/jetpack-compose/modifiers';
import { requireNativeView } from 'expo';

import { searchAppBarHeight } from '../design/material-search';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { useStrings } from '../strings';
import type { ChatsSearchBarProps, ChatsSearchResult } from './chats-search-bar';

type NativeSearchBarProps = PrimitiveBaseProps & {
  autoExpand?: boolean;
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
  return (
    <Host {...hostTheme(theme)} style={{ flex: 1, height: searchAppBarHeight(theme.fontScale) }}>
      <NativeSearchBar
        modifiers={[testID('chats-search-bar')]}
        autoExpand={props.autoExpand ?? false}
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
