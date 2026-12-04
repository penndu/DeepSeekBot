import type { HostIcon } from '@botharness/host-client/ui/design/host-look';
import type { ReactElement, ReactNode } from 'react';

import type { HostGlance } from '../../host/host-glance';
import type { MenuAction } from '../primitives/action-menu-button';

export type EnvironmentRowMenu = {
  label: string;
  actions: MenuAction[];
  onOpen(): void;
};

export type EnvironmentTile = {
  key: string;
  name: string;
  icon?: HostIcon | undefined;
  fill: string;
  ink: string;
  size: number;
  inset: number;
  corner: number;
  ring?: string;
};

export type EnvironmentRowProps = {
  title: string;
  detail?: string;
  detailDot?: string;
  singleLine?: boolean;
  tile?: ReactNode;
  tiles?: readonly EnvironmentTile[];
  symbol?: string;
  glance?: HostGlance;
  icon?: 'add' | 'open';
  check?: boolean;
  busy?: boolean;
  disclosure?: boolean;
  selected?: boolean;
  menu?: EnvironmentRowMenu;
  accessibilityLabel?: string;
  testID?: string;
  onPress?: (() => void) | undefined;
};

export type EnvironmentRowModel = EnvironmentRowProps & { key: string };

export type EnvironmentBlock =
  | {
      kind: 'section';
      key: string;
      title?: string;
      footer?: string | undefined;
      rows: readonly EnvironmentRowModel[];
    }
  | { kind: 'note'; key: string; node: ReactElement };

export type EnvironmentListProps = {
  header: ReactNode;
  testID: string;
  blocks: readonly EnvironmentBlock[];
};
