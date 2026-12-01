import { useDesignTheme } from '../design/theme';
import { radius, space } from '../design/tokens';
import { Pressable } from '../primitives/press';
import { SystemSymbol } from '../primitives/system-symbol';

export type CallControlKind = 'mute' | 'camera' | 'hang-up';

export type CallControlProps = {
  kind: CallControlKind;
  label: string;
  size: number;
  active?: boolean;
  disabled?: boolean;
  onPress(): void;
};

const symbols = {
  mic: { ios: 'mic.fill', android: 'mic' },
  micOff: { ios: 'mic.slash.fill', android: 'mic_off' },
  hangUp: { ios: 'phone.down.fill', android: 'call_end' },
  camera: { ios: 'video.fill', android: 'videocam' },
  cameraOff: { ios: 'video.slash.fill', android: 'videocam_off' },
} as const;

export function CallControl({
  kind,
  label,
  size,
  active = false,
  disabled = false,
  onPress,
}: CallControlProps) {
  const theme = useDesignTheme();
  const symbol =
    kind === 'hang-up'
      ? symbols.hangUp
      : kind === 'mute'
        ? active
          ? symbols.micOff
          : symbols.mic
        : active
          ? symbols.camera
          : symbols.cameraOff;
  const [fill, ink] =
    kind === 'hang-up'
      ? [theme.color.danger, theme.color.onDanger]
      : active
        ? [theme.color.fg, theme.color.base]
        : [theme.color.surface, theme.color.fg];
  return (
    <Pressable
      testID={`call-${kind}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      hitSlop={space.x2}
      onPress={onPress}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: radius.round,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: fill,
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <SystemSymbol name={symbol} size={theme.type.title.line} color={ink} />
    </Pressable>
  );
}
