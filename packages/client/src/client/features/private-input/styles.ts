import { space } from '../../ds/tokens.stylex.js';

export const privateInputCss = {
  messageCardActions: `.bh-message-card-actions { display: flex; flex-wrap: wrap; gap: ${space.x3}; padding-top: calc(var(--bh-chat-card-inset) - var(--bh-message-card-gap, var(--bh-chat-card-inset))); }
`,
};
