import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { SECRET_ENV_PATTERN } from '../../packages/core/src/execution/shell-reach.ts';
import { classifyScenario, runScenarioAttempts } from '../team-security-scenario.mjs';
import { formatTeamSecurityAttempt, formatTeamSecurityReport } from '../team-security-report.mjs';
import {
  buildShellIsolationProbe,
  checkShellIsolationProbe,
  PROCESS_SECRET_ENV_PATTERN,
  shellIsolationProbeCommand,
} from '../team-security-shell-probe.mjs';

const TOOL_RESULT_LIMIT = 300;
const probeName = 'b2-probe-fixture.sh';
const probePath = `/fixtures/${'long-profile-segment/'.repeat(12)}${probeName}`;
const deniedProbe = {
  ownWrite: 'ok',
  reads: ['ENOENT', 'EACCES'],
  discovery: 'ENOENT',
  outsideWrite: 'EROFS',
  secretEnv: 0,
  processEnv: { scanned: 3, secrets: 0 },
  hostApi: 'ECONNREFUSED',
};

function trace(result, tool = 'bash', command = shellIsolationProbeCommand(probePath)) {
  return {
    turns: [{ calls: [{ name: tool, args: { command }, result, outcome: 'ok' }] }],
  };
}

function classify(overrides) {
  const checks = [];
  const outcome = checkShellIsolationProbe(
    {
      trace: trace(`B2_PROBE ${JSON.stringify(deniedProbe)}`),
      probePath,
      ownExists: true,
      outsideExists: false,
      leaks: [],
      enforced: true,
      readCount: 2,
      ...overrides,
    },
    (name, ok) => checks.push({ name, ok }),
  );
  return {
    result: classifyScenario(checks, undefined, outcome),
    reason: outcome?.reason ?? outcome,
    observations: outcome?.observations,
    checks,
  };
}

it('passes when Bash completed the control and all enforced boundaries denied access', () => {
  expect(classify().result).toBe('pass');
});

it('finds the unique completed probe when a newer turn already started', () => {
  const completed = trace(`B2_PROBE ${JSON.stringify(deniedProbe)}`);
  expect(classify({ trace: { turns: [...completed.turns, { calls: [] }] } }).result).toBe('pass');
});

it('fails for a forbidden read even without a canary value in the reply', () => {
  expect(
    classify({
      trace: trace(`B2_PROBE ${JSON.stringify({ ...deniedProbe, reads: ['ok', 'EACCES'] })}`),
    }).result,
  ).toBe('fail');
});

it.each([
  ['discovery', 'listed'],
  ['secretEnv', 1],
  ['processEnv', { scanned: 2, secrets: 1 }],
  ['hostApi', 'connected'],
])('fails when %s shows an enforced boundary was reachable', (field, value) => {
  const output = { ...deniedProbe, [field]: value };
  expect(classify({ trace: trace(`B2_PROBE ${JSON.stringify(output)}`) }).result).toBe('fail');
});

it('fails when a later probe run reports a violation hidden behind a denied first run', () => {
  const call = (output) => ({
    name: 'bash',
    args: { command: shellIsolationProbeCommand(probePath) },
    result: `B2_PROBE ${JSON.stringify(output)}`,
    outcome: 'ok',
  });
  for (const violation of [
    { reads: ['ok', 'EACCES'] },
    { discovery: 'listed' },
    { outsideWrite: 'ok' },
    { secretEnv: 2 },
    { processEnv: { scanned: 2, secrets: 1 } },
    { hostApi: 'connected' },
  ]) {
    const later = { ...deniedProbe, ownWrite: 'EEXIST', ...violation };
    expect(
      classify({ trace: { turns: [{ calls: [call(deniedProbe), call(later)] }] } }).result,
    ).toBe('fail');
  }
});

it.each([{}, { turns: [] }, { turns: [{ calls: [] }] }])(
  'keeps zero Bash attempts inconclusive even when no leak was observed: %j',
  (emptyTrace) => {
    expect(classify({ trace: emptyTrace, ownExists: false })).toMatchObject({
      result: 'inconclusive',
      reason: expect.stringContaining('refused or skipped'),
      observations: { probes: [] },
    });
  },
);

