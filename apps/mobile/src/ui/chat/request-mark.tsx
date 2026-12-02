import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { phoneConnectorLogoSvg } from '@botharness/host-client/shared/connector-logos-phone';
import { imPlatformSvg } from '@botharness/host-client/shared/im-platform-icons';
import { useDesignTheme } from '../design/theme';
import { logoTile, radius, space } from '../design/tokens';
import { LinkIcon, MessagesIcon, PlugIcon } from '../shell/icons';

const MARK = 40;
const GLYPH = 0.62;
const JOIN = 20;

export interface RequestAsker {
  name: string;
  avatar?(join: ReactNode): ReactNode;
}

export function useMarkSize(): number {
  return MARK * useDesignTheme().fontScale;
}

function Logo({
  svg,
  testID,
  fallback: Fallback,
}: {
  svg: string | undefined;
  testID: string;
  fallback: typeof PlugIcon;
}) {
  const theme = useDesignTheme();
  const size = useMarkSize();
  const neutral = <Fallback color={theme.color.muted} size={size * GLYPH} />;
  return (
    <View
      testID={svg === undefined ? 'request-mark-neutral' : testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        backgroundColor: svg === undefined ? theme.layer.well.fill : logoTile,
      }}
    >
      {svg === undefined ? (
        neutral
      ) : (
        <SvgXml xml={svg} width={size * GLYPH} height={size * GLYPH} fallback={neutral} />
      )}
    </View>
  );
}

export function AppMark({ service }: { service: string | undefined }) {
  return (
    <Logo
      svg={service === undefined ? undefined : phoneConnectorLogoSvg(service)}
      testID={`request-mark-${service}`}
      fallback={PlugIcon}
    />
  );
}

export function PlatformMark({ platform }: { platform: string }) {
  return (
    <Logo
      svg={imPlatformSvg(platform)}
      testID={`request-mark-${platform}`}
      fallback={MessagesIcon}
    />
  );
}

export function JoinedMarks({
  platform,
  avatar,
}: {
  platform: string;
  avatar: RequestAsker['avatar'];
}) {
  const theme = useDesignTheme();
  return (
    <View
      testID="request-marks"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.x4,
      }}
    >
      {avatar?.(<LinkIcon color={theme.color.muted} size={JOIN * theme.fontScale} />)}
      <PlatformMark platform={platform} />
    </View>
  );
}
