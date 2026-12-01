import type { Context } from '@deepseek-ai/cordis';

import { ConnectorService } from '../../connectors/service.js';
import { createConnectorStore } from '../../connectors/store.js';
import { attachOperationalModule } from '../../database/owner.js';
import type { FeatureContribution } from '../../kernel/feature-contribution.js';
import type { BotHarnessCore } from '../../plugin-types.js';
import { createConnectorsBridgeMethods } from './methods.js';
import { engineConnectorTools } from './engine-tools.js';
import { googleDirectToolDefinitions } from './google-tools.js';
import { connectorCallback, connectorCatalogDirectTool, mountConnectors } from './plugin.js';
import { imConnectDirectTool } from './im-connect-tool.js';
import { installConnectorRules } from './approval-rules.js';
import { connectorsRpc } from './rpc.js';

export interface ConnectorsBridgeContext {
  deps: Parameters<typeof createConnectorsBridgeMethods>[0];
  isHostOwner: Parameters<typeof createConnectorsBridgeMethods>[1];
  human: Parameters<typeof createConnectorsBridgeMethods>[2];
}

function mountHostResources(
  ctx: Context,
  core: BotHarnessCore,
  { toolApproval }: { toolApproval: NonNullable<Parameters<typeof mountConnectors>[4]> },
) {
  if (core.operationalDatabase.mode !== 'ready') return;
  const callback = connectorCallback(core.team.publicOrigins);
  const connectors = new ConnectorService({
    store: createConnectorStore(attachOperationalModule(core.operationalDatabase, 'connectors')),
    credentials: () => ctx.get('credentials'),
    log: (phase, fields) => ctx.logger.info('connectors %j', { phase, ...fields }),
    redirectUri: callback.url,
    google: { redirectUri: callback.googleUrl },
  });
  core.connectors = connectors;
  ctx.effect(() => installConnectorRules(core, connectors), 'botharness: connector approval rules');
  mountConnectors(ctx, core, connectors, callback, toolApproval, core);
  ctx.effect(
    () => core.contributeEngineTools(engineConnectorTools(connectors, toolApproval)),
    'botharness: engine App connections',
  );
}

export function createConnectorsContribution() {
  return {
    id: 'connectors',
    bridgeMethods: ({ deps, isHostOwner, human }) =>
      createConnectorsBridgeMethods(deps, isHostOwner, human),
    rpc: connectorsRpc,
    directTools: [
      connectorCatalogDirectTool,
      imConnectDirectTool,
      ...googleDirectToolDefinitions(),
    ],
    promptSections: () => [
      {
        placement: 'system',
        name: 'botharness:external-connection-setup',
        order: 10_352,
        text: 'Setting up QQ, WeChat, Feishu/Lark, Discord or Slack is account configuration. Use connector_catalog with the Human’s words. For a how-to question, answer with its three steps. For an explicit setup request, call im_connect from the Owner’s private chat. Keep the work in this conversation and use the Owner’s private form for authorization. For QQ, open Settings › IM Bots › QQ, scan to create a bot or authorize an existing app, then add and @mention the bot in the intended group. 中文：接入 QQ、微信、飞书等属于配置。先用 connector_catalog 搜索；问怎么接就给三步，明确要求接入时就用 im_connect。QQ 三步：打开设置 → IM 机器人 → QQ，扫码创建或手动授权，再把 Bot 加入目标群并 @它。不要索要聊天里的密钥、猜协议或写代码。',
      },
    ],
    host: { mountHostResources },
  } satisfies FeatureContribution<
    ConnectorsBridgeContext,
    never,
    { mountHostResources: typeof mountHostResources }
  >;
}
