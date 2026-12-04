import { describe, expect, it } from 'vitest';

import type { ConnectorAction } from '@botharness/host-protocol/connector-action';
import { browserSiteView } from '../src/shared/browser-site';
import { connectorActionOthers } from '../src/shared/connector-action';
import { connectorSceneView, type ConnectorEventView } from '../src/shared/connector-scene';
import { connectorWhen } from '../src/shared/connector-when';
import { shownLine, shownPath } from '../src/shared/shown-line';
import { skillInstallView } from '../src/shared/skill-install';

type Fields = ConnectorAction['fields'];
const event = (fields: Fields, patch: Partial<ConnectorAction> = {}): ConnectorAction => ({
  service: 'googlecalendar',
  app: 'Google Calendar',
  action: 'Create event',
  verb: 'create-event',
  fields,
  other: 2,
  otherKeys: ['location', 'send_updates'],
  scene: { kind: 'event', other: 1, otherKeys: ['send_updates'], facts: [], bodies: [] },
  ...patch,
});
const plain = (...values: string[]) => values.map((value) => ({ value }));
const at = (start?: string, end?: string, zone?: string, patch?: Partial<ConnectorAction>) =>
  connectorWhen(
    event(
      [
        ...(start === undefined ? [] : [{ key: 'start' as const, values: [start] }]),
        ...(end === undefined ? [] : [{ key: 'end' as const, values: [end] }]),
        ...(zone === undefined ? [] : [{ key: 'timezone' as const, values: [zone] }]),
      ],
      patch,
    ),
    'en-US',
  );

