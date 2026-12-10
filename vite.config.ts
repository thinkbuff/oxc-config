import { defineConfig } from 'vite-plus';

import { createOxcConfig } from './src/index.ts';

const { fmt, lint } = createOxcConfig({
  strict: true,
  testing: true,
  format: {
    ignorePatterns: ['tests/fixtures/**'],
  },
  lint: {
    ignorePatterns: ['tests/fixtures/**'],
  },
});

export default defineConfig({
  staged: {
    '*': 'vp check --fix --deny-warnings',
  },
  pack: {
    entry: {
      index: 'src/index.ts',
      format: 'src/format.ts',
      lint: 'src/lint.ts',
      'lint/base': 'src/lint/base.ts',
      'lint/strict': 'src/lint/strict.ts',
      'lint/react': 'src/lint/react.ts',
      'lint/zustand': 'src/lint/zustand.ts',
      'lint/vue': 'src/lint/vue.ts',
      'lint/testing': 'src/lint/testing.ts',
      'lint/playwright': 'src/lint/playwright.ts',
      'lint/comments': 'src/lint/comments.ts',
      plugins: 'src/plugins.ts',
      'plugins/core': 'src/plugins/core.ts',
      'plugins/zustand': 'src/plugins/zustand.ts',
      'plugins/playwright': 'src/plugins/playwright.ts',
      'plugins/comments': 'src/plugins/comments.ts',
    },
    deps: {
      resolveDepSubpath: true,
    },
    dts: {
      generator: 'tsrs',
    },
    exports: true,
  },
  test: {
    exclude: ['**/node_modules/**', '**/dist/**', 'tests/fixtures/**'],
  },
  fmt,
  lint,
});
