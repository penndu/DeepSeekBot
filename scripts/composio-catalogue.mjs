#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('..', import.meta.url));
const PAGES = 'https://docs.composio.dev/toolkits';
export const SNAPSHOT = 'packages/core/test/fixtures/composio/catalogue.txt';
const REQUEST_GAP_MS = 1000;
const WRITE_HINT = /^(?:create|update|delete|destructive)Hint$/u;
const CREDENTIAL =
  /(?:^|_)(?:access|action|auth|bearer|id|include|oauth|payment|refresh|session)_?tokens?$|^tokens?$|passw|passcode|passphrase|credential|(?:^|_)(?:api|private)_?key$|(?:^|_)secret$|^jwt$|^authorization$|select_?user|shared_?link$/u;
const REACH = /^url$|_url$|^plugin_?data$|^analytics$|domain_?admin|override/u;
const CHANGE =
  /update_?history|update_?viewed|mark_?(?:as_?)?read|create_?if|^(?:subscribe|watch|upsert|reset)(?:_|$)/u;
const CHANGE_VALUE =
  /(?:^|_)(?:create|delete|link|mark|send|share|store|subscribe|update|watch|write)(?:_|$)/iu;
const CHANGE_TEXT =
  /\brecords? (?:analytics|a view)|should record|\bmarks? (?:it|them|the|this|these|each|all)\b|'?recently viewed'?|\bcreates? (?:a|an|new)\b|\bsubscribes?\b to|temporary (?:download )?link|\bfull @odata|accepts either the full|shared link url|\bpassword\b|\bpasscode\b|\bprivate key\b|override (?:share )?permissions|domain administrator/iu;
const REVIEWED = new Map([
  ['AIRTABLE_LIST_RECORDS filterByFormula', 'a filter formula; it changes nothing'],
  ['GITHUB_LOOKUP_GITHUB_RESOURCE url', 'a github.com address to look up'],
  ['HUBSPOT_GET_ALL_MARKETING_EMAILS_FOR_A_HUBSPOT_ACCOUNT type', 'a filter on the email type'],
  ['HUBSPOT_SEARCH_FILES file_url', 'a filter on the file record'],
  ['JIRA_GET_ALL_PROJECTS action', 'a filter on the permission the user holds'],
  ['NOTION_FETCH_ALL_BLOCK_CONTENTS page_url', 'a Notion page address in place of its id'],
]);

export function parsePage(markdown, html) {
  const version = /^- \*\*Version:\*\* (\S+)/mu.exec(markdown)?.[1] ?? '';
  const declared = Number(/^- \*\*Tools:\*\* (\d+)/mu.exec(markdown)?.[1] ?? Number.NaN);
  const start = markdown.indexOf('\n## Tools');
  const rest = start < 0 ? '' : markdown.slice(start);
  const end = rest.indexOf('\n## Triggers');
  const section = end < 0 ? rest : rest.slice(0, end);
  const hints = pageHints(html);
  const tools = new Map();
  for (const part of section.split(/^\*\*Slug:\*\* /mu).slice(1)) {
    const slug = /^`([^`]+)`/u.exec(part)?.[1];
    if (slug === undefined) continue;
    const [body] = part.split('#### Output');
    const [description, inputs = ''] = body.split('#### Input Parameters');
    const params = [
      ...inputs.matchAll(/^\| `([^`]+)` \| ([^\n]*?) \| (?:Yes|No) \| ?([^\n]*)/gmu),
    ].map(([, name, type, text]) => ({
      name,
      values: [...type.matchAll(/"([^"]+)"/gu)].map((match) => match[1]),
      text: text.replace(/\|\s*$/u, '').trim(),
    }));
    tools.set(slug, {
      hint: hints.get(slug) ?? 'none',
      digest: digest(description),
      inputs: digest(inputs),
      params: params.map(({ name }) => name).toSorted(),
      details: params,
    });
  }
  return { version, declared, tools };
}