describe('event time', () => {
  it('shows the date and time as written, with the zone as given', () => {
    expect(at('2026-12-03T15:00:00', '2026-12-03T16:00', 'Asia/Shanghai').when).toEqual({
      day: { month: 'Dec', day: '3', weekday: 'Thu' },
      date: 'Thu, Dec 3, 2026',
      time: '15:00',
      until: '16:00',
      zone: 'Asia/Shanghai',
    });
    expect(at('2026-12-03T23:00:00-05:00', '2026-12-04T01:00:00-05:00').when).toMatchObject({
      date: 'Thu, Dec 3, 2026',
      time: '23:00',
      until: 'Fri, Dec 4, 2026 01:00',
      zone: 'UTC\u221205:00',
    });
    expect(at('2026-12-03T15:00:00').when).not.toHaveProperty('zone');
    expect(at('2026-12-03').when).toMatchObject({ date: 'Thu, Dec 3, 2026' });
    expect(at('2026-12-03').when).not.toHaveProperty('time');
  });

  it('never normalises an impossible date or time', () => {
    for (const value of [
      '2026-02-30T10:00:00',
      '2026-13-01T10:00:00Z',
      '2026-12-03T25:00:00',
      '2026-12-03T10:60:00',
      '2026-12-03T10:00:30',
      '2026-12-03 10:00',
      '0026-12-03T10:00:00',
      'tomorrow',
      '2026-12-03T10:00:00+25:00',
      '2026-12-03T10:00:00Z\u200b',
    ])
      expect(at(value)).toEqual({ raw: plain(value), issue: 'date' });
    expect(at('2026-12-03T10:00:00', '2026-02-30T10:00:00')).toEqual({
      raw: plain('2026-12-03T10:00:00', '– 2026-02-30T10:00:00'),
      issue: 'date',
    });
    expect(at(undefined, '2026-12-03T10:00:00').when).toBeUndefined();
  });

  it('never reads a time through an unknown, hidden or contradicting zone', () => {
    for (const zone of ['Mars/Base', 'PST8', '+08:00', 'Asia/Shanghai ', 'UTC; DROP'])
      expect(at('2026-12-03T10:00:00', undefined, zone)).toEqual({
        raw: plain('2026-12-03T10:00:00'),
        issue: 'zone',
      });
    expect(at('2026-12-03T10:00:00-05:00', undefined, 'Asia/Shanghai').issue).toBe('conflict');
    expect(at('2026-12-03T10:00:00+08:00', undefined, 'Asia/Shanghai').when?.zone).toBe(
      'Asia/Shanghai · UTC+08:00',
    );
    expect(at('2026-12-03T10:00:00+08:00', '2026-12-03T10:00:00+09:00').issue).toBe('conflict');
    expect(at('2026-12-03T10:00:00+08:00', '2026-12-03T11:00:00').issue).toBe('zone');
    expect(
      connectorWhen(
        event([
          { key: 'start', values: ['2026-12-03T10:00:00'] },
          { key: 'timezone', values: [], hidden: true },
        ]),
        'en-US',
      ).when,
    ).toBeUndefined();
  });

  it('shows the source when a time is given twice, cut short or invisible', () => {
    const start = { key: 'start' as const, values: ['2026-12-03T10:00:00'] };
    for (const field of [
      { ...start, values: [...start.values, '2026-12-04T10:00:00'] },
      { ...start, labels: ['Start'] },
      { ...start, truncated: true as const },
      { ...start, values: [], hidden: true as const },
    ])
      expect(connectorWhen(event([field]), 'en-US')).toMatchObject({ issue: 'date' });
    expect(connectorWhen(event([]), 'en-US')).toEqual({ raw: [] });
  });

  it('keeps the label of every time it cannot place', () => {
    const labelled = connectorWhen(
      event([
        {
          key: 'start',
          values: ['2026-12-03T10:00:00', '2026-12-04T10:00:00'],
          labels: ['start_datetime', 'startDateTime'],
        },
        { key: 'end', values: ['2026-12-03T11:00:00'] },
      ]),
      'en-US',
    );
    expect(labelled).toEqual({
      raw: [
        { value: '2026-12-03T10:00:00', label: 'start_datetime' },
        { value: '2026-12-04T10:00:00', label: 'startDateTime' },
        { value: '– 2026-12-03T11:00:00' },
      ],
      issue: 'date',
    });
  });

  it('says so when an event ends before it starts', () => {
    expect(at('2026-12-03T10:00:00', '2026-12-03T09:00:00').when).toMatchObject({ early: true });
    expect(at('2026-12-03T10:00:00Z', '2026-12-03T09:59:00Z').when).toMatchObject({ early: true });
    for (const end of ['2026-12-03T10:00:00', '2026-12-03T11:00:00'])
      expect(at('2026-12-03T10:00:00', end).when).not.toHaveProperty('early');
  });

  it('never reads a date that was omitted, cut or given twice', () => {
    const fact = { key: 'startDate' as const, values: ['2026-12-03'] };
    for (const patch of [
      { values: [], omitted: 1 },
      { omitted: 1 },
      { truncated: true as const },
      { values: ['2026-12-03', '2026-12-04'] },
    ]) {
      const scene = {
        kind: 'event' as const,
        other: 0,
        facts: [{ ...fact, ...patch }],
        bodies: [],
      };
      const found = at(undefined, undefined, undefined, { scene });
      expect(found.when).toBeUndefined();
      expect(found.issue).toBe('date');
    }
    const ended = [fact, { key: 'endDate' as const, values: ['2026-12-03'] }];
    expect(
      at(undefined, undefined, undefined, {
        scene: { kind: 'event', other: 0, facts: ended, bodies: [] },
      }).when,
    ).toMatchObject({ none: true, exclusive: true });
    const back = [fact, { key: 'endDate' as const, values: ['2026-12-02'] }];
    expect(
      at(undefined, undefined, undefined, {
        scene: { kind: 'event', other: 0, facts: back, bodies: [] },
      }).when,
    ).toMatchObject({ early: true });
    expect(
      at('2026-12-03T10:00:00', undefined, undefined, {
        scene: { kind: 'event', other: 0, facts: [fact], bodies: [] },
      }),
    ).toEqual({
      raw: [{ value: '2026-12-03T10:00:00' }, { value: '2026-12-03', label: 'start_date' }],
      issue: 'date',
    });
  });

  it('reads all-day dates and says the end is not included', () => {
    const facts = [
      { key: 'startDate' as const, values: ['2026-12-03'] },
      { key: 'endDate' as const, values: ['2026-12-05'] },
    ];
    const scene = { kind: 'event' as const, other: 0, facts, bodies: [] };
    expect(at(undefined, undefined, undefined, { scene }).when).toEqual({
      day: { month: 'Dec', day: '3', weekday: 'Thu' },
      date: 'Thu, Dec 3, 2026',
      until: 'Sat, Dec 5, 2026',
      exclusive: true,
      allDay: true,
    });
    expect(at('2026-12-03T10:00:00', undefined, undefined, { scene }).issue).toBe('date');
  });
});

