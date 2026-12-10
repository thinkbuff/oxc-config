# @thinkbuff/oxc-config

Opinionated, composable Oxlint, Oxfmt, and custom Oxc JS plugin configurations for **Vite+** and **standalone Oxc** projects.

## Installation

### With Vite+

`vite-plus` already bundles `oxlint`, `oxfmt`, and `tsrs`, so no extra type-aware package is needed:

```bash
pnpm add -D @thinkbuff/oxc-config vite-plus
```

### Standalone Oxlint / Oxfmt

```bash
pnpm add -D @thinkbuff/oxc-config oxlint oxfmt
```

`createLintConfig()` enables `typeAware: true` and `typeCheck: true` by default. In standalone mode (without `vite-plus`), install `tsrs` (or `oxlint-tsgolint`) only when using type-aware linting, or pass `options: { typeAware: false, typeCheck: false }` to opt out.

## Usage

### Vite+ (`vite.config.ts`)

```ts
import { defineConfig } from 'vite-plus';

import { createOxcConfig } from '@thinkbuff/oxc-config';

const { fmt, lint } = createOxcConfig({
  strict: true,
  react: true,
  zustand: true,
  testing: true,
  workspaceScopes: ['@my-org/**'],
  format: {
    presets: ['jsdoc'],
  },
});

export default defineConfig({
  staged: {
    '*': 'vp check --fix --deny-warnings',
  },
  fmt,
  lint,
});
```

### Standalone `oxfmt.config.ts`

```ts
import { createFormatConfig } from '@thinkbuff/oxc-config/format';
import { defineConfig } from 'oxfmt';

export default defineConfig(
  createFormatConfig({
    presets: ['jsx-single-attribute', 'jsdoc'],
    workspaceScopes: ['@my-org/**'],
    ignorePatterns: ['**/migrations/**'],
  }),
);
```

### Standalone `oxlint.config.ts`

```ts
import { createLintConfig } from '@thinkbuff/oxc-config/lint';
import { defineConfig } from 'oxlint';

export default defineConfig(
  createLintConfig({
    strict: true,
    vue: true,
    testing: true,
    playwright: {
      ignoreStorageKeys: ['session'],
    },
    rules: {
      // Top-level rule overrides naturally override global presets
    },
    overrides: [
      // Project-local overrides are always appended after preset overrides
    ],
  }),
);
```

## Presets & Subpath Exports

- **Format (`@thinkbuff/oxc-config/format`)**: `createFormatConfig()`, `mergeFormatConfig()`, `baseFormat` (`printWidth: 120`, `singleQuote: true`, `semi: true`, `trailingComma: 'all'`, `sortPackageJson: true`, `sortImports`), and optional presets `'jsx-single-attribute'`, `'jsdoc'` (`jsxSingleAttributeFormat`, `jsdocFormat`). Supports `workspaceScopes`, `includeDefaultIgnorePatterns: false`, `includeDefaultImportGroups: false`, and `overrides` merging.
- **Lint (`@thinkbuff/oxc-config/lint`)**: `createLintConfig()`, `mergeLintConfig()`, unified boolean/object preset toggles (`strict`, `react`, `zustand`, `vue`, `testing`, `playwright`, `comments`), `disablePlugins`, and individual preset exports:
  - `./lint/base`: `typeAware`/`typeCheck`, `eslint`/`typescript`/`oxc`/`import` plugins, `oxc/no-const-enum`, TypeScript inline type imports, Node config env, and core safety rules (configurable via `base`).
  - `./lint/strict`: `curly: all`, `func-style: declaration`, `unicorn/filename-case`, `eslint/max-params`, `thinkbuff/padding-line-between-statements`, plus `eslint`, `typescript`, `unicorn`, `oxc`, `promise`, and `jsdoc` plugins.
  - `./lint/react`: `react`, `jsx-a11y`, `react-hooks/rules-of-hooks`, `react-hooks/exhaustive-deps`.
  - `./lint/zustand`: Zustand store & persistence rules (optional `files`, `storeNamePattern`).
  - `./lint/vue`: `vue` plugin, Nuxt/Nitro/output ignore patterns, and `nuxt.config.*`/`content.config.*` Node env.
  - `./lint/testing`: `vitest` plugin and test-file rule relaxations.
  - `./lint/playwright`: Playwright E2E rules with configurable `ignoreStorageKeys` / `ignoreStorageKeyPrefixes`.
  - `./lint/comments`: Opt-in parameterized `no-comments` and `no-banned-wording` rules with optional baseline ratcheting, `allowTestFiles`, and `exemptPatterns`.
- **JS Plugins (`@thinkbuff/oxc-config/plugins`)**: Unified `thinkbuff` plugin plus domain subpath exports `./plugins/core`, `./plugins/zustand`, `./plugins/playwright`, `./plugins/comments`.

## Custom Rules (`thinkbuff/*`)

| Domain         | Rules                                                                                        | Preset            |
| -------------- | -------------------------------------------------------------------------------------------- | ----------------- |
| Core (2)       | `no-dynamic-query-selector`, `padding-line-between-statements`                               | `base` / `strict` |
| Zustand (3)    | `no-store-getstate-in-render`, `persist-merge-undefined-safe`, `no-fresh-selector-reference` | `zustand`         |
| Playwright (2) | `exact-numeric-locators`, `no-init-script-storage-with-reload`                               | `playwright`      |
| Comments (2)   | `no-comments`, `no-banned-wording`                                                           | `comments`        |

## Development & Release

```bash
vp install
vp pack
vp check --deny-warnings
vp test
```

Release with `pnpm release` (`changelogen --release --no-github`), then push the `v*` tag to trigger `.github/workflows/release.yml` (npm OIDC Trusted Publishing).