function digest(text) {
  return createHash('sha256').update(text.trim()).digest('hex').slice(0, 8);
}

function pageHints(html) {
  const text = html.replaceAll('\\"', '"');
  const starts = [...text.matchAll(/\{"slug":"([A-Z0-9_]+)","name":/gu)];
  const hints = new Map();
  for (const [index, match] of starts.entries()) {
    const part = text.slice(match.index, starts[index + 1]?.index);
    const tags = /"tags":\[([^\]]*)\],"is_deprecated":/u.exec(part)?.[1];
    if (tags === undefined) continue;
    const list = tags.replaceAll('"', '').split(',');
    hints.set(
      match[1],
      list.some((tag) => WRITE_HINT.test(tag))
        ? 'write'
        : list.includes('readOnlyHint')
          ? 'read'
          : 'none',
    );
  }
  return hints;
}

export function formatSnapshot(pages) {
  const lines = [];
  for (const [service, { version, tools }] of pages) {
    lines.push(`# ${service} ${version}`);
    for (const [slug, { hint, digest: words, inputs, params }] of [...tools].toSorted(([a], [b]) =>
      a < b ? -1 : 1,
    ))
      lines.push(
        hint === 'read'
          ? [slug, hint, words, inputs, params.join(',')].join(' ').trimEnd()
          : `${slug} ${hint}`,
      );
  }
  return `${lines.join('\n')}\n`;
}

export function parseSnapshot(text) {
  const pages = new Map();
  let tools = new Map();
  for (const line of text.split('\n').filter(Boolean)) {
    if (line.startsWith('# ')) {
      const [, service, version] = line.split(' ');
      tools = new Map();
      pages.set(service, { version, tools });
      continue;
    }
    const [slug, hint, words = '', inputs = '', params = ''] = line.split(' ');
    tools.set(slug, {
      hint,
      digest: words,
      inputs,
      params: params === '' ? [] : params.split(','),
    });
  }
  return pages;
}

export function riskyParams(params) {
  return params.filter((name) => {
    const spaced = name
      .replace(/([a-z])([A-Z])/gu, '$1_$2')
      .replace(/[^A-Za-z0-9]+/gu, '_')
      .toLowerCase();
    return [spaced, spaced.replaceAll('_', '')].some((form) =>
      [CREDENTIAL, REACH, CHANGE].some((pattern) => pattern.test(form)),
    );
  });
}

function riskyInputs(slug, { params, details = [] }) {
  const names = new Set(riskyParams(params));
  for (const { name, values, text } of details)
    if (values.some((value) => CHANGE_VALUE.test(value)) || CHANGE_TEXT.test(text)) names.add(name);
  return [...names].filter((name) => !REVIEWED.has(`${slug} ${name}`));
}

export function compare(before, after, reads) {
  const found = [];
  const add = (kind, slug, detail = '') =>
    found.push({ kind, slug, detail, listed: reads.has(slug) });
  for (const [service, { version, tools }] of after) {
    const old = before.get(service);
    if (old !== undefined && old.version !== version)
      add('version', service, `${old.version} -> ${version}`);
    for (const [slug, tool] of tools) {
      const was = old?.tools.get(slug);
      if (was === undefined) {
        add('added', slug, tool.hint);
        continue;
      }
      if (was.hint !== tool.hint) add('hint', slug, `${was.hint} -> ${tool.hint}`);
      if (was.hint !== 'read' || tool.hint !== 'read') continue;
      const gained = tool.params.filter((name) => !was.params.includes(name));
      const lost = was.params.filter((name) => !tool.params.includes(name));
      if (was.inputs !== tool.inputs)
        add(
          'inputs',
          slug,
          [...gained.map((name) => `+${name}`), ...lost.map((name) => `-${name}`)].join(' '),
        );
      if (was.digest !== tool.digest) add('description', slug);
    }
    for (const slug of old?.tools.keys() ?? []) if (!tools.has(slug)) add('removed', slug);
  }
  return found;
}

