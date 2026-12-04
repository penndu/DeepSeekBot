import { createElement } from 'react';

export const EnvironmentList = ({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string; detail: string; disabled: boolean }[];
  onChange(value: string): void;
}) =>
  createElement(
    'ul',
    null,
    options.map((option) =>
      createElement(
        'button',
        {
          key: option.value,
          'data-testid': `create-bot-host-${option.value}`,
          'aria-pressed': option.value === value,
          disabled: option.disabled,
          onClick: () => onChange(option.value),
        },
        `${option.label} ${option.detail}`,
      ),
    ),
  );

export const StepBar = ({
  primary,
  back,
  step,
  note,
  error,
}: {
  primary: { label: string; testID: string; onPress(): void; disabled?: boolean; busy?: boolean };
  back?: { label: string; testID: string; onPress(): void };
  step?: { index: number; total: number };
  note?: string;
  error?: string;
}) =>
  createElement(
    'footer',
    null,
    error ? createElement('strong', { role: 'alert' }, error) : null,
    note ? createElement('em', null, note) : null,
    back
      ? createElement('button', { 'data-testid': back.testID, onClick: back.onPress }, back.label)
      : null,
    primary.busy ? createElement('span', { role: 'progressbar' }) : null,
    createElement(
      'button',
      {
        'data-testid': primary.testID,
        onClick: primary.onPress,
        disabled: primary.disabled || primary.busy,
      },
      step ? `${primary.label} · ${step.index}/${step.total}` : primary.label,
    ),
  );

export const CreationHeader = ({
  onClose,
  name,
  progress,
}: {
  onClose(): void;
  name: string;
  progress?: number;
}) =>
  createElement(
    'header',
    { 'data-testid': 'create-bot-header', 'data-name': name },
    createElement('button', { 'data-testid': 'create-bot-close', onClick: onClose }, 'Close'),
    createElement('progress', { 'data-testid': 'create-bot-progress', value: progress, max: 1 }),
  );
