import { approvalSummaryTool } from '@botharness/host-client/requests';
import { connectorPreviewSubject } from '@botharness/host-client/shared/connector-action';
import { toolDisplayName } from '@botharness/host-client/shared/host-place';

import { t } from '../strings';

export function approvalAsk(summary: string): string | undefined {
  const tool = approvalSummaryTool(summary);
  if (tool === undefined) return undefined;
  if (tool === 'im_connect' || connectorPreviewSubject(tool) !== undefined)
    return t.approvalPreview(tool);
  return tool === 'browser_open' ? t.scene.open.here : t.runTool(toolDisplayName(tool));
}
