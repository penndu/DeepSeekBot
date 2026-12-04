import type { ReactNode } from 'react';

import {
  INBOX_SECTIONS,
  type InboxSection,
  type InboxSetAside,
} from '@botharness/host-client/inbox';
import { Sheet } from '../chat/sheet';
import { useStrings, t } from '../strings';
import { SystemListSheet, type SystemListSection } from '../primitives/system-list-sheet';
import { FilterOptionsContent, type FilterChoiceGroup, type FilterSection } from './filter-options';

export type ActivitySection = 'all' | InboxSection | InboxSetAside;
export type ActivityFilter = {
  section: ActivitySection;
  bot: string | undefined;
  channel?: string | undefined;
  unreadOnly?: boolean;
  source?: ActivityItemSource | undefined;
};
export type ActivityItemSource = 'bot' | 'native';

export function activityQuerySource(filter: ActivityFilter): 'all' | ActivityItemSource {
  return filter.source ?? 'all';
}
export type ActivitySort = 'default' | 'newest' | 'oldest';
export const ALL_ACTIVITY: ActivityFilter = { section: 'all', bot: undefined };
export const DEFAULT_ACTIVITY: ActivityFilter = ALL_ACTIVITY;
export const ACTIVITY_SECTIONS: readonly ActivitySection[] = [
  'all',
  ...INBOX_SECTIONS.filter((section) => section !== 'unread'),
  'snoozed',
  'cleared',
];

export function sectionLabel(section: ActivitySection): string {
  if (section === 'all') return t.filterAll;
  if (section === 'cleared' || section === 'snoozed') return t.activitySetAside[section];
  return t.inboxSections[section];
}

function fromBots(filter: ActivityFilter): Pick<ActivityFilter, 'source'> {
  return filter.source === 'native' ? { source: undefined } : {};
}

export function withActivitySource(
  filter: ActivityFilter,
  source: ActivityItemSource | undefined,
): ActivityFilter {
  return source === 'native'
    ? { ...filter, source, bot: undefined, channel: undefined }
    : { ...filter, source };
}

export function toggleActivitySource(
  filter: ActivityFilter,
  source: ActivityItemSource,
): ActivityFilter {
  const other = source === 'bot' ? 'native' : 'bot';
  if (filter.source === undefined) return withActivitySource(filter, other);
  return filter.source === other ? withActivitySource(filter, undefined) : filter;
}

export function withActivityBot(filter: ActivityFilter, bot: string | undefined): ActivityFilter {
  return { ...filter, bot, ...(bot === undefined ? {} : fromBots(filter)) };
}

export function withActivityChannel(
  filter: ActivityFilter,
  channel: string | undefined,
): ActivityFilter {
  return { ...filter, channel, ...(channel === undefined ? {} : fromBots(filter)) };
}

type Props = {
  visible: boolean;
  bots: ReadonlyArray<{ slug: string; name: string }>;
  channels: ReadonlyArray<{ id: string; name: string }>;
  filter: ActivityFilter;
  sort: ActivitySort;
  onFilter(next: ActivityFilter): void;
  onSort(next: ActivitySort): void;
  onClose(): void;
};

type Strings = ReturnType<typeof useStrings>;

