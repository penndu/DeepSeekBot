import { useId, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { dimension } from './dimensions.stylex.js';
import { Icon } from './icon.js';
import { Input } from './input.js';
import {
  accent,
  edge,
  elevation,
  ink,
  layer,
  radius,
  size,
  space,
  state,
  style,
} from './tobs.stylex.js';

const styles = stylex.create({
  root: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    gap: space.x2,
    minWidth: 0,
  },
  chips: { display: 'flex', flexWrap: 'wrap', gap: space.x2, minWidth: 0 },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: space.x1,
    minWidth: 0,
    maxWidth: '100%',
    minHeight: size.controlSmall,
    paddingBlock: 0,
    paddingInlineStart: space.x3,
    paddingInlineEnd: space.x2,
    borderWidth: 0,
    borderRadius: radius.xs,
    backgroundColor: { default: layer.well, ':hover': state.hover, ':focus-visible': state.hover },
    color: ink.primary,
    fontFamily: 'inherit',
    fontSize: style.textUiSize,
    lineHeight: style.textUiLine,
    cursor: { default: 'pointer', ':disabled': 'default' },
    opacity: { default: 1, ':disabled': 0.5 },
    outline: { default: 'none', ':focus-visible': `${edge.focus} solid ${accent.focus}` },
    outlineOffset: `calc(-1 * ${edge.hairline})`,
  },
  chipLabel: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  chipIcon: { display: 'inline-flex', flexShrink: 0, color: ink.tertiary },
  input: { width: '100%' },
  list: {
    position: 'absolute',
    insetInline: 0,
    top: '100%',
    zIndex: 10,
    boxSizing: 'border-box',
    maxHeight: dimension.comboboxListMaxHeight,
    overflowY: 'auto',
    marginBlock: space.x2,
    marginInline: 0,
    padding: space.x2,
    listStyle: 'none',
    borderRadius: radius.md,
    backgroundColor: layer.elevated,
    boxShadow: elevation.x2,
  },
  option: {
    display: 'flex',
    alignItems: 'center',
    width: '100%',
    minHeight: size.row,
    paddingBlock: 0,
    paddingInline: space.x3,
    borderWidth: 0,
    borderRadius: radius.sm,
    backgroundColor: { default: 'transparent', ':focus-visible': state.hover },
    color: ink.primary,
    fontFamily: 'inherit',
    fontSize: style.textUiSize,
    lineHeight: style.textUiLine,
    textAlign: 'start',
    cursor: { default: 'pointer', ':disabled': 'default' },
    opacity: { default: 1, ':disabled': 0.5 },
    outline: { default: 'none', ':focus-visible': `${edge.focus} solid ${accent.focus}` },
  },
  active: { backgroundColor: state.hover },
  empty: {
    minHeight: size.row,
    paddingInline: space.x3,
    color: ink.tertiary,
    fontSize: style.textUiSize,
    lineHeight: size.row,
  },
});

export interface MultiComboboxOption {
  readonly value: string;
  readonly label: string;
}

export function MultiCombobox({
  label,
  placeholder,
  options,
  value,
  onChange,
  removeLabel,
  emptyLabel,
  disabled = false,
  data,
}: {
  readonly label: string;
  readonly placeholder?: string | undefined;
  readonly options: readonly MultiComboboxOption[];
  readonly value: readonly string[];
  readonly onChange: (value: string[]) => void;
  readonly removeLabel: (label: string) => string;
  readonly emptyLabel: string;
  readonly disabled?: boolean;
  readonly data?: Readonly<Record<`data-${string}`, string | undefined>>;
}): ReactElement {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const labels = new Map(options.map((option) => [option.value, option.label]));
  const needle = query.trim().toLocaleLowerCase();
  const matches = options.filter(
    (option) =>
      !value.includes(option.value) &&
      (needle === '' ||
        option.label.toLocaleLowerCase().includes(needle) ||
        option.value.toLocaleLowerCase().includes(needle)),
  );
  const current = Math.min(active, Math.max(matches.length - 1, 0));
  const listId = `${id}-list`;
  const optionId = (index: number): string => `${id}-option-${index}`;

  const add = (next: string): void => {
    onChange([...value, next]);
    setQuery('');
    setActive(0);
  };

  const keyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (matches.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current + step + matches.length) % matches.length);
      return;
    }
    if (event.key === 'Enter') {
      const pick = matches[current];
      if (!open || pick === undefined) return;
      event.preventDefault();
      add(pick.value);
      return;
    }
    if (event.key === 'Backspace' && query === '' && value.length > 0) {
      event.preventDefault();
      onChange(value.slice(0, -1));
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div {...stylex.props(styles.root)} {...data}>
      {value.length === 0 ? null : (
        <div {...stylex.props(styles.chips)}>
          {value.map((item) => {
            const name = labels.get(item) ?? item;
            return (
              <button
                key={item}
                type="button"
                aria-label={removeLabel(name)}
                disabled={disabled}
                data-multi-combobox-chip={item}
                {...stylex.props(styles.chip)}
                onClick={() => {
                  onChange(value.filter((entry) => entry !== item));
                  input.current?.focus();
                }}
              >
                <span {...stylex.props(styles.chipLabel)}>{name}</span>
                <span aria-hidden="true" {...stylex.props(styles.chipIcon)}>
                  <Icon name="x" />
                </span>
              </button>
            );
          })}
        </div>
      )}
      <Input
        ref={input}
        icon={<Icon name="bot" />}
        className={stylex.props(styles.input).className}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches.length > 0 ? optionId(current) : undefined}
        placeholder={placeholder}
        value={query}
        disabled={disabled}
        onChange={(event) => {
          setQuery(event.currentTarget.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={keyDown}
      />
      {open ? (
        <ul id={listId} role="listbox" aria-label={label} {...stylex.props(styles.list)}>
          {matches.length === 0 ? (
            <li role="presentation" {...stylex.props(styles.empty)}>
              {emptyLabel}
            </li>
          ) : (
            matches.map((option, index) => (
              <li key={option.value} role="presentation">
                <button
                  id={optionId(index)}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={index === current}
                  disabled={disabled}
                  data-multi-combobox-option={option.value}
                  {...stylex.props(styles.option, index === current && styles.active)}
                  onPointerDown={(event) => event.preventDefault()}
                  onPointerEnter={() => setActive(index)}
                  onClick={() => add(option.value)}
                >
                  {option.label}
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
