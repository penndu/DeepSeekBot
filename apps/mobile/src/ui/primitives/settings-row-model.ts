import type { ReactNode } from 'react';

import type { LayerName } from '../design/layers';
import type { ColorRole } from '../design/resolve-theme';
import type { RowIconName } from './row-icon';

export type SettingsRowControl =
  | {
      kind: 'switch';
      value: boolean;
      onChange(value: boolean): void;
      disabled?: boolean;
      testID?: string;
    }
  | { kind: 'check' }
  | { kind: 'value'; text: string; chevron?: boolean | undefined }
  | { kind: 'busy' }
  | { kind: 'chevron' }
  | { kind: 'add' };

export type SettingsRowProps = {
  title: string;
  detail?: string | undefined;
  detailDot?: string | undefined;
  singleLine?: boolean | undefined;
  tone?: ColorRole;
  strong?: boolean;
  icon?: RowIconName | undefined;
  iconTone?: 'accent' | 'danger' | 'muted' | undefined;
  leading?: ReactNode;
  control?: SettingsRowControl | undefined;
  trailing?: ReactNode;
  accessory?: ReactNode;
  selected?: boolean | undefined;
  expanded?: boolean | undefined;
  disclosure?: boolean;
  accessibilityLabel?: string | undefined;
  testID?: string | undefined;
  on?: LayerName;
  onPress?: (() => void) | undefined;
};

export function settingsRowLabel({
  title,
  detail,
  control,
  accessibilityLabel,
}: Pick<SettingsRowProps, 'title' | 'detail' | 'control' | 'accessibilityLabel'>) {
  if (accessibilityLabel !== undefined) return accessibilityLabel;
  return [title, detail, control?.kind === 'value' ? control.text : undefined]
    .filter((part) => part !== undefined)
    .join(', ');
}

const WIDE =
  /[\u1100-\u115f\u2e80-\u9fff\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;
const NARROW_EM = 0.6;

export function estimatedTextWidth(text: string, size: number): number {
  let em = 0;
  for (const character of text) em += WIDE.test(character) ? 1 : NARROW_EM;
  return em * size;
}

export function valueBelowTitle(
  control: SettingsRowControl | undefined,
  largeText: boolean,
  fit?: { title: string; room: number; titleSize: number; valueSize: number },
): control is Extract<SettingsRowControl, { kind: 'value' }> {
  if (control?.kind !== 'value') return false;
  if (largeText || fit === undefined) return largeText;
  return (
    estimatedTextWidth(fit.title, fit.titleSize) + estimatedTextWidth(control.text, fit.valueSize) >
    fit.room
  );
}
