import { type Rule, definePlugin } from '@oxlint/plugins';

import { commentsRules } from './plugins/comments.ts';
import { coreRules } from './plugins/core.ts';
import { playwrightRules } from './plugins/playwright.ts';
import { zustandRules } from './plugins/zustand.ts';

export const allRules: Record<string, Rule> = {
  ...coreRules,
  ...zustandRules,
  ...playwrightRules,
  ...commentsRules,
};

export { commentsRules, coreRules, playwrightRules, zustandRules };

export default definePlugin({
  meta: { name: 'thinkbuff' },
  rules: allRules,
});
