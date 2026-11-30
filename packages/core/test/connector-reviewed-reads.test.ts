import { describe, expect, it } from 'vitest';

import type { ComposioClient } from '../src/connectors/composio.js';
import { ConnectorService } from '../src/connectors/service.js';
import { createConnectorStore } from '../src/connectors/store.js';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { connectorCatalogFor } from '../src/features/connectors/plugin.js';
import { createTempRoot } from './helpers.js';

function setup(client: Partial<ComposioClient> = {}) {
  const owner = mountOperationalDatabase({
    dshHome: createTempRoot('botharness-connector-reads-'),
    schemaPlan: BOT_HARNESS_SCHEMA_PLAN,
  });
  const store = createConnectorStore(attachOperationalModule(owner, 'connectors'));
  const records = new Map<string, unknown>();
  const service = new ConnectorService({
    store,
    credentials: () =>
      ({
        readRecord: async (key: string) => records.get(key),
        modifyRecord: async (key: string, change: (current: unknown) => Promise<unknown>) => {
          records.set(key, await change(records.get(key)));
        },
        deleteRecord: async (key: string) => {
          records.delete(key);
        },
      }) as never,
    client: { verify: async () => undefined, ...client } as ComposioClient,
  });
  return { owner, store, service };
}

describe('Composio sessions after a failed mount', () => {
  it('forgets only the failed session, so the next one is new', async () => {
    let made = 0;
    const { owner, store, service } = setup({
      session: async () => ({ sessionId: 's', url: `https://backend.composio.dev/${++made}` }),
    });
    try {
      await service.setKey('ak_test_key_1234');
      const account = store.createAccount({
        service: 'gmail',
        label: 'Work',
        externalId: 'ca_work',
      });
      store.updateAccount(account.accountId, { status: 'active' });
      service.grant('ada', account.accountId, 'read');
      service.grant('bea', account.accountId, 'read');
      const ada = await service.session('ada');
      const bea = await service.session('bea');
      await service.forgetSession('https://backend.composio.dev/other');
      expect((await service.session('ada'))?.url).toBe(ada?.url);
      await service.forgetSession(ada!.url);
      await service.forgetSession(ada!.url);
      const next = await service.session('ada');
      expect(next?.url).not.toBe(ada?.url);
      expect(next?.signature).toBe(ada?.signature);
      expect((await service.session('bea'))?.url).toBe(bea?.url);
      await service.forgetSession(ada!.url);
      expect((await service.session('ada'))?.url).toBe(next?.url);
      expect(made).toBe(3);
    } finally {
      owner.close();
    }
  });
});

describe('apps without reviewed reads', () => {
  it('says so in the catalog for an app to connect, to request and already granted', async () => {
    const { owner, store, service } = setup();
    try {
      await service.setKey('ak_test_key_1234');
      const add = (app: string) => {
        const account = store.createAccount({ service: app, label: app, externalId: `ca_${app}` });
        store.updateAccount(account.accountId, { status: 'active' });
        return account.accountId;
      };
      const apps = [
        { service: 'stripe', name: 'Stripe', summary: 'Payments', featured: false },
        { service: 'gmail', name: 'Gmail', summary: 'Mail', featured: true },
      ];
      const catalog = () => connectorCatalogFor(service, 'ada', true, undefined, apps);
      const summaries = Object.fromEntries(
        catalog().catalog.map((entry) => [entry.service, entry.summary]),
      );
      expect(summaries['stripe']).toContain('Payments Tobs has no reviewed reads for Stripe');
      expect(summaries['gmail']).toBe('Mail');
      for (const summary of Object.entries(summaries))
        expect(summary[1].includes('reviewed reads'), summary[0]).toBe(summary[0] === 'stripe');
      expect(catalog().next).not.toContain('reviewed reads');
      const gmail = add('gmail');
      expect(catalog().next).not.toContain('reviewed reads');
      const stripe = add('stripe');
      expect(catalog().next).toContain('no reviewed reads for');
      service.grant('ada', gmail, 'read');
      service.grant('ada', stripe, 'read');
      expect(catalog().next).toContain('do not request Write access unless the user chooses it');
    } finally {
      owner.close();
    }
  });
});
