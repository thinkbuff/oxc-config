import type { LintConfig, LintPluginName, LintRules, ReactPresetOptions } from './types.ts';

const REACT_PLUGINS: LintPluginName[] = ['react', 'jsx-a11y'];

export function createReactLintConfig(options: ReactPresetOptions = {}): LintConfig {
  const { files, rules: extraRules } = options;
  const rules: LintRules = {
    'react/react-in-jsx-scope': 'off',
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'warn',
    ...extraRules,
  };

  if (files && files.length > 0) {
    return {
      overrides: [
        {
          files: [...files],
          plugins: [...REACT_PLUGINS],
          rules,
        },
      ],
    };
  }

  return {
    plugins: [...REACT_PLUGINS],
    rules,
  };
}

export const reactLint: LintConfig = createReactLintConfig();
