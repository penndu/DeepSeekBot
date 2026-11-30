import { useId, type ReactElement, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';

import { ChipTabs } from './ds/chip-tabs.js';
import { Icon } from './ds/icon.js';
import { space } from './ds/tobs.stylex.js';
import type { BotHarnessKey, BotHarnessTranslate } from './locale.js';
import { settingsSectionIcon } from './settings-catalog.js';

export interface SettingsPage {
  readonly labelKey: BotHarnessKey;
  readonly tabs: readonly [string, ...string[]];
}

export const SETTINGS_PAGES: readonly SettingsPage[] = [
  { labelKey: 'remoteHosts.settings.models', tabs: ['model-presets', 'model-providers'] },
];

interface Row {
  readonly id: string;
  readonly label: string;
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
  children,
}: {
  tabs: readonly Row[];
  active: string;
  label: string;
  onSelect(id: string): void;
  children: ReactNode;
}): ReactElement {
  const id = useId();
  if (tabs.length < 2) return <>{children}</>;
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
        {children}
      </div>
    </div>
  );
}
