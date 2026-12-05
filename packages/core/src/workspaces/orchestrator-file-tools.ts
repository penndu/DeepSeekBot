import { AsyncLocalStorage } from 'node:async_hooks';
import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { SandboxPolicyService } from '@deepseek-ai/dsh-sandbox-policy';
import type { ShellExecutor } from '@deepseek-ai/dsh-shell';
import * as fileTools from '@deepseek-ai/dsh-tool-fs';
import * as bashTools from '@deepseek-ai/dsh-tool-bash';
import * as pwshTools from '@deepseek-ai/dsh-tool-pwsh';
import { NATIVE_FILE_TOOL_NAMES } from './grant-native-tools.js';

import { ACTIVE_FIBER_STATE } from '../kernel/cordis-fiber-state.js';

export interface DshAgentPresetHost {
  mount(agentCtx: Context, id?: string): Promise<unknown>;
  presetForSession?(session: Agent['session']): string | null | undefined;
  composedPreset?(agentCtx: Context): string | undefined;
  serviceFor?(agent: Agent, name: string): unknown;
}

type Policy = ReturnType<SandboxPolicyService['resolve']>;

const NATIVE_SHELL_TOOLS = { bash: bashTools, pwsh: pwshTools } as const;
type NativeShellToolName = keyof typeof NATIVE_SHELL_TOOLS;

export function presetShells(agentCtx: Context, agent: Agent): NativeShellToolName[] {
  const tools = agentCtx.get('tools') as
    | {
        get?(name: string, agent: Agent): unknown;
        schemas?(agent: Agent): readonly { name: string }[];
      }
    | undefined;
  const names = Object.keys(NATIVE_SHELL_TOOLS) as NativeShellToolName[];
  const lookup = tools?.get;
  if (typeof lookup === 'function')
    return names.filter((name) => lookup.call(tools, name, agent) !== undefined);
  const visible = tools?.schemas?.(agent) ?? [];
  return names.filter((name) => visible.some((tool) => tool.name === name));
}

export function pluginShellTools(ctx: Context, shells: readonly NativeShellToolName[]) {
  return shells.map((name) =>
    ctx.plugin(NATIVE_SHELL_TOOLS[name], {
      enableRunInBackground: false,
      promoteOnTimeout: false,
    }),
  );
}

export async function installOrchestratorFileTools(
  agentCtx: Context,
  agent: Agent,
  presets: DshAgentPresetHost | undefined,
  rootFor: (name: string, args: unknown) => string,
  shellFor?: (ctx: Context, shell: ShellExecutor) => ShellExecutor,
): Promise<() => Promise<void>> {
  const base = agentCtx.get('sandboxPolicy');
  const fs = presets?.serviceFor?.(agent, 'fs') ?? agentCtx.get('fs');
  const shell = (presets?.serviceFor?.(agent, 'shell') ?? agentCtx.get('shell')) as
    | ShellExecutor
    | undefined;
  if (base === undefined || fs === undefined || shell === undefined)
    throw new Error('Orchestrator native filesystem, Shell and Policy Providers are required');
  const shells = presetShells(agentCtx, agent);
  const callPolicy = new AsyncLocalStorage<Policy>();
  let scoped = agentCtx.isolate('sandboxPolicy').isolate('fs').isolate('shell');
  if (scoped.get('workingDirectory') === undefined) scoped = scoped.isolate('workingDirectory');
  const fiber = scoped.plugin({
    name: 'botharness-orchestrator-file-tools',
    apply(ctx: Context) {
      if (ctx.get('workingDirectory') === undefined)
        ctx.provide('workingDirectory', {
          async ensure(caller: Agent, signal?: AbortSignal) {
            signal?.throwIfAborted();
            const cwd = caller.session.header.cwd;
            if (cwd === undefined) throw new Error('DSH Session working directory is unavailable');
            return cwd;
          },
        });
      ctx.provide('fs', fs);
      if (shellFor === undefined) ctx.provide('shell', shell);
      else shellFor(ctx, shell);
      ctx.provide('sandboxPolicy', {
        defaultMode: base.defaultMode,
        workspaceRoot: base.workspaceRoot,
        overrideOf: (session: Parameters<SandboxPolicyService['overrideOf']>[0]) =>
          base.overrideOf(session),
        resolve(request: Parameters<SandboxPolicyService['resolve']>[0]) {
          const policy = base.resolve(request);
          const current = callPolicy.getStore();
          return current === undefined || request?.session !== agent.session
            ? policy
            : { ...policy, workspaceRoot: current.workspaceRoot };
        },
      });
      ctx.on('tools/execute', (execution, next) => {
        if (
          execution.agent !== agent ||
          (!(shells as string[]).includes(execution.name) &&
            !NATIVE_FILE_TOOL_NAMES.has(execution.name))
        )
          return next();
        if (base.resolve({ session: agent.session }).mode === 'danger-full-access') return next();
        const workspaceRoot = rootFor(execution.name, execution.arguments);
        return callPolicy.run({ ...base.resolve({ session: agent.session }), workspaceRoot }, next);
      });
    },
  });
  try {
    await fiber.await();
    const files = fiber.ctx.plugin(fileTools, {});
    const shellFibers = pluginShellTools(fiber.ctx, shells);
    await files.await();
    for (const shellFiber of shellFibers) await shellFiber.await();
    if (
      files.state !== ACTIVE_FIBER_STATE ||
      shellFibers.some((shellFiber) => shellFiber.state !== ACTIVE_FIBER_STATE)
    )
      throw new Error('Orchestrator native Tools failed to activate');
  } catch (error) {
    await fiber.dispose();
    throw error;
  }
  return () => fiber.dispose();
}
