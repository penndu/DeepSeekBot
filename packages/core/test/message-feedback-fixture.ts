import { createMessageFeedbackHttp } from '../src/diagnostics/message-feedback-http.js';
import { queryChannelMessages } from '../src/channels/store.js';
import { pageChannelTimeline } from '../src/channels/timeline.js';
import type { ChannelMessage } from '../src/channels/channel.js';

const base = 'http://localhost/api/botharness/message-feedback';
export function feedbackFixture(
  submit?: Parameters<typeof createMessageFeedbackHttp>[0]['submit'],
  reusedAssignment = false,
) {
  const messages: ChannelMessage[] = Array.from({ length: 61 }, (_, index) => ({
    id: `m${index}`,
    at: new Date(1_700_000_000_000 + index * 1000).toISOString(),
    author: { kind: 'human' },
    body: `Message ${index}`,
  }));
  const channel = {
    id: 'dm',
    name: 'Test',
    type: 'dm',
    botSlug: 'bot',
    members: ['bot'],
    createdAt: '',
    updatedAt: '',
  } as const;
  const handler = createMessageFeedbackHttp({
    source: {
      channels: {
        get: () => ({ ...channel, members: ['bot'] }),
        list: () => [{ ...channel, members: ['bot'] }],
        message: (_, id) => messages.find((message) => message.id === id),
        queryMessages: (id, options) => queryChannelMessages(id, messages, options),
      },
      inboxHistory: {
        list: () => ({
          items: [
            {
              sourceEventId: 'source-30',
              at: messages[30]!.at,
              kind: 'dm',
              sourceKind: 'human-message',
              state: 'handled',
              channelId: 'dm',
              snippet: 'Message 30',
            },
          ],
        }),
      },
      readDeliveries: async () => [
        {
          id: 'delivery-30',
          botSlug: 'bot',
          grantId: 'grant',
          grantRevision: 1,
          sourceEventId: 'source-30',
          text: 'Scoped delivery',
          state: 'provider-accepted',
          createdAt: messages[30]!.at,
        },
        {
          id: 'other-delivery',
          botSlug: 'bot',
          grantId: 'grant',
          grantRevision: 1,
          sourceEventId: 'other-source',
          text: 'Unrelated delivery',
          state: 'provider-accepted',
          createdAt: messages[30]!.at,
        },
      ],
      ownership: {
        rootsFor: (_slug, role) =>
          role === 'orchestrator'
            ? [
                {
                  sessionId: 'session',
                  botSlug: 'bot',
                  rootRole: 'orchestrator',
                  provenance: 'created',
                  parentSessionId: undefined,
                  cwdReference: undefined,
                  createdAt: '',
                },
              ]
            : reusedAssignment
              ? [
                  {
                    sessionId: 'assignment',
                    botSlug: 'bot',
                    rootRole: 'assignment',
                    provenance: 'created',
                    parentSessionId: undefined,
                    cwdReference: undefined,
                    createdAt: '',
                  },
                ]
              : [],
        descendantsOf: () => [],
      },
      botName: () => 'Test',
      readSession: async (id) =>
        id === 'assignment'
          ? [
              { type: 'turn/start', time: 1_700_000_040_000, data: {} },
              { type: 'turn/end', time: 1_700_000_050_000, data: {} },
            ]
          : [
              { type: 'turn/start', time: 1_700_000_000_000, data: {} },
              { type: 'turn/end', time: 1_700_000_005_000, data: {} },
              {
                type: 'user/message',
                time: 1_700_000_031_000,
                data: {
                  content: [
                    { type: 'text', text: '[Human DM]\nChannel: dm\nMessage ID: m30\nMessage 30' },
                  ],
                },
              },
              { type: 'turn/start', time: 1_700_000_032_000, data: {} },
              {
                type: 'tool/call',
                time: 1_700_000_033_000,
                data: { name: 'test', arguments: { token: 'private-credential' } },
              },
              ...(reusedAssignment
                ? [
                    {
                      type: 'tool/call',
                      time: 1_700_000_034_000,
                      data: {
                        name: 'send_assignment_request',
                        arguments: JSON.stringify({ session_id: 'assignment', text: 'Continue' }),
                      },
                    },
                  ]
                : []),
              { type: 'turn/end', time: 1_700_000_035_000, data: {} },
            ],
      environment: { version: 'test', platform: 'test', arch: 'test', node: 'test' },
    },
    readTimeline: (human, id, request) => pageChannelTimeline(id, messages, request),
    homes: [],
    ...(submit ? { submit } : {}),
  });
  const post = (action: string, body: unknown) =>
    handler(
      new Request(`${base}/${action}`, {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json' },
      }),
    );
  return { messages, post, handler };
}
