import { installPreflight } from './install-preflight.mjs';

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

try {
  const args = process.argv.slice(2);
  if (args[0] === 'install-preflight') {
    const result = installPreflight(args.slice(1), process.env);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exitCode = 'error' in result ? 1 : 0;
  } else {
    const { runBotCreateCli } = await import('@botharness/core/cli');
    process.exitCode = await runBotCreateCli(args, {
      env: process.env,
      stdout: (text) => process.stdout.write(`${text}\n`),
      stderr: (text) => process.stderr.write(`${text}\n`),
      readStdin,
    });
  }
} catch (error) {
  process.stdout.write(
    `${JSON.stringify({ error: { code: 'internal-error', message: 'The command failed before producing a result.' } }, null, 2)}\n`,
  );
  process.stderr.write(`tobs: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
