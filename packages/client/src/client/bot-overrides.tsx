import { useState, type ReactElement } from 'react';

import type { BridgeActions } from './actions.js';
import { asRecord, unwrap, type BridgeCall } from './bridge-transport.js';
import { SettingsRow, SettingsSection } from './ds/settings-row.js';
import { StatusDisclosure } from './ds/status-block.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';

export type BotOverrideSection = 'approvals' | 'prompts' | 'voice' | 'connectors' | 'loadouts';

export interface OverridingBot {
  readonly slug: string;
  readonly displayName: string;
}

export async function loadBotOverrides(
  call: BridgeCall,
  section: BotOverrideSection,
): Promise<readonly OverridingBot[]> {
  const bots = asRecord(await unwrap(call, 'botOverrides', { section }))?.['bots'];
  if (!Array.isArray(bots)) throw new Error('bot-overrides-invalid');
  return bots.map((value: unknown) => {
    const bot = asRecord(value);
    const slug = bot?.['slug'];
    const displayName = bot?.['displayName'];
    if (typeof slug !== 'string' || typeof displayName !== 'string')
      throw new Error('bot-overrides-invalid');
    return { slug, displayName };
  });
}

export function BotOverridesSection({
  section,
  actions,
  t,
}: {
  section: BotOverrideSection;
  actions: BridgeActions;
  t: BotHarnessTranslate;
}): ReactElement | null {
  const call = actions.teamCall;
  const [bots, setBots] = useState<readonly OverridingBot[]>();
  const [open, setOpen] = useState(false);
  const mount = useMountedResource<HTMLSpanElement>(() => {
    let live = true;
    setBots(undefined);
    if (call === undefined) return undefined;
    const read = (): void => {
      loadBotOverrides(call, section).then(
        (next) => {
          if (live) setBots(next);
        },
        () => {
          if (live) setBots(undefined);
        },
      );
    };
    read();
    window.addEventListener('focus', read);
    return () => {
      live = false;
      window.removeEventListener('focus', read);
    };
  }, [call, section]);
  if (call === undefined) return null;
  const title = t('botOverrides.title', { count: bots?.length ?? 0 });
  return (
    <>
      <span ref={mount} hidden />
      {bots === undefined ? null : (
        <SettingsSection data={{ 'data-bot-overrides': section }}>
          {bots.length === 0 ? (
            <SettingsRow title={title} />
          ) : (
            <StatusDisclosure icon="bot" title={title} open={open} onToggle={() => setOpen(!open)}>
              {bots.map((bot) => (
                <SettingsRow
                  key={bot.slug}
                  title={bot.displayName}
                  data={{ 'data-overriding-bot': bot.slug }}
                />
              ))}
            </StatusDisclosure>
          )}
        </SettingsSection>
      )}
    </>
  );
}
