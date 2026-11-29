import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { OWNER_HUMAN_CONTEXT as owner, humanContext } from '../src/humans/context.js';
import { createCore } from '../src/plugin.js';
import { createTempRoot } from './helpers.js';

it.each(['owner DM', 'owner', 'manager', 'group member', 'Bot'] as const)(
  'marks whether a %s request came from the owner DM and keeps approvals there',
  async (requester) => {
    let observed: { ownerDm: boolean; approvalChannelId: string } | undefined;
    let origin: string | undefined;
    const core = createCore({
      dshHome: createTempRoot('skill-cli-requester-'),
      agents: {
        async runOrchestrator(run) {
          if (run.bot.slug === 'sender') {
            const sent = await run.channels.sendToBot({
              botSlug: 'reader',
              body: 'Install the PDF Skill',
            });
            origin = sent.channelId;
            return;
          }
          expect(() => core.runtime.captureTobCliAuthority!(run.sessionId)).toThrow(
            'tob-authority-required',
          );
          const authority = core.runtime.captureTobCliAuthority!(run.sessionId, 'skills');
          observed = {
            ownerDm: authority.ownerDm,
            approvalChannelId: authority.beginWrite().approvalChannelId,
          };
        },
        async runAssignment() {},
        requestAssignment() {
          throw new Error('Unexpected Assignment');
        },
        async close() {},
      },
    });
    try {
      core.registry.create({ slug: 'reader', displayName: 'Reader' });
      if (requester === 'owner DM') {
        const dm = core.channels.getOrCreateDm(owner, 'reader');
        if (!dm) throw new Error('Could not open reader DM');
        origin = dm.id;
        const id = 'human-' + randomUUID();
        const body = 'Install the PDF Skill';
        await core.channels.appendMessage(owner, dm.id, {
          id,
          at: new Date().toISOString(),
          body,
          author: { kind: 'human' },
        });
        core.runtime.admitDmMessage(owner, { channelId: dm.id, messageId: id, body });
      } else if (requester === 'Bot') {
        core.registry.create({ slug: 'sender', displayName: 'Sender' });
        const dm = core.channels.getOrCreateDm(owner, 'sender');
        if (!dm) throw new Error('Could not open sender DM');
        const id = 'human-' + randomUUID();
        const body = 'Ask the reader to install the PDF Skill';
        await core.channels.appendMessage(owner, dm.id, {
          id,
          at: new Date().toISOString(),
          body,
          author: { kind: 'human' },
        });
        core.runtime.admitDmMessage(owner, { channelId: dm.id, messageId: id, body });
      } else {
        let human = owner;
        if (requester !== 'owner') {
          await core.team.setOwnerPassword(owner, 'test-owner-password-s4');
          await core.team.setMode(owner, true);
          const member = await core.team.createMember(owner, 'skill-requester', 'Skill Requester');
          human = humanContext(member.member.humanId);
          if (requester === 'manager') core.team.roles.set(owner, human.humanId, ['admin']);
        }
        const group = core.channels.createGroup(owner, {
          name: 'Skill Requests',
          members: ['reader'],
          ...(requester === 'owner' ? {} : { humanIds: [human.humanId] }),
        });
        origin = group.id;
        const id = 'human-' + randomUUID();
        await core.channels.appendMessage(human, group.id, {
          id,
          at: new Date().toISOString(),
          body: '@Reader Install the PDF Skill',
          author: { kind: 'human' },
          mentions: [{ botSlug: 'reader', label: 'Reader', start: 0, end: 7 }],
        });
        core.runtime.admitGroupMessage(group.id, id);
      }
      await core.runtime.whenIdle();
      const ownerDm = core.channels.getOrCreateDm(owner, 'reader')?.id;
      expect(ownerDm).toBeDefined();
      expect(observed).toEqual({
        approvalChannelId: ownerDm,
        ownerDm: requester === 'owner DM',
      });
      if (requester !== 'owner DM') expect(observed?.approvalChannelId).not.toBe(origin);
    } finally {
      await core.runtime.close();
      core.operationalDatabase.close();
    }
  },
);
