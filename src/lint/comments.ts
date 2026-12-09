import type { CommentsPresetOptions, LintConfig, LintRules } from './types.ts';

export function createCommentsLintConfig(options: CommentsPresetOptions = {}): LintConfig {
  const { files, noComments = true, noBannedWording = true, rules: extraRules } = options;
  const rules: LintRules = {};

  if (noComments !== false) {
    rules['thinkbuff/no-comments'] = typeof noComments === 'object' ? ['error', noComments] : 'error';
  }

  if (noBannedWording !== false) {
    rules['thinkbuff/no-banned-wording'] = typeof noBannedWording === 'object' ? ['error', noBannedWording] : 'error';
  }

  const mergedRules: LintRules = {
    ...rules,
    ...extraRules,
  };

  if (files && files.length > 0) {
    return {
      overrides: [
        {
          files: [...files],
          rules: mergedRules,
        },
      ],
    };
  }

  return { rules: mergedRules };
}

export const commentsLint: LintConfig = createCommentsLintConfig();
