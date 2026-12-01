import type { WireMemberEnginePolicy } from '@botharness/host-protocol/wire';
import type { OperationalDatabaseModulePort } from '../database/owner.js';
import type { ConfinementStatus } from '../execution/linux-confinement.js';
import { PrivateAudit } from './audit.js';

export function memberEnginePolicy(
  confinement: ConfinementStatus | undefined,
  allowed: boolean,
): WireMemberEnginePolicy {
  const applies =
    process.platform === 'linux' &&
    (confinement === undefined ||
      confinement.enforcement === 'full' ||
      confinement.probeFailed === true);
  return { allowed, applies, blocked: applies && !allowed };
}

export function writeMemberEnginePolicy(
  database: OperationalDatabaseModulePort,
  change: {
    at: string;
    humanId: string;
    viewerName: string;
    previous: boolean;
    allowed: boolean;
  },
): void {
  const { at, humanId, viewerName, previous, allowed } = change;
  const audit = new PrivateAudit(database);
  database.transaction(
    (db) => {
      db.prepare(
        'UPDATE team_settings SET allow_unisolated_member_engines = ? WHERE singleton = 1',
      ).run(Number(allowed));
      audit.append(
        {
          at,
          viewerHumanId: humanId,
          viewerName,
          kind: 'host-setting',
          objectId: 'allow-unisolated-member-engines',
          objectName: 'Allow member Bots on subscription engines (unisolated)',
          ownerHumanIds: [humanId],
          reason: JSON.stringify({ previous, allowed }),
        },
        db,
      );
    },
    ['team', 'member-engine-policy', 'private-audit'],
  );
}
