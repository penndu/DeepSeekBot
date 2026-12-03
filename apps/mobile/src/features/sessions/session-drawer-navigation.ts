import { router } from 'expo-router';
import type { HostClient } from '@botharness/host-client/client';
import type { HostSessionRow } from '@botharness/host-protocol/host-sessions';
import { interfacePreferences } from '../../ui/interface-preferences';
import { focusedDrawerSession, type DrawerSessionParams } from './drawer-session-screen';
import { lastSession, type LastSession } from './last-session';
import { prepareSession } from './session-prefetch';
import { closeSessionDrawer, openSessionDrawer, sessionDrawer } from './session-drawer-state';
import {
  sessionLandingStep,
  type SessionLandingStep,
  type SessionsStackView,
} from './session-landing';

type SessionTarget = Pick<HostSessionRow, 'sessionId' | 'title'> & {
  source: HostSessionRow['source'] | { kind: 'bot'; botSlug: string };
};

let entered = false;
let pending: ReturnType<typeof setTimeout> | undefined;
let turn = 0;

function closeThen(go: () => void, ready?: () => Promise<void>): void {
  const { open, shown } = sessionDrawer.getSnapshot();
  closeSessionDrawer();
  if (pending !== undefined) clearTimeout(pending);
  pending = undefined;
  const mine = ++turn;
  if (!open && !shown) {
    go();
    return;
  }
  if (ready !== undefined) {
    void ready().then(() => {
      if (mine === turn) go();
    });
    return;
  }
  pending = setTimeout(() => {
    pending = undefined;
    go();
  }, 0);
}

function style() {
  return interfacePreferences.getSnapshot().sessionNavigation;
}

function sessionRoute(hostId: string, row: SessionTarget) {
  return {
    pathname: '/session/[id]' as const,
    params: {
      id: row.sessionId,
      hostId,
      ...(row.source.kind === 'native' ? { source: 'native' } : { slug: row.source.botSlug }),
      ...(row.title === undefined ? {} : { title: row.title }),
    },
  };
}

function swapParams(hostId: string, row: SessionTarget): DrawerSessionParams {
  return {
    id: row.sessionId,
    hostId,
    source: row.source.kind === 'native' ? 'native' : undefined,
    slug: row.source.kind === 'native' ? undefined : row.source.botSlug,
    title: row.title,
    session: undefined,
    fresh: undefined,
  };
}

export function openDrawerSession(hostId: string, row: SessionTarget, client?: HostClient): void {
  entered = true;
  const drawer = style() !== 'stacked';
  closeThen(
    () => {
      if (!drawer) {
        router.dismissTo('/sessions');
        router.push(sessionRoute(hostId, row));
        return;
      }
      if (focusedDrawerSession()?.show(swapParams(hostId, row)) !== true)
        router.replace(sessionRoute(hostId, row));
    },
    drawer
      ? () =>
          prepareSession(
            client,
            row.sessionId,
            row.source.kind === 'native' ? null : row.source.botSlug,
          )
      : undefined,
  );
}

export function openNewSession(from: 'root' | 'session' | 'anywhere' = 'anywhere'): void {
  entered = true;
  closeThen(() => {
    if (style() !== 'stacked') {
      const screen = focusedDrawerSession();
      if (screen !== undefined) screen.newSession();
      else router.replace('/sessions');
      return;
    }
    if (from === 'session') {
      router.replace('/new-session');
      return;
    }
    if (from === 'anywhere') router.dismissTo('/sessions');
    router.push('/new-session');
  });
}

function lastTarget(last: LastSession): SessionTarget {
  return {
    sessionId: last.sessionId,
    source: last.slug === undefined ? { kind: 'native' } : { kind: 'bot', botSlug: last.slug },
    ...(last.title === undefined ? {} : { title: last.title }),
  };
}

export function runSessionLanding(step: SessionLandingStep): void {
  entered = true;
  switch (step.kind) {
    case 'none':
      return;
    case 'open-drawer':
      openSessionDrawer();
      return;
    case 'root':
      if (style() === 'stacked') {
        router.dismissTo('/sessions');
        return;
      }
      closeSessionDrawer(false);
      router.replace('/sessions');
      if (step.drawer) openSessionDrawer();
      return;
    case 'new':
      openNewSession();
      return;
    case 'session':
      openDrawerSession(step.session.hostId, lastTarget(step.session));
      return;
  }
}

export function landInSessionsTab(focused: boolean, stack: SessionsStackView | undefined): void {
  const prefs = interfacePreferences.getSnapshot();
  const landing = focused ? 'root' : entered ? prefs.sessionReturn : prefs.sessionLaunch;
  runSessionLanding(
    sessionLandingStep(
      prefs.sessionNavigation,
      landing,
      stack,
      landing === 'last' ? lastSession() : undefined,
    ),
  );
}

export function resetSessionsEntry(): void {
  entered = false;
  turn += 1;
  if (pending !== undefined) clearTimeout(pending);
  pending = undefined;
}
