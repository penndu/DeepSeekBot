import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  classifyRunnerFailure,
  isRunnerSpawnFailure,
  matchesSignature,
} from '@deepseek-ai/dsh-sandbox';
import { describe, expect, it } from 'vitest';

import {
  bwrapArgs,
  confinedArgv,
  ENV_SCRUB,
  NETWORK_RULES,
  NETWORK_RUNNER,
  probeConfinement,
  type ConfinementStatus,
} from '../src/execution/linux-confinement.js';
import {
  confineMemberCommand,
  memberExecutionPlan,
  type ConfinementCore,
} from '../src/execution/member-confinement.js';
import {
  nodeShellReachHost,
  SECRET_ENV_PATTERN,
  secretEnvNames,
  type ShellReach,
} from '../src/execution/shell-reach.js';

function memberFixture(root: string) {
  const dsh = join(root, 'dsh');
  const write = (path: string, text: string) => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, text);
  };
  const memoryAda = join(dsh, 'spaces', 'alice', 'bots', 'ada', 'memory');
  const alpha = join(root, 'work', 'alpha');
  write(join(memoryAda, 'note.md'), 'ada memory');
  write(join(alpha, 'readme.md'), 'alpha');
  const bots = [{ slug: 'ada', ownerHumanId: 'alice' }];
  const grant = {
    id: 'g-alpha',
    workspaceId: 'w-alpha',
    workspacePath: alpha,
    orchestratorWrite: true,
  };
  const core = {
    ownership: {
      resolve: (id: string) =>
        id === 'ada-chat'
          ? { sessionId: 'ada-chat', botSlug: 'ada', rootRole: 'orchestrator' as const }
          : undefined,
    },
    registry: {
      get: (slug: string) => bots.find((bot) => bot.slug === slug),
      list: () => bots,
      listHistorical: () => bots,
      memoryDirFor: (slug: string) => (slug === 'ada' ? memoryAda : undefined),
    },
    grants: {
      list: (slug: string) => (slug === 'ada' ? [grant] : []),
      requireActive: () => grant,
      availableWorkspaces: () => [
        { id: grant.workspaceId, path: grant.workspacePath, title: grant.id },
      ],
    },
    runtime: { getAssignment: () => undefined },
    attachments: { rootDir: join(dsh, 'attachments') },
    team: { ownerContext: () => ({ humanId: 'owner' }), enabled: () => true },
  } as unknown as ConfinementCore;
  return { core, dsh, alpha };
}

function linkTools(dir: string, names: readonly string[]) {
  for (const name of names) {
    const found = ['/usr/bin', '/bin', '/usr/sbin', '/sbin']
      .map((base) => join(base, name))
      .find((candidate) => existsSync(candidate));
    if (found !== undefined) symlinkSync(found, join(dir, name));
  }
}

const status: ConfinementStatus =
  process.platform === 'linux'
    ? await probeConfinement()
    : { enforcement: 'unavailable', filesystem: false, network: false, missing: ['linux'] };

describe('confinedArgv shape', () => {
  it.each([false, true])(
    'prefixes the launcher with env -u and /bin/sh ENV_SCRUB without bash (network=%s)',
    (network) => {
      const plan: ShellReach = {
        readable: ['/srv/a'],
        writable: [],
        hidden: ['/srv'],
        tools: [],
        home: '/srv/a/home',
        env: {
          set: { HOME: '/srv/a/home' },
          unset: ['BH_UNSET_A', 'DSH_DOTTED.KEY'],
          secretPattern: SECRET_ENV_PATTERN,
        },
        network: 'filtered',
      };
      const argv = ['/bin/echo', 'hello world'];
      const actual = confinedArgv(plan, 'read-only', argv, network);
      const inner = [
        'bwrap',
        ...bwrapArgs(plan, 'read-only', network),
        '--',
        '/bin/sh',
        '-c',
        ENV_SCRUB,
        'bh-scrub',
        SECRET_ENV_PATTERN,
        ...argv,
      ];
      const launcher = network
        ? ['/bin/sh', '-c', NETWORK_RUNNER, 'bh-confine', NETWORK_RULES, ...inner]
        : inner;
      expect(actual).toEqual([
        '/usr/bin/env',
        '-u',
        'DSH_DOTTED.KEY',
        '/bin/sh',
        '-c',
        ENV_SCRUB,
        'bh-scrub',
        SECRET_ENV_PATTERN,
        ...launcher,
      ]);
      expect(actual).not.toContain('/bin/bash');
    },
  );
});

