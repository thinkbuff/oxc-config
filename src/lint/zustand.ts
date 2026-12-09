import type { LintConfig, LintRules, ZustandPresetOptions } from './types.ts';

export function createZustandLintConfig(options: ZustandPresetOptions = {}): LintConfig {
  const { files, storeNamePattern, rules: extraRules } = options;
  const patternRule: LintRules[string] = storeNamePattern ? ['error', { storeNamePattern }] : 'error';

  const rules: LintRules = {
    'thinkbuff/no-store-getstate-in-render': patternRule,
    'thinkbuff/persist-merge-undefined-safe': 'error',
    'thinkbuff/no-fresh-selector-reference': patternRule,
    ...extraRules,
  };

  if (files && files.length > 0) {
    return {
      overrides: [
        {
          files: [...files],
          rules,
        },
      ],
    };
  }

  return { rules };
}

export const zustandLint: LintConfig = createZustandLintConfig();
