import { useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import type { BridgeCall } from '../bridge.js';
import { Button } from '../ds/button.js';
import { Icon } from '../ds/icon.js';
import { Note } from '../ds/note.js';
import { Tag } from '../ds/tag.js';
import { color, text } from '../ds/tokens.stylex.js';
import type { BotHarnessTranslate } from '../locale.js';
import type { PrivateTarget } from '../team-audit-bridge.js';
import { PrivateOpenDialog } from '../team-private-open.js';
import { DetailColumn } from './frame.js';

const styles = stylex.create({
  body: {
    margin: 0,
    color: color.muted,
    fontSize: text.bodySize,
    lineHeight: text.bodyLine,
  },
});

export function AuditedTag({ t }: { t: BotHarnessTranslate }): ReactElement {
  return <Tag tone="warning">{t('team.workbench.audited.tag')}</Tag>;
}

export function AuditedDetail({
  call,
  t,
  target,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  target: PrivateTarget;
}): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <DetailColumn
      icon={<Icon name="lock" />}
      title={target.name}
      meta={<AuditedTag t={t} />}
      data={{ 'data-team-audited-detail': `${target.kind}:${target.objectId}` }}
    >
      <Note tone="warning">{t('team.private.audited')}</Note>
      <p {...stylex.props(styles.body)}>
        {t(
          target.kind === 'bot'
            ? 'team.workbench.audited.botBody'
            : 'team.workbench.audited.channelBody',
        )}
      </p>
      <div>
        <Button
          variant="outline"
          aria-label={t('team.private.viewNamed', { name: target.name })}
          data-team-audited-open={target.objectId}
          onClick={() => setOpen(true)}
        >
          {t('team.private.view')}
        </Button>
      </div>
      {open ? (
        <PrivateOpenDialog
          call={call}
          t={t}
          target={target}
          onCancel={() => setOpen(false)}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </DetailColumn>
  );
}
