// @vitest-environment jsdom
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('expo-symbols', () => ({ SymbolView: () => null }));
vi.mock('expo-image', () => ({
  Image: ({ source }: { source: { uri: string } }) => <img alt="" src={source.uri} />,
}));
vi.mock('../src/ui/primitives/row-icon', () => ({ RowIcon: () => null }));
vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('react-native', async () => import('./react-native-shim'));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('react-native-gesture-handler', () => import('./gesture-handler-shim'));
vi.mock('../src/ui/haptics', () => ({ haptic: vi.fn() }));
const tobs = vi.hoisted(() => ({ state: { status: 'signed-out' } as { status: string } }));
vi.mock('../src/account/native-account-profile', () => ({
  useAccountProfile: () => tobs.state,
}));

import type { AccountProfileState } from '../src/account/account-profile';
import { AccountNameEditor } from '../src/ui/shell/account-name-editor';
import { ProfileSetupView } from '../src/ui/shell/profile-setup-view';
import { AccountProfileView } from '../src/ui/shell/account-profile-view';
import { AccountProfileRow } from '../src/ui/shell/account-profile-row';
import { UploadedBotsView } from '../src/ui/shell/uploaded-bots-view';
import type { MarketplaceAuthoredBot } from '../../../packages/core/src/marketplace/client';
import { t } from '../src/ui/strings';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
});

async function render(element: ReactElement): Promise<HTMLElement> {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(element));
  return host;
}

