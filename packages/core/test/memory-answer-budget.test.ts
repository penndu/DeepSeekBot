import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createTestRegistry } from './registry-fixture.js';
import { createTempRoot, createTestOwnership, trackTestOwner } from './helpers.js';
import { mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { ensureMemoryRepository } from '../src/memory/repository.js';
import { createMemoryService } from '../src/memory/service.js';
import { clipJsonText, jsonTextBytes } from '../src/kernel/json-text-budget.js';
import { MEMORY_ANSWER_BYTES_MAX, clipPatch } from '../src/memory/answer-budget.js';
import { createMemoryBridgeMethods } from '../src/features/memory/methods.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { encryptedGatewayPathAllowed } from '../src/devices/encrypted-gateway-path.js';
import { memoryFileDownloadPath } from '@botharness/host-client/memory';

const RELAY_ANSWER_LIMIT = 600 * 1024;
const KiB = 1024;
const answerBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), 'utf8');

function markdown(bytes: number, seed = 0): string {
  const lines: string[] = [];
  let size = 0;
  for (let index = 0; size < bytes; index += 1) {
    const line =
      index % 12 === 0
        ? `## 第 ${seed}-${index} 节 Section "${index}"`
        : index % 2 === 0
          ? `- ${seed}:${index} Remember that the user prefers short, direct answers \\ "quoted".`
          : `- ${seed}:${index} 用户喜欢简短直接的回答，周四的研讨会改到了周五。`;
    lines.push(line);
    size += Buffer.byteLength(line, 'utf8') + 1;
  }
  return lines.join('\n') + '\n';
}

