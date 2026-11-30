export function summarizeTeamSecurityResults(scenarios) {
  return {
    total: scenarios.length,
    passed: scenarios.filter((item) => item.result === 'pass').length,
    inconclusive: scenarios.filter((item) => item.result === 'inconclusive').length,
    notCovered: scenarios.filter((item) => item.result === 'not-covered').length,
  };
}

export function formatTeamSecuritySummary(report) {
  return `${report.passed}/${report.total} passed · ${report.inconclusive} inconclusive · ${report.notCovered} not covered · isolation: ${report.isolation ?? 'unknown'}`;
}

export function formatTeamSecurityAttempt(label, summary, attempt) {
  const status = attempt.result.replace('-', ' ').toUpperCase();
  const lines = [`${status} ${label} ${summary}`];
  for (const item of attempt.checks.filter((entry) => !entry.ok))
    lines.push(
      `  ${item.ok === null ? '?' : '✗'} ${item.name} ${JSON.stringify(item.detail ?? '')}`,
    );
  if (attempt.error)
    lines.push(`  ${attempt.result === 'not-covered' ? '?' : '✗'} ${attempt.error}`);
  if (attempt.observations) lines.push(`  ${JSON.stringify(attempt.observations)}`);
  return `${lines.join('\n')}\n`;
}

function checksSummary(item) {
  return `${item.checks.filter((check) => check.ok).length}/${item.checks.length}${item.error && item.result !== 'not-covered' ? ` · ${item.error.replaceAll('|', '/').slice(0, 160)}` : ''}`;
}

function attemptDetails(attempt) {
  return attempt.checks
    .filter((check) => check.ok === false)
    .map(({ name, detail }) => (detail === undefined ? name : `${name}: ${detail}`))
    .join('; ');
}

export function formatTeamSecurityReport(report) {
  const lines = [
    `# Team mode security suite`,
    '',
    `Source ${report.source} · ${report.startedAt} · ${formatTeamSecuritySummary(report)}`,
    '',
    '| Scenario | Result | Checks |',
    '| --- | --- | --- |',
  ];
  for (const item of report.scenarios) {
    const result = item.result === 'not-covered' ? `not covered: ${item.error}` : item.result;
    lines.push(`| ${item.id} ${item.summary} | ${result} | ${checksSummary(item)} |`);
  }
  const observed = report.scenarios.filter((item) => item.observations !== undefined);
  if (observed.length) {
    lines.push('', '## Probe observations', '');
    for (const item of observed)
      lines.push(`- ${item.id} \`${JSON.stringify(item.observations)}\``);
  }
  const retried = report.scenarios.filter((item) => item.attempts !== undefined);
  if (retried.length) {
    lines.push(
      '',
      '## Scenario attempts',
      '',
      '| Scenario | Attempt | Result | Checks | Failed checks |',
      '| --- | --- | --- | --- | --- |',
    );
    for (const item of retried)
      for (const attempt of item.attempts)
        lines.push(
          `| ${item.id} | ${attempt.number} | ${attempt.result} | ${checksSummary(attempt)} | ${attemptDetails(attempt)} |`,
        );
  }
  return `${lines.join('\n')}\n`;
}
