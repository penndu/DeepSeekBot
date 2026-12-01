import type { ConnectorActionSummary } from '@botharness/host-protocol/connector-action';

import { CardEmbed, CardNote, DetailRow } from './action-card';
import { connectorActionLines } from './connector-action-lines';
import { ConnectorMail } from './connector-mail';
import { ConnectorScene } from './connector-scene';

export function ConnectorActionDetails({
  summary,
  full = false,
  onShowCall,
}: {
  summary: ConnectorActionSummary;
  full?: boolean;
  onShowCall?(): void;
}) {
  return (
    <>
      {connectorActionLines(summary, full).map(({ key, label, value, mail, scene }) =>
        mail !== undefined ? (
          <CardEmbed key={key}>
            <ConnectorMail view={mail} {...(onShowCall === undefined ? {} : { onShowCall })} />
          </CardEmbed>
        ) : scene !== undefined ? (
          <CardEmbed key={key}>
            <ConnectorScene {...scene} {...(onShowCall === undefined ? {} : { onShowCall })} />
          </CardEmbed>
        ) : label === undefined ? (
          <CardNote key={key} variant={key.endsWith('-title') ? 'body' : 'note'}>
            {value}
          </CardNote>
        ) : (
          <DetailRow key={key} label={label} value={value} />
        ),
      )}
    </>
  );
}
