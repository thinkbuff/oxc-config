import { describe, expect, it } from 'vite-plus/test';

import { createLintConfig } from '../src/lint.ts';
import type { PlaywrightPresetOptions } from '../src/lint/types.ts';
import playwrightPlugin from '../src/plugins/playwright.ts';
import { createOxcWorkspace } from './helpers/oxc-runner.ts';

function createPlaywrightConfig(playwright: boolean | PlaywrightPresetOptions = true) {
  return createLintConfig({
    playwright,
    options: {
      typeAware: false,
      typeCheck: false,
    },
  });
}

describe('thinkbuff/playwright custom rules', () => {
  it('exposes the 2 general-purpose Playwright rules', () => {
    expect(Object.keys(playwrightPlugin.rules).sort()).toEqual([
      'exact-numeric-locators',
      'no-init-script-storage-with-reload',
    ]);
  });

  describe('exact-numeric-locators', () => {
    it('flags digit-ending locator names without exact: true and allows exact: true or non-numeric names', () => {
      const ws = createOxcWorkspace('oxc-pw-locators-');

      ws.write(
        'e2e/locators.e2e.ts',
        [
          'declare const page: {',
          '  getByRole: (role: string, opts?: Record<string, unknown>) => unknown;',
          '  getByText: (text: string | RegExp, opts?: { exact?: boolean }) => unknown;',
          '  locator: (selector: string, opts?: Record<string, unknown>) => unknown;',
          '};',
          '',
          "export const bad1 = page.getByRole('button', { name: 'Select row 1' });",
          "export const bad2 = page.locator('tr', { name: 'Item 42' });",
          "export const bad3 = page.getByText('Row 1');",
          "export const ok1 = page.getByRole('button', { name: 'Select row 1', exact: true });",
          "export const ok2 = page.getByRole('button', { name: 'Save changes' });",
          "export const ok3 = page.getByText('Row 1', { exact: true });",
          "export const ok4 = page.getByText('Save changes');",
          '',
        ].join('\n'),
      );

      const diagnostics = ws
        .lint(createPlaywrightConfig(), 'e2e/locators.e2e.ts')
        .filter((item) => item.code === 'thinkbuff(exact-numeric-locators)');

      expect(diagnostics).toHaveLength(3);
    });
  });

  describe('no-init-script-storage-with-reload', () => {
    it('flags mutable localStorage seeding via addInitScript (direct or file-local helper) on reload or multi-goto', () => {
      const ws = createOxcWorkspace('oxc-pw-storage-');

      ws.write(
        'e2e/storage.e2e.ts',
        [
          'declare const test: (name: string, fn: () => Promise<void>) => void;',
          'declare const page: {',
          '  addInitScript: (fn: () => void) => Promise<void>;',
          '  goto: (url: string) => Promise<void>;',
          '  reload: () => Promise<void>;',
          '};',
          '',
          'async function seedState() {',
          '  await page.addInitScript(() => {',
          "    localStorage.setItem('user-state', '{}');",
          '  });',
          '}',
          '',
          "test('reloads after direct seed', async () => {",
          '  await page.addInitScript(() => {',
          "    window.localStorage.setItem('any-persisted-key', '{}');",
          '  });',
          "  await page.goto('/');",
          '  await page.reload();',
          '});',
          '',
          "test('navigates twice after helper seed', async () => {",
          '  await seedState();',
          "  await page.goto('/');",
          "  await page.goto('/settings');",
          '});',
          '',
        ].join('\n'),
      );

      const diagnostics = ws
        .lint(createPlaywrightConfig(), 'e2e/storage.e2e.ts')
        .filter((item) => item.code === 'thinkbuff(no-init-script-storage-with-reload)');

      expect(diagnostics).toHaveLength(2);
    });

    it('allows __e2e_ prefix by default, configured ignoreStorageKeys/Prefixes, and single navigation', () => {
      const ws = createOxcWorkspace('oxc-pw-storage-allow-');

      ws.write(
        'e2e/allow.e2e.ts',
        [
          'declare const test: (name: string, fn: () => Promise<void>) => void;',
          'declare const page: {',
          '  addInitScript: (fn: () => void) => Promise<void>;',
          '  goto: (url: string) => Promise<void>;',
          '  reload: () => Promise<void>;',
          '};',
          '',
          "test('reload with exempt and custom keys', async () => {",
          '  await page.addInitScript(() => {',
          "    localStorage.setItem('__e2e_fault_mode', '1');",
          '  });',
          '  await page.addInitScript(() => {',
          "    localStorage.setItem('feature-flag', '1');",
          '  });',
          '  await page.addInitScript(() => {',
          "    localStorage.setItem('test_seed_flag', '1');",
          '  });',
          "  await page.goto('/');",
          '  await page.reload();',
          '});',
          '',
          "test('single navigation', async () => {",
          '  await page.addInitScript(() => {',
          "    localStorage.setItem('single-nav-key', '{}');",
          '  });',
          "  await page.goto('/');",
          '});',
          '',
        ].join('\n'),
      );

      const defaultDiagnostics = ws
        .lint(createPlaywrightConfig(), 'e2e/allow.e2e.ts')
        .filter((item) => item.code === 'thinkbuff(no-init-script-storage-with-reload)');

      expect(defaultDiagnostics).toHaveLength(2);

      const configuredDiagnostics = ws
        .lint(
          createPlaywrightConfig({
            ignoreStorageKeys: ['feature-flag'],
            ignoreStorageKeyPrefixes: ['__e2e_', 'test_seed_'],
          }),
          'e2e/allow.e2e.ts',
        )
        .filter((item) => item.code === 'thinkbuff(no-init-script-storage-with-reload)');

      expect(configuredDiagnostics).toEqual([]);
    });

    it('resets file-local helper tracking across files when createOnce is reused', () => {
      const ws = createOxcWorkspace('oxc-pw-storage-multifile-');

      ws.write(
        'e2e/a.e2e.ts',
        [
          'declare const page: { addInitScript: (fn: () => void) => Promise<void> };',
          'export async function seedState() {',
          '  await page.addInitScript(() => {',
          "    localStorage.setItem('persisted', '{}');",
          '  });',
          '}',
          '',
        ].join('\n'),
      );

      ws.write(
        'e2e/b.e2e.ts',
        [
          'declare const test: (name: string, fn: () => Promise<void>) => void;',
          'declare const page: { goto: (url: string) => Promise<void>; reload: () => Promise<void> };',
          'async function seedState() {',
          '  return true;',
          '}',
          "test('unrelated helper name', async () => {",
          '  await seedState();',
          "  await page.goto('/');",
          '  await page.reload();',
          '});',
          '',
        ].join('\n'),
      );

      const diagnostics = ws
        .lint(createPlaywrightConfig(), ['e2e/a.e2e.ts', 'e2e/b.e2e.ts'])
        .filter((item) => item.code === 'thinkbuff(no-init-script-storage-with-reload)');

      expect(diagnostics).toEqual([]);
    });
  });
});
