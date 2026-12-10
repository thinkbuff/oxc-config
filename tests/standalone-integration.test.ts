import { existsSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { createFormatConfig, createLintConfig, createOxcConfig } from '../src/index.ts';
import { REPO_ROOT, createOxcWorkspace } from './helpers/oxc-runner.ts';

describe('standalone oxlint & oxfmt integration', () => {
  it('runs standalone oxlint with createLintConfig and honors consumer top-level rule overrides', () => {
    const ws = createOxcWorkspace('oxc-standalone-lint-');
    const lintConfig = createLintConfig({
      strict: true,
      zustand: true,
      testing: true,
      options: {
        typeAware: false,
        typeCheck: false,
      },
      rules: {
        'thinkbuff/no-store-getstate-in-render': 'off',
      },
    });

    ws.write(
      'demo.tsx',
      [
        'export const enum BadEnum { A = 1 }',
        'export function MyView() {',
        '  return useAppStore.getState();',
        '}',
        'export const badFactory = () => {',
        '  const a = 1;',
        '  return a;',
        '};',
      ].join('\n'),
    );

    const diagnostics = ws.lint(lintConfig, 'demo.tsx');
    const codes = new Set(diagnostics.map((item) => item.code));

    expect(codes.has('oxc(no-const-enum)')).toBe(true);
    expect(codes.has('thinkbuff(padding-line-between-statements)')).toBe(true);
    expect(codes.has('eslint(func-style)')).toBe(true);
    expect(codes.has('thinkbuff(no-store-getstate-in-render)')).toBe(false);
  });

  it('runs standalone oxfmt with default createFormatConfig (no workspaceScopes)', () => {
    const ws = createOxcWorkspace('oxc-standalone-fmt-default-');

    ws.write(
      'sample.ts',
      [
        'import { local } from "./local.ts";',
        'import { z } from "zod";',
        'import path from "node:path";',
        '',
        'export const value = path.join(String(z), local)',
      ].join('\n'),
    );

    ws.format(createFormatConfig(), 'sample.ts');

    expect(ws.read('sample.ts')).toBe(
      [
        "import path from 'node:path';",
        '',
        "import { z } from 'zod';",
        '',
        "import { local } from './local.ts';",
        '',
        'export const value = path.join(String(z), local);',
        '',
      ].join('\n'),
    );
  });

  it('runs standalone oxfmt on createOxcConfig({ format }) output without unknown option errors', () => {
    const ws = createOxcWorkspace('oxc-standalone-fmt-');
    const { fmt } = createOxcConfig({
      format: {
        presets: ['jsdoc'],
        workspaceScopes: ['@demo/**'],
      },
    });

    ws.write(
      'sample.ts',
      [
        'import { local } from "./local.ts";',
        'import { pkg } from "@demo/core";',
        'import { z } from "zod";',
        'import path from "node:path";',
        '',
        'export const value = path.join(pkg, String(z), local)',
      ].join('\n'),
    );

    ws.format(fmt, 'sample.ts');

    expect(ws.read('sample.ts')).toBe(
      [
        "import path from 'node:path';",
        '',
        "import { z } from 'zod';",
        '',
        "import { pkg } from '@demo/core';",
        '',
        "import { local } from './local.ts';",
        '',
        'export const value = path.join(pkg, String(z), local);',
        '',
      ].join('\n'),
    );
  });

  it('resolves built dist/plugins.mjs and runs standalone oxlint when dist is built', async () => {
    const distLintPath = path.join(REPO_ROOT, 'dist/lint.mjs');

    if (!existsSync(distLintPath)) {
      return;
    }

    const builtLintModule = (await import(distLintPath)) as {
      createLintConfig: typeof createLintConfig;
    };
    const builtConfig = builtLintModule.createLintConfig({
      strict: true,
      options: {
        typeAware: false,
        typeCheck: false,
      },
    });

    const thinkbuffPlugin = builtConfig.jsPlugins?.find(
      (entry): entry is { name: string; specifier: string } => typeof entry === 'object' && entry.name === 'thinkbuff',
    );

    expect(thinkbuffPlugin?.specifier).toBe(path.join(REPO_ROOT, 'dist/plugins.mjs'));

    const ws = createOxcWorkspace('oxc-built-lint-');

    ws.write(
      'demo.ts',
      [
        'export const enum BuiltBadEnum { A = 1 }',
        'export function pick(id: string) {',
        '  return document.querySelector(`#${id}`);',
        '}',
      ].join('\n'),
    );

    const diagnostics = ws.lint(builtConfig, 'demo.ts');
    const codes = new Set(diagnostics.map((item) => item.code));

    expect(codes.has('oxc(no-const-enum)')).toBe(true);
    expect(codes.has('thinkbuff(no-dynamic-query-selector)')).toBe(true);
  });
});
