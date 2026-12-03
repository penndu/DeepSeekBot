import { View } from 'react-native';

import type { ModelBrand } from '@botharness/host-client/shared/model-brand';
import { Pressable } from '../primitives/press';
import { surfaceEdge } from '../design/surface-edge';
import { radius } from '../design/tokens';
import { pressTint, useDesignTheme } from '../design/theme';
import { SystemSymbol, type SystemSymbolProps } from '../primitives/system-symbol';
import { rowSymbol } from '../primitives/row-icon';
import { ModelBrandIcon } from './model-brand-icon';
import { ModelPickerFilters } from './model-picker-filters';
import { SHEET_GROUP } from './sheet';
import type { SessionModelFilter } from './session-model-sections';

export const SUBSCRIPTION_BADGE_SYMBOL = {
  ios: 'powerplug.portrait.fill',
  android: 'power',
} as const satisfies SystemSymbolProps['name'];

export function ModelFilterGlyph({
  brand,
  sub,
  size,
  group = false,
  badgeSymbol = SUBSCRIPTION_BADGE_SYMBOL,
}: {
  brand: ModelBrand | undefined;
  sub: boolean;
  size: number;
  group?: boolean;
  badgeSymbol?: SystemSymbolProps['name'];
}) {
  const theme = useDesignTheme();
  const badge = Math.round(size * 0.55);
  if (group)
    return <SystemSymbol name={rowSymbol('stacked')} color={theme.color.muted} size={size} />;
  return (
    <View style={{ width: size, height: size }}>
      <ModelBrandIcon brand={brand} size={size} color={theme.color.muted} />
      {sub ? (
        <View
          testID="model-filter-sub-badge"
          style={{
            position: 'absolute',
            right: -badge / 3,
            bottom: -badge / 3,
            width: badge,
            height: badge,
            borderRadius: radius.round,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.accent,
            ...surfaceEdge(theme.layer[SHEET_GROUP].fill),
          }}
        >
          <SystemSymbol name={badgeSymbol} color={theme.color.onAccent} size={badge * 0.62} />
        </View>
      ) : null}
    </View>
  );
}

export function filterAccessibleName(
  filter: Pick<SessionModelFilter, 'title' | 'source'>,
  sub: string,
) {
  return filter.source === 'sub' ? `${filter.title} ${sub}` : filter.title;
}

export function ModelFilterStrip({
  filters,
  active,
  label,
  sub,
  onFilter,
}: {
  filters: readonly SessionModelFilter[];
  active: string | undefined;
  label: string;
  sub: string;
  onFilter(key: string | undefined): void;
}) {
  const theme = useDesignTheme();
  const size = theme.touch;
  const layer = theme.layer[SHEET_GROUP];
  return (
    <ModelPickerFilters label={label}>
      {filters.map((filter) => {
        const picked = filter.key === active;
        return (
          <Pressable
            key={filter.key}
            testID={`session-model-filter-${filter.key}`}
            accessibilityRole="button"
            accessibilityLabel={filterAccessibleName(filter, sub)}
            accessibilityState={{ selected: picked }}
            onPress={() => onFilter(picked ? undefined : filter.key)}
            android_ripple={{ color: pressTint(theme.color.fg), borderless: true }}
            style={({ pressed }) => ({
              width: size,
              height: size,
              borderRadius: radius.round,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: picked ? layer.chosen : pressed ? layer.pressed : layer.fill,
              ...surfaceEdge(picked ? theme.color.accent : 'transparent'),
            })}
          >
            <ModelFilterGlyph
              brand={filter.brand}
              sub={filter.source === 'sub'}
              group={filter.source === 'group'}
              size={theme.type.title.line}
            />
          </Pressable>
        );
      })}
    </ModelPickerFilters>
  );
}