export function unsafeReads(pages, reads, writeArguments) {
  const tools = new Map([...pages.values()].flatMap((page) => [...page.tools]));
  const fold = (name) => name.toLowerCase().replace(/[^a-z0-9]/gu, '');
  return [...reads].flatMap((slug) => {
    const tool = tools.get(slug);
    if (tool === undefined) return [`${slug}: not on the page`];
    if (tool.hint !== 'read') return [`${slug}: hint ${tool.hint}`];
    const covered = new Set(Object.keys(writeArguments[slug] ?? {}).map(fold));
    const risky = riskyInputs(slug, tool).filter((name) => !covered.has(fold(name)));
    return risky.length > 0 ? [`${slug}: parameter ${risky.join(', ')}`] : [];
  });
}

export function outcome({ write, errors, unsafe, changes }) {
  const sound = errors.length === 0 && unsafe.length === 0;
  return { record: write && sound, failed: !sound || (changes.length > 0 && !write) };
}

registerHooks({
  resolve(specifier, context, next) {
    const source =
      specifier.startsWith('.') && context.parentURL?.endsWith('.ts')
        ? specifier.replace(/\.js$/u, '.ts')
        : specifier;
    return next(source, context);
  },
});

async function source(path) {
  return import(pathToFileURL(join(root, 'packages/core/src/connectors', path)).href);
}

async function load(service, from) {
  if (from !== undefined)
    return ['md', 'html'].map((type) => readFileSync(join(from, `${service}.${type}`), 'utf8'));
  const get = async (url) => {
    await wait(REQUEST_GAP_MS);
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response.text();
  };
  return [await get(`${PAGES}/${service}.md`), await get(`${PAGES}/${service}`)];
}

async function main() {
  const { values } = parseArgs({
    options: { write: { type: 'boolean', default: false }, from: { type: 'string' } },
  });
  const { COMPOSIO_READS, COMPOSIO_WRITE_ARGUMENTS } = await source('composio-reads.ts');
  const { CONNECTOR_CATALOG } = await source('catalog.ts');
  const pages = new Map();
  const errors = [];
  for (const { service } of CONNECTOR_CATALOG) {
    const page = parsePage(...(await load(service, values.from)));
    const untagged = [...page.tools.values()].filter(({ hint }) => hint === 'none').length;
    if (page.version === '' || page.tools.size === 0)
      errors.push(`${service}: page not understood`);
    if (Math.abs(page.tools.size - page.declared) > 2)
      errors.push(`${service}: ${page.tools.size} tools read, page says ${page.declared}`);
    if (untagged > page.tools.size / 10)
      errors.push(`${service}: ${untagged} tools without a hint`);
    pages.set(service, page);
  }
  const before = parseSnapshot(readFileSync(join(root, SNAPSHOT), 'utf8'));
  const changes = compare(before, pages, COMPOSIO_READS);
  const print = (line) => process.stdout.write(`${line}\n`);
  for (const { kind, slug, detail, listed } of changes)
    print(`${listed ? 'READ ' : ''}${kind} ${slug} ${detail}`.trim());
  const unsafe = unsafeReads(pages, COMPOSIO_READS, COMPOSIO_WRITE_ARGUMENTS);
  for (const line of unsafe) print(`UNSAFE ${line}`);
  for (const line of errors) print(`ERROR ${line}`);
  print(
    `${pages.size} apps, ${COMPOSIO_READS.size} reads, ${changes.length} changes, ${changes.filter(({ listed }) => listed).length} on a listed read, ${unsafe.length} unsafe`,
  );
  const { record, failed } = outcome({ write: values.write, errors, unsafe, changes });
  if (record) {
    writeFileSync(join(root, SNAPSHOT), formatSnapshot(pages));
    print(`wrote ${SNAPSHOT}`);
  }
  if (failed) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
