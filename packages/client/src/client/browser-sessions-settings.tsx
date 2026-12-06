import { useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { asRecord, unwrap, type BridgeCall } from './bridge-transport.js';
import { DangerTextButton, FormDialog } from './ds/form-dialog.js';
import { Note } from './ds/note.js';
import { SettingsRow } from './ds/settings-row.js';
import { font } from './ds/tobs.stylex.js';
import { color, space, text } from './ds/tokens.stylex.js';
import type { BotHarnessTranslate } from './locale.js';

const styles = stylex.create({
  content: { display: 'flex', flexDirection: 'column', gap: space.x4, minWidth: 0 },
  lead: { margin: 0, color: color.fg, fontSize: text.bodySize, lineHeight: text.bodyLine },
  path: {
    margin: 0,
    overflowWrap: 'anywhere',
    fontFamily: font.familyMono,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
    color: color.fg,
  },
});

export interface BrowserSessionsRevokeResult {
  status: 'restarting' | 'restart-required';
  launchUrlFile?: string;
}

export async function revokeBrowserSessions(
  call: BridgeCall,
): Promise<BrowserSessionsRevokeResult> {
  const revoked = asRecord(
    asRecord(await unwrap(call, 'browserSessionsRevoke', { confirm: true }))?.['revoked'],
  );
  const file = asRecord(revoked?.['signIn'])?.['launchUrlFile'];
  return {
    status: revoked?.['status'] === 'restarting' ? 'restarting' : 'restart-required',
    ...(typeof file === 'string' && file.length > 0 ? { launchUrlFile: file } : {}),
  };
}

export function BrowserSessionsSettings({
  call,
  t,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<BrowserSessionsRevokeResult>();
  const show = (): void => {
    setOpen(true);
    setError(undefined);
    setResult(undefined);
  };
  const close = (): void => {
    if (!busy) setOpen(false);
  };
  const confirm = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      setResult(await revokeBrowserSessions(call));
    } catch {
      setError(t('browserSessions.error'));
    } finally {
      setBusy(false);
    }
  };
  const labels = { close: t('common.close'), cancel: t('common.cancel') };
  return (
    <SettingsRow
      title={t('browserSessions.row.title')}
      description={t('browserSessions.row.description')}
      data={{ 'data-browser-sessions-setting': '' }}
      control={
        <DangerTextButton onClick={show}>{t('browserSessions.row.action')}</DangerTextButton>
      }
    >
      {!open ? null : result !== undefined ? (
        <FormDialog
          title={t('browserSessions.title')}
          size="small"
          labels={labels}
          submitLabel={t('common.close')}
          showCancel={false}
          onCancel={close}
          onSubmit={close}
        >
          <div data-browser-sessions-result={result.status} {...stylex.props(styles.content)}>
            <p {...stylex.props(styles.lead)}>
              {t(
                result.status === 'restarting'
                  ? 'browserSessions.restarting'
                  : 'browserSessions.restartManual',
              )}
            </p>
            <p {...stylex.props(styles.lead)}>{t('browserSessions.signIn')}</p>
            {result.launchUrlFile === undefined ? null : (
              <p {...stylex.props(styles.path)}>{result.launchUrlFile}</p>
            )}
          </div>
        </FormDialog>
      ) : (
        <FormDialog
          title={t('browserSessions.title')}
          size="small"
          labels={labels}
          submitLabel={t('browserSessions.confirm')}
          submitData={{ 'data-browser-sessions-confirm': '' }}
          busy={busy}
          danger
          error={error}
          onCancel={close}
          onSubmit={() => void confirm()}
        >
          <div {...stylex.props(styles.content)}>
            <p {...stylex.props(styles.lead)}>{t('browserSessions.lead')}</p>
            <Note>{t('browserSessions.kept')}</Note>
          </div>
        </FormDialog>
      )}
    </SettingsRow>
  );
}
