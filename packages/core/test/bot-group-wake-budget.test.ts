import { ToolCallId } from '@deepseek-ai/dsh-llm';
import type { ToolRunContext } from '@deepseek-ai/dsh-tools';
import { describe, expect, it } from 'vitest';

import {
  GROUP_REPLY_WAKE_COUNT_SQL,
  GROUP_REPLY_WAKE_LIMIT,
} from '../src/channels/group-wake-budget.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { createCore } from '../src/plugin.js';
import { createBotMessageTool } from '../src/runtime/bot-message-tool.js';
import { createTempRoot } from './helpers.js';

describe('automatic Group collaboration', () => {
  it(
    'settles a five-Bot fan-out from one Human greeting despite low hop counts',
    async () => {
      const members = ['lead', 'design', 'build', 'research', 'review'];
      const safetyStop = 48;
      let attempts = 0;
      let followUp = false;
      let groupId = '';
      const receipts: Array<Record<string, unknown>> = [];
      const retries: Array<{ original: unknown; repeated: unknown }> = [];
      const core = createCore({
        dshHome: createTempRoot('bh-group-wake-budget-'),
        agents: {
          async runOrchestrator(run) {
            attempts++;
            if (followUp) {
              if (run.bot.slug === 'lead')
                await run.channels.send({ channelId: groupId, body: 'Hello again' });
              return;
            }
            if (attempts > safetyStop) return;
            const tool = createBotMessageTool(() => run);
            const args = { channel_id: groupId, body: 'I have another idea for the team' };
            const context = {
              callId: ToolCallId(`reply-${attempts}`),
              signal: new AbortController().signal,
              concludeTurn() {},
            } as ToolRunContext;
            const result = await tool.execute(args, context);
            if (typeof result !== 'string') throw new Error('Missing Group send receipt');
            const receipt = JSON.parse(result);
            receipts.push(receipt);
            if ('notWoken' in receipt) {
              retries.push({ original: result, repeated: await tool.execute(args, context) });
            }
          },
          async runAssignment() {},
          requestAssignment() {
            throw new Error('No Assignment expected');
          },
          async close() {},
        },
      });
      try {
        for (const slug of members) core.registry.create({ slug, displayName: slug });
        const group = core.channels.createGroup(OWNER_HUMAN_CONTEXT, {
          name: 'Research team',
          members,
        });
        groupId = group.id;
        for (const slug of members)
          core.channels.setGroupWakePolicy(groupId, slug, {
            mode: 'all',
            count: 5,
            intervalSeconds: 30,
          });
        await core.channels.appendMessage(OWNER_HUMAN_CONTEXT, groupId, {
          id: 'greeting',
          at: new Date().toISOString(),
          author: { kind: 'human' },
          body: 'Hello, team!',
        });
        core.runtime.admitGroupMessage(groupId, 'greeting');
        await core.runtime.whenIdle();

        const messages = core.channels.readMessages(groupId);
        const posts = messages.filter((message) => message.author.kind === 'bot');
        const admissions = posts.reduce(
          (total, message) => total + (message.deliveries?.length ?? 0),
          0,
        );
        expect(posts.length).toBeGreaterThanOrEqual(members.length);
        expect(new Set(posts.map((message) => message.botCausation?.rootSourceEventId)).size).toBe(
          1,
        );
        expect(
          admissions,
          JSON.stringify({
            attempts,
            botPosts: posts.length,
            maxHop: Math.max(...posts.map((message) => message.botCausation?.hop ?? 0)),
            admissions,
          }),
        ).toBe(16);
        const pauses = messages.filter((message) => message.groupReplyPause !== undefined);
        expect(pauses).toEqual([
          expect.objectContaining({
            author: { kind: 'system' },
            groupReplyPause: 16,
          }),
        ]);
        const pause = pauses[0]!;
        expect(pause.deliveries).toBeUndefined();
        const settledAttempts = attempts;
        core.runtime.admitGroupMessage(groupId, pause.id);
        await core.runtime.whenIdle();
        expect(attempts).toBe(settledAttempts);
        expect(attempts).toBeLessThan(safetyStop);
        expect(receipts).toHaveLength(posts.length);
        for (const receipt of receipts) {
          const post = posts.find(({ id }) => id === receipt['messageId']);
          if (post?.author.kind !== 'bot') throw new Error('Missing committed Group reply');
          const sender = post.author.slug;
          const blocked = members.filter(
            (slug) => slug !== sender && !post.deliveries?.some(({ botSlug }) => botSlug === slug),
          );
          if (blocked.length === 0) {
            expect(receipt).not.toHaveProperty('notWoken');
            expect(receipt).not.toHaveProperty('notice');
          } else {
            expect(receipt['notWoken']).toEqual(
              blocked.map((botId) => ({ botId, reason: 'not-admitted' })),
            );
            expect(receipt['notice']).toEqual(expect.any(String));
          }
        }
        expect(retries.length).toBeGreaterThan(0);
        for (const { original, repeated } of retries) expect(repeated).toBe(original);

        const root = posts[0]?.botCausation?.rootSourceEventId;
        if (root === undefined) throw new Error('Missing causal root');
        const plan = attachOperationalModule(
          core.operationalDatabase,
          'group-wake-budget-test',
        ).read((db) =>
          db
            .prepare('EXPLAIN QUERY PLAN ' + GROUP_REPLY_WAKE_COUNT_SQL)
            .all(groupId, root, GROUP_REPLY_WAKE_LIMIT),
        );
        expect(plan.map(({ detail }) => detail).join('\n')).toContain(
          'source_events_bot_reply_root',
        );

        const priorAttempts = attempts;
        followUp = true;
        for (const slug of members)
          core.channels.setGroupWakePolicy(groupId, slug, {
            mode: 'silent',
            count: 5,
            intervalSeconds: 30,
          });
        await core.channels.appendMessage(OWNER_HUMAN_CONTEXT, groupId, {
          id: 'new-greeting',
          at: new Date().toISOString(),
          author: { kind: 'human' },
          body: '@lead Hello again',
          mentions: [{ botSlug: 'lead', label: 'lead', start: 0, end: 5 }],
        });
        core.runtime.admitGroupMessage(groupId, 'new-greeting');
        await core.runtime.whenIdle();
        expect(attempts).toBe(priorAttempts + 1);
        const next = core.channels
          .readMessages(groupId)
          .find((message) => message.body === 'Hello again');
        expect(next?.botCausation).toMatchObject({ hop: 1 });
        expect(next?.botCausation?.rootSourceEventId).not.toBe(root);
      } finally {
        await core.runtime.close();
        core.operationalDatabase.close();
      }
    },
    process.platform === 'win32' ? 300_000 : 90_000,
  );

  it(
    'keeps admitting explicit mentions after the ordinary budget is spent and remembers it after restart',
    async () => {
      const home = createTempRoot('bh-group-wake-budget-restart-');
      const core = createCore({ dshHome: home });
      const sender = 'lead';
      const direct = 'review';
      const digest = 'research';
      let groupId = '';
      const at = new Date().toISOString();
      const root = 'test-causal-root';
      const mention = { botSlug: direct, label: direct, start: 0, end: direct.length + 1 };
      const post = (id: string, author: string, mentionReviewer: boolean) => ({
        id,
        at,
        author: { kind: 'bot', slug: author } as const,
        body: mentionReviewer ? '@review Review this' : 'A public status update',
        ...(mentionReviewer ? { mentions: [mention] } : {}),
        botCausation: { rootSourceEventId: root, parentSourceEventId: root, hop: 1 },
      });
      try {
        for (const slug of [sender, direct, digest])
          core.registry.create({ slug, displayName: slug });
        const group = core.channels.createGroup(OWNER_HUMAN_CONTEXT, {
          name: 'Review team',
          members: [sender, direct, digest],
        });
        groupId = group.id;
        core.channels.setGroupWakePolicy(groupId, sender, {
          mode: 'silent',
          count: 5,
          intervalSeconds: 30,
        });
        core.channels.setGroupWakePolicy(groupId, direct, {
          mode: 'silent',
          count: 5,
          intervalSeconds: 30,
        });
        core.channels.setGroupWakePolicy(groupId, digest, {
          mode: 'digest',
          count: 5,
          intervalSeconds: 30,
        });
        for (let n = 0; n < GROUP_REPLY_WAKE_LIMIT - 1; n++)
          await core.channels.appendMessage(
            OWNER_HUMAN_CONTEXT,
            groupId,
            post('post-' + n, sender, false),
          );
        await core.channels.appendMessage(
          OWNER_HUMAN_CONTEXT,
          groupId,
          post('last-wake', sender, true),
        );
        expect(
          core.channels.message(groupId, 'last-wake')?.deliveries?.map(({ botSlug }) => botSlug),
        ).toEqual(expect.arrayContaining([direct, digest]));
        expect(core.channels.message(groupId, 'last-wake')?.deliveries).toHaveLength(2);
        expect(
          core.channels
            .readMessages(groupId)
            .filter((message) => message.groupReplyPause !== undefined),
        ).toHaveLength(0);
        await core.channels.appendMessage(
          OWNER_HUMAN_CONTEXT,
          groupId,
          post('first-block', sender, true),
        );
        expect(
          core.channels.message(groupId, 'first-block')?.deliveries?.map(({ botSlug }) => botSlug),
        ).toEqual([direct]);
        const pause = core.channels
          .readMessages(groupId)
          .find((message) => message.groupReplyPause !== undefined);
        const finalWake = core.channels.message(groupId, 'first-block');
        expect(pause?.groupReplyPause).toBe(16);
        expect(pause?.channelRevision).toBe(finalWake!.channelRevision! + 1);
      } finally {
        await core.runtime.close();
        core.operationalDatabase.close();
      }

      const restarted = createCore({ dshHome: home });
      try {
        await restarted.channels.appendMessage(
          OWNER_HUMAN_CONTEXT,
          groupId,
          post('budget-spent', sender, true),
        );
        expect(restarted.channels.message(groupId, 'budget-spent')?.body).toBe(
          '@review Review this',
        );
        expect(
          restarted.channels
            .message(groupId, 'budget-spent')
            ?.deliveries?.map(({ botSlug }) => botSlug),
        ).toEqual([direct]);
        expect(
          restarted.channels
            .readMessages(groupId)
            .filter((message) => message.groupReplyPause !== undefined),
        ).toHaveLength(1);
      } finally {
        await restarted.runtime.close();
        restarted.operationalDatabase.close();
      }
    },
    process.platform === 'win32' ? 300_000 : 30_000,
  );
});
