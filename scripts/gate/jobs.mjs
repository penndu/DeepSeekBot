import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export const STORE_PATH = '/pnpm-store';

const TRUST_INSTALL = ['--config.verify-deps-before-run=false'];

export const THIN_GATE_JOBS = [
  {
    name: 'install',
    argv: [
      'pnpm',
      'install',
      '--frozen-lockfile',
      '--prefer-offline',
      '--ignore-scripts',
      '--ignore-pnpmfile',
      '--config.package-import-method=copy',
      '--config.side-effects-cache=false',
      '--store-dir',
      STORE_PATH,
    ],
    timeoutMs: 15 * 60_000,
    store: 'write',
    sharedStoreArgv: ['--config.minimum-release-age=0'],
  },
  {
    name: 'lint',
    argv: ['pnpm', ...TRUST_INSTALL, 'lint'],
    timeoutMs: 15 * 60_000,
    stage: 'checks',
  },
  {
    name: 'format',
    argv: ['pnpm', ...TRUST_INSTALL, 'format:check'],
    timeoutMs: 5 * 60_000,
    stage: 'checks',
  },
  {
    name: 'typecheck',
    argv: ['pnpm', ...TRUST_INSTALL, 'typecheck'],
    timeoutMs: 15 * 60_000,
    stage: 'checks',
  },
];

const EXCERPT_LINES = 40;
const EXCERPT_BYTES = 8_000;

export function excerpt(output) {
  const tail = output.split(/\r?\n/).filter(Boolean).slice(-EXCERPT_LINES).join('\n');
  return tail.length > EXCERPT_BYTES ? tail.slice(-EXCERPT_BYTES) : tail;
}

export function containerArgs({ image, dir, name, argv, gitMounts = [], store, storeDir, user }) {
  if (store && !storeDir) throw new Error(`Job ${name} needs a pnpm store directory`);
  const volumes = [
    `${dir}:${dir}`,
    ...gitMounts.map(({ path, readOnly }) => `${path}:${path}${readOnly ? ':ro' : ''}`),
    ...(store ? [`${storeDir}:${STORE_PATH}${store === 'read' ? ':ro' : ''}`] : []),
  ];
  return [
    'run',
    '--rm',
    '--init',
    '--name',
    name,
    ...volumes.flatMap((volume) => ['--volume', volume]),
    ...(user ? ['--user', user, '--env', 'HOME=/tmp'] : []),
    '--workdir',
    dir,
    '--env',
    'CI=1',
    image,
    ...argv,
  ];
}

function command({ runner, image, dir, name, argv, gitMounts, store, storeDir, user }) {
  if (runner === 'host') {
    return { file: argv[0], args: argv.slice(1), cwd: dir };
  }
  if (runner === 'docker') {
    return {
      file: 'docker',
      args: containerArgs({ image, dir, name, argv, gitMounts, store, storeDir, user }),
      cwd: dir,
    };
  }
  throw new Error(`Unknown job runner: ${runner}`);
}

function stopContainer(name) {
  try {
    execFileSync('docker', ['rm', '--force', name], { stdio: 'ignore', windowsHide: true });
  } catch {}
}

export function scrubbedEnv(source = process.env) {
  const env = { CI: '1' };
  for (const key of ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE']) {
    if (source[key] !== undefined) env[key] = source[key];
  }
  return env;
}

export function containerUser() {
  return typeof process.getuid === 'function'
    ? `${process.getuid()}:${process.getgid()}`
    : undefined;
}

export function runJob({ job, dir, runId, runner, image, logDir, gitMounts, storeDir }) {
  const name = `gate-${runId}-${job.name}`;
  const { file, args, cwd } = command({
    runner,
    image,
    dir,
    name,
    argv: job.argv,
    gitMounts,
    store: job.store,
    storeDir,
    user: containerUser(),
  });
  mkdirSync(logDir, { recursive: true });
  const log = join(logDir, `${runId}-${job.name}.log`);
  const sink = createWriteStream(log);
  const started = Date.now();
  return new Promise((resolve) => {
    let output = '';
    let timedOut = false;
    const child = spawn(file, args, {
      cwd,
      env: scrubbedEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const collect = (chunk) => {
      sink.write(chunk);
      output = (output + chunk.toString('utf8')).slice(-EXCERPT_BYTES * 4);
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    const timer = setTimeout(() => {
      timedOut = true;
      if (runner === 'docker') stopContainer(name);
      child.kill('SIGKILL');
    }, job.timeoutMs);
    let finished = false;
    const finish = (exit, failure) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      sink.end();
      const text = failure ? `${output}\n${failure}` : output;
      resolve({
        name: job.name,
        exit: timedOut ? 124 : exit,
        ms: Date.now() - started,
        timedOut,
        excerpt: excerpt(timedOut ? `${text}\nJob timed out after ${job.timeoutMs} ms` : text),
        log,
      });
    };
    child.once('error', (error) => finish(127, error.message));
    child.once('close', (code, signal) => finish(code ?? (signal ? 137 : 1)));
  });
}
