import type { NamedEngineAccount } from '@botharness/host-protocol/subscription-engine';

import type { EngineHostAccounts } from './engine-host-accounts.js';
import {
  type EngineChoice,
  type EngineId,
  type EngineRefusal,
  MemberEnginePolicyRefusal,
} from './engine-session.js';

export abstract class EngineHostOperations {
  protected abstract accountOperations(): EngineHostAccounts;
  protected abstract memberEngineBlocked(botSlug: string): boolean;

  accounts(includeEmail = false) {
    return this.accountOperations().accounts(includeEmail);
  }
  refreshQuota(id: string) {
    return this.accountOperations().refreshQuota(id);
  }
  resolveAccount(engine: EngineId, id?: string): NamedEngineAccount {
    return this.accountOperations().resolveAccount(engine, id);
  }
  target(id: string): NamedEngineAccount {
    return this.accountOperations().target(id);
  }
  addAccount(engine: EngineId, name: string, revision: number) {
    return this.accountOperations().addAccount(engine, name, revision);
  }
  renameAccount(id: string, name: string, revision: number) {
    return this.accountOperations().renameAccount(id, name, revision);
  }
  removeAccount(id: string, revision: number) {
    return this.accountOperations().removeAccount(id, revision);
  }
  status(target?: string, allowed?: (accountId: string) => boolean) {
    return this.accountOperations().status(target, allowed);
  }
  login(engine: EngineId, id?: string, mode?: 'device-auth') {
    return this.accountOperations().login(engine, id, mode);
  }

  deviceLoginStatus(id: string, attemptId: string) {
    return this.accountOperations().deviceLoginStatus(id, attemptId);
  }

  cancelLogin(id: string, attemptId?: string) {
    return this.accountOperations().cancelLogin(id, attemptId);
  }
  submitClaudeCode(id: string, code: string) {
    return this.accountOperations().submitClaudeCode(id, code);
  }
  models(engine: EngineId, id?: string) {
    return this.accountOperations().models(engine, id);
  }
  validateChoice(engine: EngineId, choice: EngineChoice) {
    return this.accountOperations().validateChoice(engine, choice);
  }
  limit(engine: EngineId, id?: string) {
    return this.accountOperations().limit(engine, id);
  }
  quota(engine: EngineId, id?: string) {
    return this.accountOperations().quota(engine, id);
  }

  memberEngineFailure(botSlug: string): EngineRefusal | undefined {
    return this.memberEngineBlocked(botSlug) ? new MemberEnginePolicyRefusal() : undefined;
  }

  assertMemberEngineAllowed(botSlug: string): void {
    const refusal = this.memberEngineFailure(botSlug);
    if (refusal !== undefined) throw refusal;
  }
}
