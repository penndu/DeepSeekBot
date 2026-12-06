import { afterEach, describe, expect, it, vi } from 'vitest';
import { brokerCliEffects, cliEffects } from '../src/kernel/cli-effects.js';
import { decideToolApproval } from '../src/workspaces/tool-effects.js';
import { classifyTobHostCli } from '../src/features/tob/cli-host-commands.js';
import { closeServers, host, invoke } from './cli-inbox-fixture.js';

afterEach(async () => {
  vi.restoreAllMocks();
  await closeServers();
});

const echo = (method: string, args: Record<string, unknown>) => ({
  ok: true,
  value:
    method === 'privateMcpServerEnable'
      ? { accepted: true }
      : method === 'privateMcpServerRemove'
        ? { removed: true }
        : method === 'channelAssign'
          ? {}
          : { method, args, ...(args['queryVersion'] === 1 ? { queryVersion: 1 } : {}) },
});

describe('Human Inbox, assignment, Session and approval-rule commands', () => {
  it('refuses an older Host that ignores Activity query capabilities', async () => {
    const live = await host(() => ({ ok: true, value: { items: [] } }));
    const result = await invoke(['inbox', '--search', 'budget'], live.url);
    expect(result.code).not.toBe(0);
    expect(result.text).toContain('host-query-unsupported');
  });

  it('passes Session search, sort and source together and checks that the Host applied them', async () => {
    const live = await host(echo);
    const argv = [
      'session-list',
      '--search',
      'budget',
      '--sort',
      'created',
      '--source',
      'bot:alpha',
    ];
    expect((await invoke(argv, live.url)).code).toBe(0);
    expect(live.calls).toEqual([
      {
        method: 'sessionList',
        args: { search: 'budget', sort: 'created', source: 'bot:alpha', queryVersion: 1 },
      },
    ]);
    const older = await host(() => ({ ok: true, value: { sessions: [] } }));
    const result = await invoke(argv, older.url);
    expect(result.code).not.toBe(0);
    expect(result.text).toContain('host-query-unsupported');
    expect((await invoke(['session-list', '--sort', 'wrong'], live.url)).text).toContain('usage');
  });

  it('pages the Session list with --limit and --cursor', async () => {
    const live = await host(echo);
    const argv = ['session-list', '--limit', '50', '--cursor', '[10,20,"s-1"]'];
    expect((await invoke(argv, live.url)).code).toBe(0);
    expect(live.calls).toEqual([
      { method: 'sessionList', args: { limit: 50, cursor: '[10,20,"s-1"]' } },
    ]);
    for (const limit of ['0', '201', '2.5'])
      expect((await invoke(['session-list', '--limit', limit], live.url)).text).toContain('usage');
  });

  it('reads the Session change cursor, then the changes since it', async () => {
    const live = await host(echo);
    expect((await invoke(['session-list-changes'], live.url)).code).toBe(0);
    expect(
      (await invoke(['session-list-changes', '--since', '12', '--epoch', 'e1'], live.url)).code,
    ).toBe(0);
    expect(live.calls).toEqual([
      { method: 'sessionListChanges', args: {} },
      { method: 'sessionListChanges', args: { sinceSeq: 12, epoch: 'e1' } },
    ]);
    for (const argv of [
      ['session-list-changes', '--since', '-1'],
      ['session-list-changes', '--since', 'x'],
      ['session-list-changes', '--epoch', 'e1'],
    ])
      expect((await invoke(argv, live.url)).text).toContain('usage');
  });

  it('lists Host Sessions and uses the existing commands for a native Session', async () => {
    const live = await host(echo);
    for (const argv of [
      ['session-list'],
      ['session-transcript', '--session', 'native-1'],
      [
        'session-transcript',
        '--session',
        'native-1',
        '--before',
        '40',
        '--limit',
        '25',
        '--max-bytes',
        '49152',
      ],
      ['session-live', '--session', 'native-1', '--after', '3'],
      ['session-send', 'native-1', '  Continue from here.  '],
    ]) {
      expect((await invoke(argv, live.url)).code).toBe(0);
    }
    expect(live.calls).toEqual([
      { method: 'sessionList', args: {} },
      { method: 'sessionTranscript', args: { slug: null, sessionId: 'native-1' } },
      {
        method: 'sessionTranscript',
        args: { slug: null, sessionId: 'native-1', before: 40, limit: 25, maxBytes: 49152 },
      },
      { method: 'sessionLive', args: { slug: null, sessionId: 'native-1', after: 3 } },
      {
        method: 'sessionMessageSend',
        args: { botSlug: null, sessionId: 'native-1', text: '  Continue from here.  ' },
      },
    ]);
  });

  it('maps native Session actions and archived inventory to the authenticated Host', async () => {
    const live = await host((method, args) =>
      method === 'sessionList'
        ? { ok: true, value: { sessions: [], includeArchived: true } }
        : echo(method, args),
    );
    const target = ['--session', 'native-1'];
    const request = ['--request', 'request-1'];
    const answer = { answers: [{ id: 'style', selected: ['Compact'] }] };

    for (const argv of [
      ['session-answer-approval', ...target, ...request, '--decision', 'rejected'],
      ['session-answer-question', ...target, ...request, '--answer-stdin'],
      ['session-stop', ...target],
      ['session-archive', ...target, '--confirm'],
      ['session-list', '--include-archived'],
    ]) {
      const result = await invoke(argv, live.url, JSON.stringify(answer));
      expect(result.code, `${argv[0]}: ${result.text}`).toBe(0);
    }

    for (const argv of [
      ['session-answer-approval', ...target, ...request, '--decision', 'always'],
      ['session-answer-question', ...target, ...request],
      ['session-archive', ...target],
      ['session-stop', ...target, '--channel', 'dm-1'],
    ])
      expect((await invoke(argv, live.url)).code).toBe(2);

    expect(live.calls).toEqual([
      {
        method: 'sessionAnswerApproval',
        args: { sessionId: 'native-1', requestId: 'request-1', decision: 'rejected' },
      },
      {
        method: 'sessionAnswerQuestion',
        args: { sessionId: 'native-1', requestId: 'request-1', answer },
      },
      { method: 'sessionNativeStop', args: { sessionId: 'native-1' } },
      { method: 'sessionNativeArchive', args: { sessionId: 'native-1' } },
      { method: 'sessionList', args: { includeArchived: true } },
    ]);
  });

  it('creates a native Session in a folder or Workspace with session-create', async () => {
    const live = await host(echo);
    for (const argv of [
      ['session-create', '--cwd', '/work/research', '--message', 'Map the repository'],
      ['session-create', '--cwd', '/work/research', '--session', 'blank', '--message', 'Retry'],
      [
        'session-create',
        '--workspace',
        'ws-1',
        '--model',
        '{"kind":"model","provider":"opencode-go","model":"kimi-k2"}',
        '--message',
        'Continue',
      ],
    ])
      expect((await invoke(argv, live.url)).code).toBe(0);
    expect(live.calls).toEqual([
      { method: 'sessionCreate', args: { cwd: '/work/research', text: 'Map the repository' } },
      {
        method: 'sessionCreate',
        args: { cwd: '/work/research', text: 'Retry', sessionId: 'blank' },
      },
      {
        method: 'sessionCreate',
        args: {
          workspaceId: 'ws-1',
          text: 'Continue',
          choice: { kind: 'model', provider: 'opencode-go', model: 'kimi-k2' },
        },
      },
    ]);
    for (const argv of [
      ['session-create', '--message', 'Map'],
      ['session-create', '--cwd', '/a', '--workspace', 'ws-1', '--message', 'Map'],
      ['session-create', '--cwd', '/a'],
      ['session-create', '--cwd', '/a', '--message', 'Map', '--model', '{"kind":"group","id":"g"}'],
    ])
      expect((await invoke(argv, live.url)).text).toContain('usage');
    expect(live.calls).toHaveLength(3);
  });

  it('prints the created Session id when session-create fails after DSH created it', async () => {
    const live = await host(() => ({
      ok: false,
      error: {
        code: 'session/model-unavailable',
        message: 'model x is not configured',
        details: { sessionId: 'blank-1' },
      },
    }));
    const result = await invoke(
      [
        'session-create',
        '--cwd',
        '/work/app',
        '--model',
        '{"kind":"model","provider":"p","model":"x"}',
        '--message',
        'Map',
      ],
      live.url,
    );
    expect(result.code).not.toBe(0);
    expect(result.text).toContain('session/model-unavailable');
    expect(result.text).toContain('blank-1');
  });

  it('sends raw text straight into the Orchestrator Session with session-send', async () => {
    const live = await host(() => ({ ok: true, value: { sourceEventId: 'evt-1' } }));
    const result = await invoke(
      ['session-send', ' ada ', 'bot-1', '    keep\n  this indent  '],
      live.url,
    );
    expect(result.code).toBe(0);
    expect(result.json).toEqual({ sourceEventId: 'evt-1' });
    expect(live.calls).toEqual([
      {
        method: 'sessionMessageSend',
        args: { botSlug: 'ada', sessionId: 'bot-1', text: '    keep\n  this indent  ' },
      },
    ]);
  });

  it('sends text that starts with a dash after --', async () => {
    const live = await host(() => ({ ok: true, value: { sourceEventId: 'evt-2' } }));
    const result = await invoke(
      ['session-send', 'ada', 'bot-1', '--', '-1 is the answer'],
      live.url,
    );
    expect(result.code).toBe(0);
    expect(live.calls).toEqual([
      {
        method: 'sessionMessageSend',
        args: { botSlug: 'ada', sessionId: 'bot-1', text: '-1 is the answer' },
      },
    ]);
  });

  it('searches and orders personal Activity through the same Host query', async () => {
    const live = await host(() => ({ ok: true, value: { items: [], queryVersion: 1 } }));
    const result = await invoke(
      [
        'inbox',
        '--category',
        'replies',
        '--sort',
        'mentions-first',
        '--search',
        'budget',
        '--unread',
      ],
      live.url,
    );
    expect(result.code).toBe(0);
    expect(live.calls).toEqual([
      {
        method: 'humanAttention',
        args: {
          category: 'replies',
          sort: 'mentions-first',
          search: 'budget',
          unreadOnly: true,
          queryVersion: 1,
        },
      },
    ]);
  });
  it('lists, counts, dismisses and ignores Human Inbox items through the live Host', async () => {
    const live = await host((method, args) =>
      method === 'humanAttention' ? { ok: true, value: { items: [] } } : echo(method, args),
    );
    const listed = await invoke(
      [
        'inbox',
        '--category',
        'action',
        '--bot',
        'ada',
        '--channel',
        'dm-ada',
        '--limit',
        '20',
        '--cursor',
        'c1',
        '--sort',
        'oldest',
      ],
      live.url,
    );
    expect(listed.code).toBe(0);
    await invoke(['inbox'], live.url);
    await invoke(['inbox-status'], live.url);
    await invoke(['inbox-dismiss', 'item-1', '--source-key', 'src-1'], live.url);
    await invoke(['inbox-dismiss', 'item-2'], live.url);
    await invoke(['inbox-ignore', 'src-9'], live.url);
    expect(live.calls).toEqual([
      {
        method: 'humanAttention',
        args: {
          category: 'action',
          botSlug: 'ada',
          channelId: 'dm-ada',
          limit: 20,
          cursor: 'c1',
          sort: 'oldest',
        },
      },
      { method: 'humanAttention', args: {} },
      { method: 'humanAttentionStatus', args: { messageCounts: true } },
      { method: 'humanAttentionDismiss', args: { itemId: 'item-1', sourceKey: 'src-1' } },
      { method: 'humanAttentionDismiss', args: { itemId: 'item-2', sourceKey: '' } },
      { method: 'humanAttentionIgnore', args: { sourceEventId: 'src-9' } },
    ]);
  });

  it('snoozes a Human Inbox item, lists snoozed items and brings one back', async () => {
    const live = await host(echo);
    await invoke(
      [
        'inbox-snooze',
        'approval:src-1',
        '--source-key',
        'src-1',
        '--until',
        '2026-10-15T09:00:00+08:00',
      ],
      live.url,
    );
    await invoke(['inbox', '--category', 'action', '--snoozed'], live.url);
    await invoke(['inbox-snooze', 'approval:src-1', '--source-key', 'src-1', '--clear'], live.url);
    for (const argv of [
      ['inbox-snooze', 'approval:src-1'],
      ['inbox-snooze', 'approval:src-1', '--until', 'tomorrow'],
      ['inbox-snooze', 'approval:src-1', '--until', '2026-10-15T09:00:00Z', '--clear'],
    ])
      expect((await invoke(argv, live.url)).json.error.code).toBe('usage');
    expect(live.calls).toEqual([
      {
        method: 'humanAttentionSnooze',
        args: { itemId: 'approval:src-1', sourceKey: 'src-1', until: '2026-10-15T01:00:00.000Z' },
      },
      { method: 'humanAttention', args: { category: 'action', snoozed: true } },
      {
        method: 'humanAttentionSnooze',
        args: { itemId: 'approval:src-1', sourceKey: 'src-1', until: null },
      },
    ]);
  });

  it('lists dismissed Human Inbox items and brings one back', async () => {
    const live = await host((method, args) =>
      method === 'humanAttention'
        ? { ok: true, value: { items: [], dismissed: args['dismissed'] } }
        : echo(method, args),
    );
    await invoke(['inbox', '--category', 'replies', '--dismissed'], live.url);
    await invoke(['inbox-restore', 'reply:src-1', '--source-key', 'src-1'], live.url);
    expect((await invoke(['inbox', '--snoozed', '--dismissed'], live.url)).json.error.code).toBe(
      'usage',
    );
    expect(live.calls).toEqual([
      { method: 'humanAttention', args: { category: 'replies', dismissed: true } },
      { method: 'humanAttentionRestore', args: { itemId: 'reply:src-1', sourceKey: 'src-1' } },
    ]);
    const legacy = await host(() => ({ ok: true, value: { items: [] } }));
    expect(
      (await invoke(['inbox', '--category', 'replies', '--dismissed'], legacy.url)).json.error.code,
    ).toBe('host-query-unsupported');
  });

  it('lists auto-rejected calls and allows one once anyway', async () => {
    const receipt = { accepted: true, channelId: 'dm-ada', messageId: 'request-1' };
    const live = await host((method) =>
      method === 'toolAutoRejectionOverride'
        ? { ok: true, value: receipt }
        : { ok: true, value: { items: [] } },
    );
    await invoke(['inbox', '--category', 'action', '--kind', 'auto-rejection'], live.url);
    expect((await invoke(['inbox-allow-once', 'autoreject:src-1'], live.url)).json).toEqual(
      receipt,
    );
    for (const argv of [
      ['inbox', '--kind', 'tool-approval'],
      ['inbox-allow-once'],
      ['inbox-allow-once', 'approval:src-1'],
    ])
      expect((await invoke(argv, live.url)).json.error.code).toBe('usage');
    expect(live.calls).toEqual([
      { method: 'humanAttention', args: { category: 'action', kind: 'auto-rejection' } },
      { method: 'toolAutoRejectionOverride', args: { itemId: 'autoreject:src-1' } },
    ]);
  });

  it('dismisses every Inbox item, or every item of one kind, only with --confirm', async () => {
    const live = await host(() => ({
      ok: true,
      value: { accepted: true, dismissed: 3, read: 0, more: false },
    }));
    const all = await invoke(['inbox-dismiss-all', '--confirm'], live.url);
    expect(all.code).toBe(0);
    expect(all.json).toEqual({ accepted: true, dismissed: 3, read: 0, more: false });
    await invoke(
      [
        'inbox-dismiss-all',
        '--confirm',
        '--kind',
        'bot-message-needs-repair',
        '--category',
        'action',
        '--bot',
        'ada',
        '--channel',
        'dm-ada',
      ],
      live.url,
    );
    for (const argv of [
      ['inbox-dismiss-all'],
      ['inbox-dismiss-all', '--confirm', 'extra'],
      ['inbox-dismiss-all', '--confirm', '--category', 'handled'],
    ])
      expect((await invoke(argv, live.url)).json.error.code).toBe('usage');
    expect(live.calls).toEqual([
      { method: 'humanAttentionDismissAll', args: {} },
      {
        method: 'humanAttentionDismissAll',
        args: {
          kind: 'bot-message-needs-repair',
          category: 'action',
          botSlug: 'ada',
          channelId: 'dm-ada',
        },
      },
    ]);
  });

  it('refuses malformed Inbox queries before reaching the Host', async () => {
    const live = await host(echo);
    for (const argv of [
      ['inbox', '--category', 'everything'],
      ['inbox', '--sort', 'random'],
      ['inbox', '--limit', '0'],
      ['inbox', 'extra'],
      ['inbox-status', 'extra'],
      ['inbox-dismiss'],
      ['inbox-ignore', ' '],
      ['assignment-context', 'ada', '--session', 's1'],
      ['assignment-context', 'ada', '--source', 'e1'],
    ]) {
      const result = await invoke(argv, live.url);
      expect(result.code).not.toBe(0);
      expect(result.json.error.code).toBe('usage');
    }
    expect(live.calls).toHaveLength(0);
  });

  it('reads assignment context and lists and assigns Channel work', async () => {
    const live = await host(echo);
    await invoke(
      ['assignment-context', 'ada', '--session', 'sess-1', '--source', 'src-1'],
      live.url,
    );
    await invoke(['channel-assignments', 'group-1'], live.url);
    expect(
      (await invoke(['channel-assign', 'group-1', '--section', 'sec-1', '--index', '2'], live.url))
        .json,
    ).toEqual({ channelId: 'group-1', sectionId: 'sec-1' });
    expect((await invoke(['channel-assign', 'group-1', '--unsectioned'], live.url)).json).toEqual({
      channelId: 'group-1',
      sectionId: null,
    });
    for (const argv of [
      ['channel-assign', 'group-1'],
      ['channel-assign', 'group-1', '--section', 'sec-1', '--unsectioned'],
      ['channel-assign', 'group-1', '--section', 'sec-1', '--index', '-1'],
    ])
      expect((await invoke(argv, live.url)).json.error.code).toBe('usage');
    expect(live.calls).toEqual([
      {
        method: 'humanAssignmentContext',
        args: { slug: 'ada', sessionId: 'sess-1', sourceEventId: 'src-1' },
      },
      { method: 'channelAssignments', args: { channelId: 'group-1' } },
      { method: 'channelAssign', args: { channelId: 'group-1', sectionId: 'sec-1', index: 2 } },
      { method: 'channelAssign', args: { channelId: 'group-1', sectionId: null } },
    ]);
  });

  it('reads, sets and clears a Session Model Choice through the Host', async () => {
    const live = await host(echo);
    const choice = { kind: 'engine', engine: 'codex', model: 'gpt-test' };
    const args = ['session-model', 'ada', '--session', 'orch-1'];
    expect((await invoke(args, live.url)).json).toMatchObject({
      method: 'sessionModel',
      args: { slug: 'ada', sessionId: 'orch-1' },
    });
    expect((await invoke([...args, '--set', JSON.stringify(choice)], live.url)).json).toMatchObject(
      { method: 'sessionModel', args: { choice } },
    );
    expect((await invoke([...args, '--clear'], live.url)).json).toMatchObject({
      method: 'sessionModel',
      args: { choice: null },
    });
    expect((await invoke(['session-model', 'ada'], live.url)).json).toEqual({
      method: 'sessionModel',
      args: { slug: 'ada' },
    });
    expect((await invoke(['session-model'], live.url)).json).toEqual({
      method: 'sessionModel',
      args: { slug: null },
    });
  });

  it('prints the Host’s ordered reply targets in the Session transcript', async () => {
    const currentTarget = {
      kind: 'engine',
      engine: 'codex',
      account: 'ChatGPT Pro',
      model: 'gpt-6-astra',
    };
    const turnTargets = [
      { kind: 'engine', engine: 'codex', model: 'gpt-6-astra', reasoningEffort: 'high' },
      { kind: 'dsh', provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
    ];
    const live = await host(() => ({
      ok: true,
      value: {
        currentTarget,
        items: [{ kind: 'reply', text: 'Done', turnTargets }],
        omitted: 0,
        running: false,
      },
    }));
    const result = await invoke(['session-transcript', 'ada', '--session', 'orch-1'], live.url);
    expect(result.code).toBe(0);
    expect(result.json.currentTarget).toEqual(currentTarget);
    expect(result.json.items).toEqual([{ kind: 'reply', text: 'Done', turnTargets }]);
  });

  it("lists, searches and inspects a Bot's Assignments by Title and Description", async () => {
    const live = await host(echo);
    await invoke(['assignments', 'ada'], live.url);
    await invoke(
      [
        'assignments',
        'ada',
        '--search',
        ' export button ',
        '--activity',
        'idle, working',
        '--include-archived',
        '--limit',
        '5',
        '--cursor',
        'c1',
      ],
      live.url,
    );
    await invoke(['assignment', 'ada', '--session', 'sess-1'], live.url);
    await invoke(['assignment-timeline', 'ada', '--session', 'sess-1'], live.url);
    await invoke(['session-subagents', 'ada', '--session', 'orch-1'], live.url);
    await invoke(['session-progress', 'ada', '--session', 'orch-1, asg-1'], live.url);
    await invoke(['session-transcript', 'ada', '--session', 'asg-1'], live.url);
    for (const argv of [
      ['assignments'],
      ['assignments', 'ada', '--activity', 'busy'],
      ['assignments', 'ada', '--limit', '0'],
      ['assignment', 'ada'],
      ['assignment-timeline', 'ada'],
      ['session-subagents', 'ada'],
      ['session-subagents', '--session', 'orch-1'],
      ['session-progress', 'ada'],
      ['session-progress', 'ada', '--session', ','],
      ['session-transcript', 'ada'],
      ['session-transcript', 'ada', '--session', 'asg-1', '--before', 'x'],
    ])
      expect((await invoke(argv, live.url)).json.error.code).toBe('usage');
    expect(live.calls).toEqual([
      { method: 'assignments', args: { slug: 'ada', limit: 20 } },
      {
        method: 'assignments',
        args: {
          slug: 'ada',
          query: 'export button',
          activity: ['idle', 'working'],
          includeArchived: true,
          limit: 5,
          cursor: 'c1',
        },
      },
      { method: 'assignment', args: { slug: 'ada', sessionId: 'sess-1' } },
      { method: 'assignmentTimeline', args: { slug: 'ada', sessionId: 'sess-1' } },
      { method: 'sessionSubagents', args: { slug: 'ada', sessionId: 'orch-1' } },
      { method: 'sessionProgress', args: { slug: 'ada', sessionIds: ['orch-1', 'asg-1'] } },
      { method: 'sessionTranscript', args: { slug: 'ada', sessionId: 'asg-1' } },
    ]);
  });

  it('lists Bot Sessions, reads their owner and archives assignment Sessions', async () => {
    const live = await host(echo);
    await invoke(['session-ids'], live.url);
    await invoke(['session-owner', 'sess-1'], live.url);
    await invoke(['session-archive-set', 'ada', '--session', 'sess-1', '--archived'], live.url);
    await invoke(['session-archive-set', 'ada', '--session', 'sess-1', '--unarchived'], live.url);
    for (const argv of [
      ['session-archive-set', 'ada', '--session', 'sess-1'],
      ['session-archive-set', 'ada', '--archived'],
      ['session-owner'],
    ])
      expect((await invoke(argv, live.url)).json.error.code).toBe('usage');
    expect(live.calls).toEqual([
      { method: 'botSessionIds', args: {} },
      { method: 'sessionOwner', args: { sessionId: 'sess-1' } },
      { method: 'sessionArchiveSet', args: { slug: 'ada', sessionId: 'sess-1', archived: true } },
      { method: 'sessionArchiveSet', args: { slug: 'ada', sessionId: 'sess-1', archived: false } },
    ]);
  });

  it('stops one Assignment Session and prints the Host result', async () => {
    const result = {
      stopped: [],
      alreadyIdle: [{ botSlug: 'ada', sessionId: 'sess-1', role: 'assignment' }],
    };
    const live = await host(() => ({ ok: true, value: result }));
    const stopped = await invoke(['session-stop', 'ada', 'sess-1'], live.url);
    expect(stopped.code).toBe(0);
    expect(stopped.json).toEqual(result);
    expect((await invoke(['session-stop', 'ada', '--activity', 'activity-1'], live.url)).code).toBe(
      0,
    );
    for (const argv of [
      ['session-stop', 'ada'],
      ['session-stop', 'ada', 'sess-1', 'extra'],
      ['session-stop', 'ada', 'sess-1', '--activity', 'activity-1'],
    ])
      expect((await invoke(argv, live.url)).json.error.code).toBe('usage');
    expect(live.calls).toEqual([
      { method: 'sessionStop', args: { botSlug: 'ada', sessionId: 'sess-1' } },
      { method: 'sessionStop', args: { botSlug: 'ada', activityId: 'activity-1' } },
    ]);
  });

  it('stops the Orchestrator Session from a Channel and every Session of a Bot', async () => {
    const result = {
      stopped: [{ botSlug: 'ada', sessionId: 'orch-1', role: 'orchestrator' }],
      alreadyIdle: [],
      messageId: 'turn-stopped-1',
    };
    const live = await host(() => ({ ok: true, value: result }));
    const session = await invoke(
      ['session-stop', 'ada', 'orch-1', '--channel', 'dm-ada'],
      live.url,
    );
    expect(session.code).toBe(0);
    expect(session.json).toEqual(result);
    const bot = await invoke(['bot-stop', 'ada', '--channel', 'dm-ada'], live.url);
    expect(bot.code).toBe(0);
    expect(bot.json).toEqual(result);
    expect((await invoke(['bot-stop', 'ada'], live.url)).code).toBe(0);
    for (const argv of [
      ['bot-stop'],
      ['bot-stop', 'ada', 'extra'],
      ['bot-stop', 'ada', '--channel', ' '],
    ])
      expect((await invoke(argv, live.url)).json.error.code).toBe('usage');
    expect(live.calls).toEqual([
      {
        method: 'sessionStop',
        args: { botSlug: 'ada', sessionId: 'orch-1', channelId: 'dm-ada' },
      },
      { method: 'botStop', args: { botSlug: 'ada', channelId: 'dm-ada' } },
      { method: 'botStop', args: { botSlug: 'ada' } },
    ]);
  });

  it('approves directory requests through the shared Host command only with explicit confirmation', async () => {
    const live = await host(echo);
    const args = [
      'grant-request-approve',
      'ada',
      '--channel',
      'dm-ada',
      '--request',
      'r1',
      '--workspace',
      'w1',
    ];
    expect((await invoke(args, live.url)).json.error.code).toBe('usage');
    await invoke([...args, '--confirm'], live.url);
    expect(live.calls).toEqual([
      {
        method: 'grantRequestApprove',
        args: {
          slug: 'ada',
          channelId: 'dm-ada',
          requestMessageId: 'r1',
          workspaceId: 'w1',
          acknowledgeReadWrite: true,
        },
      },
    ]);
  });

  it('pages approval history with a bounded limit and the returned cursor', async () => {
    const live = await host(echo);
    await invoke(['tool-approval-history', 'ada'], live.url);
    await invoke(['tool-approval-history', 'ada', '--limit', '5', '--cursor', 'next'], live.url);
    expect(
      (await invoke(['tool-approval-history', 'ada', '--limit', '101'], live.url)).json.error.code,
    ).toBe('usage');
    expect((await invoke(['tool-approval-history'], live.url)).json.error.code).toBe('usage');
    expect(live.calls).toEqual([
      { method: 'toolApprovalHistory', args: { slug: 'ada' } },
      { method: 'toolApprovalHistory', args: { slug: 'ada', limit: 5, cursor: 'next' } },
    ]);
  });

  it('adds Shell prefix rules through the existing approval decision RPC', async () => {
    const live = await host((method, args) => {
      if (method === 'toolApprovalDecide') return { ok: true, value: { accepted: true } };
      return echo(method, args);
    });
    const argv = ['approval-rule-add', 'dm-ada', '--message-id', 'card'];
    expect((await invoke(argv, live.url)).json.error.code).toBe('usage');
    const result = await invoke(
      [...argv, '--prefix', 'git status *', '--prefix', 'git log *'],
      live.url,
    );
    expect(result.json).toEqual({ accepted: true });
    expect(live.calls).toEqual([
      {
        method: 'toolApprovalDecide',
        args: {
          channelId: 'dm-ada',
          messageId: 'card',
          outcome: 'allowed-always-prefix',
          rule: { kind: 'prefix', patterns: ['git status *', 'git log *'] },
        },
      },
    ]);
    expect(cliEffects(argv)).toMatchObject({ authority: 'management' });
  });

  it('lists and revokes always-allow rules, and revokes grants online, only with --confirm', async () => {
    const rule = {
      id: 'r1',
      botSlug: 'ada',
      role: 'orchestrator',
      scopeKey: 'host',
      kind: 'prefix',
      toolName: 'bash',
      input: 'git status *',
      createdAt: '2026-11-20T00:00:00Z',
      autoApprovedCount: 0,
    };
    const live = await host((method, args) => {
      if (method === 'toolApprovalRules') return { ok: true, value: { rules: [rule] } };
      if (method === 'toolApprovalRuleRevoke')
        return { ok: true, value: { rule: { ...rule, revokedAt: '2026-11-20T01:00:00Z' } } };
      return echo(method, args);
    });
    expect((await invoke(['tool-approval-rules', 'ada'], live.url)).json).toEqual({
      rules: [rule],
    });
    for (const argv of [
      ['tool-approval-rule-revoke', 'ada', '--rule', 'r1'],
      ['grant-revoke', 'ada', '--grant', 'g1'],
      ['private-mcp-remove', 'ada', '--server', 'notes'],
    ]) {
      const refused = await invoke(argv, live.url);
      expect(refused.json.error.code).toBe('usage');
      expect(refused.json.error.message).toContain('--confirm');
    }
    await invoke(['tool-approval-rule-revoke', 'ada', '--rule', 'r1', '--confirm'], live.url);
    await invoke(['grant-revoke', 'ada', '--grant', 'g1', '--confirm'], live.url);
    await invoke(['grant-write-set', 'ada', '--grant', 'g1', '--disabled'], live.url);
    expect(
      (await invoke(['grant-write-set', 'ada', '--grant', 'g1'], live.url)).json.error.code,
    ).toBe('usage');
    expect(live.calls).toEqual([
      { method: 'toolApprovalRules', args: { slug: 'ada' } },
      { method: 'toolApprovalRuleRevoke', args: { slug: 'ada', id: 'r1' } },
      { method: 'grantRevoke', args: { slug: 'ada', grantId: 'g1' } },
      { method: 'grantWriteSet', args: { slug: 'ada', grantId: 'g1', enabled: false } },
    ]);
  });

  it('turns a private MCP server on or off and removes it, with coded refusals', async () => {
    const live = await host(echo);
    expect(
      (await invoke(['private-mcp-set', 'ada', '--server', 'notes', '--enabled'], live.url)).json,
    ).toEqual({ accepted: true });
    expect(
      (await invoke(['private-mcp-remove', 'ada', '--server', 'notes', '--confirm'], live.url))
        .json,
    ).toEqual({ removed: true });
    expect(live.calls).toEqual([
      {
        method: 'privateMcpServerEnable',
        args: { slug: 'ada', serverName: 'notes', enabled: true },
      },
      { method: 'privateMcpServerRemove', args: { slug: 'ada', serverName: 'notes' } },
    ]);
    const refusing = await host((method) => ({
      ok: true,
      value: method === 'privateMcpServerEnable' ? { accepted: false } : { removed: false },
    }));
    for (const argv of [
      ['private-mcp-set', 'ada', '--server', 'gone', '--disabled'],
      ['private-mcp-remove', 'ada', '--server', 'gone', '--confirm'],
    ]) {
      const refused = await invoke(argv, refusing.url);
      expect(refused.code).not.toBe(0);
      expect(refused.json.error.code).toBe('private-mcp-server-unavailable');
    }
  });

  it("passes the Host's refusal code through", async () => {
    const live = await host(() => ({
      ok: false,
      error: { code: 'invalid_input', message: 'Inbox item is no longer available' },
    }));
    const refused = await invoke(['inbox-dismiss', 'item-1'], live.url);
    expect(refused.code).not.toBe(0);
    expect(refused.json.error).toEqual({
      code: 'invalid_input',
      message: 'Inbox item is no longer available',
    });
  });

  it('does not combine --home with a live grant command', async () => {
    const live = await host(echo);
    const result = await invoke(
      ['grant-revoke', 'ada', '--grant', 'g1', '--confirm', '--home', '/tmp/x'],
      live.url,
    );
    expect(result.json.error.code).toBe('usage');
    expect(live.calls).toHaveLength(0);
  });
});

it('CLI requests Host notification discovery and refuses unsupported Hosts', async () => {
  const { runInboxCommand } = await import('../src/cli/cli-inbox.js');
  const rpc = vi.fn(async () => ({ notificationVersion: 1, items: [], nextCursor: 'next' }));
  const connect = async () => ({
    rpc: rpc as <T>(method: string, args: Record<string, unknown>) => Promise<T>,
  });
  await expect(
    runInboxCommand('inbox', [], { notifications: true, limit: '20', cursor: 'page' }, connect),
  ).resolves.toMatchObject({ nextCursor: 'next' });
  expect(rpc).toHaveBeenCalledExactlyOnceWith('humanAttention', {
    notifications: true,
    limit: 20,
    cursor: 'page',
  });
  rpc.mockResolvedValue({ items: [] } as any);
  await expect(runInboxCommand('inbox', [], { notifications: true }, connect)).rejects.toThrow(
    'Update the Host',
  );
});

describe('legacy Inbox CLI effect compatibility', () => {
  it.each([
    ['inbox', 'activity', 'none', 'local'],
    ['inbox-watch', 'activity-watch', 'none', 'local'],
    ['inbox-status', 'activity-status', 'none', 'local'],
    ['inbox-dismiss', 'activity-dismiss', 'reversible', 'local'],
    ['inbox-restore', 'activity-restore', 'reversible', 'local'],
    ['inbox-dismiss-all', 'activity-dismiss-all', 'reversible', 'local'],
    ['inbox-allow-once', 'activity-allow-once', 'irreversible', 'external'],
    ['inbox-ignore', 'activity-ignore', 'reversible', 'local'],
    ['inbox-snooze', 'activity-snooze', 'reversible', 'local'],
  ] as const)(
    'keeps %s and %s on the same direct and broker policy',
    (legacy, current, changes, reach) => {
      const effects = { changes, reach, personalData: true };
      expect(classifyTobHostCli([legacy])).toEqual({ command: legacy, write: changes !== 'none' });
      expect(classifyTobHostCli([current])).toEqual({
        command: current,
        write: changes !== 'none',
      });
      expect(cliEffects([legacy])).toEqual(effects);
      expect(cliEffects([current])).toEqual(effects);
      expect(brokerCliEffects('deepseekbot ' + legacy, { patch: { argv: [legacy] } })).toEqual(
        effects,
      );
      expect(brokerCliEffects('deepseekbot ' + current, { patch: { argv: [current] } })).toEqual(
        effects,
      );
    },
  );

  it('lets Full Access admit legacy allow-once like other existing effects', () => {
    const effects = cliEffects(['inbox-allow-once', 'autoreject:src-1']);
    expect(effects).toEqual({ changes: 'irreversible', reach: 'external', personalData: true });
    expect(
      decideToolApproval(effects, {
        stage: 'request',
        fullAccess: true,
        eachUse: false,
        explicitApproval: false,
        legacyProtected: false,
        device: false,
        standingRule: 'none',
        reviewer: false,
        rememberable: true,
        connector: false,
        delegated: false,
      }).path,
    ).toBe('full-access');
  });
});
