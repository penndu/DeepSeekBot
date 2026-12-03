import { router } from 'expo-router';
import type { HostSessionRow } from '@botharness/host-protocol/host-sessions';
import { interfacePreferences } from '../../ui/interface-preferences';
import { focusedDrawerSession, type DrawerSessionParams } from './drawer-session-screen';
import { lastSession, type LastSession } from './last-session';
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

function closeThen(go: () => void): void {
  const { open, shown } = sessionDrawer.getSnapshot();
  closeSessionDrawer();
  if (pending !== undefined) clearTimeout(pending);
  pending = undefined;
  if (!open && !shown) {
    go();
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

export function openDrawerSession(hostId: string, row: SessionTarget): void {
  entered = true;
  closeThen(() => {
    if (style() === 'stacked') {
      router.dismissTo('/sessions');
      router.push(sessionRoute(hostId, row));
      return;
    }
    const screen = focusedDrawerSession();
    if (screen !== undefined) screen.show(swapParams(hostId, row));
    else router.replace(sessionRoute(hostId, row));
  });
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
  if (pending !== undefined) clearTimeout(pending);
  pending = undefined;
}
