import { View } from 'react-native';

import { Pressable } from '../primitives/press';
import { weekGlance, type TokenTotal } from '../../host/bot-activity';
import type { RosterBot } from '@botharness/host-client/client';
import { dayLabel, weekdayLabel } from '../../host/usage-days';
import type { ProfileActivity } from '@botharness/host-protocol/wire';
import { botColor } from '../bot-color';
import { chart } from '../design/chart';
import { AccentProvider, useDesignTheme } from '../design/theme';
import { radius, rowFill, space } from '../design/tokens';
import { DayBars } from '../primitives/day-bars';
import { Text } from '../primitives/text';
import { ChevronRightIcon } from '../shell/icons';
import { dateLocale, useStrings, t } from '../strings';
import { tokenAmount } from '../shell/usage-card';

export function tokenTotalText(total: TokenTotal, compact = true): string {
  if (total.total === null)
    return total.status === 'unknown' ? t.activityUnknown : t.activityUnavailable;
  if (compact) return tokenAmount(total.total, total.status === 'partial');
  return `${total.total.toLocaleString()}${total.status === 'partial' ? '+' : ''}`;
}

function Glance({ activity, onOpen }: { activity: ProfileActivity; onOpen(): void }) {
  const t = useStrings();
  const theme = useDesignTheme();
  const glance = weekGlance(activity);
  const range = t.activityRange(
    dayLabel(glance.days[0] ?? activity.today, dateLocale()),
    dayLabel(glance.days.at(-1) ?? activity.today, dateLocale()),
  );
  const tokens = t.activityTokens(tokenTotalText(glance.total));
  const times = t.activityCount(glance.activity.reduce((sum, value) => sum + value, 0));
  const empty = theme.layer.raised.inset;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t.activityHeading}, ${t.activityTokensLabel} ${tokens}, ${t.activityActivityLabel} ${times}`}
      accessibilityHint={t.activityOpen}
      onPress={onOpen}
      style={({ pressed }) => ({
        gap: space.x4,
        padding: space.x5,
        borderRadius: radius.md,
        backgroundColor: pressed ? theme.layer.raised.pressed : theme.layer.raised.fill,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x3 }}>
        <Text strong style={rowFill}>
          {t.activityTokensLabel}
        </Text>
        <ChevronRightIcon color={theme.color.muted} size={space.x5 * theme.fontScale} />
      </View>
      <Text variant="display" numberOfLines={1}>
        {tokenTotalText(glance.total)}
        <Text variant="support" tone="muted">
          {t.usageUnit}
        </Text>
      </Text>
      <DayBars
        bars={glance.days.map((day, index) => ({
          key: day,
          segments: [glance.tokens[index] ?? 0],
        }))}
        colors={[theme.color.accent]}
        height={chart.spark}
        empty={empty}
        accessibilityLabel={t.activityChart(t.activityTokensLabel, range, tokens)}
      />
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.x3 }}>
        <Text variant="meta" tone="muted" style={rowFill}>
          {t.activityActivityLabel}
        </Text>
        <Text variant="meta" strong>
          {times}
        </Text>
      </View>
      <DayBars
        bars={glance.days.map((day, index) => ({
          key: day,
          label: weekdayLabel(day, dateLocale()),
          segments: [glance.activity[index] ?? 0],
        }))}
        colors={[theme.color.accent]}
        height={chart.spark / 2}
        empty={empty}
        accessibilityLabel={t.activityChart(t.activityActivityLabel, range, times)}
      />
      {glance.quiet ? (
        <Text variant="meta" tone="muted">
          {t.activityQuiet}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function ActivityGlance({
  bot,
  activity,
  onOpen,
}: {
  bot: RosterBot;
  activity: ProfileActivity;
  onOpen(): void;
}) {
  return (
    <AccentProvider accent={botColor(bot)}>
      <Glance activity={activity} onOpen={onOpen} />
    </AccentProvider>
  );
}
