import { type Rule, definePlugin } from '@oxlint/plugins';

import { exactNumericLocatorsRule } from './playwright/exact-numeric-locators.ts';
import { noInitScriptStorageWithReloadRule } from './playwright/no-init-script-storage-with-reload.ts';

export const playwrightRules: Record<string, Rule> = {
  'exact-numeric-locators': exactNumericLocatorsRule,
  'no-init-script-storage-with-reload': noInitScriptStorageWithReloadRule,
};

export { exactNumericLocatorsRule, noInitScriptStorageWithReloadRule };

export default definePlugin({
  meta: { name: 'thinkbuff-playwright' },
  rules: playwrightRules,
});
