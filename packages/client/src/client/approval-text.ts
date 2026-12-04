import { approvalSummaryTool } from '@botharness/host-client/requests';
import { connectorPreviewSubject } from '@botharness/host-client/shared/connector-action';
import { connectorActionApps } from '@botharness/host-protocol/connector-action';
import { connectorRequestView } from '@botharness/host-client/shared/connector-request';
import { botCreateArgs } from './bot-create-approval.js';
import type { BotHarnessTranslate } from './locale.js';
import type { ChannelMessage } from './store.js';

function connectorText(
  request: NonNullable<ChannelMessage['toolApprovalRequest']>,
  t: BotHarnessTranslate,
): string | undefined {
  if (request.connectorAction?.unavailable === true) return t('approval.preview.useApp');
  if (request.connectorAction !== undefined)
    return t('approval.preview.use', {
      name: connectorActionApps(request.connectorAction).join(t('approval.preview.join')),
    });
  const asked = connectorRequestView(request);
  if (asked === undefined) return undefined;
  if (asked.name === '') return t('approval.preview.useApp');
  return t(asked.account === undefined ? 'approval.preview.connect' : 'approval.preview.use', {
    name: asked.name,
  });
}

export function toolApprovalText(
  message: Pick<ChannelMessage, 'toolApprovalRequest' | 'toolApprovalDecision'>,
  t: BotHarnessTranslate,
): string | undefined {
  const request = message.toolApprovalRequest;
  if (request !== undefined) {
    const created =
      request.toolName === 'bot_create' || request.toolName === 'deepseekbot create'
        ? botCreateArgs(request.input)
        : undefined;
    return created === undefined
      ? (connectorText(request, t) ?? t('approval.requestPreview', { tool: request.toolName }))
      : t('approval.botCreate.summary', { name: created.displayName });
  }
  const outcome = message.toolApprovalDecision?.outcome;
  if (outcome === undefined) return undefined;
  return t(
    outcome === 'rejected'
      ? 'approval.rejected'
      : outcome === 'allowed-once'
        ? 'approval.approved'
        : 'approval.ruleSaved',
  );
}

export function approvalSummaryText(
  item: { kind: string; summary: string },
  t: BotHarnessTranslate,
): string {
  const tool = item.kind === 'tool-approval' ? approvalSummaryTool(item.summary) : undefined;
  if (tool === 'browser_open') return t('approval.browser.open');
  const app = tool === undefined ? undefined : connectorPreviewSubject(tool);
  if (app === undefined) return item.summary;
  return app === '' ? t('approval.preview.useApp') : t('approval.preview.use', { name: app });
}

export function toolApprovalReplyPreview(
  message: Pick<ChannelMessage, 'toolApprovalDecision'>,
  body: string,
  t: BotHarnessTranslate,
): string {
  return message.toolApprovalDecision === undefined ? body : t('approval.requestTitle');
}
