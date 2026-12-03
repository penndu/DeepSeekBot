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

export type EnvironmentRowProps = {
  title: string;
  detail?: string;
  detailDot?: string;
  singleLine?: boolean;
  tile?: ReactNode;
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
