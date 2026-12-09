import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vite-plus/test';

import { createLintConfig } from '../src/lint.ts';
import {
  compareBannedWordingCounts,
  evaluateBannedWordingLimit,
  evaluateNoCommentsLimit,
  findBannedWordingHits,
  getCachedBannedWordingTerms,
  isExemptDirectiveComment,
  isTestFilePath,
} from '../src/plugins/comments.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const OXLINT_ENTRY = path.join(REPO_ROOT, 'node_modules/oxlint/bin/oxlint');
const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  tempDirs.push(dir);

  return dir;
}

function buildStandaloneEnv(extraEnv?: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};

  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith('VP_')) {
      env[key] = value;
    }
  }

  return { ...env, ...extraEnv };
}

function runOxlintInDir(
  dir: string,
  configContent: string,
  targetFile: string,
  extraEnv?: Record<string, string>,
): Array<{ message: string; code: string }> {
  const configPath = path.join(dir, 'oxlint.config.mjs');
  writeFileSync(configPath, configContent, 'utf8');

  const result = spawnSync(process.execPath, [OXLINT_ENTRY, '--config', configPath, '--format', 'json', targetFile], {
    cwd: dir,
    encoding: 'utf8',
    env: buildStandaloneEnv(extraEnv),
  });

  if (result.error) {
    throw result.error;
  }

  let parsed: { diagnostics?: Array<{ message: string; code: string }> };

  try {
    parsed = JSON.parse(result.stdout) as {
      diagnostics?: Array<{ message: string; code: string }>;
    };
  } catch (error) {
    throw new Error(
      `oxlint JSON parse failed (status=${String(result.status)}): ${String(error)}\nSTDOUT: ${result.stdout}\nSTDERR: ${result.stderr}`,
      { cause: error },
    );
  }

  return parsed.diagnostics ?? [];
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();

    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('thinkbuff/comments custom rules', () => {
  describe('pure helpers', () => {
    it('evaluates ratchet limits, test file paths, and extra exempt patterns', () => {
      expect(evaluateNoCommentsLimit(3, 3)).toBe('ok');
      expect(evaluateNoCommentsLimit(4, 3)).toBe('exceeded');
      expect(evaluateNoCommentsLimit(2, 3)).toBe('below');

      expect(evaluateBannedWordingLimit(1, 1)).toBe('ok');
      expect(evaluateBannedWordingLimit(2, 1)).toBe('exceeded');
      expect(evaluateBannedWordingLimit(0, 1)).toBe('below');

      expect(isTestFilePath('src/foo.test.ts')).toBe(true);
      expect(isTestFilePath('tests/bar.ts')).toBe(true);
      expect(isTestFilePath('src/foo.ts')).toBe(false);

      expect(isExemptDirectiveComment({ type: 'Line', value: ' oxlint-disable-next-line foo' })).toBe(true);
      expect(isExemptDirectiveComment({ type: 'Line', value: ' regular comment' })).toBe(false);
      expect(isExemptDirectiveComment({ type: 'Line', value: ' TODO(team): follow up' }, [/^\s*TODO\(/])).toBe(true);
    });

    it('detects banned wording hits and compares per-term counts', () => {
      const terms = [
        { term: 'fallback-hack', replacement: 'explicit default behavior' },
        { term: 'magic-value', replacement: 'named constant' },
      ];
      const hits = findBannedWordingHits('line 1\ncontains fallback-hack and magic-value', terms);

      expect(hits).toEqual([
        { term: 'fallback-hack', replacement: 'explicit default behavior', line: 2 },
        { term: 'magic-value', replacement: 'named constant', line: 2 },
      ]);

      const diffs = compareBannedWordingCounts(
        { 'fallback-hack': 0, 'magic-value': 2 },
        { 'fallback-hack': 1, 'magic-value': 1 },
      );

      expect(diffs).toEqual([
        { term: 'fallback-hack', actual: 0, allowed: 1, status: 'below' },
        { term: 'magic-value', actual: 2, allowed: 1, status: 'exceeded' },
      ]);
    });

    it('refreshes cached wording terms when file mtime changes', () => {
      const dir = createTempDir('oxc-wording-cache-');
      const termsPath = path.join(dir, 'terms.json');

      writeFileSync(termsPath, JSON.stringify([{ term: 'foo', replacement: 'bar' }]), 'utf8');
      expect(getCachedBannedWordingTerms(termsPath)).toEqual([{ term: 'foo', replacement: 'bar' }]);

      writeFileSync(termsPath, JSON.stringify([{ term: 'baz', replacement: 'qux' }]), 'utf8');
      const bumped = new Date(Date.now() + 5000);
      utimesSync(termsPath, bumped, bumped);

      expect(getCachedBannedWordingTerms(termsPath)).toEqual([{ term: 'baz', replacement: 'qux' }]);
    });
  });

  describe('no-comments integration', () => {
    it('strictly disallows implementation comments without baseline and honors exemptPatterns', () => {
      const dir = createTempDir('oxc-no-comments-');
      const filePath = path.join(dir, 'sample.ts');
      const lintConfig = createLintConfig({
        options: {
          typeAware: false,
          typeCheck: false,
        },
        comments: {
          noComments: {
            rootDir: dir,
            exemptPatterns: ['^\\s*NOTE:'],
          },
          noBannedWording: false,
        },
      });

      writeFileSync(
        filePath,
        [
          '/** Public API docs */',
          'export function greet(): string {',
          '  // oxlint-disable-next-line no-console',
          '  // NOTE: exempted by pattern',
          '  // disallowed implementation comment',
          "  return 'hi';",
          '}',
        ].join('\n'),
        'utf8',
      );

      const diagnostics = runOxlintInDir(
        dir,
        `export default ${JSON.stringify(lintConfig, null, 2)};\n`,
        filePath,
      ).filter((item) => item.code === 'thinkbuff(no-comments)');

      expect(diagnostics).toHaveLength(1);
    });

    it('supports allowTestFiles option on test files', () => {
      const dir = createTempDir('oxc-no-comments-tests-');
      const testFilePath = path.join(dir, 'sample.test.ts');
      const lintConfig = createLintConfig({
        options: {
          typeAware: false,
          typeCheck: false,
        },
        comments: {
          noComments: {
            rootDir: dir,
            allowTestFiles: true,
          },
          noBannedWording: false,
        },
      });

      writeFileSync(testFilePath, ['// helper note inside test file', 'export const x = 1;'].join('\n'), 'utf8');

      const diagnostics = runOxlintInDir(
        dir,
        `export default ${JSON.stringify(lintConfig, null, 2)};\n`,
        testFilePath,
      ).filter((item) => item.code === 'thinkbuff(no-comments)');

      expect(diagnostics).toEqual([]);
    });

    it('supports baseline ratcheting and THINKBUFF_OXLINT_NO_COMMENTS_AUDIT env var', () => {
      const dir = createTempDir('oxc-no-comments-baseline-');
      const filePath = path.join(dir, 'sample.ts');
      const baselinePath = path.join(dir, 'baseline.json');

      writeFileSync(filePath, ['export const value = 1;', '// comment one', '// comment two'].join('\n'), 'utf8');
      writeFileSync(baselinePath, JSON.stringify({ 'sample.ts': 2 }), 'utf8');

      const lintConfig = createLintConfig({
        options: {
          typeAware: false,
          typeCheck: false,
        },
        comments: {
          noComments: { rootDir: dir, baselinePath: './baseline.json' },
          noBannedWording: false,
        },
      });
      const configText = `export default ${JSON.stringify(lintConfig, null, 2)};\n`;

      const withinBaseline = runOxlintInDir(dir, configText, filePath).filter(
        (item) => item.code === 'thinkbuff(no-comments)',
      );
      expect(withinBaseline).toEqual([]);

      const auditDiagnostics = runOxlintInDir(dir, configText, filePath, {
        THINKBUFF_OXLINT_NO_COMMENTS_AUDIT: '1',
      }).filter((item) => item.code === 'thinkbuff(no-comments)');
      expect(auditDiagnostics).toHaveLength(1);
      expect(auditDiagnostics[0]?.message).toBe('__NO_COMMENTS_AUDIT__:sample.ts:2');
    });
  });

  describe('no-banned-wording integration', () => {
    it('is a safe no-op without terms and enforces configured termsPath & baselinePath', () => {
      const dir = createTempDir('oxc-wording-');
      const filePath = path.join(dir, 'sample.ts');
      const termsPath = path.join(dir, 'terms.json');

      writeFileSync(filePath, ['// legacy-hack here', 'export const x = 1;'].join('\n'), 'utf8');

      const noopConfig = createLintConfig({
        options: {
          typeAware: false,
          typeCheck: false,
        },
        comments: {
          noComments: false,
          noBannedWording: { rootDir: dir },
        },
      });
      const noopDiagnostics = runOxlintInDir(
        dir,
        `export default ${JSON.stringify(noopConfig, null, 2)};\n`,
        filePath,
      ).filter((item) => item.code === 'thinkbuff(no-banned-wording)');
      expect(noopDiagnostics).toEqual([]);

      writeFileSync(termsPath, JSON.stringify([{ term: 'legacy-hack', replacement: 'explicit adapter' }]), 'utf8');
      const enforcedConfig = createLintConfig({
        options: {
          typeAware: false,
          typeCheck: false,
        },
        comments: {
          noComments: false,
          noBannedWording: { rootDir: dir, termsPath: './terms.json' },
        },
      });
      const diagnostics = runOxlintInDir(
        dir,
        `export default ${JSON.stringify(enforcedConfig, null, 2)};\n`,
        filePath,
      ).filter((item) => item.code === 'thinkbuff(no-banned-wording)');

      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]?.message).toContain('legacy-hack');
      expect(diagnostics[0]?.message).toContain('explicit adapter');
    });
  });
});
