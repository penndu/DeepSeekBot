import { useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { readChannels } from '@botharness/host-client/channel-management';
import { readChannelWorkbenchDirectory } from '@botharness/host-client/team-roles';
import type { ChannelListItem } from '@botharness/host-protocol/wire';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { Button } from '../ds/button.js';
import { PanelEmptyState } from '../ds/empty-state.js';
import { Icon } from '../ds/icon.js';
import { NavItem } from '../ds/nav-item.js';
import { Note } from '../ds/note.js';
import { Tag } from '../ds/tag.js';
import type { BotHarnessTranslate } from '../locale.js';
import { useMountedResource } from '../mounted-resource.js';
import type { ChannelVisibility } from '../team-channels-bridge.js';
import { AuditedDetail, AuditedTag } from './audited-detail.js';
import { CHANNEL_TABS, type ChannelTabId } from './channel-tabs.js';
import { DetailColumn, EmptyDetail, ListColumn, PanelGap } from './frame.js';
import { NextStep } from './next-step.js';
import type { ChannelFocus } from './role-channels.js';

const styles = stylex.create({ contents: { display: 'contents' } });

type Visibility = ChannelVisibility['kind'];
type Filter = Visibility | 'all';

type Entry =
  | (ChannelListItem & { readonly visibility: Visibility; readonly requiresAudit?: undefined })
  | {
      readonly id: string;
      readonly name: string;
      readonly visibility: 'private';
      readonly requiresAudit: true;
    };

const VISIBILITY_LABEL = {
  public: 'channelAccess.public',
  roles: 'channelAccess.roles',
  private: 'channelAccess.private',
} as const;

function channelIcon(entry: Entry): string {
  return entry.visibility === 'private' ? 'lock' : 'hash';
}

function isReadable(entry: Entry): entry is Extract<Entry, { requiresAudit?: undefined }> {
  return entry.requiresAudit !== true;
}

export function ChannelsSection({
  call,
  t,
  focus,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  focus?: ChannelFocus | undefined;
}): ReactElement {
  const [channels, setChannels] = useState<readonly Entry[]>([]);
  const [bots, setBots] = useState<ReadonlyMap<string, string>>(new Map());
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [incomplete, setIncomplete] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState(focus?.channelId);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<ChannelTabId>(focus?.tab ?? 'members');
  const mount = useMountedResource<HTMLDivElement>(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const host = bridgeHost(call, signal);
    void Promise.all([readChannelWorkbenchDirectory(host), readChannels(host, { preview: true })])
      .then(([directory, items]) => {
        if (signal.aborted) return;
        const names = new Map(
          items.flatMap((item) =>
            item.type === 'dm' && item.botSlug !== undefined ? [[item.botSlug, item.name]] : [],
          ) as [string, string][],
        );
        const byId = new Map(items.map((item) => [item.id, item]));
        let missing = 0;
        const groups = directory.flatMap((row): Entry[] => {
          if (row.requiresAudit === true)
            return [{ id: row.id, name: row.name, visibility: 'private', requiresAudit: true }];
          const item = byId.get(row.id);
          if (item === undefined) {
            missing++;
            return [];
          }
          return [{ ...item, visibility: row.visibility }];
        });
        setBots(names);
        setChannels(groups);
        setIncomplete(missing);
        setFailed(false);
        setReady(true);
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [call, attempt]);
  const retry = (): void => {
    setFailed(false);
    setAttempt((value) => value + 1);
  };
  const needle = query.trim().toLocaleLowerCase();
  const visible = channels.filter(
    (item) =>
      (filter === 'all' || filter === item.visibility) &&
      (needle === '' || item.name.toLocaleLowerCase().includes(needle)),
  );
  const missing =
    ready &&
    selected !== undefined &&
    selected === focus?.channelId &&
    !channels.some((item) => item.id === selected);
  const active = missing ? undefined : (visible.find((item) => item.id === selected) ?? visible[0]);
  const botName = (slug: string): string => bots.get(slug) ?? slug;
  const summary = (item: Entry): string =>
    isReadable(item)
      ? [
          t('team.workbench.channels.headcount', { people: item.humanMembers?.length ?? 0 }),
          ...item.members.map(botName),
        ].join(' · ')
      : t('team.workbench.audited.summary');
  return (
    <div ref={mount} {...stylex.props(styles.contents)} data-panel-columns="">
      <ListColumn<Filter>
        title={t('team.workbench.channels.title')}
        count={ready ? channels.length : undefined}
        search={{ label: t('team.workbench.channels.search'), value: query, onChange: setQuery }}
        filter={{
          label: t('channelAccess.visibility'),
          value: filter,
          onChange: setFilter,
          options: [
            { value: 'all', label: t('team.workbench.channels.all') },
            { value: 'public', label: t('channelAccess.public') },
            { value: 'roles', label: t('channelAccess.roles') },
            { value: 'private', label: t('channelAccess.private') },
          ],
        }}
        status={
          failed ? (
            <Note tone="danger">
              {t('team.error.load')}
              <Button size="sm" variant="outline" data-team-channels-retry="" onClick={retry}>
                {t('team.workbench.retry')}
              </Button>
            </Note>
          ) : !ready ? (
            <PanelEmptyState icon="hash">{t('team.workbench.loading')}</PanelEmptyState>
          ) : incomplete > 0 ? (
            <Note tone="warning">
              {t('team.workbench.channels.incomplete', { count: incomplete })}
              <Button size="sm" variant="outline" data-team-channels-retry="" onClick={retry}>
                {t('team.workbench.retry')}
              </Button>
            </Note>
          ) : visible.length === 0 ? (
            <PanelEmptyState icon="hash">{t('team.workbench.channels.empty')}</PanelEmptyState>
          ) : undefined
        }
      >
        {visible.map((item) => (
          <li key={item.id}>
            <NavItem
              icon={<Icon name={channelIcon(item)} />}
              label={
                <>
                  {item.name}{' '}
                  {isReadable(item) ? (
                    <Tag>{t(VISIBILITY_LABEL[item.visibility])}</Tag>
                  ) : (
                    <AuditedTag t={t} />
                  )}
                </>
              }
              description={summary(item)}
              multiline
              current={item.id === active?.id}
              data={{ 'data-team-channel': item.id }}
              onSelect={() => setSelected(item.id)}
            />
          </li>
        ))}
      </ListColumn>
      <PanelGap />
      {missing ? (
        <EmptyDetail icon="lock">{t('team.workbench.channels.missing')}</EmptyDetail>
      ) : active === undefined ? (
        <EmptyDetail
          icon="hash"
          action={
            ready && channels.length === 0 ? (
              <NextStep t={t} step="team.overview.next.internalRoles" to="roles" />
            ) : undefined
          }
        >
          {t('team.workbench.channels.pick')}
        </EmptyDetail>
      ) : !isReadable(active) ? (
        <AuditedDetail
          key={active.id}
          call={call}
          t={t}
          target={{ kind: 'channel', objectId: active.id, name: active.name }}
        />
      ) : (
        <DetailColumn<ChannelTabId>
          icon={<Icon name={channelIcon(active)} />}
          title={active.name}
          meta={<Tag tone="quiet">{t(VISIBILITY_LABEL[active.visibility])}</Tag>}
          tabs={CHANNEL_TABS.map((item) => {
            const count = item.count(active);
            const label = t(item.label);
            return {
              id: item.id,
              label: count === undefined ? label : `${label} ${count}`,
              render: () => item.render({ call, t, channel: active, botName }),
            };
          })}
          tab={tab}
          onTab={setTab}
          data={{ 'data-team-channel-detail': active.id }}
        />
      )}
    </div>
  );
}
