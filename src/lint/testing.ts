import type { LintConfig, TestingPresetOptions } from './types.ts';

const DEFAULT_TEST_FILES = ['**/*.{test,spec}.{ts,tsx}'];

export function createTestingLintConfig(options: TestingPresetOptions = {}): LintConfig {
  const { files = DEFAULT_TEST_FILES, rules: extraRules } = options;

  return {
    overrides: [
      {
        files: [...files],
        plugins: ['vitest'],
        rules: {
          'typescript/no-explicit-any': 'off',
          'typescript/unbound-method': 'off',
          'typescript/consistent-type-imports': [
            'error',
            { prefer: 'type-imports', fixStyle: 'inline-type-imports', disallowTypeAnnotations: false },
          ],
          'vitest/no-disabled-tests': 'off',
          'vitest/require-mock-type-parameters': 'off',
          'eslint/max-params': 'off',
          ...extraRules,
        },
      },
    ],
  };
}

export const testingLint: LintConfig = createTestingLintConfig();
