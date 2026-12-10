import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach } from 'vite-plus/test';

import type { FormatConfig } from '../../src/format/types.ts';
import type { LintConfig } from '../../src/lint/types.ts';

export const REPO_ROOT = path.resolve(import.meta.dirname, '../..');

const OXLINT_ENTRY = path.join(REPO_ROOT, 'node_modules/oxlint/bin/oxlint');
const OXFMT_ENTRY = path.join(REPO_ROOT, 'node_modules/oxfmt/bin/oxfmt');
const tempDirs: string[] = [];

export type OxlintDiagnostic = {
  message: string;
  code: string;
  filename?: string;
};

export type LintRunOptions = {
  env?: Record<string, string>;
  fix?: boolean;
};

export type OxcWorkspace = {
  dir: string;
  resolve: (relPath: string) => string;
  write: (relPath: string, content: string) => string;
  read: (relPath: string) => string;
  copyFixtures: (fixtureName: string) => void;
  lint: (config: LintConfig, targets: string | string[], options?: LintRunOptions) => OxlintDiagnostic[];
  format: (config: FormatConfig, targets: string | string[]) => void;
};

function buildStandaloneEnv(extraEnv?: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};

  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith('VP_')) {
      env[key] = value;
    }
  }

  return { ...env, ...extraEnv };
}

function parseOxlintJson(stdout: string, stderr: string, status: number | null): OxlintDiagnostic[] {
  try {
    const parsed = JSON.parse(stdout) as { diagnostics?: OxlintDiagnostic[] };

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

export function createOxcWorkspace(prefix = 'oxc-test-'): OxcWorkspace {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  tempDirs.push(dir);

  function resolve(relPath: string): string {
    return path.isAbsolute(relPath) ? relPath : path.join(dir, relPath);
  }

  function write(relPath: string, content: string): string {
    const fullPath = resolve(relPath);
    mkdirSync(path.dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content, 'utf8');

    return fullPath;
  }

  function read(relPath: string): string {
    return readFileSync(resolve(relPath), 'utf8');
  }

  function copyFixtures(fixtureName: string): void {
    const sourceDir = path.join(REPO_ROOT, 'tests/fixtures', fixtureName);
    cpSync(sourceDir, dir, { recursive: true });
  }

  function lint(config: LintConfig, targets: string | string[], options: LintRunOptions = {}): OxlintDiagnostic[] {
    const configPath = write('oxlint.config.mjs', `export default ${JSON.stringify(config, null, 2)};\n`);
    const targetList = (Array.isArray(targets) ? targets : [targets]).map(resolve);
    const args = [OXLINT_ENTRY, '--config', configPath, '--format', 'json'];

    if (options.fix) {
      args.push('--fix');
    }

    args.push(...targetList);

    const result = spawnSync(process.execPath, args, {
      cwd: dir,
      encoding: 'utf8',
      env: buildStandaloneEnv(options.env),
    });

    if (result.error) {
      throw result.error;
    }

    return parseOxlintJson(result.stdout, result.stderr, result.status);
  }

  function format(config: FormatConfig, targets: string | string[]): void {
    const configPath = write('oxfmt.config.mjs', `export default ${JSON.stringify(config, null, 2)};\n`);
    const targetList = (Array.isArray(targets) ? targets : [targets]).map(resolve);

    const result = spawnSync(process.execPath, [OXFMT_ENTRY, '--config', configPath, ...targetList], {
      cwd: dir,
      encoding: 'utf8',
      env: buildStandaloneEnv(),
    });

    if (result.error) {
      throw result.error;
    }

    if (result.status !== 0) {
      throw new Error(
        `oxfmt exited with status ${String(result.status)}\nSTDERR: ${result.stderr}\nSTDOUT: ${result.stdout}`,
      );
    }
  }

  return { dir, resolve, write, read, copyFixtures, lint, format };
}
