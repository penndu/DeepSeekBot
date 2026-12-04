import { Platform, View } from 'react-native';
import type { HostStatus } from '../../host/host-glance';
import {
  hostColorInk,
  hostTileFill,
  shownHostName,
  type HostLook,
} from '@botharness/host-client/ui/design/host-look';
import { useDesignTheme, type DesignTheme } from '../design/theme';
import { edge, radius, rowFill, space, workspaceStack } from '../design/tokens';
import { HostTile } from './host-tile';
import { useLiquidGlass } from '../surface/liquid-glass';

export function ComputerTile({
  look,
  name,
  current,
  size,
  rest,
}: {
  look: HostLook;
  name: string;
  current: boolean;
  size?: number;
  rest?: string;
}) {
  const theme = useDesignTheme();
  const glass = useLiquidGlass();
  return (
    <View
      style={{
        padding: space.x1,
        borderRadius: radius.lg,
        borderWidth: edge.focus,
        borderColor:
          current && Platform.OS !== 'android'
            ? theme.color.fg
            : (rest ?? (glass ? 'transparent' : theme.layer.sheet.fill)),
      }}
    >
      <HostTile
        hostName={name}
        icon={look.icon}
        size={size ?? theme.type.title.line + space.x3}
        fill={hostTileFill(theme.scheme, theme.color, look.color, theme.layer.sheet.inset)}
        ink={
          look.color === undefined
            ? theme.color.fg
            : hostColorInk(theme.scheme, theme.color, look.color)
        }
      />
    </View>
  );
}

export function computerStatusDot(theme: DesignTheme, status: HostStatus): string {
  return status === 'online'
    ? theme.color.success
    : status === 'checking'
      ? theme.color.warning
      : theme.color.danger;
}
