import type { BotOverrideSection } from '../../kernel/bot-override-sections.js';
import { unwrap } from '../../kernel/rpc-result.js';
import type { BotOverridesMethods, BotOverridesView } from './methods.js';

export const botOverridesRpc = {
  botOverrides(section: BotOverrideSection): BotOverridesView {
    return unwrap(this.methods.botOverrides({ section }));
  },
} satisfies ThisType<{ methods: BotOverridesMethods }>;
