import type { NoInitScriptStorageWithReloadOptions } from '../plugins/playwright.ts';
import type { LintConfig, LintRules, PlaywrightPresetOptions } from './types.ts';

const DEFAULT_PLAYWRIGHT_FILES = ['tests/e2e/**', 'e2e/**', '**/*.e2e.{ts,tsx}'];

export function createPlaywrightLintConfig(options: PlaywrightPresetOptions = {}): LintConfig {
  const { files = DEFAULT_PLAYWRIGHT_FILES, ignoreStorageKeys, ignoreStorageKeyPrefixes, rules: extraRules } = options;

  const initScriptOption: NoInitScriptStorageWithReloadOptions = {};

  if (ignoreStorageKeys) {
    initScriptOption.ignoreKeys = ignoreStorageKeys;
  }

  if (ignoreStorageKeyPrefixes) {
    initScriptOption.ignoreKeyPrefixes = ignoreStorageKeyPrefixes;
  }

  const initScriptRule: LintRules[string] =
    Object.keys(initScriptOption).length > 0 ? ['error', initScriptOption] : 'error';

  return {
    overrides: [
      {
        files: [...files],
        rules: {
          'thinkbuff/exact-numeric-locators': 'error',
          'thinkbuff/no-init-script-storage-with-reload': initScriptRule,
          ...extraRules,
        },
      },
    ],
  };
}

export const playwrightLint: LintConfig = createPlaywrightLintConfig();
