import { describe, expect, it } from 'vite-plus/test';

import { createOxcConfig } from '../src/index.ts';
import { createOxcWorkspace } from './helpers/oxc-runner.ts';

describe('preset regression fixtures', () => {
  describe('Nuxt + Vue + strict + workspaceScopes', () => {
    it('passes dynamic route [slug].vue, Vue macro JSDoc, nuxt.config.ts Node env, and workspace import sorting', () => {
      const ws = createOxcWorkspace('oxc-reg-vue-');
      ws.copyFixtures('nuxt-vue');

      const { lint, fmt } = createOxcConfig({
        vitePlus: false,
        strict: true,
        vue: true,
        workspaceScopes: ['@acme/**'],
        comments: {
          noComments: { rootDir: ws.dir },
          noBannedWording: false,
        },
        lint: {
          options: { typeAware: false, typeCheck: false },
          overrides: [
            {
              files: ['apps/*/nuxt.config.*'],
              rules: {
                'no-undef': 'error',
              },
            },
          ],
        },
      });

      const diagnostics = ws.lint(lint, [
        'pages/blog/[slug].vue',
        'components/site-header.vue',
        'components/section-subnav.vue',
        'apps/site/nuxt.config.ts',
      ]);

      expect(diagnostics).toEqual([]);

      ws.write(
        'imports.ts',
        [
          "import { local } from './local.ts';",
          "import { ui } from '@acme/ui';",
          "import { computed } from 'vue';",
          "import { defineConfig } from 'vite-plus';",
          "import path from 'node:path';",
          '',
          'export const out = [path.sep, defineConfig, computed, ui, local];',
          '',
        ].join('\n'),
      );

      ws.format(fmt, 'imports.ts');

      expect(ws.read('imports.ts')).toBe(
        [
          "import path from 'node:path';",
          '',
          "import { defineConfig } from 'vite-plus';",
          '',
          "import { computed } from 'vue';",
          '',
          "import { ui } from '@acme/ui';",
          '',
          "import { local } from './local.ts';",
          '',
          'export const out = [path.sep, defineConfig, computed, ui, local];',
          '',
        ].join('\n'),
      );
    });

    it('catches implementation comments and missing statement padding inside Vue SFC scripts', () => {
      const ws = createOxcWorkspace('oxc-reg-vue-bad-');
      ws.copyFixtures('nuxt-vue');

      const header = ws
        .read('components/site-header.vue')
        .replace(
          "  if (props.site === 'docs' || isScrolled.value) {",
          "  // implementation comment\n  if (props.site === 'docs' || isScrolled.value) {",
        )
        .replace('  }\n\n  return `${base} bg-transparent`;', '  }\n  return `${base} bg-transparent`;');

      ws.write('components/site-header.vue', header);

      const { lint } = createOxcConfig({
        vitePlus: false,
        strict: true,
        vue: true,
        comments: {
          noComments: { rootDir: ws.dir },
          noBannedWording: false,
        },
        lint: {
          options: { typeAware: false, typeCheck: false },
        },
      });

      const codes = new Set(ws.lint(lint, 'components/site-header.vue').map((item) => item.code));

      expect(codes.has('thinkbuff(no-comments)')).toBe(true);
      expect(codes.has('thinkbuff(padding-line-between-statements)')).toBe(true);
    });
  });

  describe('React + Zustand + Playwright E2E', () => {
    it('passes Zustand persist/selectors, safe querySelectorAll layout, and Playwright prototype fault-injection specs', () => {
      const ws = createOxcWorkspace('oxc-reg-zustand-e2e-');
      ws.copyFixtures('react-zustand-e2e');

      const { lint } = createOxcConfig({
        vitePlus: false,
        react: { files: ['src/**'] },
        zustand: { files: ['src/**'] },
        playwright: {
          files: ['tests/e2e/**'],
          ignoreStorageKeys: ['session'],
        },
        comments: {
          files: ['src/**'],
          noComments: { rootDir: ws.dir },
          noBannedWording: false,
        },
        lint: {
          options: { typeAware: false, typeCheck: false },
        },
      });

      const diagnostics = ws.lint(lint, [
        'src/stores/app.ts',
        'src/stores/selectors.ts',
        'src/layouts/detail-layout.tsx',
        'tests/e2e/persistence.spec.ts',
      ]);

      expect(diagnostics).toEqual([]);
    });

    it('catches unguarded shorthand persist merge, dynamic querySelector, reload after seed, and non-exact numeric locators', () => {
      const ws = createOxcWorkspace('oxc-reg-zustand-e2e-bad-');
      ws.copyFixtures('react-zustand-e2e');

      ws.write(
        'src/stores/app.ts',
        ws
          .read('src/stores/app.ts')
          .replace(
            'const persisted = (persistedState as Partial<AppState> | undefined)?.settings;',
            'const persisted = (persistedState as Partial<AppState>).settings;',
          ),
      );

      ws.write(
        'src/layouts/detail-layout.tsx',
        ws
          .read('src/layouts/detail-layout.tsx')
          .replace(
            "document.querySelector<HTMLElement>('[data-primary-action]')?.focus();",
            'document.querySelector<HTMLElement>(`[data-item-id="${itemId}"]`)?.focus();',
          ),
      );

      ws.write(
        'tests/e2e/persistence.spec.ts',
        `${ws.read('tests/e2e/persistence.spec.ts')}\n${[
          "test('reloads after seeding mutable blob and uses non-exact numeric locator', async ({ page }) => {",
          '  await seedStorageBlob(page, { version: 4 });',
          "  await page.goto('/');",
          '  await page.reload();',
          "  await page.getByRole('button', { name: 'Select row 1' }).click();",
          '});',
          '',
        ].join('\n')}`,
      );

      const { lint } = createOxcConfig({
        vitePlus: false,
        react: { files: ['src/**'] },
        zustand: { files: ['src/**'] },
        playwright: {
          files: ['tests/e2e/**'],
          ignoreStorageKeys: ['session'],
        },
        lint: {
          options: { typeAware: false, typeCheck: false },
        },
      });

      const codes = new Set(
        ws
          .lint(lint, ['src/stores/app.ts', 'src/layouts/detail-layout.tsx', 'tests/e2e/persistence.spec.ts'])
          .map((item) => item.code),
      );

      expect(codes.has('thinkbuff(persist-merge-undefined-safe)')).toBe(true);
      expect(codes.has('thinkbuff(no-dynamic-query-selector)')).toBe(true);
      expect(codes.has('thinkbuff(no-init-script-storage-with-reload)')).toBe(true);
      expect(codes.has('thinkbuff(exact-numeric-locators)')).toBe(true);
    });
  });

  describe('React + TypeScript library + JSDoc + jsx-single-attribute', () => {
    it('passes exported specifier JSDoc, conditional-type JSDoc, directives, and formats JSX attributes per line', () => {
      const ws = createOxcWorkspace('oxc-reg-react-lib-');
      ws.copyFixtures('react-library');

      const { lint, fmt } = createOxcConfig({
        vitePlus: false,
        strict: true,
        react: { files: ['src/components/**/*.{ts,tsx}'] },
        workspaceScopes: ['@acme/**'],
        comments: {
          noComments: { rootDir: ws.dir },
          noBannedWording: false,
        },
        format: {
          presets: ['jsx-single-attribute', 'jsdoc'],
          printWidth: 100,
        },
        lint: {
          options: { typeAware: false, typeCheck: false },
        },
      });

      const diagnostics = ws.lint(lint, [
        'src/utils/message-channel.ts',
        'src/utils/clone-items.ts',
        'src/components/swatch.tsx',
      ]);

      expect(diagnostics).toEqual([]);

      ws.format(fmt, 'src/components/swatch.tsx');

      const formatted = ws.read('src/components/swatch.tsx');
      expect(formatted).toContain("<span\n      aria-hidden=\"true\"\n      data-size={isSmall ? 'sm' : 'md'}\n");
    });

    it('still flags non-exported local JSDoc next to export { Swatch } specifiers', () => {
      const ws = createOxcWorkspace('oxc-reg-react-lib-bad-');
      ws.copyFixtures('react-library');

      ws.write(
        'src/components/swatch.tsx',
        `/** Internal constant doc should stay banned */\n${ws.read('src/components/swatch.tsx')}`,
      );

      const { lint } = createOxcConfig({
        vitePlus: false,
        strict: true,
        react: { files: ['src/components/**/*.{ts,tsx}'] },
        comments: {
          noComments: { rootDir: ws.dir },
          noBannedWording: false,
        },
        lint: {
          options: { typeAware: false, typeCheck: false },
        },
      });

      const diagnostics = ws
        .lint(lint, 'src/components/swatch.tsx')
        .filter((item) => item.code === 'thinkbuff(no-comments)');

      expect(diagnostics).toHaveLength(1);
    });
  });
});
