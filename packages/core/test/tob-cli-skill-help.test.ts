import { Context } from '@deepseek-ai/cordis';
import { Session, SessionId } from '@deepseek-ai/dsh-session';
import { expect, it, vi } from 'vitest';
import { startTobCliBroker } from '../src/features/tob/cli-broker.js';
import { captureManagementCli, type TobShellDependencies } from '../src/features/tob/plugin.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { fixture } from './team-member-lifecycle-fixtures.js';

vi.mock('../src/workspaces/grant-execution.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/workspaces/grant-execution.js')>()),
  grantExecutionDenial: () => undefined,
}));

function setup() {
  const { core } = fixture({ seed: false });
  core.registry.create({ slug: 'ada', displayName: 'Ada' });
  const session = Session.create(SessionId('skill-help-session'));
  core.ownership.claim({
    sessionId: session.id,
    botSlug: 'ada',
    rootRole: 'orchestrator',
    at: new Date().toISOString(),
  });
  vi.spyOn(core.runtime, 'captureTobCliAuthority').mockReturnValue(
    Object.assign(vi.fn(), { sources: [], ownerDm: true, beginWrite: vi.fn() }),
  );
  const unused = vi.fn();
  const deps = {
    core,
    tobCliInvocation: { register: unused, require: unused },
    agentAdapter: { ownsModelFreeTobTurn: unused },
    tobSettingsOperations: { tobModelOperations: unused, tobMaintenanceOperations: unused },
    tobOperations: {
      skillBridgeFor: unused,
      memberOperations: unused,
      tobMemoryLeases: {
        grant: unused,
        list: unused,
        revoke: unused,
        active: unused,
        read: unused,
        reportFooter: unused,
      },
      tobBotCreationOperations: unused,
      tobBotProfileOperations: unused,
      tobMemoryEditOperations: unused,
      tobShareDraftOperations: unused,
      tobDiagnosticOperations: unused,
      tobHostCliOperations: unused,
      tobChannelOperations: unused,
    },
    tobVoiceOperations: unused,
    toolApproval: undefined,
  } as unknown as TobShellDependencies;
  const execution = {
    agent: { session },
    callId: 'skill-help-call',
    signal: new AbortController().signal,
  } as never;
  return { core, deps, execution };
}

async function brokerFor(captured: NonNullable<ReturnType<typeof captureManagementCli>>) {
  const broker = await startTobCliBroker({ ...captured, signal: new AbortController().signal });
  const invoke = async (command: string, args: Record<string, unknown> = {}) =>
    (await (
      await fetch(broker.endpoint + '/invoke', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + broker.token, 'content-type': 'application/json' },
        body: JSON.stringify({ command, args }),
      })
    ).json()) as {
      ok: boolean;
      value?: { commands: string[]; operations?: { command: string; usage: string }[] };
      error?: { code: string; message: string };
    };
  return { broker, invoke };
}

it('gives a Bot without the management grant Skill help instead of a refusal', async () => {
  const { deps, execution } = setup();
  const captured = captureManagementCli(new Context(), deps, execution, false);
  expect(captured).toBeDefined();
  const { broker, invoke } = await brokerFor(captured!);
  try {
    const help = await invoke('capabilities');
    expect(help.ok).toBe(true);
    expect(help.value?.commands).toEqual(['capabilities', 'market-skills-search', 'skills-add']);
    const usage = Object.fromEntries(
      (help.value?.operations ?? []).map((entry) => [entry.command, entry.usage]),
    );
    expect(usage['market-skills-search']).toContain('deepseekbot market skills search <query>');
    expect(usage['skills-add']).toContain('--review <reviewId> --confirm');
  } finally {
    await broker.close();
  }
});

it('says what still works when a Bot without the grant runs any other command', async () => {
  const { deps, execution } = setup();
  const { broker, invoke } = await brokerFor(
    captureManagementCli(new Context(), deps, execution, false)!,
  );
  try {
    const refused = await invoke('cli', { argv: ['bot-delete', 'other'], stdin: '', cwd: '/' });
    expect(refused).toMatchObject({ ok: false, error: { code: 'tob-authority-required' } });
    expect(refused.error?.message).toContain('deepseekbot market skills search <query>');
    expect(refused.error?.message).toContain('deepseekbot skills add <id|url> --bot ada');
    expect(refused.error?.message).toContain('--review <reviewId> --confirm');
    expect(refused.error?.message).toContain('Owner');
  } finally {
    await broker.close();
  }
});

it('keeps the management commands and adds the Skill commands once the grant is on', async () => {
  const { core, deps, execution } = setup();
  core.tob.setManagementGrant(OWNER_HUMAN_CONTEXT, 'ada', 'manage-app', true);
  const { broker, invoke } = await brokerFor(
    captureManagementCli(new Context(), deps, execution, false)!,
  );
  try {
    const help = await invoke('capabilities');
    expect(help.value?.commands).toContain('cli');
    expect(help.value?.commands).toContain('skills-add');
  } finally {
    await broker.close();
  }
});

it('leaves Subscription Engine shells on the management grant', () => {
  const { deps, execution } = setup();
  expect(captureManagementCli(new Context(), deps, execution, true)).toBeUndefined();
});