const editor = { busy: false, error: undefined, choose: vi.fn(), remove: vi.fn() };
const actions = () => ({
  onBack: vi.fn(),
  onSignIn: vi.fn(),
  onEditName: vi.fn(),
  onRetry: vi.fn(),
  onOpenUploads: vi.fn(),
  onSignOut: vi.fn(),
  onDeleteAccount: vi.fn(),
});
const byTestId = (view: HTMLElement, id: string) =>
  view.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe('Account Profile screen', () => {
  it('offers Sign out and Delete account on the signed-in account page', async () => {
    const handlers = actions();
    const view = await render(
      <AccountProfileView
        state={{ status: 'ready', email: 'qa@example.test', profile: null } as AccountProfileState}
        avatar={editor}
        actions={handlers}
      />,
    );
    expect(byTestId(view, 'account-sign-out')?.textContent).toContain(t.pairAccount.signOut);
    expect(byTestId(view, 'account-delete')?.textContent).toContain(t.pairAccount.deleteAccount);
    await act(async () => byTestId(view, 'account-sign-out')!.click());
    await act(async () => byTestId(view, 'account-delete')!.click());
    expect(handlers.onSignOut).toHaveBeenCalledOnce();
    expect(handlers.onDeleteAccount).toHaveBeenCalledOnce();
  });

  it('shows no account actions while signed out', async () => {
    const view = await render(
      <AccountProfileView state={{ status: 'signed-out' }} avatar={editor} actions={actions()} />,
    );
    expect(byTestId(view, 'account-sign-out')).toBeNull();
    expect(byTestId(view, 'account-delete')).toBeNull();
  });

  it('edits the Host chat name and photo without a Tobs sign-in', async () => {
    const onEditName = vi.fn();
    const chatEditor = { busy: false, error: undefined, choose: vi.fn(), remove: vi.fn() };
    const view = await render(
      <AccountProfileView
        state={{ status: 'signed-out' }}
        avatar={editor}
        chat={{
          name: 'Little Bear',
          avatar: 'data:image/jpeg;base64,AAAA',
          hasAvatar: true,
          editor: chatEditor,
          onEditName,
        }}
        actions={actions()}
      />,
    );
    expect(view.textContent).toContain(t.accountProfile.chatTitle);
    expect(view.textContent).toContain('Little Bear');
    expect(byTestId(view, 'account-profile-sign-in')).not.toBeNull();
    await act(async () => byTestId(view, 'chat-profile-name')!.click());
    expect(onEditName).toHaveBeenCalledOnce();
    await act(async () => byTestId(view, 'chat-avatar-remove')!.click());
    expect(chatEditor.remove).toHaveBeenCalledOnce();
  });

  it('asks to sign in when signed out', async () => {
    const on = actions();
    const view = await render(
      <AccountProfileView state={{ status: 'signed-out' }} avatar={editor} actions={on} />,
    );
    expect(view.textContent).toContain(t.accountProfile.signInHint);
    await act(async () => byTestId(view, 'account-profile-sign-in')!.click());
    expect(on.onSignIn).toHaveBeenCalled();
  });

  it('shows the photo, name, ID and email, and opens the name editor', async () => {
    const on = actions();
    const state: AccountProfileState = {
      status: 'ready',
      email: 'vain@example.com',
      profile: {
        id: 'k3x9q2',
        name: 'Vain',
        avatar: 'https://market.test/v1/authors/k3x9q2/avatar/a.png',
        termsAcceptedAt: null,
      },
    };
    const view = await render(<AccountProfileView state={state} avatar={editor} actions={on} />);
    expect(view.querySelector('img')?.getAttribute('src')).toBe(
      'https://market.test/v1/authors/k3x9q2/avatar/a.png',
    );
    expect(view.textContent).toContain('#k3x9q2');
    expect(view.textContent).toContain('vain@example.com');
    expect(byTestId(view, 'account-avatar-remove')).not.toBeNull();
    await act(async () => byTestId(view, 'account-profile-name')!.click());
    expect(on.onEditName).toHaveBeenCalled();
    expect(byTestId(view, 'account-uploaded-bots')?.textContent).toContain(
      t.accountProfile.uploads,
    );
    await act(async () => byTestId(view, 'account-uploaded-bots')!.click());
    expect(on.onOpenUploads).toHaveBeenCalled();
  });

  it('shows the initial and no remove row without a photo', async () => {
    const view = await render(
      <AccountProfileView
        state={{
          status: 'ready',
          email: 'vain@example.com',
          profile: { id: 'k3x9q2', name: 'vain', avatar: null, termsAcceptedAt: null },
        }}
        avatar={editor}
        actions={actions()}
      />,
    );
    expect(view.querySelector('img')).toBeNull();
    expect(view.textContent).toContain('V');
    expect(byTestId(view, 'account-avatar-remove')).toBeNull();
  });

  it('saves a trimmed valid name only', async () => {
    const onSave = vi.fn(async () => undefined);
    const onClose = vi.fn();
    const view = await render(<AccountNameEditor name="" onSave={onSave} onClose={onClose} />);
    const save = byTestId(view, 'account-name-save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const field = view.querySelector('textarea')!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      setter.call(field, '  爱丽丝 ');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => save.click());
    expect(onSave).toHaveBeenCalledWith('爱丽丝');
    expect(onClose).toHaveBeenCalled();
  });

  it('asks a new Team member for a name and photo, saving a changed name or skipping', async () => {
    const onDone = vi.fn(async () => {});
    const onLater = vi.fn(async () => {});
    const view = await render(
      <ProfileSetupView
        name="Mia"
        avatar={undefined}
        hasAvatar={false}
        editor={editor}
        onDone={onDone}
        onLater={onLater}
      />,
    );
    expect(view.textContent).toContain(t.accountProfile.setupTitle);
    const field = view.querySelector('textarea')!;
    expect(field.value).toBe('Mia');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      setter.call(field, ' Mia Chen ');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => (byTestId(view, 'profile-setup-done') as HTMLButtonElement).click());
    expect(onDone).toHaveBeenCalledWith('Mia Chen');
    await act(async () => (byTestId(view, 'profile-setup-later') as HTMLButtonElement).click());
    expect(onLater).toHaveBeenCalled();
    await act(async () => (byTestId(view, 'profile-setup-photo') as HTMLButtonElement).click());
    expect(editor.choose).toHaveBeenCalledTimes(1);
    expect(byTestId(view, 'profile-setup-choose-photo')?.textContent).toContain(t.avatarChoose);
    await act(async () =>
      (byTestId(view, 'profile-setup-choose-photo') as HTMLButtonElement).click(),
    );
    expect(editor.choose).toHaveBeenCalledTimes(2);
  });

  it('names the photo action only once it knows whether a photo is set', async () => {
    const chatEditor = { busy: false, error: undefined, choose: vi.fn(), remove: vi.fn() };
    const chat = { name: 'Mia', avatar: undefined, editor: chatEditor, onEditName: vi.fn() };
    const loading = await render(
      <AccountProfileView
        state={{ status: 'signed-out' }}
        avatar={editor}
        chat={{ ...chat, hasAvatar: undefined }}
        actions={actions()}
      />,
    );
    const row = () => byTestId(loading, 'chat-avatar-choose')!.textContent;
    expect(row()).toContain(t.avatarTitle);
    expect(row()).not.toContain(t.avatarChoose);
    const photo = () => byTestId(loading, 'chat-avatar-change')!.getAttribute('aria-label');
    expect(photo()).toBe(t.avatarTitle);
    await act(async () =>
      root!.render(
        <AccountProfileView
          state={{ status: 'signed-out' }}
          avatar={editor}
          chat={{ ...chat, hasAvatar: true }}
          actions={actions()}
        />,
      ),
    );
    expect(row()).toContain(t.avatarChange);
    expect(byTestId(loading, 'chat-avatar-remove')).not.toBeNull();
    expect(photo()).toBe(t.avatarChange);
    await act(async () =>
      root!.render(
        <AccountProfileView
          state={{ status: 'signed-out' }}
          avatar={editor}
          chat={{ ...chat, hasAvatar: false }}
          actions={actions()}
        />,
      ),
    );
    expect(photo()).toBe(t.avatarChoose);
  });

  it('says Change photo in the setup prompt while a stored photo is still loading', async () => {
    const view = await render(
      <ProfileSetupView
        name="Mia"
        avatar={undefined}
        hasAvatar
        editor={editor}
        onDone={vi.fn(async () => {})}
        onLater={vi.fn(async () => {})}
      />,
    );
    expect(byTestId(view, 'profile-setup-choose-photo')?.textContent).toContain(t.avatarChange);
  });

  it('leads Settings with the Host chat name and photo when signed out of Tobs', async () => {
    const view = await render(
      <AccountProfileRow
        chat={{ name: 'Little Bear', avatar: 'data:image/png;base64,AAAA' }}
        onPress={vi.fn()}
      />,
    );
    const row = byTestId(view, 'settings-account-profile')!;
    expect(row.textContent).toContain('Little Bear');
    expect(row.textContent).toContain(t.accountProfile.tobsSignedOut);
    expect(row.textContent).not.toContain(t.accountProfile.signInHint);
    expect(row.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
  });

  it('asks to sign in from Settings before the Host chat name loads', async () => {
    const view = await render(<AccountProfileRow onPress={vi.fn()} />);
    const row = byTestId(view, 'settings-account-profile')!;
    expect(row.textContent).toContain(t.accountProfile.signIn);
    expect(row.textContent).toContain(t.accountProfile.signInHint);
  });

  it('lists uploaded Bots with size, date and a taken-down mark', async () => {
    const bot = (id: string, name: string) =>
      ({
        id,
        owner: 'Vain',
        name,
        fullName: `Vain/${name}`,
        displayName: name,
        banner: null,
        avatar: null,
        roles: [],
        description: null,
        descriptionGenerated: false,
        topics: [],
        stars: 0,
        installs: 0,
        pushedAt: '2026-11-12T08:00:00Z',
      }) as unknown as MarketplaceAuthoredBot['bot'];
    const onSelect = vi.fn();
    const view = await render(
      <UploadedBotsView
        state={{
          status: 'ready',
          bots: [
            { bot: bot('U_mira', 'Mira'), files: 14, bytes: 48213, blocked: false },
            { bot: bot('U_nova', 'Nova'), files: 3, bytes: 2048, blocked: true },
          ],
        }}
        actions={{ onRetry: vi.fn(), onSignIn: vi.fn(), onSelect }}
      />,
    );
    expect(byTestId(view, 'uploaded-bot-U_mira')?.textContent).toContain(
      t.accountProfile.uploadsMeta(14, '47 KB', '2026-11-12'),
    );
    expect(byTestId(view, 'uploaded-bot-U_nova')?.textContent).toContain(
      `${t.accountProfile.uploadsBlocked} · ${t.accountProfile.uploadsMeta(3, '2 KB', '2026-11-12')}`,
    );
    expect(view.textContent).toContain(t.accountProfile.uploadsFooter);
    await act(async () => byTestId(view, 'uploaded-bot-U_nova')!.click());
    expect(onSelect.mock.calls[0]?.[0].bot.id).toBe('U_nova');
  });

  it('says when nothing is uploaded yet', async () => {
    const view = await render(
      <UploadedBotsView
        state={{ status: 'ready', bots: [] }}
        actions={{ onRetry: vi.fn(), onSignIn: vi.fn(), onSelect: vi.fn() }}
      />,
    );
    expect(view.textContent).toContain(t.accountProfile.uploadsEmpty);
  });
});
