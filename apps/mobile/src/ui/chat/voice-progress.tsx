import { View } from 'react-native';

import { radius, space, voiceRow } from '../design/tokens';

const BARS = 28;

export type VoiceProgressProps = {
  seed: string;
  progress: number;
  playing: boolean;
  played: string;
  unplayed: string;
};

function voiceBars(key: string): number[] {
  let state = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    state ^= key.charCodeAt(index);
    state = Math.imul(state, 16777619) >>> 0;
  }
  const bars: number[] = [];
  for (let index = 0; index < BARS; index += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    bars.push(0.25 + ((state % 100) / 100) * 0.75);
  }
  return bars;
}

export function VoiceProgress({ seed, progress, played, unplayed }: VoiceProgressProps) {
  const bars = voiceBars(seed);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.x1,
        height: voiceRow.wave,
      }}
    >
      {bars.map((height, index) => (
        <View
          key={index}
          style={{
            width: voiceRow.bar,
            height: `${Math.round(height * 100)}%`,
            borderRadius: radius.round,
            backgroundColor: index / bars.length < progress ? played : unplayed,
          }}
        />
      ))}
    </View>
  );
}
