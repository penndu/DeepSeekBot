import { createElement, type ReactNode } from 'react';

type Modifier = {
  onClick?: () => void;
  description?: string;
  id?: string;
  selected?: boolean;
  fill?: string;
};
const pass = ({ children }: { children?: ReactNode }) => children ?? null;

type MenuItemProps = {
  children?: ReactNode;
  onClick?: () => void;
  enabled?: boolean;
  selected?: boolean;
  elementColors?: { textColor?: string };
  colors?: { selectedContainerColor?: string };
  modifiers?: Modifier[];
};
const menuItem = ({
  children,
  onClick,
  enabled,
  selected,
  elementColors,
  colors,
  modifiers,
}: MenuItemProps) =>
  createElement(
    'li',
    {
      onClick: enabled === false ? undefined : onClick,
      role: selected === undefined ? 'button' : 'radio',
      'aria-checked': selected,
      'aria-disabled': enabled === false ? true : undefined,
      'data-menu-item': enabled === false ? undefined : '',
      'data-color': elementColors?.textColor,
      'data-fill': selected ? colors?.selectedContainerColor : undefined,
      'data-testid': modifiers?.find((modifier) => modifier.id)?.id,
      'aria-label': modifiers?.find((modifier) => modifier.description)?.description,
    },
    children,
  );
const DropdownMenuItem = Object.assign((props: MenuItemProps) => menuItem(props), {
  Text: pass,
  LeadingIcon: pass,
  TrailingIcon: pass,
  SupportingText: pass,
});
const SelectableDropdownMenuItem = Object.assign((props: MenuItemProps) => menuItem(props), {
  Text: pass,
  LeadingIcon: pass,
  SelectedLeadingIcon: pass,
  TrailingContent: pass,
  SupportingText: pass,
});

export const components = {
  DropdownMenuGroup: ({ children, modifiers }: { children?: ReactNode; modifiers?: Modifier[] }) =>
    createElement(
      'section',
      { 'data-testid': modifiers?.find((modifier) => modifier.id)?.id },
      children,
    ),
  DropdownMenuItem,
  SelectableDropdownMenuItem,
  Host: pass,
  Column: pass,
  RNHostView: pass,
  Row: ({ children, modifiers }: { children?: ReactNode; modifiers?: Modifier[] }) => {
    const onClick = modifiers?.find((modifier) => modifier.onClick)?.onClick;
    return createElement(
      onClick ? 'li' : 'div',
      {
        onClick,
        role: modifiers?.some((modifier) => modifier.selected !== undefined)
          ? 'radio'
          : onClick
            ? 'button'
            : undefined,
        'aria-checked': modifiers?.find((modifier) => modifier.selected !== undefined)?.selected,
        'data-menu-item': onClick ? '' : undefined,
        'data-testid': modifiers?.find((modifier) => modifier.id)?.id,
        'data-fill': modifiers?.find((modifier) => modifier.fill)?.fill,
        'aria-label': modifiers?.find((modifier) => modifier.description)?.description,
      },
      children,
    );
  },
  Text: ({ children, color }: { children?: ReactNode; color?: string }) =>
    createElement('span', { 'data-color': color }, children),
  useMaterialColors: () => ({
    surfaceContainerLow: '#f7f2fa',
    onSurface: '#1d1b20',
    tertiaryContainer: '#ffd8e4',
    onTertiaryContainer: '#31111d',
  }),
};

export const modifiers = {
  Shapes: { RoundedCorner: () => ({}), Circle: {} },
  background: (fill: string) => ({ fill }),
  clickable: (onClick: () => void) => ({ onClick }),
  clip: () => ({}),
  defaultMinSize: () => ({}),
  fillMaxSize: () => ({}),
  fillMaxWidth: () => ({}),
  graphicsLayer: () => ({}),
  padding: () => ({}),
  paddingAll: () => ({}),
  semantics: ({ contentDescription }: { contentDescription: string }) => ({
    description: contentDescription,
  }),
  weight: () => ({}),
  width: () => ({}),
  testID: (id: string) => ({ id }),
  selectable: (selected: boolean, onClick: () => void) => ({ selected, onClick }),
};
