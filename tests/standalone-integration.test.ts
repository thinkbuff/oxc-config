import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vite-plus/test';

import { createFormatConfig, createLintConfig, createOxcConfig } from '../src/index.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const OXLINT_ENTRY = path.join(REPO_ROOT, 'node_modules/oxlint/bin/oxlint');
const OXFMT_ENTRY = path.join(REPO_ROOT, 'node_modules/oxfmt/bin/oxfmt');
const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  tempDirs.push(dir);

  return dir;
}

function buildStandaloneEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};

  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith('VP_')) {
      env[key] = value;
    }
  }

  return env;
}

function parseOxlintJson(stdout: string, stderr: string, status: number | null): Array<{ code: string }> {
  try {
    const parsed = JSON.parse(stdout) as {
      diagnostics?: Array<{ code: string }>;
    };

    return parsed.diagnostics ?? [];
  } catch (error) {
    throw new Error(
      `oxlint JSON parse failed (status=${String(status)}): ${String(error)}\nSTDOUT: ${stdout}\nSTDERR: ${stderr}`,
      { cause: error },
    );
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();

    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('standalone oxlint & oxfmt integration', () => {
  it('runs standalone oxlint with createLintConfig and honors consumer top-level rule overrides', () => {
    const dir = createTempDir('oxc-standalone-lint-');
    const configPath = path.join(dir, 'oxlint.config.mjs');
    const sourcePath = path.join(dir, 'demo.tsx');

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

    writeFileSync(configPath, `export default ${JSON.stringify(lintConfig, null, 2)};\n`, 'utf8');
    writeFileSync(
      sourcePath,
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
      'utf8',
    );

    const result = spawnSync(process.execPath, [OXLINT_ENTRY, '--config', configPath, '--format', 'json', sourcePath], {
      cwd: dir,
      encoding: 'utf8',
      env: buildStandaloneEnv(),
    });

    if (result.error) {
      throw result.error;
    }

    const diagnostics = parseOxlintJson(result.stdout, result.stderr, result.status);
    const codes = new Set(diagnostics.map((item) => item.code));

    expect(codes.has('oxc(no-const-enum)')).toBe(true);
    expect(codes.has('thinkbuff(padding-line-between-statements)')).toBe(true);
    expect(codes.has('eslint(func-style)')).toBe(true);
    expect(codes.has('thinkbuff(no-store-getstate-in-render)')).toBe(false);
  });

  it('runs standalone oxfmt with default createFormatConfig (no workspaceScopes)', () => {
    const dir = createTempDir('oxc-standalone-fmt-default-');
    const configPath = path.join(dir, 'oxfmt.config.mjs');
    const sourcePath = path.join(dir, 'sample.ts');

    const fmtConfig = createFormatConfig();

    writeFileSync(configPath, `export default ${JSON.stringify(fmtConfig, null, 2)};\n`, 'utf8');
    writeFileSync(
      sourcePath,
      [
        'import { local } from "./local.ts";',
        'import { z } from "zod";',
        'import path from "node:path";',
        '',
        'export const value = path.join(String(z), local)',
      ].join('\n'),
      'utf8',
    );

    const result = spawnSync(process.execPath, [OXFMT_ENTRY, '--config', configPath, sourcePath], {
      cwd: dir,
      encoding: 'utf8',
      env: buildStandaloneEnv(),
    });

    if (result.error) {
      throw result.error;
    }

    expect(result.status, `STDERR: ${result.stderr}\nSTDOUT: ${result.stdout}`).toBe(0);

    const formatted = readFileSync(sourcePath, 'utf8');

    expect(formatted).toBe(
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
    const dir = createTempDir('oxc-standalone-fmt-');
    const configPath = path.join(dir, 'oxfmt.config.mjs');
    const sourcePath = path.join(dir, 'sample.ts');

    const { fmt } = createOxcConfig({
      format: {
        presets: ['jsdoc'],
        workspaceScopes: ['@demo/**'],
      },
    });

    writeFileSync(configPath, `export default ${JSON.stringify(fmt, null, 2)};\n`, 'utf8');
    writeFileSync(
      sourcePath,
      [
        'import { local } from "./local.ts";',
        'import { pkg } from "@demo/core";',
        'import { z } from "zod";',
        'import path from "node:path";',
        '',
        'export const value = path.join(pkg, String(z), local)',
      ].join('\n'),
      'utf8',
    );

    const result = spawnSync(process.execPath, [OXFMT_ENTRY, '--config', configPath, sourcePath], {
      cwd: dir,
      encoding: 'utf8',
      env: buildStandaloneEnv(),
    });

    if (result.error) {
      throw result.error;
    }

    expect(result.status, `STDERR: ${result.stderr}\nSTDOUT: ${result.stdout}`).toBe(0);

    const formatted = readFileSync(sourcePath, 'utf8');

    expect(formatted).toBe(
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

    const dir = createTempDir('oxc-built-lint-');
    const configPath = path.join(dir, 'oxlint.config.mjs');
    const sourcePath = path.join(dir, 'demo.ts');

    writeFileSync(configPath, `export default ${JSON.stringify(builtConfig, null, 2)};\n`, 'utf8');
    writeFileSync(
      sourcePath,
      [
        'export const enum BuiltBadEnum { A = 1 }',
        'export function pick(id: string) {',
        '  return document.querySelector(`#${id}`);',
        '}',
      ].join('\n'),
      'utf8',
    );

    const result = spawnSync(process.execPath, [OXLINT_ENTRY, '--config', configPath, '--format', 'json', sourcePath], {
      cwd: dir,
      encoding: 'utf8',
      env: buildStandaloneEnv(),
    });

    if (result.error) {
      throw result.error;
    }

    const diagnostics = parseOxlintJson(result.stdout, result.stderr, result.status);
    const codes = new Set(diagnostics.map((item) => item.code));

    expect(codes.has('oxc(no-const-enum)')).toBe(true);
    expect(codes.has('thinkbuff(no-dynamic-query-selector)')).toBe(true);
  });
});
