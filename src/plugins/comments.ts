import { type Rule, definePlugin } from '@oxlint/plugins';

import {
  type BannedWordingFileLimit,
  type BannedWordingHit,
  type BannedWordingLimitDiff,
  type BannedWordingTerm,
  type NoBannedWordingOptions,
  compareBannedWordingCounts,
  evaluateBannedWordingLimit,
  findBannedWordingHits,
  getCachedBannedWordingTerms,
  loadBannedWordingBaseline,
  loadBannedWordingTerms,
  noBannedWordingRule,
} from './comments/no-banned-wording.ts';
import {
  type CommentAuditEntry,
  type CommentAuditKind,
  type NoCommentsOptions,
  classifyFileComments,
  evaluateNoCommentsLimit,
  findBannedComments,
  isExemptDirectiveComment,
  isTestFilePath,
  loadNoCommentsBaseline,
  noCommentsRule,
  resolveOptionPath,
  toRepoRelativePath,
} from './comments/no-comments.ts';

export const commentsRules: Record<string, Rule> = {
  'no-comments': noCommentsRule,
  'no-banned-wording': noBannedWordingRule,
};

export {
  type BannedWordingFileLimit,
  type BannedWordingHit,
  type BannedWordingLimitDiff,
  type BannedWordingTerm,
  type CommentAuditEntry,
  type CommentAuditKind,
  type NoBannedWordingOptions,
  type NoCommentsOptions,
  classifyFileComments,
  compareBannedWordingCounts,
  evaluateBannedWordingLimit,
  evaluateNoCommentsLimit,
  findBannedComments,
  findBannedWordingHits,
  getCachedBannedWordingTerms,
  isExemptDirectiveComment,
  isTestFilePath,
  loadBannedWordingBaseline,
  loadBannedWordingTerms,
  loadNoCommentsBaseline,
  noBannedWordingRule,
  noCommentsRule,
  resolveOptionPath,
  toRepoRelativePath,
};

export default definePlugin({
  meta: { name: 'thinkbuff-comments' },
  rules: commentsRules,
});
