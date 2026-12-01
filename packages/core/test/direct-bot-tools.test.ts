import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { ToolCallId } from '@deepseek-ai/dsh-llm';
import { Context } from '@deepseek-ai/cordis';
import { ToolRuntime } from '@deepseek-ai/dsh-tools';
import { executeNativeTool, installNativeTools } from '../src/runtime/native-agent-compat.js';
import { createBotSubagentModelTools } from '../src/runtime/subagent-model-tools.js';
import { PRIVATE_INPUT_TOOLS } from '../src/kernel/private-input-tools.js';
import { TAKEOVER_TOOLS } from '../src/takeover/contracts.js';
import { CONNECTOR_TOOLS } from '../src/connectors/policy.js';
import { createConnectorsContribution } from '../src/features/connectors/contribution.js';

import { createChannelStore } from '../src/channels/store.js';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { directToolTrace } from '../src/bots/tool-trace.js';
import { createBotRuntime } from '../src/core.js';
import { DirectBotToolError } from '../src/runtime/bot-runtime.js';
import { createSessionOwnership } from '../src/sessions/ownership.js';
import { createDshBotAgentAdapter } from '../src/agent-adapter.js';
import { TURN_ONLY_BOT_TOOLS } from '../src/runtime/dsh-bot-agent-adapter.js';
import { FakeAgentHost } from './dsh-agent-host-fixture.js';
import { createTempRoot, FIXED_NOW, trackTestOwner } from './helpers.js';
import { createTestRegistry } from './registry-fixture.js';
import { createTestWorkspaceGrants, TEST_GRANT_ID } from './workspace-grant-fixture.js';

const repo = join(import.meta.dirname, '../../..');

function botToolNamesFrom(source: string): string[] {
  const block = /const BOT_TOOL_NAMES = new Set\(\[([\s\S]*?)\]\)/.exec(source);
  return block === null ? [] : [...block[1]!.matchAll(/'([a-z_]+)'/g)].map((name) => name[1]!);
}

function setup(
  suppressAssignmentReports = false,
  observeDirectToolCleanupFailure?: Parameters<
    typeof createDshBotAgentAdapter
  >[0]['observeDirectToolCleanupFailure'],
) {
  const home = createTempRoot('botharness-direct-tools-');
  const registry = createTestRegistry({ rootDir: join(home, 'bots'), now: FIXED_NOW });
  expect(registry.create({ slug: 'ada', displayName: 'Ada' }).ok).toBe(true);
  const channels = createChannelStore({ rootDir: join(home, 'channels'), now: FIXED_NOW });
  const dm = channels.getOrCreateDm(OWNER_HUMAN_CONTEXT, 'ada', 'Ada')!;
  const owner = trackTestOwner(
    mountOperationalDatabase({ dshHome: home, schemaPlan: BOT_HARNESS_SCHEMA_PLAN }),
  );
  const host = suppressAssignmentReports
    ? new FakeAgentHost({ kind: 'completed' }, { onTurn: async () => undefined })
    : new FakeAgentHost({ kind: 'completed' });
  const agents = createDshBotAgentAdapter({
    agents: host,
    ...(observeDirectToolCleanupFailure === undefined ? {} : { observeDirectToolCleanupFailure }),
    onAgentSetup: (ctx) => {
      Object.assign(ctx.tools, {
        execute: async (input: {
          name: string;
          arguments: unknown;
          callId: string;
          signal: AbortSignal;
        }) => {
          const tool = ctx.tools.get(input.name);
          if (!tool) throw new Error('Missing fixture tool');
          const native = new Context();
          const providers = native.plugin({
            name: 'direct-test-services',
            apply(c: Context) {
              c.provide('systemPrompt', {
                tools: () => () => undefined,
                section: () => () => undefined,
                getSectionOrder: () => 1,
              });
            },
          });
          const runtime = native.plugin(ToolRuntime, {});
          try {
            await providers.await();
            await runtime.await();
            native.tools.register(tool);
            await native.inject(['tools'], (c) => installNativeTools(c)).await();
            return await executeNativeTool(native, { ...input, callId: ToolCallId(input.callId) });
          } finally {
            await runtime.dispose();
            await providers.dispose();
          }
        },
      });
    },
    defaultModel: { currentSelection: () => ({ provider: 'test', model: 'test' }) },
    orchestratorCwd: () => join(home, 'memory'),
    ensureWorkspace: () => undefined,
    subagentTools: () => createBotSubagentModelTools({} as Context, () => undefined),
  });
  const ownership = createSessionOwnership(attachOperationalModule(owner, 'session-ownership'));
  const runtime = createBotRuntime({
    database: owner,
    ownership,
    grants: createTestWorkspaceGrants(owner, home),
    registry,
    channels,
    agents,
    now: FIXED_NOW,
  });
  return {
    runtime,
    channels,
    dm,
    host,
    agents,
    registry,
    ownership,
    owner,
  };
}