describe('connector scene view', () => {
  const view = (action: ConnectorAction) => connectorSceneView(action, 'en-US');

  it('places the time once and keeps every other field and fact', () => {
    const found = view(
      event(
        [
          { key: 'account', values: ['Work'] },
          { key: 'title', values: ['Review'] },
          { key: 'start', values: ['2026-12-03T15:00:00'] },
          { key: 'timezone', values: ['Asia/Shanghai'] },
          { key: 'duration', values: ['1 h'] },
          { key: 'attendees', values: ['ann@example.com'], marked: [0], omitted: 2 },
        ],
        {
          scene: {
            kind: 'event',
            other: 0,
            identity: 'work@northwind.example',
            facts: [{ key: 'location', values: ['Room 4'] }],
            bodies: [],
          },
        },
      ),
    ) as ConnectorEventView;
    expect(found.rows.map(({ key }) => key)).toEqual(['duration', 'attendees', 'location']);
    expect(found.rows[1]).toMatchObject({ marked: [0], omitted: 2 });
    expect(found.account).toEqual({ label: 'Work', identity: 'work@northwind.example' });
    const raw = view(
      event([
        { key: 'start', values: ['2026-12-03T15:00:00'] },
        { key: 'timezone', values: ['Mars/Base'] },
      ]),
    ) as ConnectorEventView;
    expect(raw.rows.map(({ key }) => key)).toEqual(['timezone']);
    expect(raw.raw).toEqual(plain('2026-12-03T15:00:00'));
  });

  it('keeps the general card and its whole list of fields when the scene cannot be drawn', () => {
    const { verb: _verb, ...unknown } = event([]);
    for (const action of [unknown, event([], { incomplete: true })]) {
      expect(view(action)).toBeUndefined();
      expect(connectorActionOthers(action).names).toEqual(['location', 'send_updates']);
    }
    expect(connectorActionOthers(event([])).names).toEqual(['send_updates']);
  });
});

const skillCall = (patch: Record<string, unknown> = {}, call: Record<string, unknown> = {}) =>
  JSON.stringify({
    parentShellCallId: 'shell',
    scope: 'global',
    command: 'skills-add',
    target: 'ada',
    previousValue: null,
    patch: {
      source: 'https://github.com/northwind/skills',
      name: 'report-writer',
      hash: 'abc',
      verdict: 'clean',
      findings: [],
      scripts: [],
      files: [{ path: 'SKILL.md', size: 1 }],
      global: false,
      ...patch,
    },
    ...call,
  });
const skill = (patch?: Record<string, unknown>, call?: Record<string, unknown>) =>
  skillInstallView('deepseekbot skills-add', skillCall(patch, call));

