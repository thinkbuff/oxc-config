import { resolveThinkbuffPluginSpecifier } from './plugin-specifier.ts';
import type { BaseLintOptions, ExternalPluginEntry, LintConfig, LintOverride, LintRules } from './types.ts';

export const BASE_LINT_IGNORE_PATTERNS: string[] = [
  '**/dist/**',
  '**/coverage/**',
  '**/node_modules/**',
  '.vite-hooks/**',
];

const DEFAULT_NODE_CONFIG_FILES = ['scripts/**', 'tools/**', '*.config.*'];

export function createBaseLintConfig(options: BaseLintOptions = {}): LintConfig {
  const {
    vitePlus = false,
    includeDefaultIgnorePatterns = true,
    nodeConfigFiles = DEFAULT_NODE_CONFIG_FILES,
    rules: extraRules,
  } = options;

  const jsPlugins: ExternalPluginEntry[] = [];

  if (vitePlus) {
    jsPlugins.push({ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' });
  }

  jsPlugins.push({ name: 'thinkbuff', specifier: resolveThinkbuffPluginSpecifier() });

  const rules: LintRules = {
    ...(vitePlus ? { 'vite-plus/prefer-vite-plus-imports': 'error' } : {}),
    'typescript/consistent-type-imports': ['error', { prefer: 'type-imports', fixStyle: 'inline-type-imports' }],
    'typescript/no-import-type-side-effects': 'error',
    'no-unused-vars': ['warn', { ignoreRestSiblings: true }],
    'oxc/no-const-enum': 'error',
    'thinkbuff/no-dynamic-query-selector': 'error',
    ...extraRules,
  };

  const overrides: LintOverride[] = [];

  if (nodeConfigFiles !== false) {
    overrides.push({
      files: [...nodeConfigFiles],
      env: {
        node: true,
      },
    });
  }

  return {
    plugins: ['eslint', 'typescript', 'oxc', 'import'],
    jsPlugins,
    options: {
      typeAware: true,
      typeCheck: true,
    },
    ignorePatterns: includeDefaultIgnorePatterns ? [...BASE_LINT_IGNORE_PATTERNS] : [],
    rules,
    overrides,
  };
}

export const baseLint: LintConfig = createBaseLintConfig();
