import { View } from 'react-native';
import { useDesignTheme } from '../design/theme';
import { conversationType, rowFill, space } from '../design/tokens';
import { Text } from '../primitives/text';
import { hostColorInk, type HostLook } from '@botharness/host-client/ui/design/host-look';
import { HostGlyph } from '../shell/host-tile';
import { CloudIcon, ComputerIcon } from '../shell/icons';
import { useStrings } from '../strings';
export function SourceName({
  name,
  source,
  look,
  sourceLabel,
  lines = 1,
  glyph = true,
}: {
  glyph?: boolean;
  sourceLabel?: string | undefined;
  lines?: number;
  name: string;
  source: 'computer' | 'cloud';
  look?: HostLook | undefined;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const size = theme.type.meta.size * theme.fontScale;
  return (
    <View
      accessible
      accessibilityLabel={`${name}${sourceLabel ? `, ${sourceLabel}` : ''}, ${source === 'cloud' ? t.cloudChannels.cloudChannel : t.computerChannel}`}
      style={{
        ...rowFill,
        minWidth: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.x2,
      }}
    >
      <Text
        dynamicTypeRamp="headline"
        numberOfLines={lines}
        ellipsizeMode="tail"
        style={[conversationType.name, { ...rowFill, minWidth: 0 }]}
      >
        {name}
      </Text>
      {glyph ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ flexShrink: 0 }}
        >
          <SourceMark source={source} look={look} size={size} />
        </View>
      ) : null}
    </View>
  );
}

export function SourceMark({
  source,
  look,
  size,
}: {
  source: 'computer' | 'cloud';
  look?: HostLook | undefined;
  size: number;
}) {
  const theme = useDesignTheme();
  const Icon = source === 'cloud' ? CloudIcon : ComputerIcon;
  return source === 'computer' && look !== undefined ? (
    <HostGlyph
      icon={look.icon}
      size={size}
      color={hostColorInk(theme.scheme, theme.color, look.color)}
    />
  ) : (
    <Icon color={theme.color.subtle} size={size} />
  );
}