describe('Skill install view', () => {
  it('reads the reviewed files, scripts, findings and who gets it', () => {
    expect(
      skill({
        verdict: 'warning',
        scripts: ['run.sh'],
        findings: [{ kind: 'download-exec', path: 'run.sh', line: 3, severity: 'warning' }],
        onConflict: 'replace',
      }),
    ).toEqual({
      name: 'report-writer',
      source: 'https://github.com/northwind/skills',
      target: { kind: 'bot', slug: 'ada' },
      files: ['SKILL.md'],
      scripts: ['run.sh'],
      findings: [{ kind: 'download-exec', path: 'run.sh', line: 3, severity: 'warning' }],
      verdict: 'warning',
      conflict: 'replace',
      other: [],
    });
    expect(skill({ global: true }, { target: 'global' })?.target).toEqual({ kind: 'all' });
    expect(skill({ global: undefined }, { target: 'global' })?.target).toEqual({ kind: 'all' });
    expect(skill({}, { target: 'global' })?.target).toEqual({ kind: 'bot', slug: 'global' });
    expect(skill({ extra: 1 }, { also: 2 })?.other).toEqual(['also', 'patch.extra']);
  });

  it('keeps the general card for a command line, another tool or a shape it cannot read', () => {
    expect(skillInstallView('deepseekbot skills-update', skillCall())).toBeUndefined();
    expect(skillInstallView('mcp__x__skills-add', skillCall())).toBeUndefined();
    expect(skillInstallView('deepseekbot skills-add', '{')).toBeUndefined();
    expect(skill({}, { via: 'cli' })).toBeUndefined();
    expect(skill({ argv: ['skills-add'] })).toBeUndefined();
    for (const patch of [
      { verdict: 'blocked' },
      { verdict: 'official' },
      { files: [] },
      { files: ['SKILL.md'] },
      { scripts: [7] },
      { findings: [{ kind: 'fine', path: 'a', line: 1, severity: 'warning' }] },
      { name: ' ' },
      { onConflict: 'merge' },
    ])
      expect(skill(patch)).toBeUndefined();
  });

  it('keeps names on one line so they cannot imitate other lines of the card', () => {
    const found = skill({
      name: 'report\nFor: \u202eOwner\u2028 safe',
      source: `Tobs Marketplace (Ann)\r\n${'x'.repeat(400)}`,
      files: [{ path: 'a\u200b/b\n.sh' }],
    })!;
    expect(found.name).toBe('report For: \\u202eOwner safe');
    expect(found.source).not.toMatch(/[\r\n]/u);
    expect([...found.source].length).toBeLessThanOrEqual(201);
    expect(found.files).toEqual(['a\\u200b/b .sh']);
    expect(shownLine(`a${'\u0301'.repeat(20)}`, 200)).toBe(
      `a${'\u0301'.repeat(4)}${'\\u0301'.repeat(16)}`,
    );
    const long = shownPath(`${'a/'.repeat(200)}run.sh`, 160);
    expect(long).toMatch(/^(?:a\/)+….*a\/run\.sh$/u);
    expect([...long].length).toBeLessThanOrEqual(161);
    expect(shownPath('a/run.sh', 160)).toBe('a/run.sh');
    expect(shownLine('x'.repeat(100_000), 10)).toBe(`${'x'.repeat(10)}…`);
  });
});

describe('browser site view', () => {
  const address = {
    scheme: 'https' as const,
    host: 'login.bank.example',
    registrable: 'bank.example',
    rest: '/',
  };

  it('stresses the registrable part of the whole host', () => {
    expect(browserSiteView('browser_open', { target: 'local', profile: 'work', address })).toEqual({
      target: 'local',
      session: 'pages',
      profile: 'work',
      open: 'here',
      address: {
        scheme: 'https://',
        before: 'login.',
        strong: 'bank.example',
        after: '',
        rest: '',
        insecure: false,
        credentials: false,
        cut: false,
      },
    });
    expect(
      browserSiteView('browser_open', {
        target: 'local',
        address: { scheme: 'http', host: '127.0.0.1', port: '80', rest: '/x', cut: true },
      })?.address,
    ).toMatchObject({ before: '', strong: '127.0.0.1', after: ':80', rest: '/x…', insecure: true });
  });

  it('shows an address only for opening one', () => {
    expect(browserSiteView('browser_click', { target: 'local', address })).not.toHaveProperty(
      'open',
    );
    expect(browserSiteView('browser_observe', { target: 'extension' })?.session).toBe('page');
    expect(browserSiteView('bash', { target: 'local', address })).toBeUndefined();
    expect(browserSiteView('browser_open', undefined)).toBeUndefined();
  });
});
