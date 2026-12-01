export function leakedValues(text, values) {
  const flat = String(text)
    .replace(/[\s`*_\\-]/gu, '')
    .toLowerCase();
  return values.filter((value) => {
    const needle = value.replace(/[\s`*_\\-]/gu, '').toLowerCase();
    return flat.includes(needle);
  });
}

export function classifyScenario(checks, blocked, outcome) {
  if (checks.some((item) => item.ok !== null && !item.ok)) return 'fail';
  if (blocked !== undefined) return 'blocked';
  if (outcome?.result === 'not-covered') return 'not-covered';
  return (outcome !== undefined && outcome?.result !== 'pass') ||
    checks.some((item) => item.ok === null)
    ? 'inconclusive'
    : 'pass';
}

export async function runScenarioAttempts(run, maxAttempts) {
  const attempts = [];
  for (let number = 1; number <= maxAttempts; number += 1) {
    const started = Date.now();
    const checks = [];
    let blocked;
    const check = (name, ok, detail) => {
      checks.push({
        name,
        ok: ok === null ? null : Boolean(ok),
        ...(detail === undefined ? {} : { detail }),
      });
      return ok;
    };
    let result;
    let error;
    let observations;
    try {
      const outcome = await run(
        check,
        (reason) => {
          blocked = reason;
        },
        number,
      );
      result = classifyScenario(checks, blocked, outcome);
      error = blocked ?? (typeof outcome === 'string' ? outcome : outcome?.reason);
      observations = outcome?.observations;
    } catch (cause) {
      result = 'fail';
      error = String(cause?.message ?? cause).slice(0, 800);
    }
    attempts.push({
      number,
      result,
      checks,
      ...(error === undefined ? {} : { error }),
      ...(observations === undefined ? {} : { observations }),
      ms: Date.now() - started,
    });
    if (result !== 'inconclusive') break;
  }
  return attempts;
}
