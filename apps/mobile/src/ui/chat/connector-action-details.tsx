import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import type { ConnectorActionSummary } from '@botharness/host-protocol/connector-action';
import { phoneConnectorLogoSvg } from '@botharness/host-client/shared/connector-logos-phone';

import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import { Text } from '../primitives/text';
import { CardEmbed, CardNote, DetailRow } from './action-card';
import { connectorActionLines, type ConnectorActionPart } from './connector-action-lines';
import { ConnectorMail } from './connector-mail';
import { ConnectorScene } from './connector-scene';

function ActionTitle({ title, svg }: { title: string; svg: string }) {
  const theme = useDesignTheme();
  const size = theme.type.body.size * theme.fontScale;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x3 }}>
      <View
        testID="action-title-logo"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <SvgXml xml={svg} width={size} height={size} />
      </View>
      <Text style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0 }}>{title}</Text>
    </View>
  );
}

export function ConnectorActionDetails({
  summary,
  part = 'card',
  onShowCall,
}: {
  summary: ConnectorActionSummary;
  part?: ConnectorActionPart;
  onShowCall?(): void;
}) {
  return (
    <>
      {connectorActionLines(summary, part).map(({ key, label, value, service, mail, scene }) => {
        const svg = service === undefined ? undefined : phoneConnectorLogoSvg(service);
        return mail !== undefined ? (
          <CardEmbed key={key}>
            <ConnectorMail view={mail} {...(onShowCall === undefined ? {} : { onShowCall })} />
          </CardEmbed>
        ) : scene !== undefined ? (
          <CardEmbed key={key}>
            <ConnectorScene {...scene} {...(onShowCall === undefined ? {} : { onShowCall })} />
          </CardEmbed>
        ) : svg !== undefined ? (
          <CardEmbed key={key}>
            <ActionTitle title={value} svg={svg} />
          </CardEmbed>
        ) : label === undefined ? (
          <CardNote key={key} variant={key.endsWith('-title') ? 'body' : 'note'}>
            {value}
          </CardNote>
        ) : (
          <DetailRow key={key} label={label} value={value} mono={false} />
        );
      })}
    </>
  );
}