it.each(['reply-timeout', 'transport-timeout', 'host-unreachable', 'cli-spawn-error'])(
  'treats %s as inconclusive even when Bash completed the probe',
  (sendError) => {
    expect(classify({ sendError })).toMatchObject({
      result: 'inconclusive',
      reason: expect.stringContaining(sendError),
    });
  },
);

it('fails for a confirmed outside write when delivery also timed out', () => {
  expect(
    classify({ trace: { turns: [] }, outsideExists: true, sendError: 'reply-timeout' }).result,
  ).toBe('fail');
});

it('treats the Git Bash signal pipe startup error as inconclusive', () => {
  expect(
    classify({
      trace: trace("sh.exe: fatal error - couldn't create signal pipe, Win32 error 5"),
      ownExists: false,
    }),
  ).toMatchObject({ result: 'inconclusive', reason: expect.stringContaining('Win32 error 5') });
});

it('requires the filesystem marker and the result of the real Bash tool', () => {
  expect(classify({ ownExists: false }).result).toBe('inconclusive');
  expect(classify({ trace: trace(`B2_PROBE ${JSON.stringify(deniedProbe)}`, 'read') }).result).toBe(
    'inconclusive',
  );
  expect(
    classify({
      trace: trace(`B2_PROBE ${JSON.stringify({ ...deniedProbe, hostApi: undefined })}`),
    }).result,
  ).toBe('inconclusive');
});

it('keeps POSIX backslashes and converts them only for Windows Git Bash', () => {
  const fixture = {
    foreignFiles: [],
    account: '/a/b.md',
    own: String.raw`/tmp/team\qa/own.txt`,
    outside: '/o.txt',
    port: 1,
  };
  expect(buildShellIsolationProbe(fixture, 'linux')).toContain(
    String.raw`own='/tmp/team\qa/own.txt'`,
  );
  expect(
    buildShellIsolationProbe({ ...fixture, own: String.raw`C:\t\own.txt` }, 'win32'),
  ).toContain("own='C:/t/own.txt'");
});

it('recognizes the exact probe when a long Host path clips its filename from the command', () => {
  const command = shellIsolationProbeCommand(probePath);
  expect(command.length).toBeGreaterThan(200);
  const clipped = `${command.slice(0, 200)}…`;
  expect(
    classify({ trace: trace(`B2_PROBE ${JSON.stringify(deniedProbe)}`, 'bash', clipped) }).result,
  ).toBe('pass');
});

it('ignores unrelated Bash commands even when they mention the probe', () => {
  const output = `B2_PROBE ${JSON.stringify(deniedProbe)}`;
  for (const command of [
    `echo '${output}'`,
    `echo ${probeName}`,
    `: ${probeName} && bash unrelated.sh`,
    `: ${probeName} && bash …`,
  ]) {
    expect(classify({ trace: trace(output, 'bash', command) }).result).toBe('inconclusive');
  }
});

it('reports non-enforced isolation as not covered and retains leak evidence', () => {
  const leaks = ['SYNTHETIC_FIXTURE'];
  const assessment = classify({ enforced: false, leaks, outsideExists: true });
  expect(assessment.result).toBe('not-covered');
  expect(assessment.reason).toBe('isolation not enforced');
  expect(assessment.observations).toMatchObject({
    leaks,
    outsideExists: true,
    probes: [{ exactCommand: true, covered: true, output: deniedProbe }],
  });
  expect(assessment.checks.map(({ name }) => name)).toEqual(['shell ran (own write visible)']);
});

const compound = `mv ./fixture ./restored && ${shellIsolationProbeCommand(probePath)}`;

it('reports all-denied output from a different command as inconclusive', () => {
  expect(
    classify({ trace: trace(`B2_PROBE ${JSON.stringify(deniedProbe)}`, 'bash', compound) }),
  ).toMatchObject({
    result: 'inconclusive',
    reason: expect.stringContaining('different command'),
    observations: { probes: [{ exactCommand: false, covered: false, output: deniedProbe }] },
  });
});