export function activityChoiceGroups(
  {
    bots,
    channels,
    filter,
    sort,
    onFilter,
    onSort,
  }: Pick<Props, 'bots' | 'channels' | 'filter' | 'sort' | 'onFilter' | 'onSort'>,
  t: Strings,
): FilterChoiceGroup[] {
  return [
    {
      key: 'sort',
      label: t.activitySort,
      choices: [
        {
          key: 'default',
          label: t.activitySortDefault,
          selected: sort === 'default',
          choose: () => onSort('default'),
        },
        {
          key: 'newest',
          label: t.activitySortNewest,
          selected: sort === 'newest',
          choose: () => onSort('newest'),
        },
        {
          key: 'oldest',
          label: t.activitySortOldest,
          selected: sort === 'oldest',
          choose: () => onSort('oldest'),
        },
      ],
    },
    {
      key: 'category',
      label: t.activityCategory,
      choices: ACTIVITY_SECTIONS.map((section) => ({
        key: `section:${section}`,
        label: sectionLabel(section),
        selected: filter.section === section,
        choose: () => onFilter({ ...filter, section }),
      })),
    },
    {
      key: 'source',
      label: t.activityFrom,
      choices: [
        {
          key: 'source:all',
          label: t.filterAll,
          selected: filter.source === undefined,
          choose: () => onFilter(withActivitySource(filter, undefined)),
        },
        {
          key: 'source:bot',
          label: t.bots,
          selected: filter.source === 'bot',
          choose: () => onFilter(withActivitySource(filter, 'bot')),
        },
        {
          key: 'source:native',
          label: t.hostSessions.title,
          selected: filter.source === 'native',
          choose: () => onFilter(withActivitySource(filter, 'native')),
        },
      ],
    },
    {
      key: 'bots',
      label: t.bots,
      choices: [
        {
          key: 'bot:all',
          label: t.filterAllBots,
          selected: filter.bot === undefined,
          choose: () => onFilter({ ...filter, bot: undefined }),
        },
        ...bots.map((bot) => ({
          key: `bot:${bot.slug}`,
          label: bot.name,
          selected: filter.bot === bot.slug,
          choose: () => onFilter(withActivityBot(filter, bot.slug)),
        })),
      ],
    },
    {
      key: 'channels',
      label: t.channels,
      choices: [
        {
          key: 'channel:all',
          label: t.activityAllChannels,
          selected: filter.channel === undefined,
          choose: () => onFilter({ ...filter, channel: undefined }),
        },
        ...channels.map((channel) => ({
          key: `channel:${channel.id}`,
          label: channel.name,
          selected: filter.channel === channel.id,
          choose: () => onFilter(withActivityChannel(filter, channel.id)),
        })),
      ],
    },
  ];
}

export function activityFilterSections(
  props: Pick<Props, 'bots' | 'channels' | 'filter' | 'sort' | 'onFilter' | 'onSort'>,
  t: Strings,
): FilterSection[] {
  const [sortGroup, categoryGroup, ...restGroups] = activityChoiceGroups(props, t).map(
    (group): FilterSection => ({ kind: 'choices', ...group }),
  );
  return [
    ...(sortGroup === undefined ? [] : [sortGroup]),
    ...(categoryGroup === undefined ? [] : [categoryGroup]),
    {
      kind: 'switch',
      key: 'unread',
      label: t.activityUnreadOnly,
      value: props.filter.unreadOnly === true,
      onChange: (unreadOnly) => props.onFilter({ ...props.filter, unreadOnly }),
    },
    ...restGroups,
  ];
}

export function ActivityFilterContent({ onClose, ...props }: Omit<Props, 'visible'>) {
  const t = useStrings();
  return (
    <FilterOptionsContent
      fill
      title={t.activityOptions}
      sections={activityFilterSections(props, t)}
      reset={{
        label: t.activityReset,
        testID: 'activity-filter-reset',
        onPress: () => {
          props.onFilter(DEFAULT_ACTIVITY);
          props.onSort('default');
        },
      }}
      onClose={onClose}
    />
  );
}

function OptionsSurface({ children, onClose }: { children: ReactNode; onClose(): void }) {
  const t = useStrings();
  return (
    <Sheet visible label={t.activityOptions} onClose={onClose}>
      {children}
    </Sheet>
  );
}

function systemSections(props: Props, t: Strings): SystemListSection[] {
  return [
    ...activityFilterSections(props, t).map((section): SystemListSection =>
      section.kind === 'switch'
        ? { key: section.key, rows: [{ ...section, kind: 'toggle' }] }
        : {
            key: section.key,
            title: section.label,
            rows: section.choices.map((choice) => ({
              kind: 'choice',
              key: choice.key,
              label: choice.label,
              selected: choice.selected,
              onPress: choice.choose,
            })),
          },
    ),
    {
      key: 'reset',
      rows: [
        {
          kind: 'action',
          key: 'reset',
          label: t.activityReset,
          onPress: () => {
            props.onFilter(DEFAULT_ACTIVITY);
            props.onSort('default');
          },
        },
      ],
    },
  ];
}

export function ActivityFilters(props: Props) {
  const t = useStrings();
  if (SystemListSheet !== undefined)
    return (
      <SystemListSheet
        visible={props.visible}
        title={t.activityOptions}
        closeLabel={t.close}
        sections={systemSections(props, t)}
        onClose={props.onClose}
      />
    );
  return props.visible ? (
    <OptionsSurface onClose={props.onClose}>
      <ActivityFilterContent {...props} />
    </OptionsSurface>
  ) : null;
}
