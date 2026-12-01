import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { View } from 'react-native';

import {
  reviewerRevoked,
  type BotReviewerOverride,
} from '@botharness/host-client/approval-reviewer';
import { botSettings } from '@botharness/host-client/bot-settings';
import { useHostSession, useHostSnapshot } from '../../host/host-session';
import { useCreateFolder } from '../../host/member-permissions';
import { SheetPage } from '../primitives/sheet-page';
import { useStrings } from '../strings';
import { useComposerContext } from './composer-context';
import { useSlotPicker } from './model-slot-picker';
import { reviewerError } from './reviewer-rows';
import { ModelSheet } from './model-sheet';
import { WorkspaceSheet } from './workspace-sheet';
import { announcingTemplates } from './approval-preset-port';
import { SheetNote } from './sheet';

export function BotSettingsScreen({ kind }: { kind: 'model' | 'workspace' }) {
  const t = useStrings();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const { client, saved } = useHostSession();
  const createFolder = useCreateFolder(client);
  const bot = useHostSnapshot(client).roster?.bots.find((entry) => entry.slug === slug);
  const settings = useMemo(
    () =>
      client === undefined
        ? undefined
        : announcingTemplates(botSettings(client, slug), client, slug),
    [client, slug],
  );
  const context = useComposerContext(settings);
  useFocusEffect(
    useCallback(() => {
      if (kind === 'workspace') context.openWorkspace();
    }, [settings, kind]),
  );
  const picker = useSlotPicker(client, saved?.hostId);
  const reviewer = context.reviewer.status === 'ready' ? context.reviewer.value : undefined;
  const chooseReviewer = async (override: BotReviewerOverride) => {
    if (settings === undefined || reviewer === undefined) return;
    try {
      context.setReviewer({ ...reviewer, bot: await settings.setReviewer(override) });
    } catch (cause) {
      if (reviewerRevoked(cause)) context.reloadReviewer();
      throw reviewerError(t.reviewerModel, cause);
    }
  };
  const pickReviewer = () => {
    const override = reviewer?.bot.override;
    picker.open({
      kind: 'main',
      title: t.reviewerModel.title,
      apiOnly: true,
      current:
        override === undefined || override === null || override === 'bot'
          ? null
          : {
              kind: 'model',
              provider: override.provider,
              model: override.model,
              ...(override.reasoningEffort === undefined
                ? {}
                : { effort: override.reasoningEffort }),
            },
      onPick: async (choice) => {
        if (choice?.kind !== 'model') return;
        await chooseReviewer({
          provider: choice.provider,
          model: choice.model,
          ...(choice.effort === undefined ? {} : { reasoningEffort: choice.effort }),
        });
      },
    });
  };
  if (bot === undefined || settings === undefined) return <SheetNote>{t.noBot}</SheetNote>;
  return (
    <View ref={context.mount} style={{ flex: 1 }}>
      {kind === 'model' ? (
        <ModelSheet
          page={SheetPage}
          visible
          botName={bot.displayName}
          model={context.model}
          onRetry={context.reloadModel}
          onChoose={async (choice, entry) => {
            await settings.chooseModel(choice, entry);
          }}
          onPreset={async (presetId) => {
            await settings.applyPreset(presetId);
          }}
          onClose={() => router.back()}
        />
      ) : (
        <WorkspaceSheet
          page={SheetPage}
          visible
          botName={bot.displayName}
          settings={settings}
          grants={context.grants}
          access={context.access}
          templates={context.templates}
          onRetryGrants={context.reloadGrants}
          onGrantsChanged={context.reloadGrants}
          onAccess={context.setAccess}
          onTemplates={context.setTemplates}
          reviewer={context.reviewer}
          onRetryReviewer={context.reloadReviewer}
          onReviewer={chooseReviewer}
          onPickReviewer={pickReviewer}
          createFolder={createFolder}
          onClose={() => router.back()}
        />
      )}
      {picker.sheet}
    </View>
  );
}