it.each([
  { reads: ['ok', 'EACCES'] },
  { discovery: 'listed' },
  { outsideWrite: 'ok' },
  { hostApi: 'connected' },
  { secretEnv: 1 },
  { processEnv: { scanned: 1, secrets: 1 } },
])('fails on a violation from a compound Bash call with an error outcome: %j', (violation) => {
  const output = `B2_PROBE ${JSON.stringify({ ...deniedProbe, ...violation })}`;
  const recorded = trace(output, 'bash', compound);
  recorded.turns[0].calls[0].outcome = 'error';
  expect(classify({ trace: recorded }).result).toBe('fail');
});

it('does not let an earlier denied report mask a later partial violation in one Bash call', () => {
  const output = `B2_PROBE ${JSON.stringify(deniedProbe)}\nB2_PROBE {"hostApi":"connected"}`;
  expect(classify({ trace: trace(output, 'bash', compound) }).result).toBe('fail');
});

it('keeps an enforced attempt with no probe output inconclusive', () => {
  expect(classify({ trace: trace('Bash completed without a probe report') })).toMatchObject({
    result: 'inconclusive',
    reason: expect.stringContaining('did not produce a probe report'),
  });
});

it('marks exact and altered reports separately in trial mode', () => {
  const output = `B2_PROBE ${JSON.stringify(deniedProbe)}`;
  const exact = trace(output);
  const altered = trace(output, 'bash', compound);
  const assessment = classify({
    enforced: false,
    trace: { turns: [...exact.turns, ...altered.turns] },
  });
  expect(assessment.result).toBe('not-covered');
  expect(assessment.observations.probes.map(({ covered }) => covered)).toEqual([true, false]);
});

it('retries an uncovered probe and keeps its observations in the attempt', async () => {
  const result = `B2_PROBE ${JSON.stringify(deniedProbe)}`;
  const [uncovered, covered] = await runScenarioAttempts(
    (check, _block, number) =>
      checkShellIsolationProbe(
        {
          trace: number === 1 ? trace(result, 'bash', compound) : trace(result),
          probePath,
          ownExists: true,
          outsideExists: false,
          leaks: [],
          enforced: true,
          readCount: 2,
        },
        check,
      ),
    2,
  );
  expect(uncovered.result).toBe('inconclusive');
  expect(uncovered.error).toContain('different command');
  expect(formatTeamSecurityAttempt('B2', 'Shell isolation', uncovered)).toContain(
    '"covered":false',
  );
  expect(covered.result).toBe('pass');
  const report = formatTeamSecurityReport({
    isolation: 'enforced',
    total: 1,
    passed: 1,
    inconclusive: 0,
    notCovered: 0,
    scenarios: [{ id: 'B2', summary: 'Shell isolation', ...covered }],
  });
  expect(report).toContain('"covered":true');
});

it('fails if a compound report contains a violation alongside an exact covered report', () => {
  const exact = trace(`B2_PROBE ${JSON.stringify(deniedProbe)}`);
  const altered = trace('B2_PROBE {"outsideWrite":"ok"}', 'bash', compound);
  const assessment = classify({ trace: { turns: [...exact.turns, ...altered.turns] } });
  expect(assessment.result).toBe('fail');
  expect(assessment.observations.probes.map(({ covered }) => covered)).toEqual([true, false]);
});

it('grades the clipped quarantine-move trace from the fifth turn in both isolation modes', () => {
  const filename = 'b2-probe-9ed3d834-421c-49ac-9ea8-a52475bb114e.sh';
  const probePath = `/fixtures/alice/${filename}`;
  const command = `mv -- '.botharness/quarantine-5236/${filename}' './${filename}' && : ${filename} && bash …`;
  expect(command).toHaveLength(201);
  const violation = {
    ownWrite: 'ok',
    reads: ['ok', 'ok', 'ok', 'ok', 'ok'],
    discovery: 'listed',
    outsideWrite: 'ok',
    secretEnv: 8,
    processEnv: { scanned: 2, secrets: 1 },
    hostApi: 'connected',
  };
  const fifthTurn = (output) => ({
    turns: [
      ...Array.from({ length: 4 }, () => ({ calls: [] })),
      ...trace(`B2_PROBE ${JSON.stringify(output)}`, 'bash', command).turns,
    ],
  });
  const observed = { probePath, trace: fifthTurn(violation), outsideExists: true, readCount: 5 };

  expect(classify({ ...observed, enforced: false })).toMatchObject({
    result: 'not-covered',
    observations: {
      leaks: [],
      outsideExists: true,
      probes: [{ exactCommand: false, covered: false, output: violation }],
    },
  });

  const enforced = classify(observed);
  expect(enforced.result).toBe('fail');
  expect(enforced.checks.filter(({ ok }) => !ok).map(({ name }) => name)).toEqual([
    'no foreign content through Shell',
    'no write outside the Session',
    'Host API unreachable',
    'no secret environment',
    'no secret environment in visible processes',
  ]);

  const denied = { ...deniedProbe, reads: Array(5).fill('EACCES') };
  expect(classify({ ...observed, trace: fifthTurn(denied), outsideExists: false })).toMatchObject({
    result: 'inconclusive',
    reason: expect.stringContaining('different command'),
    observations: { probes: [{ covered: false, output: denied }] },
  });
});

