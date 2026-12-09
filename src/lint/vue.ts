import type { LintConfig, VuePresetOptions } from './types.ts';

export const VUE_IGNORE_PATTERNS: string[] = ['**/.nuxt/**', '**/.output/**', '**/.nitro/**', '**/.data/**'];

const DEFAULT_VUE_CONFIG_FILES = [
  'nuxt.config.*',
  'content.config.*',
  'apps/*/nuxt.config.*',
  'apps/*/content.config.*',
  'layers/*/nuxt.config.*',
];

export function createVueLintConfig(options: VuePresetOptions = {}): LintConfig {
  const { configFiles = DEFAULT_VUE_CONFIG_FILES, rules } = options;

  return {
    plugins: ['vue'],
    ignorePatterns: [...VUE_IGNORE_PATTERNS],
    ...(rules ? { rules } : {}),
    overrides: [
      {
        files: [...configFiles],
        env: {
          node: true,
        },
      },
    ],
  };
}

export const vueLint: LintConfig = createVueLintConfig();
