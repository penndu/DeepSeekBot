import { Fragment, useId, type ReactElement, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';

import { ChipTabs } from './ds/chip-tabs.js';
import { Icon } from './ds/icon.js';
import { space } from './ds/tobs.stylex.js';
import type { BotHarnessKey, BotHarnessTranslate } from './locale.js';
import { settingsSectionIcon } from './settings-catalog.js';

export interface SettingsPage {
  readonly labelKey: BotHarnessKey;
  readonly tabs: readonly [string, ...string[]];
  readonly stacked?: true;
}

export const SETTINGS_PAGES: readonly SettingsPage[] = [
  { labelKey: 'remoteHosts.settings.models', tabs: ['model-presets', 'model-providers'] },
  {
    labelKey: 'remoteHosts.settings.models',
    tabs: ['environment-models', 'environment-model-providers'],
  },
  {
    labelKey: 'botSettings.section.imApps',
    tabs: ['im-apps', 'im-defaults', 'im-collaboration'],
    stacked: true,
  },
  {
    labelKey: 'botSettings.section.imApps',
    tabs: ['environment-im-apps', 'environment-im-defaults', 'environment-im-collaboration'],
    stacked: true,
  },
];

interface Row {
  readonly id: string;
  readonly label: string;
}

export function settingsPageStacked(id: string): boolean {
  return SETTINGS_PAGES.some((page) => page.stacked === true && page.tabs.includes(id));
}

export function settingsPageTabs<T extends Row>(id: string, rows: readonly T[]): readonly T[] {
  const page = SETTINGS_PAGES.find((candidate) => candidate.tabs.includes(id));
  return (page?.tabs ?? []).flatMap((tab) => rows.find((row) => row.id === tab) ?? []);
}

export function settingsNavRows<T extends Row>(
  rows: readonly T[],
  t: BotHarnessTranslate,
): readonly T[] {
  return rows.flatMap((row) => {
    const page = SETTINGS_PAGES.find((candidate) => candidate.tabs.includes(row.id));
    if (page === undefined) return [row];
    return settingsPageTabs(row.id, rows)[0]?.id === row.id
      ? [{ ...row, label: t(page.labelKey) }]
      : [];
  });
}

const styles = stylex.create({
  page: { display: 'flex', flexDirection: 'column', gap: space.x4, minWidth: 0 },
});

export function SettingsTabs({
  tabs,
  active,
  label,
  onSelect,
  render,
}: {
  tabs: readonly Row[];
  active: string;
  label: string;
  onSelect(id: string): void;
  render(id: string): ReactNode;
}): ReactElement {
  const id = useId();
  if (settingsPageStacked(active))
    return (
      <div {...stylex.props(styles.page)}>
        {tabs.map((tab) => (
          <Fragment key={tab.id}>{render(tab.id)}</Fragment>
        ))}
      </div>
    );
  if (tabs.length < 2) return <>{render(active)}</>;
  return (
    <div {...stylex.props(styles.page)}>
      <div data-settings-tabs="">
        <ChipTabs
          id={id}
          label={label}
          value={active}
          options={tabs.map((tab) => ({
            value: tab.id,
            label: tab.label,
            icon: <Icon name={settingsSectionIcon(tab.id)} />,
          }))}
          onChange={onSelect}
        />
      </div>
      <div role="tabpanel" id={`${id}-${active}-panel`} aria-labelledby={`${id}-${active}`}>
        {render(active)}
      </div>
    </div>
  );
}
