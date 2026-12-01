import { Box, Host, LinearWavyProgressIndicator } from '@expo/ui/jetpack-compose';
import { fillMaxSize, fillMaxWidth } from '@expo/ui/jetpack-compose/modifiers';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { voiceRow } from '../design/tokens';
import type { VoiceProgressProps } from './voice-progress';

export function VoiceProgress({ progress, playing, played, unplayed }: VoiceProgressProps) {
  const theme = useDesignTheme();
  const reduced = useReducedMotion();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ height: voiceRow.wave }}
    >
      <Host {...hostTheme(theme)} style={{ flex: 1 }}>
        <Box contentAlignment="center" modifiers={[fillMaxSize()]}>
          <LinearWavyProgressIndicator
            progress={progress}
            amplitude={playing && !reduced ? 1 : 0}
            color={played}
            trackColor={unplayed}
            modifiers={[fillMaxWidth()]}
          />
        </Box>
      </Host>
    </View>
  );
}