describe.skipIf(process.platform !== 'linux')('confined launcher environment', () => {
  it.each([false, true])('scrubs before launch with network=%s', (network) => {
    const root = mkdtempSync(join(homedir(), '.cache', 'bh-launch-'));
    try {
      const launcher = join(root, network ? 'unshare' : 'bwrap');
      writeFileSync(
        launcher,
        '#!/bin/sh\n/usr/bin/env -0 | /usr/bin/cut -z -d= -f1 > "$BH_NAMES"\nprintf "%s" "${LC_ALL-__UNSET__}" > "$BH_LOCALE"\n',
        { mode: 0o700 },
      );
      if (network) {
        for (const tool of ['nft', 'slirp4netns']) {
          writeFileSync(join(root, tool), '#!/bin/sh\nexit 1\n', { mode: 0o700 });
        }
      }
      const namesFile = join(root, 'names');
      const localeFile = join(root, 'locale');
      const plan: ShellReach = {
        readable: [],
        writable: [],
        hidden: [],
        tools: [],
        home: root,
        env: { unset: ['BH_PLAN_UNSET'], set: {}, secretPattern: SECRET_ENV_PATTERN },
        network: 'filtered',
      };
      const env = {
        PATH: `${root}:/usr/bin:/bin`,
        LC_ALL: 'tr_TR.UTF-8',
        BH_NAMES: namesFile,
        BH_LOCALE: localeFile,
        BH_PLAN_UNSET: 'synthetic-plan-value',
        BH_PLAIN: 'synthetic-plain-value',
        DEEPSEEKBOT_AGENT_TOKEN: 'synthetic-agent-value',
        DEEPSEEKBOT_HOST: 'synthetic-host-value',
        DEEPSEEKBOT_HOST_TOKEN: 'synthetic-host-token-value',
        DSH_LATE: 'synthetic-dsh-value',
        bh_api_key_mixed: 'synthetic-mixed-case-value',
      };
      const [command = '', ...args] = confinedArgv(plan, 'read-only', ['/bin/true'], network);
      for (const value of Object.values(env)) expect(args.join('\0')).not.toContain(value);
      spawnSync(command, args, { env, timeout: 10_000, shell: false, windowsHide: true });
      const names = readFileSync(namesFile, 'utf8').split('\0').filter(Boolean);
      expect(names).toContain('BH_PLAIN');
      expect(names).toContain('BH_PLAN_UNSET');
      expect(secretEnvNames(Object.fromEntries(names.map((name) => [name, ''])))).toEqual([]);
      expect(readFileSync(localeFile, 'utf8')).toBe('tr_TR.UTF-8');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it.skipIf(!existsSync('/bin/bash'))('removes planned dotted secret names with Bash as sh', () => {
    const root = mkdtempSync(join(homedir(), '.cache', 'bh-nonident-'));
    try {
      const name = 'DSH_DOTTED.KEY';
      const env = { PATH: `${root}:/usr/bin:/bin`, [name]: 'synthetic' };
      const namesCommand = '/usr/bin/env -0 | /usr/bin/cut -z -d= -f1';
      const baseline = spawnSync('/bin/bash', ['--posix', '-c', namesCommand], {
        env,
        encoding: 'utf8',
        shell: false,
        windowsHide: true,
      });
      expect(baseline.status, baseline.stderr).toBe(0);
      expect(baseline.stdout.split('\0')).toContain(name);
      writeFileSync(join(root, 'bwrap'), `#!/bin/bash --posix\n${namesCommand}\n`, { mode: 0o700 });
      const f = memberFixture(root);
      const plan = memberExecutionPlan(f.core, f.dsh, 'ada-chat', {
        ...nodeShellReachHost,
        env,
      });
      if (plan.kind !== 'plan') throw new Error(plan.kind);
      expect(plan.plan.env.unset).toContain(name);
      const [command = '', ...args] = confinedArgv(plan.plan, 'read-only', ['/bin/true'], false);
      args.splice(args.indexOf('/bin/sh'), 1, '/bin/bash', '--posix');
      const result = spawnSync(command, args, {
        env,
        encoding: 'utf8',
        timeout: 10_000,
        shell: false,
        windowsHide: true,
      });
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout.split('\0')).not.toContain(name);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('preserves stdin, cwd, quoting, unset LC_ALL and SIGTERM delivery', async () => {
    const root = mkdtempSync(join(homedir(), '.cache', 'bh-pass-'));
    try {
      const plan: ShellReach = {
        readable: [],
        writable: [],
        hidden: [],
        tools: [],
        home: root,
        env: { unset: [], set: {}, secretPattern: SECRET_ENV_PATTERN },
        network: 'filtered',
      };
      writeFileSync(
        join(root, 'bwrap'),
        '#!/bin/sh\n' +
          'while [ "$#" -gt 0 ]; do [ "$1" = "--" ] && { shift; break; }; shift; done\n' +
          'shift 5\n' +
          'printf "cwd=%s|lc=%s|a1=%s|a2=%s|in=%s" "$(pwd)" "${LC_ALL-__UNSET__}" "$1" "$2" "$(cat)"\n',
        { mode: 0o700 },
      );
      const [cmd1 = '', ...args1] = confinedArgv(
        plan,
        'read-only',
        ["two words 'q'", '-flag $BH_PLAIN'],
        false,
      );
      const pass = spawnSync(cmd1, args1, {
        encoding: 'utf8',
        cwd: root,
        input: 'hello stdin',
        env: { PATH: `${root}:/usr/bin:/bin`, BH_PLAIN: 'plain' },
        timeout: 10_000,
        shell: false,
        windowsHide: true,
      });
      expect(pass.status, pass.stderr).toBe(0);
      expect(pass.stdout).toBe(
        `cwd=${root}|lc=__UNSET__|a1=two words 'q'|a2=-flag $BH_PLAIN|in=hello stdin`,
      );

      writeFileSync(
        join(root, 'bwrap'),
        "#!/bin/sh\ntrap 'echo got-term; exit 0' TERM\necho ready\nwhile :; do sleep 1; done\n",
      );
      chmodSync(join(root, 'bwrap'), 0o700);
      const [cmd2 = '', ...args2] = confinedArgv(plan, 'read-only', ['/bin/true'], false);
      const output = await new Promise<{ code: number | null; stdout: string }>(
        (resolve, reject) => {
          const child = spawn(cmd2, args2, {
            env: { PATH: `${root}:/usr/bin:/bin` },
            shell: false,
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          let stdout = '';
          child.stdout.setEncoding('utf8');
          child.stdout.on('data', (chunk: string) => {
            stdout += chunk;
            if (stdout.includes('ready')) child.kill('SIGTERM');
          });
          child.once('error', reject);
          child.once('close', (code) => resolve({ code, stdout }));
        },
      );
      expect(output.code).toBe(0);
      expect(output.stdout).toContain('got-term');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it.each([
    { network: false, available: true },
    { network: true, available: status.network },
  ])(
    'reports missing and failing bwrap as runner failures (network=$network)',
    async ({ network, available }) => {
      if (!available) return;
      const root = mkdtempSync(join(homedir(), '.cache', 'bh-bwrap-fail-'));
      try {
        const f = memberFixture(root);
        const planResult = memberExecutionPlan(f.core, f.dsh, 'ada-chat', {
          ...nodeShellReachHost,
          tmpdir: '/tmp',
          env: { PATH: '/usr/bin:/bin' },
        });
        if (planResult.kind !== 'plan') throw new Error(planResult.kind);
        const confined = confineMemberCommand(
          planResult.plan,
          ['/bin/true'],
          { mode: 'read-only', workspaceRoot: f.alpha, sessionId: 'ada-chat' },
          { enforcement: network ? 'full' : 'partial', filesystem: true, network, missing: [] },
        );

        const noBwrapBin = join(root, 'no-bwrap');
        mkdirSync(noBwrapBin);
        linkTools(noBwrapBin, [
          'env',
          'sed',
          'grep',
          'mktemp',
          'mkfifo',
          'readlink',
          'sleep',
          'rm',
          'kill',
          'unshare',
          'slirp4netns',
          'nft',
          'ip',
        ]);
        const missingEnv = { PATH: noBwrapBin, TMPDIR: root };
        const missing = spawnSync(confined.argv[0]!, confined.argv.slice(1), {
          encoding: 'utf8',
          env: missingEnv,
          timeout: 10_000,
          shell: false,
          windowsHide: true,
        });
        const mainInner = [
          'bwrap',
          ...bwrapArgs(planResult.plan, 'read-only', network),
          '--',
          '/bin/sh',
          '-c',
          ENV_SCRUB,
          'bh-scrub',
          planResult.plan.env.secretPattern,
          '/bin/true',
        ];
        const mainArgv = network
          ? ['/bin/sh', '-c', NETWORK_RUNNER, 'bh-confine', NETWORK_RULES, ...mainInner]
          : mainInner;
        const mainMissing = spawnSync(mainArgv[0]!, mainArgv.slice(1), {
          encoding: 'utf8',
          env: missingEnv,
          timeout: 10_000,
          shell: false,
          windowsHide: true,
        });
        const detected = (res: typeof missing, argv0: string) =>
          res.error !== undefined
            ? isRunnerSpawnFailure(res.error, argv0, f.alpha)
            : classifyRunnerFailure(res.status, res.stderr, confined.runnerFailureRules) !==
              undefined;
        expect(detected(missing, confined.argv[0]!)).toBe(true);
        expect(missing.status).toBe(127);
        expect(missing.stderr).toMatch(/bwrap: .*not found/iu);
        if (network) {
          expect(detected(mainMissing, mainArgv[0]!)).toBe(true);
          expect(missing.status).toBe(mainMissing.status);
          expect(mainMissing.stderr).toMatch(/bwrap: .*not found/iu);
        } else {
          expect(mainMissing.status).toBeNull();
          expect(mainMissing.error).toMatchObject({ code: 'ENOENT' });
          const spawnError = await new Promise<unknown>((resolve) => {
            const child = spawn(mainArgv[0]!, mainArgv.slice(1), {
              cwd: f.alpha,
              env: missingEnv,
              shell: false,
              windowsHide: true,
              stdio: 'ignore',
            });
            child.once('error', resolve);
            child.once('close', () => resolve(undefined));
          });
          expect(isRunnerSpawnFailure(spawnError, mainArgv[0], f.alpha)).toBe(true);
        }
        expect(matchesSignature(missing.status, missing.stderr, confined.denialSignatures)).toBe(
          false,
        );

        const probeMissing = await probeConfinement(async ([command, ...args]) => {
          const result = spawnSync(command, args, {
            encoding: 'utf8',
            env: missingEnv,
            timeout: 10_000,
            shell: false,
            windowsHide: true,
          });
          return { status: result.status, output: result.stdout };
        }, 'linux');
        expect(probeMissing).toEqual({
          enforcement: 'unavailable',
          filesystem: false,
          network: false,
          missing: ['bwrap'],
        });

        const failBin = join(root, 'fail-bwrap');
        mkdirSync(failBin);
        writeFileSync(
          join(failBin, 'bwrap'),
          '#!/bin/sh\necho "bwrap: synthetic permission denied" >&2\nexit 1\n',
          { mode: 0o700 },
        );
        const failEnv = { PATH: `${failBin}:/usr/bin:/bin`, TMPDIR: root };
        const failing = spawnSync(confined.argv[0]!, confined.argv.slice(1), {
          encoding: 'utf8',
          env: failEnv,
          timeout: 10_000,
          shell: false,
          windowsHide: true,
        });
        const mainFailing = spawnSync(mainArgv[0]!, mainArgv.slice(1), {
          encoding: 'utf8',
          env: failEnv,
          timeout: 10_000,
          shell: false,
          windowsHide: true,
        });
        expect(failing.status).toBe(mainFailing.status);
        expect(failing.status).toBe(1);
        expect(failing.stderr).toBe(mainFailing.stderr);
        expect(detected(failing, confined.argv[0]!)).toBe(true);
        expect(matchesSignature(failing.status, failing.stderr, confined.denialSignatures)).toBe(
          true,
        );
        expect(
          classifyRunnerFailure(failing.status, failing.stderr, confined.runnerFailureRules),
        ).toEqual(
          classifyRunnerFailure(
            mainFailing.status,
            mainFailing.stderr,
            confined.runnerFailureRules,
          ),
        );
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    },
  );
});

describe.each([
  { network: false, available: status.filesystem },
  { network: true, available: status.network },
])('real launcher environment with network=$network', ({ network, available }) => {
  it.skipIf(!available)(
    'starts bwrap with scrubbed names and preserves the Shell environment',
    () => {
      const root = mkdtempSync(join(homedir(), '.cache', 'bh-real-launch-'));
      try {
        const f = memberFixture(root);
        const location = spawnSync('/bin/sh', ['-c', 'command -v bwrap'], {
          encoding: 'utf8',
          shell: false,
          windowsHide: true,
        });
        const launcher = join(root, 'bwrap');
        writeFileSync(
          launcher,
          '#!/bin/sh\n/usr/bin/env -0 | /usr/bin/cut -z -d= -f1 >&2\nexec "$BH_REAL_BWRAP" "$@"\n',
          { mode: 0o700 },
        );
        const plannedEnv = {
          PATH: `${root}:/usr/bin:/bin`,
          LC_ALL: 'C.utf8',
          HTTPS_PROXY: 'http://proxy.example:8080',
          BH_PLAIN: 'two words',
          BH_PLAN_UNSET: '/run/owner-only',
          LD_LIBRARY_PATH: '/run/owner-libraries',
        };
        const plan = memberExecutionPlan(f.core, f.dsh, 'ada-chat', {
          ...nodeShellReachHost,
          tmpdir: '/tmp',
          env: plannedEnv,
        });
        if (plan.kind !== 'plan') throw new Error(plan.kind);
        expect(plan.plan.env.unset).toEqual(
          expect.arrayContaining(['BH_PLAN_UNSET', 'LD_LIBRARY_PATH']),
        );
        const env = {
          ...plannedEnv,
          TMPDIR: root,
          BH_REAL_BWRAP: location.stdout.trim(),
          DEEPSEEKBOT_AGENT_TOKEN: 'synthetic-noncredential',
          DEEPSEEKBOT_HOST: 'synthetic-noncredential',
          DEEPSEEKBOT_HOST_TOKEN: 'synthetic-noncredential',
          DSH_LATE: 'synthetic-noncredential',
          bh_api_key_mixed: 'synthetic-noncredential',
        };
        const [command = '', ...args] = confinedArgv(
          plan.plan,
          'read-only',
          [
            '/bin/sh',
            '-c',
            'test "$PATH" = "$1" && test "$HOME" = "$2" && test "$TMPDIR" = /tmp && ' +
              'test "$LC_ALL" = C.utf8 && test "$HTTPS_PROXY" = http://proxy.example:8080 && ' +
              'test "$BH_PLAIN" = "two words" && test -z "${BH_PLAN_UNSET+x}" && ' +
              'test "$(pwd)" = "$3" && test "$4" = "quoted \'arg\'" && ' +
              (network ? '' : 'IFS= read -r line && test "$line" = "real stdin" && ') +
              '/usr/bin/env -0 | /usr/bin/cut -z -d= -f1',
            'check-shell',
            plan.plan.env.set['PATH'] ?? '',
            plan.plan.home,
            f.alpha,
            "quoted 'arg'",
          ],
          network,
        );
        const result = spawnSync(command, args, {
          encoding: 'utf8',
          timeout: 10_000,
          env,
          cwd: f.alpha,
          input: 'real stdin\n',
          shell: false,
          windowsHide: true,
        });
        expect(result.status, result.stderr).toBe(0);
        expect(result.stderr.split('\0')).toContain('BH_PLAN_UNSET');
        expect(result.stdout.split('\0')).not.toContain('BH_PLAN_UNSET');
        expect(result.stderr.split('\0')).toContain('LD_LIBRARY_PATH');
        expect(result.stdout.split('\0')).not.toContain('LD_LIBRARY_PATH');
        for (const names of [result.stderr, result.stdout]) {
          const entries = names.split('\0').filter(Boolean);
          expect(entries).toContain('BH_PLAIN');
          expect(secretEnvNames(Object.fromEntries(entries.map((name) => [name, ''])))).toEqual([]);
        }
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    },
  );
});