describe('direct Bot tool runner', () => {
  it('returns the original successful direct tool result when history cannot serialize it', async () => {
    const { agents, runtime } = setup();
    const result = { count: 1n };
    const execute = vi.spyOn(agents, 'runDirectTool').mockResolvedValueOnce(result);
    try {
      const outcome = await runtime.runDirectBotTool!(
        'ada',
        'channel_list',
        {},
        new AbortController().signal,
      );
      expect(outcome.result).toBe(result);
      expect(execute).toHaveBeenCalledTimes(1);
      expect(runtime.directBotToolCalls!('ada')).toMatchObject([
        { tool: 'channel_list', outcome: 'ok', result: '[unserializable result]' },
      ]);
    } finally {
      await runtime.close();
    }
  });

  it('removes obsolete delivery tools from the catalog and refuses direct execution', async () => {
    const { runtime } = setup();
    try {
      const names = runtime.directBotTools!().map((tool) => tool.name);
      for (const name of [
        'channel_send',
        'bridge_reply',
        'bridge_reply_file',
        'bridge_post',
        'bot_dm_send',
      ]) {
        expect(names).not.toContain(name);
        await expect(
          runtime.runDirectBotTool!('ada', name, {}, new AbortController().signal),
        ).rejects.toMatchObject({ code: 'tool-not-direct' });
      }
    } finally {
      await runtime.close();
    }
  });
  it('delivers an explicit local message through the same tool without a model turn', async () => {
    const { runtime, channels, dm, host } = setup();
    try {
      const sent = await runtime.runDirectBotTool!(
        'ada',
        'bot_send_message',
        { channel_id: dm.id, body: 'The checks passed.', end_turn: true },
        new AbortController().signal,
      );
      expect(sent.result).toMatchObject({
        channelId: dm.id,
        status: 'committed',
        inboxResolution: { outcome: 'not-requested' },
      });
      expect(channels.readMessages(dm.id)).toContainEqual(
        expect.objectContaining({
          body: 'The checks passed.',
          author: { kind: 'bot', slug: 'ada' },
        }),
      );
      expect(runtime.currentOrchestratorSessionId!('ada')).toBeUndefined();
      expect(host.received.size).toBe(0);
      expect(host.disposed).toHaveLength(host.sessions.length);
    } finally {
      await runtime.close();
    }
  });

  it('requests a workspace through the same production tool without the model', async () => {
    const { runtime, channels, dm } = setup();
    try {
      await runtime.runDirectBotTool!(
        'ada',
        'request_workspace_grant',
        { reason: 'Write the selected project', channel_id: dm.id },
        new AbortController().signal,
      );
      expect(channels.readMessages(dm.id)).toContainEqual(
        expect.objectContaining({ grantRequest: true, body: 'Write the selected project' }),
      );
    } finally {
      await runtime.close();
    }
  });

  it('lists direct Bot tools while cloud and admitted CLI keep their dedicated paths', async () => {
    const { runtime } = setup();
    const listed = runtime.directBotTools!().map((tool) => tool.name);
    expect(listed).toContain('channel_list');
    expect(listed).toContain('bot_schedule_create');
    expect(listed).toContain('bridge_targets');
    for (const name of TURN_ONLY_BOT_TOOLS) expect(listed).not.toContain(name);
    const channelList = runtime.directBotTools!().find((tool) => tool.name === 'channel_list');
    expect(channelList?.inputSchema).toMatchObject({
      type: 'object',
      properties: { channel_id: { type: 'string' } },
    });

    const botTools = botToolNamesFrom(
      readFileSync(join(repo, 'packages/core/src/workspaces/grant-execution.ts'), 'utf8'),
    );
    const exempt = Object.keys(
      JSON.parse(readFileSync(join(repo, 'scripts/cli-parity-baseline.json'), 'utf8')).tools,
    );
    expect(listed.filter((name) => botTools.includes(name)).sort()).toEqual(
      botTools
        .filter(
          (name) =>
            !exempt.includes(name) &&
            name !== 'cloud_work' &&
            name !== 'deepseekbot_cli' &&
            name !== 'bot_create' &&
            !TURN_ONLY_BOT_TOOLS.has(name) &&
            !PRIVATE_INPUT_TOOLS.has(name) &&
            !TAKEOVER_TOOLS.has(name) &&
            (!CONNECTOR_TOOLS.has(name) || name === 'connector_catalog' || name === 'im_connect'),
        )
        .sort(),
    );
    const contributed = createConnectorsContribution().directTools.map((tool) => tool.name);
    expect(listed.filter((name) => contributed.includes(name))).toEqual(contributed);
    expect(listed.every((name) => botTools.includes(name) || contributed.includes(name))).toBe(
      true,
    );
    expect(listed).not.toContain('deepseekbot_cli');
    await expect(
      runtime.runDirectBotTool!(
        'ada',
        'deepseekbot_cli',
        { argv: ['approval-templates'] },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'tool-not-direct' });
    expect(botTools).toContain('cloud_work');
    expect(exempt).not.toContain('cloud_work');
    expect(readFileSync(join(repo, 'packages/core/src/cli/cli-live.ts'), 'utf8')).toContain(
      "command: 'cloud-work'",
    );
  });

  it('runs a Bot tool as that Bot without a model turn and records it as session direct', async () => {
    const { runtime, channels, dm, host } = setup();
    const signal = new AbortController().signal;
    const listed = await runtime.runDirectBotTool!('ada', 'channel_list', {}, signal);
    expect(listed).toMatchObject({
      tool: 'channel_list',
      sessionId: 'direct',
      result: { channels: [{ id: dm.id, kind: 'human-dm' }] },
    });

    const sent = await runtime.runDirectBotTool!(
      'ada',
      'bot_send_message',
      { body: 'direct hello', channel_id: dm.id },
      signal,
    );
    const messageId = (sent.result as { messageId: string }).messageId;
    expect(channels.message(dm.id, messageId)).toMatchObject({
      body: 'direct hello',
      author: { kind: 'bot', slug: 'ada' },
    });
    expect(host.received.size).toBe(0);
    expect(host.disposed).toHaveLength(host.sessions.length);

    const calls = runtime.directBotToolCalls!('ada');
    expect(calls.map((call) => [call.tool, call.outcome])).toEqual([
      ['channel_list', 'ok'],
      ['bot_send_message', 'ok'],
    ]);
    expect(directToolTrace(calls, { turns: 1 })).toEqual([
      {
        turn: 2,
        startedAt: calls[1]!.at,
        endReason: 'direct',
        noToolCalls: false,
        calls: [
          {
            name: 'bot_send_message',
            callId: calls[1]!.callId,
            args: { body: 'direct hello', channel_id: dm.id },
            outcome: 'ok',
            result: expect.stringContaining(messageId),
          },
        ],
      },
    ]);
  });

  it('keeps the tool checks and refuses what cannot run outside a Bot turn with codes', async () => {
    const { runtime, registry } = setup();
    const signal = new AbortController().signal;
    await expect(
      runtime.runDirectBotTool!('ada', 'bot_send_message', { body: 'no channel' }, signal),
    ).rejects.toThrow(/exactly one trusted reply source/);
    await expect(
      runtime.runDirectBotTool!('ada', 'channel_list', { limit: 'many' }, signal),
    ).rejects.toMatchObject({ code: 'invalid-args' });
    await expect(
      runtime.runDirectBotTool!('ada', 'wait_for_assignment', {}, signal),
    ).rejects.toMatchObject({ code: 'tool-not-direct' });
    await expect(
      runtime.runDirectBotTool!('ada', 'ask_user_question', {}, signal),
    ).rejects.toMatchObject({ code: 'tool-not-direct' });
    await expect(
      runtime.runDirectBotTool!('nobody', 'channel_list', {}, signal),
    ).rejects.toMatchObject({ code: 'unknown-bot' });
    expect(runtime.directBotToolCalls!('ada').map((call) => call.outcome)).toEqual([
      'error',
      'error',
    ]);
    expect(registry.setPaused('ada', true).ok).toBe(true);
    await expect(
      runtime.runDirectBotTool!('ada', 'channel_list', {}, signal),
    ).rejects.toMatchObject({ code: 'bot-paused' });
  });

  it('records silent direct Assignment notices separately from native reports', async () => {
    const { runtime, host, owner, dm } = setup(true);
    const signal = new AbortController().signal;
    const database = attachOperationalModule(owner, 'direct-assignment-test');
    try {
      const created = await runtime.runDirectBotTool!(
        'ada',
        'create_assignment',
        {
          title: 'Nightly report',
          description: 'Summarize the nightly build.',
          instructions: 'Read the build log and summarize failures.',
          grant_id: TEST_GRANT_ID,
          key: 'nightly-report',
        },
        signal,
      );
      expect(created.result).toMatchObject({ outcome: 'created', title: 'Nightly report' });
      const sessionId = (created.result as { sessionId: string }).sessionId;
      const origin = database.read((db) =>
        db
          .prepare(
            `SELECT e.source_kind, e.channel_id, e.payload_json,
                    (SELECT COUNT(*) FROM inbox_admissions a WHERE a.source_event_id = e.source_event_id) AS admissions
               FROM assignments s JOIN source_events e ON e.source_event_id = s.source_event_id
              WHERE s.session_id = ?`,
          )
          .get(sessionId),
      ) as {
        source_kind: string;
        channel_id: string | null;
        payload_json: string;
        admissions: number;
      };
      expect(origin).toMatchObject({
        source_kind: 'system-message',
        channel_id: null,
        admissions: 0,
      });
      expect(JSON.parse(origin.payload_json)).toMatchObject({
        directBotTool: { tool: 'create_assignment' },
      });
      const notices = () =>
        database.read((db) =>
          db
            .prepare(
              `SELECT e.body, json_extract(e.payload_json, '$.assignmentLifecycle.cause') AS cause,
                      a.source_policy_wake_mode AS wake, a.attempt_state
                 FROM source_events e JOIN inbox_admissions a ON a.source_event_id = e.source_event_id
                WHERE e.assignment_session_id = ? AND e.source_kind = 'assignment-lifecycle'
                  AND json_extract(e.payload_json, '$.assignmentLifecycle.cause') IN ('direct-create', 'direct-request')
                ORDER BY e.rowid`,
            )
            .all(sessionId),
        ) as Array<{ body: string; cause: string; wake: string; attempt_state: string }>;
      expect(notices()).toEqual([
        expect.objectContaining({
          cause: 'direct-create',
          wake: 'silent',
          attempt_state: 'pending',
        }),
      ]);
      expect(notices()[0]!.body).toContain('"Read the build log and summarize failures."');
      expect([...host.received.keys()].filter((id) => id.startsWith('direct-'))).toEqual([]);

      const requested = await runtime.runDirectBotTool!(
        'ada',
        'send_assignment_request',
        { session_id: sessionId, text: `Also list flaky tests.${'x'.repeat(2_100)}` },
        signal,
      );
      expect(requested.result).toMatchObject({ sessionId });
      expect(notices().map((notice) => notice.cause)).toEqual(['direct-create', 'direct-request']);
      expect(notices()[1]!.body).toContain('"Also list flaky tests.');
      expect(notices()[1]!.body).toContain('122 more characters omitted');
      expect(notices()[1]!.body).not.toContain('x'.repeat(2_000));
      expect(notices().map((notice) => notice.attempt_state)).toEqual(['pending', 'pending']);

      database.transaction(
        (db) => {
          const revision = (
            db
              .prepare(
                `SELECT a.source_policy_revision AS revision FROM inbox_admissions a
                   JOIN source_events e ON e.source_event_id = a.source_event_id
                  WHERE e.assignment_session_id = ? LIMIT 1`,
              )
              .get(sessionId) as { revision: number }
          ).revision;
          db.prepare(
            `INSERT INTO source_events (source_event_id, source_kind, bot_slug, assignment_session_id,
               body, created_at, handled_at, attempt_state, expects_reply, payload_json)
             VALUES ('turn-error-notice', 'assignment-lifecycle', 'ada', ?, 'The Assignment Turn ended with an error.',
               '2026-11-09T00:00:00.000Z', '2026-11-09T00:00:00.000Z', 'handled', 0, ?)`,
          ).run(
            sessionId,
            JSON.stringify({
              author: { kind: 'system' },
              assignmentLifecycle: { state: 'error', cause: 'native-turn-error' },
            }),
          );
          db.prepare(
            `INSERT INTO inbox_admissions (source_event_id, bot_slug, reason, source_policy_revision, source_policy_wake_mode)
             VALUES ('turn-error-notice', 'ada', 'assignment-lifecycle', ?, 'silent')`,
          ).run(revision);
        },
        ['source-event'],
      );

      const admission = runtime.admitDmMessage(OWNER_HUMAN_CONTEXT, {
        channelId: dm.id,
        messageId: 'human-after-direct',
        body: 'Status?',
      });
      if (!admission.admitted) throw new Error('Not admitted');
      await admission.settled.catch(() => undefined);
      const turn = [...host.received.entries()]
        .filter(([id]) => id !== sessionId)
        .flatMap(([, messages]) => messages)
        .flatMap((message) => message.content)
        .map((part) => ('text' in part ? part.text : ''))
        .join('\n');
      expect(turn).toContain('created this Assignment directly through the deepseekbot CLI');
      expect(turn).toContain(
        'sent this Assignment a request directly from its Session detail or the deepseekbot CLI',
      );
      expect(turn).toContain('The Assignment Turn ended with an error.');
    } finally {
      await runtime.close();
    }
  });

  it('resumes a Human-stopped Assignment when the Human sends it a request directly', async () => {
    const { runtime, owner, host } = setup(true);
    const signal = new AbortController().signal;
    const database = attachOperationalModule(owner, 'direct-resume-test');
    try {
      const created = await runtime.runDirectBotTool!(
        'ada',
        'create_assignment',
        {
          title: 'Nightly report',
          description: 'Summarize the nightly build.',
          instructions: 'Read the build log and summarize failures.',
          grant_id: TEST_GRANT_ID,
        },
        signal,
      );
      const sessionId = (created.result as { sessionId: string }).sessionId;
      await runtime.stopSession!('ada', sessionId);
      const resumed = await runtime.runDirectBotTool!(
        'ada',
        'unarchive_assignment',
        { session_id: sessionId, message: 'Keep going.' },
        signal,
      );
      expect(resumed.result).toMatchObject({
        outcome: 'unarchived',
        sessionId,
        delivery: 'followup',
      });
      const notice = database.read((db) =>
        db
          .prepare(
            `SELECT body FROM source_events
              WHERE assignment_session_id = ? AND source_kind = 'assignment-lifecycle'
                AND json_extract(payload_json, '$.assignmentLifecycle.cause') = 'direct-request'`,
          )
          .get(sessionId),
      ) as { body: string } | undefined;
      expect(notice?.body).toContain('sent this Assignment a request directly');
      expect(notice?.body).toContain('"Keep going."');
      await vi.waitFor(() =>
        expect(
          (host.received.get(sessionId) ?? [])
            .flatMap((message) => message.content)
            .map((part) => ('text' in part ? part.text : ''))
            .join('\n'),
        ).toContain('Keep going.'),
      );
    } finally {
      await runtime.close();
    }
  });

  it("runs Subagent tools only on one of the Bot's Assignment Sessions", async () => {
    const { runtime, host, ownership } = setup();
    const signal = new AbortController().signal;
    const at = '2026-10-27T00:00:00.000Z';
    ownership.claim({ sessionId: 'orch-1', botSlug: 'ada', rootRole: 'orchestrator', at });
    ownership.claim({ sessionId: 'assign-1', botSlug: 'ada', rootRole: 'assignment', at });
    const execute = vi.fn(async () => ({ isError: false, value: 'child done' }));
    const parent = { id: 'assign-1', ctx: { tools: { execute } } } as unknown as Agent;
    vi.spyOn(host, 'get').mockImplementation((id) =>
      String(id) === 'assign-1' ? parent : undefined,
    );
    const args = { description: 'Review', prompt: 'Review', run_in_background: false };
    for (const session of [undefined, 'orch-1', 'unknown-1'])
      await expect(
        runtime.runDirectBotTool!('ada', 'bot_subagent', args, signal, session),
      ).rejects.toMatchObject({ code: 'parent-unavailable' });
    await expect(
      runtime.runDirectBotTool!('ada', 'channel_list', {}, signal, 'assign-1'),
    ).rejects.toMatchObject({ code: 'invalid-args' });
    await expect(
      runtime.runDirectBotTool!('ada', 'bot_subagent', args, signal, 'assign-1'),
    ).resolves.toMatchObject({ tool: 'bot_subagent', result: 'child done' });
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ agent: parent, name: 'bot_subagent', arguments: args }),
    );
  });
});