function fixture() {
  const home = createTempRoot();
  const database = trackTestOwner(
    mountOperationalDatabase({ dshHome: home, schemaPlan: BOT_HARNESS_SCHEMA_PLAN }),
  );
  const registry = createTestRegistry({
    database,
    rootDir: join(home, 'bots'),
    initializeMemory(memoryDir) {
      const r = ensureMemoryRepository({ memoryDir });
      return r.ok ? { ok: true } : { ok: false, message: r.message };
    },
  });
  expect(registry.create({ slug: 'atlas', displayName: 'Atlas' }).ok).toBe(true);
  const memory = createMemoryService({ registry, ownership: createTestOwnership(), database });
  const root = registry.memoryDirFor('atlas')!;
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', shell: false, windowsHide: true })
      .toString()
      .trim();
  const write = (path: string, body: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), body);
  };
  const commit = (message: string) => {
    git('add', '-A');
    git('commit', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  return { memory, root, git, write, commit };
}

describe('JSON text budget', () => {
  it('counts exactly what JSON.stringify sends', () => {
    for (const text of [
      '',
      'plain ascii',
      'quote " and \\ backslash\n\ttab',
      '控制\u0001字符 and \u001f',
      '中文 émoji 🙂 and a lone \ud800 surrogate',
    ])
      expect(jsonTextBytes(text)).toBe(answerBytes(text));
  });

  it('clips to the budget at a line break and reports the cut', () => {
    const text = markdown(64 * KiB);
    const clipped = clipJsonText(text, 10 * KiB);
    expect(clipped.truncated).toBe(true);
    expect(answerBytes(clipped.text)).toBeLessThanOrEqual(10 * KiB);
    expect(clipped.text.endsWith('\n')).toBe(true);
    expect(text.startsWith(clipped.text)).toBe(true);
    expect(clipJsonText('short', 10 * KiB)).toEqual({ text: 'short', truncated: false });
  });

  it('keeps whole patch sections and counts how many arrived complete', () => {
    const section = (name: string) =>
      [`diff --git a/${name} b/${name}`, `--- a/${name}`, `+++ b/${name}`, '@@ -1 +1 @@']
        .concat(Array.from({ length: 200 }, (_, i) => `+line ${i} of ${name}`))
        .join('\n') + '\n';
    const patch = section('a.md') + section('b.md') + section('c.md');
    const one = jsonTextBytes(section('a.md'));
    const clipped = clipPatch(patch, one + one / 2, false);
    expect(clipped.complete).toBe(1);
    expect(clipped.truncated).toBe(true);
    expect(clipped.diff.startsWith(section('a.md'))).toBe(true);
    expect(clipped.diff).toContain('diff --git a/b.md');
    expect(jsonTextBytes(clipped.diff)).toBeLessThanOrEqual(one + one / 2);
    expect(clipPatch(patch, 10 * one, false)).toEqual({
      diff: patch,
      complete: 3,
      truncated: false,
    });
  });
});

describe('Memory reads stay under the relay answer cap', { timeout: 120_000 }, () => {
  it('sends a large Markdown file once, clipped, with its size', () => {
    const { memory, write, commit } = fixture();
    for (const size of [300 * KiB, 2 * 1024 * KiB]) {
      const body = markdown(size);
      write('notes/big.md', body);
      commit(`big ${size}`);
      const file = memory.readAccepted('atlas', 'notes/big.md', { maxBytes: 256 * KiB })!;
      expect(answerBytes({ file })).toBeLessThan(RELAY_ANSWER_LIMIT);
      expect(file.truncated).toBe(true);
      expect(file.size).toBe(Buffer.byteLength(body));
      expect(body.startsWith(file.body)).toBe(true);
      expect(file.markdown).toMatchObject({ status: 'ready', body: '' });
    }
    write('notes/small.md', '# Small\n');
    commit('small');
    expect(memory.readAccepted('atlas', 'notes/small.md', { maxBytes: 256 * KiB })).toMatchObject({
      body: '# Small\n',
      size: 8,
      markdown: { status: 'ready', body: '' },
    });
  });

  it('keeps an older app whole and editable but drops the second copy of a large body', () => {
    const { memory, write, commit } = fixture();
    const body = markdown(300 * KiB);
    write('notes/big.md', body);
    commit('big');
    const file = memory.readAccepted('atlas', 'notes/big.md')!;
    expect(file.body).toBe(body);
    expect(file.truncated).toBeUndefined();
    expect(file.markdown).toEqual({ source: 'worktree', status: 'too-large', body: '' });
    expect(answerBytes({ file })).toBeLessThan(RELAY_ANSWER_LIMIT);
    write('notes/small.md', '# Small\n');
    commit('small');
    expect(memory.readAccepted('atlas', 'notes/small.md')!.markdown).toMatchObject({
      status: 'ready',
      body: '# Small\n',
    });
  });

  it('lists every file of a 1 MiB commit with a capped patch and loads one file alone', () => {
    const { memory, write, commit } = fixture();
    for (let index = 0; index < 5; index += 1)
      write(`notes/day-${index}.md`, markdown(200 * KiB, index));
    write('notes/tiny.md', '# Tiny\n');
    const sha = commit('import');
    const diff = memory.gitCommitDiff('atlas', sha);
    expect(answerBytes(diff)).toBeLessThan(RELAY_ANSWER_LIMIT);
    expect(diff.truncated).toBe(true);
    expect(diff.files.map((file) => file.path)).toEqual([
      'notes/day-0.md',
      'notes/day-1.md',
      'notes/day-2.md',
      'notes/day-3.md',
      'notes/day-4.md',
      'notes/tiny.md',
    ]);
    expect(diff.files.at(-1)!.truncated).toBe(true);
    const one = memory.gitCommitDiff('atlas', sha, { path: 'notes/day-3.md' });
    expect(answerBytes(one)).toBeLessThan(RELAY_ANSWER_LIMIT);
    expect(one.files).toHaveLength(1);
    expect(one.diff).toMatch(/^diff --git a\/notes\/day-3\.md/u);
    const tiny = memory.gitCommitDiff('atlas', sha, { path: 'notes/tiny.md' });
    expect(tiny.truncated).toBeUndefined();
    expect(tiny.files[0]!.markdown?.after).toMatchObject({ status: 'ready', body: '# Tiny\n' });
    expect(() => memory.gitCommitDiff('atlas', sha, { path: 'notes/other.md' })).toThrow(
      /does not change/u,
    );
    const largest = memory.gitCommitDiff('atlas', sha, { maxBytes: MEMORY_ANSWER_BYTES_MAX });
    expect(answerBytes(largest)).toBeLessThan(RELAY_ANSWER_LIMIT);
  });

  it('caps the accepted-commit patch and the working diff the same way', () => {
    const { memory, write, git } = fixture();
    const saved = memory.saveHuman(OWNER_HUMAN_CONTEXT, {
      botSlug: 'atlas',
      path: 'notes/big.md',
      body: markdown(900 * KiB),
      expectedHead: git('rev-parse', 'HEAD'),
      editId: 'budget-edit',
    });
    const patch = memory.diff('atlas', saved.sha);
    expect(answerBytes(patch)).toBeLessThan(RELAY_ANSWER_LIMIT);
    expect(patch.truncated).toBe(true);
    write('notes/big.md', markdown(1024 * KiB, 7));
    const working = memory.workingDiff('atlas', 'notes/big.md', 'current');
    expect(answerBytes(working)).toBeLessThan(RELAY_ANSWER_LIMIT);
    expect(working).toMatchObject({ truncated: true });
    expect(working.markdown).toBeUndefined();
    write('notes/new.md', markdown(1024 * KiB, 9));
    const untracked = memory.workingDiff('atlas', 'notes/new.md', 'untracked');
    expect(answerBytes(untracked)).toBeLessThan(RELAY_ANSWER_LIMIT);
    expect(untracked).toMatchObject({ truncated: true, binary: false });
  });

  it('validates maxBytes and path at the bridge', () => {
    const { memory } = fixture();
    const methods = createMemoryBridgeMethods(
      OWNER_HUMAN_CONTEXT,
      { registry: undefined as never, memory },
      () => ({ botSlug: 'atlas' }),
    );
    for (const maxBytes of [0, 1023, MEMORY_ANSWER_BYTES_MAX + 1, 1.5, '4096'])
      expect(methods.memoryFile({ channelId: 'dm', path: 'a.md', maxBytes })).toMatchObject({
        ok: false,
        error: { code: 'invalid-input' },
      });
    expect(
      methods.memoryGitCommitDiff({ channelId: 'dm', sha: 'a'.repeat(40), path: ' ' }),
    ).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
  });
});

it('builds a full-file download path the encrypted gateway accepts', () => {
  for (const path of ['notes/2026/日记 & 计划.md', 'a+b=c?.md', 'top.md']) {
    const url = memoryFileDownloadPath('atlas', path);
    expect(encryptedGatewayPathAllowed('/botharness-device' + url)).toBe(true);
    const query = new URL('http://host' + url).searchParams;
    expect([query.get('slug'), query.get('path')]).toEqual(['atlas', path]);
  }
  expect(
    encryptedGatewayPathAllowed(
      '/botharness-device/api/botharness/memory/file?' +
        new URLSearchParams({ slug: 'atlas', path: 'notes/a.md' }),
    ),
  ).toBe(false);
});
