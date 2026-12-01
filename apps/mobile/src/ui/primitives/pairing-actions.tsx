import { Button as NativeButton, Column, Host } from '@expo/ui';
import { useState } from 'react';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';

export type PairingAction = { label: string; testID: string; onPress(): void };
export type PairingActionsProps = {
  primary?: PairingAction | undefined;
  secondary?: PairingAction | undefined;
  details?: PairingAction | undefined;
};

export function PairingActions({ primary, secondary, details }: PairingActionsProps) {
  const theme = useDesignTheme();
  const [width, setWidth] = useState<number>();
  return (
    <Host
      matchContents={{ vertical: true }}
      {...hostTheme(theme)}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Column spacing={space.x3} alignment="center" style={width === undefined ? {} : { width }}>
        {primary ? <NativeButton {...primary} style={{ paddingVertical: space.x3 }} /> : null}
        {secondary ? (
          <NativeButton {...secondary} variant="outlined" style={{ paddingVertical: space.x3 }} />
        ) : null}
        {details ? (
          <NativeButton {...details} variant="text" style={{ paddingVertical: space.x3 }} />
        ) : null}
      </Column>
    </Host>
  );
}
