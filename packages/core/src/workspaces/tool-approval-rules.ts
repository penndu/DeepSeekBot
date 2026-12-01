import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  matchesShellPrefix,
  MAX_SHELL_PREFIX_PATTERNS,
  parseShellApprovalCommand,
  parseShellPrefix,
  shellApprovalInput,
  shellExactOptions,
  shellPrefixScope,
} from './shell-approval-prefix.js';
import type { OperationalDatabaseModulePort } from '../database/owner.js';
import { parseToolApprovalActor, type ToolApprovalActor } from './tool-approval-actor.js';
import type { ConnectorRuleName } from '@botharness/host-protocol/connector-rule';
import { connectorRuleName, isConnectorRule } from './connector-approval-rules.js';

export type ToolRuleKind = 'exact' | 'tool' | 'all-opaque' | 'secret-cli' | 'prefix';

export function secretCliKind(input: string): string | undefined {
  let args: unknown;
  try {
    args = JSON.parse(input);
  } catch {
    return undefined;
  }
  if (typeof args !== 'object' || args === null) return undefined;
  const { program, account, env } = args as { program?: unknown; account?: unknown; env?: unknown };
  if (typeof program !== 'string' || typeof account !== 'string' || !Array.isArray(env))
    return undefined;
  const names: string[] = [];
  for (const entry of env) {
    const name = (entry as { name?: unknown } | null)?.name;
    if (typeof name !== 'string') return undefined;
    names.push(name);
  }
  return JSON.stringify({ program, account, env: [...new Set(names)].sort() });
}
export interface ToolApprovalRule {
  id: string;
  botSlug: string;
  role: 'orchestrator' | 'assignment';
  scopeKey: string;
  kind: ToolRuleKind;
  toolName: string;
  input: string;
  createdAt: string;
  revokedAt?: string;
  externalCreator?: ToolApprovalActor;
  autoApprovedCount: number;
  connector?: ConnectorRuleName;
}
interface RuleRow {
  id: string;
  bot_slug: string;
  role: ToolApprovalRule['role'];
  scope_key: string;
  kind: ToolRuleKind;
  tool_name: string;
  input: string;
  created_at: string;
  revoked_at: string | null;
  external_creator: string | null;
  auto_approved_count: number;
}
function record(row: RuleRow): ToolApprovalRule {
  const externalCreator =
    row.external_creator === null
      ? undefined
      : parseToolApprovalActor(JSON.parse(row.external_creator));
  if (row.external_creator !== null && !externalCreator)
    throw new Error('External tool approval rule creator is invalid');
  const connector = connectorRuleName({ toolName: row.tool_name, input: row.input });
  return {
    id: row.id,
    botSlug: row.bot_slug,
    role: row.role,
    scopeKey: row.scope_key,
    kind: row.kind,
    toolName: row.tool_name,
    input: row.input,
    createdAt: row.created_at,
    autoApprovedCount: row.auto_approved_count,
    ...(row.revoked_at === null ? {} : { revokedAt: row.revoked_at }),
    ...(externalCreator ? { externalCreator } : {}),
    ...(connector ? { connector } : {}),
  };
}
type RuleMatch = Pick<ToolApprovalRule, 'botSlug' | 'role' | 'scopeKey' | 'toolName' | 'input'> & {
  externalDecision?: 'operation' | 'web-only' | 'each-use';
  explicitOnly?: boolean;
};
type RuleInput = Pick<
  ToolApprovalRule,
  'botSlug' | 'role' | 'scopeKey' | 'kind' | 'toolName' | 'input' | 'externalCreator'
>;

