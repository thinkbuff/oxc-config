import { type Rule, definePlugin } from '@oxlint/plugins';

import { noFreshSelectorReferenceRule } from './zustand/no-fresh-selector-reference.ts';
import { noStoreGetStateInRenderRule } from './zustand/no-store-getstate-in-render.ts';
import { persistMergeUndefinedSafeRule } from './zustand/persist-merge-undefined-safe.ts';

export const zustandRules: Record<string, Rule> = {
  'no-store-getstate-in-render': noStoreGetStateInRenderRule,
  'persist-merge-undefined-safe': persistMergeUndefinedSafeRule,
  'no-fresh-selector-reference': noFreshSelectorReferenceRule,
};

export { noFreshSelectorReferenceRule, noStoreGetStateInRenderRule, persistMergeUndefinedSafeRule };

export default definePlugin({
  meta: { name: 'thinkbuff-zustand' },
  rules: zustandRules,
});
