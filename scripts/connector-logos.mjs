#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const catalog = readFileSync(`${root}packages/core/src/connectors/catalog.ts`, 'utf8');
const services = [...catalog.matchAll(/service: '([a-z0-9_]+)'/g)].map((match) => match[1]);
const UNSAFE = /<script|<foreignObject|<image|\bon[a-z]+=|(?:xlink:)?href="(?!#)/i;

const entries = [];
for (const service of services) {
  const response = await fetch(`https://logos.composio.dev/api/${service}`);
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || !type.startsWith('image/svg+xml'))
    throw new Error(`${service}: ${response.status} ${type}`);
  const svg = (await response.text()).replace(/\s+/g, ' ').trim();
  if (UNSAFE.test(svg)) throw new Error(`${service}: the logo contains active or external content`);
  entries.push(`  ${service}: ${JSON.stringify(svg)},`);
}

const file = `${root}packages/host-client/src/shared/connector-logos.ts`;
const source = readFileSync(file, 'utf8');
const helpers = source.slice(source.indexOf('const ALIASES'));
writeFileSync(
  file,
  `const SVG: Readonly<Record<string, string>> = {
${entries.join('\n')}
};

${helpers}`,
);
console.log(`wrote ${entries.length} logos`);
