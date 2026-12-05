import { TeamError } from '../../team-policy/error.js';
import { TeamService } from '../../team/service.js';
import type { Context } from '@deepseek-ai/cordis';
import { attachOperationalModule } from '../../database/owner.js';
import { type BotRuntime } from '../../runtime/bot-runtime.js';
import { installMemberConfinement, MemberConfinement } from '../../execution/member-confinement.js';
import type { BotHarnessCore } from '../../plugin.js';
import type { CoreOptions } from '../../plugin-types.js';

export function apply({
  operationalDatabase,
  channels,
  contentPurge,
  spaces,
  registry,
  getRuntime,
  tob,
  options,
}: {
  operationalDatabase: BotHarnessCore['operationalDatabase'];
  channels: BotHarnessCore['channels'];
  contentPurge: BotHarnessCore['contentPurge'];
  registry: BotHarnessCore['registry'];
  spaces: () => BotHarnessCore['spaces'];
  getRuntime: () => Pick<BotRuntime, 'replaceOrchestrator' | 'stopBot'> | undefined;
  tob: () => BotHarnessCore['tob'];
  options: Pick<CoreOptions, 'startupDiagnostic'>;
}) {
  const team = new TeamService(attachOperationalModule(operationalDatabase, 'team'), channels, {
    purge: contentPurge,
    spaces,
    replaceBotMemory: async (slug, action, nextCwd) => {
      const runtime = getRuntime();
      if (!runtime?.replaceOrchestrator) throw new TeamError('unavailable');
      const result = await runtime.replaceOrchestrator(slug, action, nextCwd);
      if (result.outcome === 'refused') throw new TeamError(result.code, undefined, { slug });
      return result.value;
    },
    settleBotPreparations: (humanId) => registry.settled(humanId),
    stopBots: async (slugs) => {
      if (!slugs.length) return;
      const runtime = getRuntime();
      if (!runtime?.stopBot) throw new Error('member-bot-stop-unavailable');
      for (const slug of slugs) await runtime.stopBot(slug);
    },
    ensureTob: (human) => tob().ensure(human),
    log: (phase, facts, logOptions) =>
      options.startupDiagnostic?.record('team', phase, facts, logOptions),
  });
  return team;
}

export function mountConfinement(ctx: Context, core: BotHarnessCore, dshHome: string) {
  const memberConfinement = new MemberConfinement(core, dshHome);
  installMemberConfinement(ctx, memberConfinement);
  if (process.platform === 'linux') {
    core.team.bindConfinement(
      () => memberConfinement.status(),
      () => memberConfinement.waitForStatus(),
    );
    if (core.operationalDatabase.mode !== 'ready') return;
    ctx.effect(
      () =>
        memberConfinement.start((update) =>
          core.operationalDatabase.subscribe(({ topics }) => {
            if (topics.includes('team')) update();
          }),
        ),
      'botharness: Linux confinement probe',
    );
  }
}
