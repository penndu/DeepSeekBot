import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { attachOperationalModule } from '../src/database/owner.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { describe, expect, it, vi } from 'vitest';
import type { OrchestratorAgentRun } from '../src/runtime/bot-runtime.js';
import { inboxFixture as fixture } from './inbox-fixture.js';
import { TEST_GRANT_ID } from './workspace-grant-fixture.js';

const resolveOldest = (run: OrchestratorAgentRun) => {
  const ids = run.triage!.list().groups.flatMap((group) => group.ids);
  return run.triage!.resolve({ ids: [ids.at(-1)!], outcome: 'done' });
};

describe('Orchestrator triage continuation', () => {
  it('completes triage anchored on a Memory change', async () => {
    const warn = vi.fn<(message: string) => void>();
    const f = await fixture({ triageContinuation: true, warn });
    try {
      await f.send('Start', (run) =>
        run.triage!.resolve({ ids: run.triage!.current(), outcome: 'done' }),
      );
      writeFileSync(join(f.core.registry.memoryDirFor('ada')!, 'notes.md'), 'New notes\n');
      await f.send(
        'Please check the notes',
        () => undefined,
        async (run) => {
          const [anchor] = run.triage!.current();
          const items = run.triage!.list().groups;
          expect(items.find((group) => group.ids.includes(anchor!))?.sourceKind).toBe(
            'memory-change',
          );
          await f.core.channels.appendMessage(OWNER_HUMAN_CONTEXT, f.dm.id, {
            id: 'unread-dm',
            at: new Date().toISOString(),
            author: { kind: 'human' },
            body: 'Are the notes ready?',
          });
          const dm = f.sourceId('unread-dm');
          expect(f.state(dm)).toBe('pending');
          expect(run.channels.read({ channelId: f.dm.id })).toContainEqual(
            expect.objectContaining({ message: expect.objectContaining({ id: 'unread-dm' }) }),
          );
          await run.channels.send({
            channelId: f.dm.id,
            replySourceEventId: dm,
            replyTo: 'unread-dm',
            body: 'Ready.',
          });
          return run.triage!.resolve({
            ids: [...items.flatMap((group) => group.ids), dm],
            outcome: 'done',
          });
        },
      );
      expect(f.runs.at(-1)!.message).toContain('[Triage]');
      expect(
        warn.mock.calls.flat().filter((entry) => entry.includes('triage-turn-failed')),
      ).toEqual([]);
      expect(f.state(f.sourceId('unread-dm'))).toBe('handled');
      expect(f.core.channels.readMessages(f.dm.id)).toContainEqual(
        expect.objectContaining({ body: 'Ready.', replyTo: 'unread-dm' }),
      );
      expect(f.core.attention.list({ botSlug: 'ada' }).items).toContainEqual(
        expect.objectContaining({ sourceKind: 'memory-change', state: 'handled' }),
      );
    } finally {
      await f.close();
    }
  }, 60000);

  it.each([
    { kind: 'human-message', reason: 'human-dm', authorized: true },
    { kind: 'human-message', reason: 'group-ordinary', authorized: true },
    { kind: 'human-message', reason: 'group-mention', authorized: true },
    { kind: 'bot-message', reason: 'bot-dm', authorized: true },
    { kind: 'bot-message', reason: 'group-mention', authorized: true },
    { kind: 'bot-message', reason: 'group-ordinary', authorized: false },
    { kind: 'system-message', reason: 'group-invite', authorized: true },
    { kind: 'system-message', reason: 'group-join-request', authorized: true },
    { kind: 'system-message', reason: 'group-join-decision', authorized: true },
    { kind: 'system-message', reason: 'group-ordinary', authorized: false },
    { kind: 'assignment-report', reason: 'assignment-report', authorized: true },
    { kind: 'assignment-lifecycle', reason: 'assignment-lifecycle', authorized: true },
    { kind: 'schedule', reason: 'schedule', authorized: true },
    { kind: 'bridge-message', reason: 'human-dm', authorized: false },
    { kind: 'bridge-message', reason: 'group-mention', authorized: false },
    { kind: 'bridge-message', reason: 'group-ordinary', authorized: false },
    { kind: 'memory-change', reason: 'memory-change', authorized: false },
  ])(
    'completes triage and preserves Memory attribution for $kind/$reason',
    async ({ kind, reason, authorized }) => {
      const warn = vi.fn<(message: string) => void>();
      const f = await fixture({ triageContinuation: true, warn });
      const probe = attachOperationalModule(f.core.operationalDatabase, 'triage-memory-test');
      const anchor = 'triage-anchor';
      try {
        const root = f.core.registry.memoryDirFor('ada')!;
        let head = '';
        await f.send(
          'Start',
          (run) => {
            const at = new Date(Date.now() + 1000).toISOString();
            probe.transaction((db) => {
              db.prepare(`INSERT INTO source_events
            (source_event_id, source_kind, bot_slug, body, created_at, payload_json)
            VALUES (?, ?, ?, 'Open item', ?, ?)`).run(
                anchor,
                kind,
                reason.startsWith('group-') ? null : 'ada',
                at,
                kind === 'system-message' && reason === 'group-ordinary'
                  ? JSON.stringify({
                      author: { kind: 'system' },
                      memberDeparture: { memberKind: 'bot' },
                    })
                  : null,
              );
              db.prepare(`INSERT INTO inbox_admissions
            (source_event_id, bot_slug, reason, attempt_state, opened_at, observed_at, handled_at)
            VALUES (?, 'ada', ?, 'handled', ?, ?, ?)`).run(anchor, reason, at, at, at);
            });
            return run.triage!.resolve({ ids: run.triage!.current(), outcome: 'done' });
          },
          (run) => {
            expect(run.triage!.current()).toEqual([anchor]);
            execFileSync(
              'git',
              [
                '-c',
                'user.name=Test',
                '-c',
                'user.email=test@example.test',
                'commit',
                '--allow-empty',
                '-m',
                'Triage commit',
              ],
              { cwd: root, shell: false, windowsHide: true },
            );
            head = execFileSync('git', ['rev-parse', 'HEAD'], {
              cwd: root,
              encoding: 'utf8',
              shell: false,
              windowsHide: true,
            }).trim();
            return run.triage!.resolve({ ids: [anchor], outcome: 'done' });
          },
        );
        expect(f.runs).toHaveLength(2);
        expect(f.runs[1]!.message).toContain('[Triage]');
        expect(
          warn.mock.calls.flat().filter((entry) => entry.includes('triage-turn-failed')),
        ).toEqual([]);
        expect(f.state(anchor)).toBe('handled');
        expect(head).toMatch(/^[a-f0-9]{40}$/);
        const commit = f.core.memory.history('ada').find((entry) => entry.sha === head);
        const notice = probe.read((db) =>
          db
            .prepare(`SELECT json_extract(payload_json, '$.causeSourceEventId') AS cause
            FROM source_events WHERE source_kind = 'self-record'
              AND json_extract(payload_json, '$.memoryCommit.sha') = ?`)
            .get(head),
        );
        if (authorized) {
          expect(commit).toMatchObject({ causeKind: 'source-event', causeId: anchor });
          expect(notice).toEqual({ cause: anchor });
        } else {
          expect(commit).toBeUndefined();
          expect(notice).toBeUndefined();
        }
      } finally {
        await f.close();
      }
    },
    60000,
  );

  it.each(['Shell', 'connector_request'])(
    'keeps a %s approval request out of Bot triage',
    async (toolName) => {
      const f = await fixture({ triageContinuation: true });
      try {
        await f.send('Start', async (run) => {
          await f.core.channels.appendMessage(OWNER_HUMAN_CONTEXT, f.dm.id, {
            id: 'approval-card',
            at: new Date().toISOString(),
            author: { kind: 'bot', slug: 'ada' },
            body: 'Approve this tool?',
            toolApprovalRequest: {
              sessionId: run.sessionId,
              callId: 'approval-call',
              toolName,
              role: 'orchestrator',
              cwd: f.core.registry.memoryDirFor('ada')!,
              input: '{}',
              ...(toolName === 'connector_request'
                ? {
                    connectorRequest: {
                      service: 'example',
                      name: 'Example',
                      access: 'read',
                      reason: 'QA',
                    },
                  }
                : {}),
            },
          });
          return run.triage!.resolve({ ids: run.triage!.current(), outcome: 'done' });
        });
        expect(f.state(f.sourceId('approval-card'))).toBeUndefined();
        expect(f.runs).toHaveLength(1);
      } finally {
        await f.close();
      }
    },
  );

  it('wakes again while an item stays open and stops when a round makes no progress', async () => {
    const f = await fixture({ triageContinuation: true });
    try {
      const item = await f.send('Please review PR 12');
      expect(f.runs).toHaveLength(2);
      expect(f.runs[1]!.message).toContain('[Triage] 1 item is still open');
      expect(f.runs[1]!.inbox).toContain(item);
      expect(f.state(item)).toBe('open');
      await f.core.runtime.whenIdle();
      expect(f.runs).toHaveLength(2);
    } finally {
      await f.close();
    }
  }, 60000);

  it('leaves a request alone while the Assignment created for it is working', async () => {
    const f = await fixture({ triageContinuation: true });
    try {
      await f.admit('Fix the export bug', (run) =>
        run.assignments.create({ title: 'Fix', grantId: TEST_GRANT_ID, description: 'Fix it' }),
      );
      expect(f.results[0]).toMatchObject({ outcome: 'created' });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(f.runs).toHaveLength(1);
    } finally {
      await f.close();
    }
  }, 60000);

  it('resolves the Report of a finished Assignment with the request it served', async () => {
    const f = await fixture({ triageContinuation: true });
    try {
      let request = '';
      let seen: string[] = [];
      const message = await f.admit(
        'Research the export bug',
        (run) =>
          run.assignments.create({ title: 'Research', grantId: TEST_GRANT_ID, description: 'Dig' }),
        (run) => {
          seen = run.triage!.current().filter((id) => id !== request);
          f.assignments[0]!.completedTurn!({ turn: 1, endSeq: 10 });
          return run.triage!.resolve({ ids: [request], outcome: 'done' });
        },
      );
      request = f.sourceId(message);
      await f.assignments[0]!.report(
        { state: 'completed', summary: 'The bug is in the CSV writer' },
        { turn: 1 },
      );
      f.finishAssignments();
      await vi.waitFor(() => expect(f.runs).toHaveLength(2));
      await new Promise((resolve) => setTimeout(resolve, 300));
      await f.core.runtime.whenIdle();
      expect(f.runs[1]!.inbox).toContain('The bug is in the CSV writer');
      expect(f.resolved(request)).toBe(true);
      expect(seen.length).toBeGreaterThan(0);
      for (const id of seen) expect(f.resolved(id)).toBe(true);
      expect(f.assignmentItems().map((item) => item.source_kind)).toContain('assignment-lifecycle');
      expect(f.assignmentItems().every((item) => item.resolved_at !== null)).toBe(true);
      expect(f.runs).toHaveLength(2);
    } finally {
      await f.close();
    }
  }, 60000);

  it('shows the Assignment status beside an open request', async () => {
    const f = await fixture({ triageContinuation: true });
    try {
      await f.admit('Research the export bug', (run) =>
        run.assignments.create({ title: 'Research', grantId: TEST_GRANT_ID, description: 'Dig' }),
      );
      await f.assignments[0]!.report(
        { state: 'progress', summary: 'Halfway through the CSV writer' },
        { turn: 1 },
      );
      await f.admit('Any news?');
      await vi.waitFor(() => expect(f.runs).toHaveLength(2));
      const open = f.runs[1]!.inbox.split('[Open Inbox]')[1] ?? '';
      expect(open).toContain('Status: Assignment "Research" working.');
    } finally {
      await f.close();
    }
  }, 60000);

  it('keeps waking while each round resolves something', async () => {
    const f = await fixture({ triageContinuation: true });
    try {
      const first = await f.send('First ask');
      const second = await f.send('Second ask', () => undefined, resolveOldest);
      expect(f.runs.map((run) => run.message.slice(0, 22))).toEqual([
        expect.stringContaining('First ask'),
        '[Triage] 1 item is sti',
        expect.stringContaining('Second ask'),
        '[Triage] 2 items are s',
        '[Triage] 1 item is sti',
      ]);
      expect(f.state(first)).toBe('handled');
      expect(f.state(second)).toBe('open');
    } finally {
      await f.close();
    }
  }, 60000);

  it('does not wake again when the turn resolves everything it saw', async () => {
    const f = await fixture({ triageContinuation: true });
    try {
      await f.send('FYI the build is green', (run) =>
        run.triage!.resolve({ ids: run.triage!.current(), outcome: 'done' }),
      );
      expect(f.runs).toHaveLength(1);
    } finally {
      await f.close();
    }
  }, 60000);

  it('resolves the current item by the Message ID shown in its turn header', async () => {
    const f = await fixture({ triageContinuation: true });
    try {
      const id = await f.send('FYI the deploy finished', (run) => {
        const messageId = 'human-1';
        expect(() => run.triage!.resolve({ outcome: 'done' })).toThrow(/this turn's items are/);
        return run.triage!.resolve({ ids: [messageId], outcome: 'done' });
      });
      expect(f.results[0]).toMatchObject({ outcome: 'resolved', resolved: [id] });
      expect(f.runs).toHaveLength(1);
    } finally {
      await f.close();
    }
  }, 60000);

  it('maps a Message ID shared by two channels to the item in this turn', async () => {
    const f = await fixture();
    try {
      const group = f.core.channels.createGroup(OWNER_HUMAN_CONTEXT, {
        name: 'Crew',
        members: ['ada'],
      });
      await f.core.channels.appendMessage(OWNER_HUMAN_CONTEXT, group.id, {
        id: 'human-1',
        at: new Date().toISOString(),
        author: { kind: 'human' },
        body: '@Ada the build is red',
        mentions: [{ botSlug: 'ada', label: 'Ada', start: 0, end: 4 }],
      });
      f.core.runtime.admitGroupMessage(group.id, 'human-1');
      await f.core.runtime.whenIdle();
      const groupItem = f.core.attention
        .list({ botSlug: 'ada', limit: 100 })
        .items.find((item) => item.sourceChannelId === group.id)!.id;
      await f.send('FYI the deploy finished', (run) =>
        run.triage!.resolve({ ids: ['human-1'], outcome: 'done' }),
      );
      const dmItem = f.core.attention
        .list({ botSlug: 'ada', limit: 100 })
        .items.find((item) => item.sourceChannelId === f.dm.id)!.id;
      expect(f.results[0]).toMatchObject({ outcome: 'resolved', resolved: [dmItem] });
      expect(f.state(groupItem)).toBe('open');
    } finally {
      await f.close();
    }
  }, 60000);

  it('rejects a Message ID that matches open items in two channels', async () => {
    const f = await fixture();
    try {
      await f.send('Waiting on legal');
      const group = f.core.channels.createGroup(OWNER_HUMAN_CONTEXT, {
        name: 'Crew',
        members: ['ada'],
      });
      await f.core.channels.appendMessage(OWNER_HUMAN_CONTEXT, group.id, {
        id: 'human-1',
        at: new Date().toISOString(),
        author: { kind: 'human' },
        body: '@Ada the build is red',
        mentions: [{ botSlug: 'ada', label: 'Ada', start: 0, end: 4 }],
      });
      f.core.runtime.admitGroupMessage(group.id, 'human-1');
      await f.core.runtime.whenIdle();
      await f.send('Anything else?', (run) => {
        try {
          return run.triage!.resolve({ ids: ['human-1'], outcome: 'done' });
        } catch (error) {
          return (error as Error).message;
        }
      });
      expect(f.results[0]).toMatch(/matches several items/);
    } finally {
      await f.close();
    }
  }, 60000);

  it('reports how many open items a running triage turn is working through', async () => {
    const f = await fixture({ triageContinuation: true });
    try {
      let during: number | undefined;
      await f.send(
        'Waiting on legal',
        () => undefined,
        () => {
          during = f.core.runtime.triageOpenCount?.('ada');
        },
      );
      expect(f.runs).toHaveLength(2);
      expect(during).toBe(1);
      expect(f.core.runtime.triageOpenCount?.('ada')).toBeUndefined();
    } finally {
      await f.close();
    }
  }, 60000);

  it('leaves a stalled item alone until something new arrives', async () => {
    const f = await fixture({ triageContinuation: true });
    try {
      await f.send('Waiting on legal');
      expect(f.runs).toHaveLength(2);
      await f.send('FYI lunch is at noon', (run) =>
        run.triage!.resolve({ ids: run.triage!.current(), outcome: 'done' }),
      );
      expect(f.runs).toHaveLength(3);
      await f.send('Also waiting on finance');
      expect(f.runs).toHaveLength(5);
      expect(f.runs.at(-1)!.message).toContain('[Triage] 2 items are still open');
    } finally {
      await f.close();
    }
  }, 60000);
});
