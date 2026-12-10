import { type Rule, definePlugin } from '@oxlint/plugins';

import {
  type BannedWordingTerm,
  type NoBannedWordingRuleOptions,
  noBannedWordingRule,
} from './comments/no-banned-wording.ts';
import { type NoCommentsRuleOptions, noCommentsRule } from './comments/no-comments.ts';

export const commentsRules: Record<string, Rule> = {
  'no-comments': noCommentsRule,
  'no-banned-wording': noBannedWordingRule,
};

export {
  type BannedWordingTerm,
  type NoBannedWordingRuleOptions,
  type NoCommentsRuleOptions,
  noBannedWordingRule,
  noCommentsRule,
};

export default definePlugin({
  meta: { name: 'thinkbuff-comments' },
  rules: commentsRules,
});
