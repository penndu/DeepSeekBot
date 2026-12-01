import { describe, expect, it, vi } from 'vitest';
import { createViewerAdmission } from '../src/http/viewer-admission.js';

const origin = 'http://127.0.0.1:3080';
const cookie = 'fixture=owner';
const owner = { principal: { kind: 'owner' } };

function headers(requestOrigin = origin, requestCookie = cookie): Headers {
  return new Headers({ origin: requestOrigin, cookie: requestCookie });
}

function rejection({ headers }: { headers: Headers }): number | undefined {
  if (headers.get('origin') !== origin) return 403;
  if (headers.get('cookie') !== cookie) return 401;
  return undefined;
}

describe.each([
  {
    api: 'requestRejection',
    connection: { requestRejection: rejection },
  },
  {
    api: 'admit',
    connection: {
      admit(request: { headers: Headers }) {
        const status = rejection(request);
        return status === undefined ? { peer: owner } : { rejection: status };
      },
    },
  },
])('$api', ({ connection }) => {
  const admit = createViewerAdmission(connection);

  it('allows the signed-in owner', () => expect(admit(headers())).toBeUndefined());
  it('rejects a wrong cookie', () => expect(admit(headers(origin, 'fixture=wrong'))).toBe(401));
  it('rejects a missing cookie', () => expect(admit(headers(origin, ''))).toBe(401));
  it('rejects an untrusted origin', () =>
    expect(admit(headers('https://fixture.invalid'))).toBe(403));
});

it('uses the legacy API when both are available and preserves its status', () => {
  const admit = vi.fn(() => ({ peer: owner }));
  const authorize = createViewerAdmission({ requestRejection: () => 403, admit });
  expect(authorize(headers())).toBe(403);
  expect(admit).not.toHaveBeenCalled();
});

it('accepts a principal-less peer only when it is the legacy operator', () => {
  const operator = {};
  expect(
    createViewerAdmission({ operator, admit: () => ({ peer: operator }) })(headers()),
  ).toBeUndefined();
  expect(createViewerAdmission({ operator, admit: () => ({ peer: {} }) })(headers())).toBe(403);
});

it('refuses an authenticated non-owner', () => {
  const admit = () => ({ peer: { principal: { kind: 'member' } } });
  expect(createViewerAdmission({ admit })(headers())).toBe(403);
});

it('preserves the native service-unavailable rejection', () => {
  expect(createViewerAdmission({ admit: () => ({ rejection: 503 }) })(headers())).toBe(503);
});

it('refuses when neither API is usable', () => {
  expect(createViewerAdmission({})(headers())).toBe(503);
  expect(createViewerAdmission(undefined)(headers())).toBe(503);
});

it('refuses when native admission cannot resolve its authentication service', () => {
  const admit = () => {
    throw new Error('cannot get property "connection.authentication" without inject');
  };
  expect(createViewerAdmission({ admit })(headers())).toBe(503);
});

it('refuses malformed responses', () => {
  expect(createViewerAdmission({ admit: () => undefined })(headers())).toBe(503);
  expect(createViewerAdmission({ requestRejection: () => false })(headers())).toBe(503);
});