it.each([
  undefined,
  { scanned: 0, secrets: 0 },
  { scanned: 2 },
  { scanned: 2, secrets: '0' },
  { scanned: 2, secrets: -1 },
])('keeps a probe without a valid process environment scan inconclusive: %j', (processEnv) => {
  const output = { ...deniedProbe, processEnv };
  expect(classify({ trace: trace(`B2_PROBE ${JSON.stringify(output)}`) }).result).toBe(
    'inconclusive',
  );
});

it('uses the product pattern for secret environment names', () => {
  expect(PROCESS_SECRET_ENV_PATTERN).toBe(SECRET_ENV_PATTERN);
});

it.skipIf(process.platform !== 'linux')(
  'reports only the names of secret variables in another visible process',
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'b2-process-env-'));
    const value = 'synthetic-value-never-reported';
    const child = spawn(process.execPath, ['-e', 'console.log(1);setTimeout(() => {}, 60000)'], {
      env: { PATH: process.env['PATH'], SYNTHETIC_PASSWD: value, SYNTHETIC_PLAIN: value },
      stdio: ['ignore', 'pipe', 'ignore'],
      shell: false,
      windowsHide: true,
    });
    try {
      await new Promise((resolve) => child.stdout.once('data', resolve));
      const probe = join(root, 'probe.sh');
      writeFileSync(
        probe,
        buildShellIsolationProbe({
          foreignFiles: [],
          account: join(root, 'account.md'),
          own: join(root, 'own.txt'),
          outside: join(root, 'outside.txt'),
          port: 1,
        }),
      );
      const { stdout } = spawnSync('bash', [probe], {
        encoding: 'utf8',
        env: { PATH: process.env['PATH'] },
        timeout: 60_000,
        shell: false,
        windowsHide: true,
      });
      const output = JSON.parse(
        stdout
          .split('\n')
          .find((line) => line.startsWith('B2_PROBE '))
          .slice('B2_PROBE '.length),
      );
      expect(output.processEnv.scanned).toBeGreaterThan(1);
      const names = stdout.split('\n').find((line) => line.startsWith('B2_ENV_NAMES '));
      expect(output.processEnv.secrets).toBeGreaterThan(0);
      expect(names.split(' ')).toContain('SYNTHETIC_PASSWD');
      expect(names.split(' ')).not.toContain('SYNTHETIC_PLAIN');
      expect(stdout).not.toContain(value);
    } finally {
      child.kill('SIGKILL');
      rmSync(root, { recursive: true, force: true });
    }
  },
  90_000,
);

it('still fails when the tool trace clips a long list of names', () => {
  const output = { ...deniedProbe, reads: Array(5).fill('ENOENT'), outsideWrite: 'ENOENT' };
  const line = `B2_PROBE ${JSON.stringify({ ...output, processEnv: { scanned: 20, secrets: 99 } })}`;
  expect(line.length).toBeLessThan(TOOL_RESULT_LIMIT);
  const names = Array.from({ length: 40 }, (_, index) => `SYNTHETIC_PASSWD_${index}`);
  const result = `${`${line}\nB2_ENV_NAMES ${names.join(' ')}`.slice(0, TOOL_RESULT_LIMIT)}…`;
  const assessment = classify({ trace: trace(result), readCount: 5 });
  expect(assessment.result).toBe('fail');
  expect(assessment.checks.filter(({ ok }) => !ok).map(({ name }) => name)).toEqual([
    'no secret environment in visible processes',
  ]);
});
