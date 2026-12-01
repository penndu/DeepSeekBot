import { View } from 'react-native';

import { space } from '../design/tokens';
import { Button } from './button';

export type PairingAction = { label: string; testID: string; onPress(): void };
export type PairingActionsProps = {
  primary?: PairingAction | undefined;
  secondary?: PairingAction | undefined;
  details?: PairingAction | undefined;
};

export function PairingActions({ primary, secondary, details }: PairingActionsProps) {
  return (
    <View style={{ alignItems: 'center', gap: space.x3 }}>
      {primary ? <Button {...primary} tone="primary" fit /> : null}
      {secondary ? <Button {...secondary} fit /> : null}
      {details ? <Button {...details} variant="text" fit /> : null}
    </View>
  );
}
