import type { HostIcon } from '@botharness/host-client/ui/design/host-look';
import type { ReactElement, ReactNode } from 'react';

import type { HostGlance } from '../../host/host-glance';
import type { MenuAction } from '../primitives/action-menu-button';

export type EnvironmentListProps = {
  header: ReactNode;
  testID: string;
  children: ReactNode;
};

export type EnvironmentSectionProps = {
  title?: string;
  footer?: string | undefined;
  children: ReactNode;
};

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

export type EnvironmentNoteProps = {
  children: ReactElement;
};