it.each([true, false])(
  'preserves the direct tool outcome when disposal fails (success: %s)',
  async (success) => {
    const cleanupFailure = vi.fn();
    const { runtime, channels, dm, agents, host } = setup(false, cleanupFailure);
    const release = agents.releaseSession?.bind(agents);
    if (!release) throw new Error('Missing release owner');
    const failedCleanup = vi
      .spyOn(agents, 'releaseSession')
      .mockImplementation(async (sessionId) => {
        await release(sessionId);
        throw new Error('Synthetic disposal rejection');
      });
    try {
      const operation = runtime.runDirectBotTool!(
        'ada',
        'bot_send_message',
        success
          ? { channel_id: dm.id, body: 'Completed once despite cleanup failure.' }
          : { body: 'No destination' },
        new AbortController().signal,
      );
      if (success) {
        expect(await operation).toMatchObject({
          result: { channelId: dm.id, status: 'committed' },
        });
        expect(
          channels
            .readMessages(dm.id)
            .filter((message) => message.body === 'Completed once despite cleanup failure.'),
        ).toHaveLength(1);
      } else await expect(operation).rejects.toBeInstanceOf(DirectBotToolError);
      expect(cleanupFailure).toHaveBeenCalledExactlyOnceWith({
        sessionId: expect.stringMatching(/^direct-/),
        durationMs: expect.any(Number),
      });
      expect(host.disposed).toHaveLength(host.sessions.length);
    } finally {
      failedCleanup.mockRestore();
      await runtime.close();
    }
  },
);
