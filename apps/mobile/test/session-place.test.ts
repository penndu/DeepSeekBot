import { expect, it } from 'vitest';
import {
  breakableAddress,
  breakablePath,
  folderName,
  sessionMenuHeader,
  sessionPlace,
  sessionEngineLabel,
  sessionPlaceLabel,
} from '../src/ui/chat/session-place';

const hostIcon = { kind: 'symbol', id: 'laptop' } as const;

it('names the worktree folder from a POSIX or Windows path', () => {
  expect(folderName('/Users/me/.t3/worktrees/app/feat-5109-session-drawer')).toBe(
    'feat-5109-session-drawer',
  );
  expect(folderName('/Users/me/code/app/')).toBe('app');
  expect(folderName('C:\\Users\\me\\code\\app')).toBe('app');
  expect(folderName('/')).toBe('/');
});

it('keeps the full path for the menu and only the folder name for the header', () => {
  const place = sessionPlace({ hostIcon, hostName: 'Studio Mac', cwd: '/Users/me/code/app' });
  expect(place).toEqual({
    hostIcon,
    hostName: 'Studio Mac',
    folder: 'app',
    path: '/Users/me/code/app',
  });
  expect(sessionPlaceLabel('Launch plan', place)).toBe('Launch plan, Studio Mac, app');
  expect(sessionMenuHeader('Launch plan', place)).toBe(
    'Launch plan\nStudio Mac\n/\u200bUsers/\u200bme/\u200bcode/\u200bapp',
  );
});

it('names a git Session by its repository and worktree, keeping the full path for the menu', () => {
  const project = { key: 'remote:github.com/acme/shop', name: 'Shop', root: '/work/shop' };
  const cwd = '/work/shop/.claude/worktrees/fix-login';
  const worktree = sessionPlace({
    hostIcon,
    hostName: 'Studio Mac',
    cwd,
    project: { ...project, worktree: 'fix-login' },
  });
  expect(worktree).toMatchObject({ folder: 'Shop · fix-login', path: cwd });
  expect(sessionPlaceLabel('Fix login', worktree)).toBe('Fix login, Studio Mac, Shop · fix-login');
  expect(
    sessionPlace({ hostIcon, hostName: 'Studio Mac', cwd: '/work/shop/public', project }).folder,
  ).toBe('Shop');
});

it('shows only the Host when the Session has no folder', () => {
  const place = sessionPlace({ hostIcon, hostName: 'Studio Mac', cwd: undefined });
  expect(place).toEqual({ hostIcon, hostName: 'Studio Mac' });
  expect(sessionPlaceLabel('Launch plan', place)).toBe('Launch plan, Studio Mac');
  expect(sessionMenuHeader('Launch plan', place)).toBe('Launch plan\nStudio Mac');
  expect(sessionMenuHeader('Launch plan', undefined)).toBe('Launch plan');
});

it('lets a long folder path wrap at its separators instead of mid-word', () => {
  expect(breakablePath('/Users/me/botharness-feat-5214-compact-session-composer')).toBe(
    '/\u200bUsers/\u200bme/\u200bbotharness-\u200bfeat-\u200b5214-\u200bcompact-\u200bsession-\u200bcomposer',
  );
  expect(breakablePath('/srv/my_long_worktree_name')).toBe(
    '/\u200bsrv/\u200bmy_\u200blong_\u200bworktree_\u200bname',
  );
  expect(breakablePath('C:\\code\\app\\')).toBe('C:\\\u200bcode\\\u200bapp\\');
});

it('names the engine and plan of an engine Session, never an email or account id', () => {
  expect(sessionEngineLabel({ kind: 'engine', engine: 'codex', account: 'pro' }, undefined)).toBe(
    'Codex · Pro',
  );
  expect(sessionEngineLabel(undefined, { engine: 'codex', account: 'someone@example.com' })).toBe(
    'Codex',
  );
  expect(
    sessionEngineLabel(
      { kind: 'dsh', provider: 'deepseek', model: 'deepseek-v4.1-flash' },
      {
        engine: 'codex',
      },
    ),
  ).toBeUndefined();
  const place = sessionPlace({
    hostIcon: { kind: 'symbol', id: 'desktop' },
    hostName: 'Studio Mac',
    cwd: '/Users/ada/app',
    engine: 'Codex · Pro',
  });
  expect(sessionPlaceLabel('Launch plan', place)).toBe('Launch plan, Studio Mac, app, Codex · Pro');
  expect(sessionMenuHeader('Launch plan', place)).toBe(
    'Launch plan\nStudio Mac\n/\u200bUsers/\u200bada/\u200bapp\nCodex · Pro',
  );
});

it('lets an email address wrap after @ and its separators, leaving other text alone', () => {
  expect(breakableAddress('qa-gmail@example.for.wrapping.test')).toBe(
    'qa-\u200bgmail@\u200bexample.\u200bfor.\u200bwrapping.\u200btest',
  );
  expect(breakableAddress('Ann <ann@ex.com>, see notes.txt')).toBe(
    'Ann <ann@\u200bex.\u200bcom>, see notes.txt',
  );
});
