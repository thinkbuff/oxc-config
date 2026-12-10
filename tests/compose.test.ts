import { describe, expect, expectTypeOf, it } from 'vite-plus/test';

import type { OxfmtConfig } from 'oxfmt';
import type { OxlintConfig } from 'oxlint';

import {
  createFormatConfig,
  createLintConfig,
  createOxcConfig,
  mergeFormatConfig,
  mergeLintConfig,
} from '../src/index.ts';
import allPlugin from '../src/plugins.ts';

describe('config composers', () => {
  it('exposes the 9 custom rules across core, zustand, playwright, and comments', () => {
    expect(Object.keys(allPlugin.rules).sort()).toEqual([
      'exact-numeric-locators',
      'no-banned-wording',
      'no-comments',
      'no-dynamic-query-selector',
      'no-fresh-selector-reference',
      'no-init-script-storage-with-reload',
      'no-store-getstate-in-render',
      'padding-line-between-statements',
      'persist-merge-undefined-safe',
    ]);
  });

  it('separates vite-plus mode from standalone oxlint/oxfmt modes', () => {
    const standaloneLint = createLintConfig();
    const oxc = createOxcConfig();

    expect(standaloneLint.jsPlugins).toHaveLength(1);
    expect(standaloneLint.rules?.['vite-plus/prefer-vite-plus-imports']).toBeUndefined();
    expect(standaloneLint.options).toEqual({ typeAware: true, typeCheck: true });

    expect(oxc.lint.jsPlugins?.some((entry) => typeof entry === 'object' && entry.name === 'vite-plus')).toBe(true);
    expect(oxc.lint.rules?.['vite-plus/prefer-vite-plus-imports']).toBe('error');

    const disabledVitePlus = createOxcConfig({ vitePlus: false });
    expect(disabledVitePlus.lint.rules?.['vite-plus/prefer-vite-plus-imports']).toBeUndefined();
  });

  it('never leaks custom wrapper options onto the returned fmt object', () => {
    const { fmt } = createOxcConfig({
      format: {
        presets: ['jsdoc', 'jsx-single-attribute'],
        workspaceScopes: ['@acme/**'],
        includeDefaultIgnorePatterns: false,
        includeDefaultImportGroups: false,
        ignorePatterns: ['custom/**'],
      },
    });

    const record = fmt as Record<string, unknown>;

    expect('presets' in record).toBe(false);
    expect('workspaceScopes' in record).toBe(false);
    expect('includeDefaultIgnorePatterns' in record).toBe(false);
    expect('includeDefaultImportGroups' in record).toBe(false);
    expect(fmt.ignorePatterns).toEqual(['custom/**']);
    expect(fmt.singleAttributePerLine).toBe(true);
    expect(fmt.jsdoc).toBeDefined();

    const sortImports = fmt.sortImports as {
      customGroups?: Array<{ groupName?: string; elementNamePattern?: string[] }>;
      groups?: unknown[];
    };
    expect(sortImports.customGroups).toEqual([{ groupName: 'workspace', elementNamePattern: ['@acme/**'] }]);
    expect(sortImports.groups).toEqual([
      'builtin',
      'external',
      'workspace',
      ['internal', 'subpath'],
      ['parent', 'sibling', 'index'],
      'style',
      'unknown',
    ]);
  });

  it('omits workspace group by default and injects it dynamically when workspaceScopes is provided', () => {
    const defaultFmt = createFormatConfig();
    const defaultSortImports = defaultFmt.sortImports as {
      customGroups?: Array<{ groupName?: string; elementNamePattern?: string[] }>;
      groups?: unknown[];
    };

    expect(defaultFmt.printWidth).toBe(120);
    expect(defaultFmt.semi).toBe(true);
    expect(defaultFmt.singleQuote).toBe(true);
    expect(defaultFmt.sortPackageJson).toBe(true);
    expect(defaultSortImports.customGroups?.some((group) => group.groupName === 'workspace')).toBe(false);
    expect(defaultSortImports.groups).not.toContain('workspace');
    expect(JSON.stringify(defaultFmt)).not.toContain('@thinkbuff');

    const scopedFmt = createFormatConfig({
      workspaceScopes: ['@acme/**', '@acme/**', '@org/*'],
    });
    const scopedSortImports = scopedFmt.sortImports as {
      customGroups?: Array<{ groupName?: string; elementNamePattern?: string[] }>;
      groups?: unknown[];
    };
    const workspaceGroup = scopedSortImports.customGroups?.find((group) => group.groupName === 'workspace');
    const externalIdx = scopedSortImports.groups?.indexOf('external') ?? -1;

    expect(workspaceGroup?.elementNamePattern).toEqual(['@acme/**', '@org/*']);
    expect(externalIdx).toBeGreaterThan(-1);
    expect(scopedSortImports.groups?.[externalIdx + 1]).toBe('workspace');
  });

  it('concatenates format overrides and merges scalars cleanly', () => {
    const merged = mergeFormatConfig(
      {
        printWidth: 120,
        ignorePatterns: ['a'],
        overrides: [{ files: ['*.md'], options: { printWidth: 80 } }],
      },
      {
        printWidth: 100,
        ignorePatterns: ['b'],
        overrides: [{ files: ['*.json'], options: { tabWidth: 4 } }],
      },
    );

    expect(merged.printWidth).toBe(100);
    expect(merged.ignorePatterns).toEqual(['a', 'b']);
    expect(merged.overrides).toHaveLength(2);
  });

  it('places global react/zustand/comments rules at top level unless files is specified, allowing consumer overrides', () => {
    const lint = createLintConfig({
      react: true,
      zustand: true,
      comments: { noBannedWording: false },
      rules: {
        'react-hooks/exhaustive-deps': 'off',
        'thinkbuff/no-store-getstate-in-render': 'warn',
      },
    });

    expect(lint.plugins).toContain('react');
    expect(lint.plugins).toContain('jsx-a11y');
    expect(lint.rules?.['react-hooks/exhaustive-deps']).toBe('off');
    expect(lint.rules?.['thinkbuff/no-store-getstate-in-render']).toBe('warn');
    expect(lint.rules?.['thinkbuff/no-comments']).toBe('error');

    const scopedLint = createLintConfig({
      react: { files: ['apps/web/**/*.{ts,tsx}'] },
      zustand: { files: ['apps/web/**'], storeNamePattern: '^useApp.*$' },
    });

    const reactOverride = scopedLint.overrides?.find((item) => item.plugins?.includes('react'));
    const zustandOverride = scopedLint.overrides?.find(
      (item) => item.rules?.['thinkbuff/persist-merge-undefined-safe'] === 'error',
    );

    expect(reactOverride?.files).toEqual(['apps/web/**/*.{ts,tsx}']);
    expect(zustandOverride?.files).toEqual(['apps/web/**']);
    expect(zustandOverride?.rules?.['thinkbuff/no-store-getstate-in-render']).toEqual([
      'error',
      { storeNamePattern: '^useApp.*$' },
    ]);
  });

  it('supports base, strict, testing, playwright, and disablePlugins customization', () => {
    const lint = createLintConfig({
      base: {
        nodeConfigFiles: false,
        includeDefaultIgnorePatterns: false,
      },
      strict: {
        maxParams: false,
        filenameCase: false,
        paddingLine: false,
      },
      testing: true,
      playwright: {
        ignoreStorageKeys: ['session'],
      },
      disablePlugins: ['jsdoc'],
    });

    expect(lint.ignorePatterns).toEqual([]);
    expect(lint.plugins).not.toContain('jsdoc');
    expect(lint.rules?.['eslint/max-params']).toBeUndefined();
    expect(lint.rules?.['unicorn/filename-case']).toBeUndefined();
    expect(lint.rules?.['thinkbuff/padding-line-between-statements']).toBeUndefined();

    const overrides = lint.overrides ?? [];
    expect(overrides).toHaveLength(2);
    expect(overrides[0]?.plugins).toEqual(['vitest']);
    expect(overrides[1]?.rules?.['thinkbuff/no-init-script-storage-with-reload']).toEqual([
      'error',
      { ignoreKeys: ['session'] },
    ]);
  });

  it('deduplicates plugins/ignorePatterns and always keeps consumer overrides last', () => {
    const localOverride = {
      files: ['apps/custom/**'],
      rules: {
        'thinkbuff/no-dynamic-query-selector': 'off' as const,
      },
    };

    const lint = createLintConfig({
      testing: true,
      strict: true,
      react: true,
      plugins: ['import', 'promise'],
      ignorePatterns: ['**/dist/**', 'custom-ignore/**'],
      overrides: [localOverride],
    });

    expect(lint.plugins).toEqual([
      'eslint',
      'typescript',
      'oxc',
      'import',
      'unicorn',
      'promise',
      'jsdoc',
      'react',
      'jsx-a11y',
    ]);
    expect(lint.ignorePatterns?.filter((item) => item === '**/dist/**')).toHaveLength(1);
    expect(lint.ignorePatterns).toContain('custom-ignore/**');

    const overrides = lint.overrides ?? [];
    expect(overrides[overrides.length - 1]).toEqual(localOverride);
  });

  it('forwards pure vue ignorePatterns without wrangler to both lint and fmt in createOxcConfig', () => {
    const oxc = createOxcConfig({
      vue: true,
    });

    expect(oxc.lint.plugins).toContain('vue');
    expect(oxc.lint.ignorePatterns).toContain('**/.nuxt/**');
    expect(oxc.lint.ignorePatterns).not.toContain('**/.wrangler/**');
    expect(oxc.fmt.ignorePatterns).toContain('**/.nuxt/**');
    expect(oxc.fmt.ignorePatterns).not.toContain('**/.wrangler/**');
  });

  it('deduplicates jsPlugins by plugin name in mergeLintConfig', () => {
    const merged = mergeLintConfig(
      {
        jsPlugins: [{ name: 'thinkbuff', specifier: '/old/path.mjs' }],
      },
      {
        jsPlugins: [
          { name: 'thinkbuff', specifier: '/new/path.mjs' },
          { name: 'local', specifier: './local.ts' },
        ],
      },
    );

    expect(merged.jsPlugins).toEqual([
      { name: 'thinkbuff', specifier: '/new/path.mjs' },
      { name: 'local', specifier: './local.ts' },
    ]);
  });

  it('preserves categories and extends in mergeLintConfig and applies disablePlugins to overrides', () => {
    const sharedPreset = { rules: { 'no-console': 'warn' as const } };
    const lint = createLintConfig({
      testing: true,
      react: { files: ['src/web/**'] },
      categories: { correctness: 'error', suspicious: 'warn' },
      extends: [sharedPreset],
      disablePlugins: ['vitest', 'jsx-a11y'],
    });

    expect(lint.categories).toEqual({ correctness: 'error', suspicious: 'warn' });
    expect(lint.extends).toEqual([sharedPreset]);

    const reactOverride = lint.overrides?.find((item) => item.files?.includes('src/web/**'));
    const testOverride = lint.overrides?.find((item) => item.files?.includes('**/*.{test,spec}.{ts,tsx}'));

    expect(reactOverride?.plugins).toEqual(['react']);
    expect(testOverride?.plugins).toEqual([]);
  });

  it('is structurally assignable to oxfmt and oxlint config types', () => {
    const fmt = createFormatConfig();
    const lint = createLintConfig({ strict: true, react: true, zustand: true, testing: true, playwright: true });

    expectTypeOf(fmt).toExtend<OxfmtConfig>();
    expectTypeOf(lint).toExtend<OxlintConfig>();
  });
});
