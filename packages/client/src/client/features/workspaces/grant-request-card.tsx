import { useRef, useState, type ReactElement } from 'react';
import type { BridgeActions } from '../../actions.js';
import { errorMessage } from '../../bridge.js';
import * as stylex from '@stylexjs/stylex';
import { ActionButton, ActionGroup } from '../../ds/action-button.js';
import { hooked } from '../../ds/hooked.js';
import { RequestCard, RequestHeading, requestCardStyles } from '../../ds/request-card.js';
import type { BotHarnessTranslate } from '../../locale.js';
import { useMountedResource } from '../../mounted-resource.js';
import type { ChannelMessage } from '../../store.js';
import { FolderBrowser, type FolderBrowserActions } from '../../folder-browser.js';
import { grantErrorText } from '../../private-folder-text.js';
import { folderBrowseError } from '../../use-workspace-grants.js';

export function GrantRequestCard({
  message,
  actions,
  resolved,
  workspacePickerRequest,
  compact = false,
  beforeOpen,
  channelId,
  t,
}: {
  message: ChannelMessage;
  actions: Pick<BridgeActions, 'pickWorkspaceFolder' | 'resolveWorkspaceGrantRequest'> &
    FolderBrowserActions;
  channelId?: string | undefined;
  workspacePickerRequest?: number | undefined;
  resolved: boolean;
  compact?: boolean;
  beforeOpen?: () => Promise<boolean>;
  t: BotHarnessTranslate;
}): ReactElement {
  const [listing, setListing] =
    useState<Awaited<ReturnType<FolderBrowserActions['listHostFolders']>>>();
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const botSlug = message.author.kind === 'bot' ? message.author.slug : undefined;
  const open = (alreadyChecked = false): void => {
    if (botSlug === undefined || busy || opening || resolved || completed) return;
    setOpening(true);
    setError(undefined);
    void (async () => {
      if (!alreadyChecked && beforeOpen !== undefined && !(await beforeOpen())) return;
      const pickNatively = async (): Promise<void> => {
        const path = await actions.pickWorkspaceFolder();
        if (path !== null) approve(path);
      };
      return actions.listHostFolders().then(
        (value) => (value.nativePicker === true ? pickNatively() : setListing(value)),
        async (cause: unknown) => {
          if (
            cause instanceof Error &&
            'rpcError' in cause &&
            typeof cause.rpcError === 'object' &&
            cause.rpcError !== null &&
            'code' in cause.rpcError &&
            cause.rpcError.code === 'directory-picker/unavailable'
          )
            return pickNatively();
          setError(folderBrowseError(cause, t));
        },
      );
    })()
      .catch((cause: unknown) => setError(errorMessage(cause)))
      .finally(() => setOpening(false));
  };
  const approve = (path: string): void => {
    if (botSlug === undefined || busy) return;
    setBusy(true);
    setError(undefined);
    void (async () => {
      try {
        await actions.resolveWorkspaceGrantRequest(
          botSlug,
          message.id,
          path,
          (name) => t('grant.requestApprovedMessage', { name }),
          channelId,
        );
        setCompleted(true);
        setListing(undefined);
      } catch (cause) {
        setError(grantErrorText(t, cause));
      } finally {
        setBusy(false);
      }
    })();
  };
  const openedRequest = useRef<number>();
  const pickerTrigger = useMountedResource<HTMLDivElement>(() => {
    if (
      workspacePickerRequest !== undefined &&
      workspacePickerRequest !== openedRequest.current &&
      !resolved &&
      !completed
    ) {
      openedRequest.current = workspacePickerRequest;
      open(true);
    }
  }, [workspacePickerRequest]);
  const chooseButton = (
    <ActionButton
      {...(compact ? { icon: 'folder-key' as const } : {})}
      pill={!compact}
      tone="primary"
      size={compact ? 'sm' : 'md'}
      busy={opening}
      disabled={busy || opening}
      onClick={() => open()}
    >
      {t(compact ? 'activityList.grant.handle' : 'grant.requestChoose')}
    </ActionButton>
  );
  const feedback = (
    <>
      {error === undefined ? null : (
        <div {...stylex.props(requestCardStyles.caption, requestCardStyles.error)} role="alert">
          {error}
        </div>
      )}
      {listing === undefined ? null : (
        <FolderBrowser
          initial={listing}
          actions={actions}
          onCancel={() => setListing(undefined)}
          onChoose={approve}
          busy={busy}
          refusal={error}
          t={t}
        />
      )}
    </>
  );
  const settledNote = (
    <div {...stylex.props(requestCardStyles.caption)} role="status">
      {t('grant.requestResolved')}
    </div>
  );
  if (compact)
    return (
      <div className="bh-activity-list-grant-action" ref={pickerTrigger}>
        {resolved || completed ? settledNote : chooseButton}
        {feedback}
      </div>
    );
  return (
    <RequestCard cardRef={pickerTrigger} hook="bh-grant-request-card">
      <RequestHeading pending={resolved || completed ? undefined : t('approval.outcome.pending')}>
        {t('grant.requestTitle')}
      </RequestHeading>
      <div {...hooked('bh-grant-request-reason', requestCardStyles.prompt)}>{message.body}</div>
      {resolved || completed ? settledNote : <ActionGroup stack>{chooseButton}</ActionGroup>}
      {feedback}
    </RequestCard>
  );
}
