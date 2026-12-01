import { Host } from '@expo/ui/jetpack-compose';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { MaterialIconButton } from '../primitives/material-icon-button.android';
import { useStrings } from '../strings';
import type { CallControlProps } from './call-control';

export type { CallControlKind, CallControlProps } from './call-control';

const icons = {
  mute: [require('../../../assets/call/mic.xml'), require('../../../assets/call/mic-off.xml')],
  camera: [
    require('../../../assets/call/videocam-off.xml'),
    require('../../../assets/call/videocam.xml'),
  ],
  'hang-up': [
    require('../../../assets/call/call-end.xml'),
    require('../../../assets/call/call-end.xml'),
  ],
};

export function CallControl({
  kind,
  label,
  size,
  active = false,
  disabled = false,
  onPress,
}: CallControlProps) {
  const t = useStrings();
  const theme = useDesignTheme();
  const hangUp = kind === 'hang-up';
  const width = hangUp ? size * 2 + theme.touch : size;
  return (
    <Host {...hostTheme(theme)} style={{ width, height: size }}>
      <MaterialIconButton
        style={hangUp ? 'danger' : active ? 'filled' : 'field'}
        source={icons[kind][active ? 1 : 0]}
        label={kind === 'camera' && active ? `${label}, ${t.selectedChoice}` : label}
        id={`call-${kind}`}
        size={size}
        width={width}
        disabled={disabled}
        onPress={onPress}
      />
    </Host>
  );
}
