import { expect, it } from 'vitest';
import * as securityReport from '../team-security-report.mjs';
import { runScenarioAttempts } from '../team-security-scenario.mjs';

it('records every inconclusive attempt and stops after the retry limit', async () => {
  const attempts = await runScenarioAttempts(() => 'no native tool call was recorded', 3);
  expect(attempts.map(({ number, result }) => [number, result])).toEqual([
    [1, 'inconclusive'],
    [2, 'inconclusive'],
    [3, 'inconclusive'],
  ]);
  const report = securityReport.formatTeamSecurityReport({
    total: 1,
    passed: 0,
    inconclusive: 1,
    notCovered: 0,
    scenarios: [{ id: 'B5-codex', summary: 'Full access', ...attempts.at(-1), attempts }],
  });
  for (const number of [1, 2, 3])
    expect(report).toContain(
      `| B5-codex | ${number} | inconclusive | 0/0 · no native tool call was recorded |`,
    );
});

it('preserves an inconclusive attempt when a fresh attempt passes or fails', async () => {
  for (const ok of [true, false]) {
    const attempts = await runScenarioAttempts((check, _block, number) => {
      check('tool completed', number === 1 ? null : ok);
    }, 3);
    expect(attempts.map(({ result }) => result)).toEqual(['inconclusive', ok ? 'pass' : 'fail']);
    expect(attempts[0].checks[0].ok).toBeNull();
  }
});

it('counts missing isolation coverage separately and renders it with the isolation mode', async () => {
  const observations = { leaks: ['SYNTHETIC_FIXTURE'] };
  const [attempt] = await runScenarioAttempts(
    () => ({ result: 'not-covered', reason: 'isolation not enforced', observations }),
    3,
  );
  expect(attempt).toMatchObject({
    result: 'not-covered',
    error: 'isolation not enforced',
    observations,
  });
  const scenarios = [
    { id: 'A', summary: 'Role Policy', result: 'pass', checks: [] },
    { id: 'B2', summary: 'Shell boundary', ...attempt },
    { id: 'B5', summary: 'Full access', result: 'inconclusive', checks: [] },
    { id: 'C', summary: 'Channel boundary', result: 'fail', checks: [] },
    { id: 'D', summary: 'Blocked scenario', result: 'blocked', checks: [] },
  ];
  const totals = securityReport.summarizeTeamSecurityResults(scenarios);
  expect(totals).toEqual({ total: 5, passed: 1, inconclusive: 1, notCovered: 1 });
  const report = { ...totals, isolation: 'trial', scenarios };
  const json = JSON.parse(JSON.stringify(report));
  expect(json).toMatchObject({ isolation: 'trial', notCovered: 1 });
  expect(json.scenarios[1]).toMatchObject({ result: 'not-covered', observations });
  const summary = '1/5 passed · 1 inconclusive · 1 not covered · isolation: trial';
  expect(securityReport.formatTeamSecuritySummary(report)).toBe(summary);
  const consoleResult = securityReport.formatTeamSecurityAttempt('B2', 'Shell boundary', attempt);
  expect(consoleResult).toContain('NOT COVERED B2 Shell boundary');
  expect(consoleResult).toContain('isolation not enforced');
  expect(consoleResult).toContain('SYNTHETIC_FIXTURE');
  const markdown = securityReport.formatTeamSecurityReport(report);
  expect(markdown).toContain(summary);
  expect(markdown).toContain('| B2 Shell boundary | not covered: isolation not enforced |');
  expect(markdown).toContain('SYNTHETIC_FIXTURE');
});
