import type { ToolEffects } from '../../core/src/workspaces/tool-effects';
import type { ConnectorRequestOrigin } from './wire';

export interface ToolApprovalRequestCard {
  effects?: ToolEffects;
  toolName: string;
  role: 'orchestrator' | 'assignment';
  cwd: string;
  input: string;
  allowAlways?: boolean;
  connectorRequest?: unknown;
  connectorRequestOrigin?: ConnectorRequestOrigin;
  connectorAction?: unknown;
  browserApproval?: unknown;
  connectorRule?: unknown;
  connectorRuleOff?: unknown;
}