function insertRule(db: DatabaseSync, row: ToolApprovalRule, active: boolean): void {
  db.prepare(
    `INSERT INTO tool_approval_rules
       (id, bot_slug, role, scope_key, kind, tool_name, input, created_at, active, external_creator)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.botSlug,
    row.role,
    row.scopeKey,
    row.kind,
    row.toolName,
    row.input,
    row.createdAt,
    active ? 1 : 0,
    row.externalCreator ? JSON.stringify(row.externalCreator) : null,
  );
}

function newRule(input: RuleInput): ToolApprovalRule {
  return { ...input, id: randomUUID(), createdAt: new Date().toISOString(), autoApprovedCount: 0 };
}

export interface ToolApprovalRuleStore {
  list(botSlug: string): ToolApprovalRule[];
  match(input: RuleMatch): ToolApprovalRule | undefined;
  matchPrefix(input: RuleMatch & { cwd: string }): ToolApprovalRule[] | undefined;
  recordAutoApproval(botSlug: string, id: string): void;
  createPending(input: RuleInput): ToolApprovalRule;
  preparePrefixes(
    input: Pick<RuleInput, 'botSlug' | 'role' | 'scopeKey' | 'toolName'> & { patterns: string[] },
  ): { rules: ToolApprovalRule[]; commit(connection: DatabaseSync): void };
  matchConnector(
    input: Pick<RuleInput, 'botSlug' | 'role' | 'scopeKey' | 'toolName'>,
  ): ToolApprovalRule | undefined;
  insertConnectors(connection: DatabaseSync, rules: Omit<RuleInput, 'kind'>[]): void;
  bindConnectorAuthority(live: (rule: ToolApprovalRule) => boolean): void;
  reconcileConnectors(): void;
  revokeConnectors(applies: (rule: ToolApprovalRule) => boolean): void;
  activate(botSlug: string, id: string): void;
  revoke(botSlug: string, id: string): ToolApprovalRule | undefined;
  reconcileExternal(botSlug: string): void;
}
export function createToolApprovalRuleStore(
  database: OperationalDatabaseModulePort,
  authorizeExternal?: (botSlug: string, creator: ToolApprovalActor) => boolean,
): ToolApprovalRuleStore {
  const authorized = (rule: ToolApprovalRule) => {
    if (!rule.externalCreator) return true;
    return authorizeExternal?.(rule.botSlug, rule.externalCreator) === true;
  };
  let connectorLive: ((rule: ToolApprovalRule) => boolean) | undefined;
  const liveConnector = (rule: ToolApprovalRule): boolean => {
    try {
      return connectorLive?.(rule) !== false;
    } catch {
      return false;
    }
  };
  const readConnector = (row: RuleRow): ToolApprovalRule | undefined => {
    try {
      return record(row);
    } catch {
      return undefined;
    }
  };
  const endConnector = ({ id }: RuleRow): void => {
    database.transaction(
      (connection) => {
        connection
          .prepare(
            'UPDATE tool_approval_rules SET revoked_at = ?, external_creator = NULL WHERE id = ? AND revoked_at IS NULL',
          )
          .run(new Date().toISOString(), id);
      },
      ['tool-approval-rules'],
    );
  };
  const store: ToolApprovalRuleStore = {
    list(botSlug) {
      store.reconcileConnectors();
      store.reconcileExternal(botSlug);
      const rows = database.read((connection) =>
        connection
          .prepare(
            'SELECT * FROM tool_approval_rules WHERE bot_slug = ? AND active = 1 ORDER BY created_at DESC, id',
          )
          .all(botSlug),
      ) as unknown as RuleRow[];
      return rows.map(record);
    },
    match(input) {
      if (isConnectorRule(input)) return undefined;
      const kind = input.toolName === 'secret_cli' ? secretCliKind(input.input) : undefined;
      if (input.toolName === 'secret_cli' && kind === undefined) return undefined;
      const rows = database.read((connection) =>
        kind !== undefined
          ? connection
              .prepare(
                `SELECT * FROM tool_approval_rules
         WHERE bot_slug = ? AND role = ? AND scope_key = ? AND active = 1 AND revoked_at IS NULL
           AND kind = 'secret-cli' AND tool_name = 'secret_cli' AND input = ?
         ORDER BY created_at DESC`,
              )
              .all(input.botSlug, input.role, input.scopeKey, kind)
          : connection
              .prepare(
                `SELECT * FROM tool_approval_rules
         WHERE bot_slug = ? AND role = ? AND scope_key = ? AND active = 1 AND revoked_at IS NULL
           AND ((kind = 'exact' AND tool_name = ? AND input = ?)
             OR (kind = 'tool' AND tool_name = ?) OR kind = 'all-opaque')
         ORDER BY CASE kind WHEN 'exact' THEN 0 ELSE 1 END, created_at DESC`,
              )
              .all(
                input.botSlug,
                input.role,
                input.scopeKey,
                input.toolName,
                input.input,
                input.toolName,
              ),
      ) as unknown as RuleRow[];
      for (const row of rows) {
        const rule = record(row);
        if (input.explicitOnly && rule.kind === 'all-opaque') continue;
        if (!authorized(rule)) {
          store.revoke(rule.botSlug, rule.id);
          continue;
        }
        if (rule.externalCreator && input.externalDecision === 'web-only') continue;
        return rule;
      }
      return undefined;
    },
    matchPrefix(input) {
      if (input.explicitOnly || input.externalDecision === 'each-use') return undefined;
      const args = shellApprovalInput(input.toolName, input.input);
      const scope = shellPrefixScope(input.scopeKey, input.cwd, args);
      if (!args || !scope) return undefined;
      const rows = database.read((connection) =>
        connection
          .prepare(
            `SELECT * FROM tool_approval_rules
           WHERE bot_slug = ? AND role = ? AND tool_name = ? AND active = 1 AND revoked_at IS NULL
             AND ((scope_key = ? AND kind = 'prefix') OR (scope_key = ? AND kind = 'exact'))
           ORDER BY created_at DESC, id`,
          )
          .all(input.botSlug, input.role, input.toolName, scope, input.scopeKey),
      ) as unknown as RuleRow[];
      if (!rows.some((row) => row.kind === 'prefix')) return undefined;
      const parts = parseShellApprovalCommand(args.command);
      if (!parts) return undefined;
      const options = shellExactOptions(args);
      const prefixes: { rule: ToolApprovalRule; pattern: ReturnType<typeof parseShellPrefix> }[] =
        [];
      const exact = new Map<string, ToolApprovalRule>();
      for (const row of rows) {
        const rule = record(row);
        if (!authorized(rule)) {
          store.revoke(rule.botSlug, rule.id);
          continue;
        }
        if (rule.externalCreator && input.externalDecision === 'web-only') continue;
        if (rule.kind === 'prefix') {
          prefixes.push({ rule, pattern: parseShellPrefix(rule.input) });
        } else {
          const saved = shellApprovalInput(rule.toolName, rule.input);
          if (saved && shellExactOptions(saved) === options && !exact.has(saved.command.trim()))
            exact.set(saved.command.trim(), rule);
        }
      }
      const matched = new Map<string, ToolApprovalRule>();
      for (const part of parts) {
        const rule =
          prefixes.find(({ pattern }) => matchesShellPrefix(part, pattern))?.rule ??
          exact.get(part.text);
        if (!rule) return undefined;
        matched.set(rule.id, rule);
      }
      const rules = [...matched.values()];
      return rules.some((rule) => rule.kind === 'prefix') ? rules : undefined;
    },
    recordAutoApproval(botSlug, id) {
      database.transaction(
        (connection) => {
          connection
            .prepare(
              'UPDATE tool_approval_rules SET auto_approved_count = auto_approved_count + 1 WHERE bot_slug = ? AND id = ?',
            )
            .run(botSlug, id);
        },
        ['tool-approval-rules'],
      );
    },
    createPending(input) {
      if (input.externalCreator && !parseToolApprovalActor(input.externalCreator))
        throw new Error('External tool approval rule creator is invalid');
      if (input.kind === 'prefix')
        throw new Error('Shell prefixes require a pending Shell decision');
      const row = newRule(input);
      if (!authorized(row)) throw new Error('External tool approval rule creator is unavailable');
      database.transaction(
        (connection) => insertRule(connection, row, false),
        ['tool-approval-rules'],
      );
      return row;
    },
    preparePrefixes({ patterns, ...scope }) {
      if (
        patterns.length === 0 ||
        patterns.length > MAX_SHELL_PREFIX_PATTERNS ||
        patterns.some((pattern) => !parseShellPrefix(pattern).ok)
      )
        throw new Error('Invalid Shell prefix rules');
      const rules = [...new Set(patterns)].map((input) =>
        newRule({ ...scope, kind: 'prefix', input }),
      );
      return {
        rules,
        commit(connection) {
          for (const rule of rules) insertRule(connection, rule, true);
        },
      };
    },
    matchConnector({ botSlug, role, scopeKey, toolName }) {
      if (!isConnectorRule({ toolName })) return undefined;
      const rows = database.read((connection) =>
        connection
          .prepare(
            `SELECT * FROM tool_approval_rules
           WHERE bot_slug = ? AND role = ? AND scope_key = ? AND active = 1 AND revoked_at IS NULL
             AND kind = 'exact' AND tool_name = ? AND external_creator IS NULL
           ORDER BY created_at DESC, id`,
          )
          .all(botSlug, role, scopeKey, toolName),
      ) as unknown as RuleRow[];
      for (const row of rows) {
        const rule = readConnector(row);
        if (rule?.connector !== undefined && liveConnector(rule)) return rule;
        endConnector(row);
      }
      return undefined;
    },
    insertConnectors(connection, rules) {
      for (const input of rules) {
        const row = newRule({ ...input, kind: 'exact' });
        if (connectorRuleName(row) === undefined)
          throw new Error('Connector approval rule is invalid');
        const saved = connection
          .prepare(
            `SELECT 1 FROM tool_approval_rules
             WHERE bot_slug = ? AND role = ? AND scope_key = ? AND tool_name = ? AND kind = 'exact'
               AND active = 1 AND revoked_at IS NULL`,
          )
          .get(row.botSlug, row.role, row.scopeKey, row.toolName);
        if (saved === undefined) insertRule(connection, row, true);
      }
    },
    bindConnectorAuthority(live) {
      connectorLive = live;
    },
    reconcileConnectors() {
      store.revokeConnectors((rule) => !liveConnector(rule));
    },
    revokeConnectors(applies) {
      const rows = database.read((connection) =>
        connection
          .prepare(
            `SELECT * FROM tool_approval_rules
           WHERE kind = 'exact' AND tool_name LIKE 'connector:%' AND active = 1 AND revoked_at IS NULL`,
          )
          .all(),
      ) as unknown as RuleRow[];
      for (const row of rows) {
        const rule = readConnector(row);
        if (rule === undefined || applies(rule)) endConnector(row);
      }
    },
    activate(botSlug, id) {
      const row = database.read((db) =>
        db
          .prepare('SELECT * FROM tool_approval_rules WHERE bot_slug = ? AND id = ?')
          .get(botSlug, id),
      ) as RuleRow | undefined;
      if (!row || !authorized(record(row))) {
        store.revoke(botSlug, id);
        throw new Error('External tool approval rule creator is unavailable');
      }
      database.transaction(
        (connection) => {
          const result = connection
            .prepare(
              'UPDATE tool_approval_rules SET active = 1 WHERE bot_slug = ? AND id = ? AND revoked_at IS NULL',
            )
            .run(botSlug, id);
          if (result.changes !== 1) throw new Error('Tool approval rule is unavailable');
        },
        ['tool-approval-rules'],
      );
    },
    revoke(botSlug, id) {
      return database.transaction(
        (connection) => {
          connection
            .prepare(
              'UPDATE tool_approval_rules SET revoked_at = COALESCE(revoked_at, ?) WHERE bot_slug = ? AND id = ?',
            )
            .run(new Date().toISOString(), botSlug, id);
          const row = connection
            .prepare('SELECT * FROM tool_approval_rules WHERE bot_slug = ? AND id = ?')
            .get(botSlug, id) as RuleRow | undefined;
          return row === undefined ? undefined : record(row);
        },
        ['tool-approval-rules'],
      );
    },
    reconcileExternal(botSlug) {
      const rows = database.read((db) =>
        db
          .prepare(
            'SELECT * FROM tool_approval_rules WHERE bot_slug = ? AND external_creator IS NOT NULL AND revoked_at IS NULL',
          )
          .all(botSlug),
      ) as unknown as RuleRow[];
      for (const row of rows) if (!authorized(record(row))) store.revoke(botSlug, row.id);
    },
  };
  return store;
}
