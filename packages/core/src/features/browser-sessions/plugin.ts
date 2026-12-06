import type { Context } from '@deepseek-ai/cordis';
import { createBrowserSessionRevoke } from '../../browser-sessions/revoke.js';
import { attachOperationalModule } from '../../database/owner.js';
import type { ReleaseRestarter } from '../../release/restart.js';
import { PrivateAudit } from '../../team/audit.js';
import type { BotHarnessCore } from '../../plugin-types.js';

export function createBrowserSessions(
  ctx: Context,
  core: Pick<BotHarnessCore, 'operationalDatabase'>,
  dshHome: string,
  releaseRestarter: { current: ReleaseRestarter | undefined },
) {
  const port = attachOperationalModule(core.operationalDatabase, 'browser-sessions');
  const audit = new PrivateAudit(port);
  return createBrowserSessionRevoke({
    dshHome,
    credentials: () => ctx.get('credentials'),
    restarter: () => releaseRestarter.current,
    audit: ({ humanId, record, restart }) =>
      port.transaction(
        (db) =>
          audit.recordSetting(db, humanId, {
            id: 'browser-sessions',
            name: 'Browser sign-ins revoked',
            ownerHumanIds: [],
            reason: JSON.stringify({ record, restart: restart ? 'requested' : 'required' }),
          }),
        ['private-audit'],
      ),
    log: (message) => ctx.logger.info(message),
  });
}
