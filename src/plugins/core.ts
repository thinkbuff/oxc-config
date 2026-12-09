import { type Rule, definePlugin } from '@oxlint/plugins';

import { noDynamicQuerySelectorRule } from './core/no-dynamic-query-selector.ts';
import { paddingLineBetweenStatementsRule } from './core/padding-line-between-statements.ts';

export const coreRules: Record<string, Rule> = {
  'no-dynamic-query-selector': noDynamicQuerySelectorRule,
  'padding-line-between-statements': paddingLineBetweenStatementsRule,
};

export { noDynamicQuerySelectorRule, paddingLineBetweenStatementsRule };

export default definePlugin({
  meta: { name: 'thinkbuff-core' },
  rules: coreRules,
});
