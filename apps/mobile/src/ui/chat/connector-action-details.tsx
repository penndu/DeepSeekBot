import type { ConnectorActionSummary } from '@botharness/host-protocol/connector-action';

import { CardNote, DetailRow } from './action-card';
import { connectorActionLines } from './connector-action-lines';

export function ConnectorActionDetails({
  summary,
  full = false,
}: {
  summary: ConnectorActionSummary;
  full?: boolean;
}) {
  return (
    <>
      {connectorActionLines(summary, full).map(({ key, label, value }) =>
        label === undefined ? (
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
