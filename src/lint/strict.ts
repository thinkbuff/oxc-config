import type { LintConfig, LintPluginName, LintRules, StrictPresetOptions } from './types.ts';

const DEFAULT_STRICT_PLUGINS: LintPluginName[] = ['eslint', 'typescript', 'unicorn', 'oxc', 'promise', 'jsdoc'];
const DEFAULT_FILENAME_CASE_IGNORE = ['^\\[.*\\]\\..*$'];

export function createStrictLintConfig(options: StrictPresetOptions = {}): LintConfig {
  const {
    maxParams = 4,
    filenameCase = 'kebabCase',
    filenameCaseIgnore = DEFAULT_FILENAME_CASE_IGNORE,
    paddingLine = true,
    disablePlugins = [],
    rules: extraRules,
  } = options;

  const disabled = new Set(disablePlugins);
  const plugins = DEFAULT_STRICT_PLUGINS.filter((plugin) => !disabled.has(plugin));

  const rules: LintRules = {
    curly: ['error', 'all'],
    'func-style': ['error', 'declaration'],
  };

  if (filenameCase !== false) {
    rules['unicorn/filename-case'] = ['error', { case: filenameCase, ignore: [...filenameCaseIgnore] }];
  }

  if (maxParams !== false) {
    rules['eslint/max-params'] = ['error', { max: maxParams }];
  }

  if (paddingLine) {
    rules['thinkbuff/padding-line-between-statements'] = 'error';
  }

  return {
    plugins,
    rules: {
      ...rules,
      ...extraRules,
    },
  };
}

export const strictLint: LintConfig = createStrictLintConfig();
