import { describe, expect, it } from 'vitest';
import type { ConnectorAction } from '@botharness/host-protocol/connector-action';
import { approvalContent } from '../src/requests';
import {
  connectorActionRows,
  connectorActionIncomplete,
  connectorActionOthers,
  connectorPreviewSubject,
  visibleInput,
} from '../src/shared/connector-action';

const action: ConnectorAction = {
  service: 'gmail',
  app: 'Gmail',
  action: 'Send email',
  verb: 'send-email',
  other: 0,
  fields: [{ key: 'to', values: ['ann@example.com'] }],
};
const request = { toolName: 'google_gmail_send', role: 'orchestrator', cwd: '/qa', input: '{}' };

describe('connector actions for every client', () => {
  it('keeps a valid summary and reads a malformed one as unavailable', () => {
    const connectorAction = { actions: [action], omitted: 0 };
    expect(
      approvalContent({ ...request, connectorAction: { ...connectorAction, extra: 1 } })
        ?.connectorAction,
    ).toEqual(connectorAction);
    for (const malformed of [
      null,
      {},
      { actions: [], omitted: 0 },
      { actions: [action, { app: 'Gmail' }], omitted: 0 },
      { actions: [action], omitted: -1 },
      { actions: [action], omitted: 0, other: 'x' },
    ])
      expect(approvalContent({ ...request, connectorAction: malformed })?.connectorAction).toEqual({
        actions: [],
        omitted: 0,
        unavailable: true,
      });
    expect(approvalContent(request)).not.toHaveProperty('connectorAction');
  });

  it('keeps the incomplete mark of an action through the reader', () => {
    expect(
      approvalContent({
        ...request,
        connectorAction: {
          actions: [{ ...action, incomplete: true, accountUnclear: true, known: true }],
          omitted: 0,
        },
      })?.connectorAction?.actions[0],
    ).toEqual({ ...action, incomplete: true, accountUnclear: true, known: true });
  });

  it('counts a field this client cannot read instead of hiding it', () => {
    expect(
      approvalContent({
        ...request,
        connectorAction: {
          actions: [{ ...action, verb: 'future', fields: [...action.fields, { key: 'room' }] }],
          omitted: 0,
        },
      })?.connectorAction?.actions[0],
    ).toEqual({ ...action, verb: undefined, other: 1 });
  });

  it('joins an event start and end into one time and keeps unclear times as given', () => {
    const time = (start: string, end: string) =>
      connectorActionRows(
        {
          ...action,
          fields: [
            { key: 'title', values: ['Planning'] },
            { key: 'start', values: [start] },
            { key: 'end', values: [end] },
          ],
        },
        'en',
      ).find(({ key }) => key === 'time')?.values;
    expect(time('2026-12-01T09:00', 'later')).toEqual(['2026-12-01T09:00 – later']);
    const shown = time('2026-12-01T09:00:00+08:00', '2026-12-01T10:00:00Z');
    expect(shown).toHaveLength(2);
    expect(shown?.[0]).not.toContain('T09:00:00');
    expect(shown?.[1]).toBe('2026-12-01T09:00:00+08:00 – 2026-12-01T10:00:00Z');
    expect(
      connectorActionRows({ ...action, fields: [{ key: 'start', values: ['a'] }] }, 'en'),
    ).toEqual([{ key: 'time', values: ['a'], omitted: 0, marked: [], hidden: false }]);
  });

  it('never turns an impossible date into another one', () => {
    for (const impossible of [
      '2026-02-31T09:00:00Z',
      '2026-02-29T09:00:00Z',
      '2026-13-01T09:00:00Z',
      '2026-12-01T24:00:00Z',
      '2026-12-01T09:60:00Z',
      '2026-12-01T09:00:00+25:00',
      '2026-12-01T09:00:00+08:75',
    ])
      expect(
        connectorActionRows({ ...action, fields: [{ key: 'start', values: [impossible] }] }, 'en'),
      ).toEqual([{ key: 'time', values: [impossible], omitted: 0, marked: [], hidden: false }]);
    expect(
      connectorActionRows(
        { ...action, fields: [{ key: 'start', values: ['2028-02-29T09:00:00Z'] }] },
        'en',
      )[0]?.values,
    ).toHaveLength(2);
  });

  it('does not read an end alone as a start', () => {
    expect(
      connectorActionRows({ ...action, fields: [{ key: 'end', values: ['b'] }] }, 'en')[0]?.values,
    ).toEqual(['– b']);
  });

  it('keeps every value when a start or end repeats', () => {
    expect(
      connectorActionRows(
        {
          ...action,
          fields: [
            { key: 'start', values: ['a', '2026-12-01T09:00:00Z'] },
            { key: 'end', values: ['b'] },
          ],
        },
        'en',
      )[0]?.values.join(' '),
    ).toMatch(/a .*2026-12-01T09:00:00Z.* – b/u);
  });

  it('reports when the full call holds more than the card', () => {
    expect(connectorActionIncomplete({ actions: [action], omitted: 0 })).toBe(false);
    for (const summary of [
      { actions: [], omitted: 0, unavailable: true as const },
      { actions: [{ ...action, incomplete: true as const }], omitted: 0 },
      { actions: [{ ...action, accountUnclear: true as const }], omitted: 0 },
      { actions: [action], omitted: 0, other: 1 },
      { actions: [action], omitted: 1 },
      { actions: [{ ...action, other: 1 }], omitted: 0 },
      {
        actions: [{ ...action, fields: [{ ...action.fields[0]!, truncated: true as const }] }],
        omitted: 0,
      },
      { actions: [{ ...action, fields: [{ ...action.fields[0]!, omitted: 2 }] }], omitted: 0 },
    ])
      expect(connectorActionIncomplete(summary)).toBe(true);
  });

  it('names the app a stored preview asks for without any argument', () => {
    expect(connectorPreviewSubject('google_gmail_send')).toBe('Gmail');
    expect(connectorPreviewSubject('google_gmail_draft')).toBe('Gmail');
    expect(connectorPreviewSubject('google_calendar_create_event')).toBe('Google Calendar');
    expect(connectorPreviewSubject('connector_request')).toBe('');
    expect(connectorPreviewSubject('mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL')).toBe('');
    expect(connectorPreviewSubject('bash')).toBeUndefined();
    expect(connectorPreviewSubject('toString')).toBeUndefined();
  });

  it('escapes the invisible letters and selectors the summary replaces', () => {
    for (const code of [0x3164, 0x115f, 0x1160, 0x2800, 0xffa0, 0x34f, 0xfe0f, 0xe0100, 0x180e]) {
      const hidden = String.fromCodePoint(code);
      expect(visibleInput(`a${hidden}b`)).not.toContain(hidden);
      expect(visibleInput(`a${hidden}b`)).toContain(code.toString(16));
    }
    expect(visibleInput('{\n  "to": "中文 ok"\n}')).toBe('{\n  "to": "中文 ok"\n}');
  });

  it('escapes unassigned ignorable characters and floods of combining marks', () => {
    for (const code of [0x2065, 0xfff0, 0xe0002, 0xe0fff])
      expect(visibleInput(String.fromCodePoint(code))).toContain(code.toString(16));
    const flood = visibleInput('e' + '\u0301'.repeat(10));
    expect(flood.match(/\p{M}/gu)).toHaveLength(4);
    expect(flood).toBe('e' + '\u0301'.repeat(4) + '\\u0301'.repeat(6));
  });

  it('keeps the names of other keys and batch settings as bounded text', () => {
    const connectorAction = {
      actions: [{ ...action, other: 20, otherKeys: ['is_html'], otherMore: 19 }],
      omitted: 0,
      other: 1,
      otherKeys: ['bcc'],
      metadata: ['thought'],
    };
    expect(approvalContent({ ...request, connectorAction })?.connectorAction).toEqual(
      connectorAction,
    );
    expect(connectorActionOthers(connectorAction)).toEqual({ names: ['bcc'], more: 0 });
    expect(connectorActionOthers(connectorAction.actions[0]!)).toEqual({
      names: ['is_html'],
      more: 19,
    });
    expect(connectorActionOthers({ ...action, other: 3 })).toEqual({ names: [], more: 3 });
    expect(
      approvalContent({
        ...request,
        connectorAction: { ...connectorAction, metadata: [1], otherKeys: 'x' },
      })?.connectorAction,
    ).toMatchObject({ other: 1 });
    expect(
      connectorActionIncomplete({ actions: [action], omitted: 0, metadata: ['thought'] }),
    ).toBe(true);
  });

  it('keeps labelled values raw and drops labels that do not fit', () => {
    const start = {
      key: 'start' as const,
      values: ['2026-12-01T09:00:00Z', '2026-12-02T09:00:00Z'],
      labels: ['start_datetime', 'start'],
    };
    const parsed = approvalContent({
      ...request,
      connectorAction: {
        actions: [{ ...action, fields: [start, { key: 'to', values: ['a'], labels: ['x', 'y'] }] }],
        omitted: 0,
      },
    })?.connectorAction?.actions[0];
    expect(parsed?.fields).toEqual([start, { key: 'to', values: ['a'] }]);
    expect(
      connectorActionRows(
        { ...action, fields: [start, { key: 'end', values: ['2026-12-01T10:00:00Z'] }] },
        'en',
      ),
    ).toEqual([
      {
        key: 'time',
        values: ['2026-12-01T09:00:00Z', '2026-12-02T09:00:00Z', '2026-12-01T10:00:00Z'],
        labels: ['start_datetime', 'start', 'end'],
        omitted: 0,
        marked: [],
        hidden: false,
      },
    ]);
  });

  it('keeps a field with only invisible characters', () => {
    expect(
      approvalContent({
        ...request,
        connectorAction: {
          actions: [{ ...action, fields: [{ key: 'body', values: [], hidden: true }] }],
          omitted: 0,
        },
      })?.connectorAction?.actions[0]?.fields,
    ).toEqual([{ key: 'body', values: [], hidden: true }]);
  });

  it('keeps marks of unusual addresses and drops impossible ones', () => {
    const marked = (value: unknown) =>
      approvalContent({
        ...request,
        connectorAction: {
          actions: [{ ...action, fields: [{ key: 'to', values: ['a', 'b'], marked: value }] }],
          omitted: 0,
        },
      })?.connectorAction?.actions[0]?.fields[0]?.marked;
    expect(marked([1])).toEqual([1]);
    expect(marked([5, -1, 'x', 0])).toEqual([0]);
    expect(marked('x')).toBeUndefined();
  });

  it('escapes characters that could reorder or hide the full call', () => {
    expect(visibleInput('{"to":"a\u202e\u200b\u2066b"}\n')).toBe(
      '{"to":"a\\u202e\\u200b\\u2066b"}\n',
    );
  });
});
