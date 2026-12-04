import { useCallback, useRef, useState } from 'react';
import { Platform, View, type ViewInstance } from 'react-native';

import { Pressable } from '../primitives/press';
import { compactTokenCount, weekdayLabel } from '../../host/usage-days';
import { usageWeek, type OverviewUsage } from '@botharness/host-client/usage';
import { useDesignTheme } from '../design/theme';
import { chart } from '../design/chart';
import type { LayerName } from '../design/layers';
import { androidSettings, radius, rowFill, space } from '../design/tokens';
import { useMounted } from '../mounted';
import { Text } from '../primitives/text';
import { DayBars, type DayBar } from '../primitives/day-bars';
import { dateLocale, useStrings, t } from '../strings';
import { ChevronRightIcon } from './icons';

export type Loaded<T> =
  | { status: 'loading'; value?: T | undefined }
  | { status: 'ready'; value: T }
  | { status: 'failed'; error: string; value?: T | undefined };

export type Reread = (read: () => void) => () => void;

export function useLoaded<T, N>(load: (() => Promise<T>) | undefined, reread?: Reread) {
  const [state, setState] = useState<Loaded<T>>(
    load === undefined ? { status: 'failed', error: '' } : { status: 'loading' },
  );
  const latest = useRef(0);
  const read = useCallback(
    (next: (() => Promise<T>) | undefined = load) => {
      if (next === undefined) {
        latest.current += 1;
        setState((current) =>
          current.status === 'failed' && current.error === ''
            ? current
            : { status: 'failed', error: '', value: current.value },
        );
        return () => undefined;
      }
      const id = ++latest.current;
      const live = () => latest.current === id;
      setState((current) => ({ status: 'loading', value: current.value }));
      next().then(
        (value) => live() && setState({ status: 'ready', value }),
        (error: unknown) =>
          live() &&
          setState((current) => ({
            status: 'failed',
            error: error instanceof Error ? error.message : String(error),
            value: current.value,
          })),
      );
      return () => {
        if (live()) latest.current += 1;
      };
    },
    [load],
  );
  const mount = useMounted<N>(() => {
    let stop = read();
    const unsubscribe = reread?.(() => {
      stop = read();
    });
    return () => {
      unsubscribe?.();
      stop();
    };
  }, [read, reread]);
  return { state, read, mount };
}

export function tokenAmount(tokens: number | null, partial = false): string {
  if (tokens === null) return t.usageUnknown;
  return partial ? `${compactTokenCount(tokens)}+` : compactTokenCount(tokens);
}

type Day = { day: string; end?: string; tokens: number | null; partial?: boolean };

export function dayBars(days: readonly Day[]): DayBar[] {
  return days.map(({ day, tokens }) => ({
    key: day,
    segments: [tokens ?? 0],
    ...(days.length <= 7 ? { label: weekdayLabel(day, dateLocale()) } : {}),
  }));
}

export function daysLabel(days: readonly Day[]): string {
  return days
    .map(({ day, end, tokens, partial }) =>
      t.usageBar(end === undefined ? day : `${day} – ${end}`, tokenAmount(tokens, partial)),
    )
    .join(', ');
}

const EMPTY_WEEK: DayBar[] = Array.from({ length: 7 }, (_, index) => ({
  key: String(index),
  segments: [0],
}));

export function UsageBars({
  days,
  height,
  on = 'sheet',
  selected,
  onSelect,
  unavailable = false,
}: {
  days: readonly Day[] | undefined;
  unavailable?: boolean;
  height: number;
  on?: LayerName;
  selected?: number | undefined;
  onSelect?: (index?: number) => void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  return (
    <DayBars
      bars={days === undefined ? EMPTY_WEEK : dayBars(days)}
      colors={[theme.color.accent]}
      height={height}
      empty={theme.layer[on].inset}
      accessibilityLabel={
        days !== undefined ? daysLabel(days) : unavailable ? t.usageUnavailable : t.usageLoading
      }
      selected={selected}
      {...(onSelect === undefined ? {} : { onSelect })}
    />
  );
}

export function UsageCard({
  load,
  reread,
  on = 'raised',
  onOpen,
}: {
  load: (() => Promise<OverviewUsage>) | undefined;
  reread?: Reread | undefined;
  on?: LayerName;
  onOpen(): void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const { state, read, mount } = useLoaded<OverviewUsage, ViewInstance>(load, reread);
  const week = state.value === undefined ? undefined : usageWeek(state.value);
  const amount = week === undefined ? undefined : tokenAmount(week.total, week.partial);
  return (
    <View ref={mount}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={amount === undefined ? t.usage : t.usageCard(amount)}
        onPress={onOpen}
        style={({ pressed }) => ({
          gap: space.x4,
          padding: space.x5,
          borderRadius: Platform.OS === 'android' ? androidSettings.radius : radius.md,
          backgroundColor: pressed ? theme.layer[on].pressed : theme.layer[on].fill,
        })}
      >
        <View
          style={{
            flexDirection: theme.largeText ? 'column' : 'row',
            alignItems: theme.largeText ? 'flex-start' : 'center',
            gap: space.x3,
          }}
        >
          <Text strong style={theme.largeText ? undefined : rowFill}>
            {t.usage}
          </Text>
          <Text variant="meta" tone="muted">
            {t.usageWeek}
          </Text>
          <ChevronRightIcon color={theme.color.muted} size={space.x5 * theme.fontScale} />
        </View>
        <Text variant="display">
          {amount === undefined ? '—' : amount}
          <Text variant="support" tone="muted">
            {t.usageUnit}
          </Text>
        </Text>
        {theme.largeText ? null : (
          <UsageBars
            days={week?.days}
            height={chart.spark}
            on={on}
            unavailable={state.status === 'failed'}
          />
        )}
      </Pressable>
      {state.status === 'loading' && state.value === undefined ? (
        <Text
          variant="meta"
          tone="muted"
          style={{ padding: space.x3, paddingHorizontal: space.x5 }}
        >
          {t.usageLoading}
        </Text>
      ) : null}
      {state.status === 'failed' ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.x3,
            paddingHorizontal: space.x5,
          }}
        >
          <Text variant="meta" tone="danger" style={rowFill}>
            {load === undefined ? t.usageUnavailable : `${t.usageFailed} ${state.error}`}
          </Text>
          {load === undefined ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.tryAgain}
              onPress={() => read()}
              style={{ minHeight: theme.touch, justifyContent: 'center' }}
            >
              <Text variant="label" tone="accent" strong>
                {t.tryAgain}
              </Text>
            </Pressable>
          )}
        </View>
      ) : null}
    </View>
  );
}
