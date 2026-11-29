import { describe, expect, it } from 'vitest';
import { runConnectorCommand } from '../src/cli/cli-connectors.js';

describe('deepseekbot connector commands', () => {
  const run = async (command: string, rest: string[], values = {}, stdin = '') => {
    const calls: Array<[string, Record<string, unknown>]> = [];
    await runConnectorCommand(
      command as never,
      rest,
      values,
      { readStdin: async () => stdin },
      async () => async (method, payload) => {
        calls.push([method, payload]);
        return {};
      },
    );
    return calls;
  };

  it('maps commands to bridge methods and reads the key from stdin', async () => {
    expect(await run('connectors', [])).toEqual([['connectors', {}]]);
    expect(await run('connector-key-set', [], { 'key-stdin': true }, 'ak_live_1\n')).toEqual([
      ['connectorKeySet', { apiKey: 'ak_live_1' }],
    ]);
    expect(await run('connector-connect', ['gmail'], { label: 'Work' })).toEqual([
      ['connectorConnect', { service: 'gmail', label: 'Work' }],
    ]);
    expect(await run('connector-grant', ['ada', 'acc'], { access: 'none' })).toEqual([
      ['connectorGrantSet', { slug: 'ada', accountId: 'acc', access: null }],
    ]);
    expect(await run('connector-remove', ['acc'], { confirm: true })).toEqual([
      ['connectorAccountRemove', { accountId: 'acc' }],
    ]);
    expect(await run('bot-connectors', ['ada'])).toEqual([['botConnectors', { slug: 'ada' }]]);
    expect(await run('connector-search', ['crm'], { cursor: 'c2' })).toEqual([
      ['connectorSearch', { query: 'crm', cursor: 'c2' }],
    ]);
    expect(await run('connector-search', [])).toEqual([['connectorSearch', { query: '' }]]);
    expect(await run('connector-catalog', [], { bot: 'ada', search: 'Gmail' })).toEqual([
      ['connectorCatalog', { slug: 'ada', query: 'Gmail' }],
    ]);
    expect(await run('connector-grant', ['ada', 'acc'], { explain: true })).toEqual([
      ['connectorGrantExplain', { slug: 'ada', accountId: 'acc' }],
    ]);
    expect(
      await run('connector-request-decide', ['dm-ada', 'message-1'], { choice: 'once' }),
    ).toEqual([
      ['connectorRequestDecide', { channelId: 'dm-ada', messageId: 'message-1', choice: 'once' }],
    ]);
  });

  it('refuses a key on the command line, a missing access and an unconfirmed removal', async () => {
    await expect(run('connector-key-set', ['ak_live_1'])).rejects.toThrow('no positional');
    await expect(run('connector-key-set', [])).rejects.toThrow('--key-stdin');
    await expect(run('connector-grant', ['ada', 'acc'])).rejects.toThrow('--access');
    await expect(run('connector-remove', ['acc'])).rejects.toThrow('--confirm');
    await expect(run('connector-key-clear', [])).rejects.toThrow('--confirm');
  });
});
