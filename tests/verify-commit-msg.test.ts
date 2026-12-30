import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vite-plus/test';

import { ALLOWED_TYPES, MAX_HEADER_LENGTH, validateCommitMessage } from '../scripts/verify-commit-msg.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const SCRIPT_PATH = path.join(REPO_ROOT, 'scripts/verify-commit-msg.ts');
const VPX_BIN = path.join(REPO_ROOT, 'node_modules/.bin/vpx');
const tempDirs: string[] = [];

function writeTempCommitFile(content: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'commit-msg-test-'));
  tempDirs.push(dir);
  const filePath = path.join(dir, 'COMMIT_EDITMSG');
  writeFileSync(filePath, content, 'utf8');

  return filePath;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();

    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('verify-commit-msg', () => {
  it('accepts all 11 standard conventional commit types', () => {
    for (const type of ALLOWED_TYPES) {
      const result = validateCommitMessage(`${type}: update behavior`);
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    }
  });

  it('rejects non-standard types including changelogen-only types and examples', () => {
    for (const type of ['types', 'examples', 'feature', 'update']) {
      const result = validateCommitMessage(`${type}: update declaration`);
      expect(result.valid).toBe(false);
      expect(result.errors[0]).toContain(`Unsupported commit type "${type}"`);
    }
  });

  it('supports scopes, breaking change markers, and non-ASCII subjects', () => {
    const samples = [
      'chore(ci): set minimumReleaseAge to 60 in pnpm-workspace.yaml',
      'chore(release): v0.0.2',
      'feat(lint/vue): add vue preset',
      'feat!: drop node 22 support',
      'feat(lint)!: require oxlint 1.99',
      'feat: 新增提交信息校验脚本',
      'fix(scripts): 支持中英文混排说明',
    ];

    for (const sample of samples) {
      const result = validateCommitMessage(sample);
      expect(result.valid).toBe(true);
    }
  });

  it('rejects empty, malformed, uppercase-initial, and overly long headers', () => {
    expect(validateCommitMessage('').valid).toBe(false);
    expect(validateCommitMessage('# only comment\n\n').valid).toBe(false);
    expect(validateCommitMessage('feat: Add rule').valid).toBe(false);
    expect(validateCommitMessage('feat:add rule').valid).toBe(false);
    expect(validateCommitMessage('feat:  add rule').valid).toBe(false);
    expect(validateCommitMessage('feat(Lint): add rule').valid).toBe(false);
    expect(validateCommitMessage('FEAT: add rule').valid).toBe(false);
    expect(validateCommitMessage('feat:   ').valid).toBe(false);

    const tooLong = `feat: ${'a'.repeat(MAX_HEADER_LENGTH)}`;
    const result = validateCommitMessage(tooLong);
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain(String(MAX_HEADER_LENGTH));
  });

  it('exempts merge, revert, fixup, squash, and amend headers', () => {
    const exemptSamples = [
      "Merge branch 'main' into feat/hooks",
      'Merge pull request #12 from thinkbuff/update-deps',
      'Revert "feat: add rule"',
      'fixup! feat: add rule',
      'squash! fix: adjust selector',
      'amend! chore: tidy config',
    ];

    for (const sample of exemptSamples) {
      const result = validateCommitMessage(sample);
      expect(result.valid).toBe(true);
      expect(result.exempt).toBe(true);
    }
  });

  it('strips git comments and ignores diff content after the scissors line', () => {
    const message = [
      'fix: adjust commit validation',
      '',
      '- remove redundant check',
      '# Please enter the commit message for your changes.',
      '# ------------------------ >8 ------------------------',
      '# Do not modify or remove the line above.',
      '* invalid bullet in diff',
      '-missing-space-in-diff',
    ].join('\n');

    expect(validateCommitMessage(message).valid).toBe(true);
  });

  it('requires a blank line after header and allows arbitrarily long body lines', () => {
    const longLine = `- ${'x'.repeat(220)}`;
    const validMessage = ['fix: harden custom rules', '', longLine].join('\n');
    expect(validateCommitMessage(validMessage).valid).toBe(true);

    const missingBlank = ['fix: harden custom rules', '- missing blank line'].join('\n');
    const result = validateCommitMessage(missingBlank);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('A blank line is required between the commit header and body or footer');
  });

  it('enforces lightweight unordered list formatting while avoiding false positives', () => {
    const validMessage = [
      'chore: update scripts and docs',
      '',
      '- first item',
      '  - nested item',
      '1. ordered item',
      '--no-github flag note',
      '---',
      '-1 offset note',
      '**bold text** explanation',
      '*emphasis* note',
      '```md',
      '* allowed inside code block',
      '-nospace allowed inside code block',
      '```',
      '~~~txt',
      '• allowed inside tilde fence',
      '~~~',
    ].join('\n');

    expect(validateCommitMessage(validMessage).valid).toBe(true);

    const invalidCases = [
      ['* invalid asterisk', 'instead of "*"'],
      ['• invalid bullet', 'instead of "•"'],
      ['-', 'must not be empty'],
      ['-   ', 'must not be empty'],
      ['-  double space', 'single space after "-"'],
      ['-missing-space', 'add a space after "-"'],
      ['-中文缺少空格', 'add a space after "-"'],
    ] as const;

    for (const [badLine, expectedHint] of invalidCases) {
      const result = validateCommitMessage(['chore: update list', '', badLine].join('\n'));
      expect(result.valid).toBe(false);
      expect(result.errors.some((error) => error.includes(expectedHint))).toBe(true);
    }
  });

  it('validates BREAKING CHANGE and BREAKING-CHANGE footer formatting', () => {
    const validStandalone = [
      'feat!: require node 24',
      '',
      '- update engines.node range',
      '',
      'BREAKING CHANGE: drop support for Node.js 22',
    ].join('\n');
    expect(validateCommitMessage(validStandalone).valid).toBe(true);

    const validAfterTrailer = [
      'feat!: rename preset option',
      '',
      '- rename field',
      '',
      'Refs: #12',
      'BREAKING-CHANGE: rename option field',
    ].join('\n');
    expect(validateCommitMessage(validAfterTrailer).valid).toBe(true);

    const missingBlankBeforeFooter = [
      'feat!: require node 24',
      '',
      '- update engines.node range',
      'BREAKING CHANGE: drop support for Node.js 22',
    ].join('\n');
    expect(validateCommitMessage(missingBlankBeforeFooter).valid).toBe(false);

    const missingDescription = ['feat!: require node 24', '', 'BREAKING CHANGE:'].join('\n');
    expect(validateCommitMessage(missingDescription).valid).toBe(false);

    const missingSpace = ['feat!: require node 24', '', 'BREAKING CHANGE:drop node 22'].join('\n');
    expect(validateCommitMessage(missingSpace).valid).toBe(false);
  });

  it('runs via CLI against a commit message file', () => {
    const validFile = writeTempCommitFile('feat: add commit verification\n');
    const validRun = spawnSync(VPX_BIN, [SCRIPT_PATH, validFile], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });

    expect(validRun.status).toBe(0);

    const invalidFile = writeTempCommitFile('bad commit header\n');
    const invalidRun = spawnSync(VPX_BIN, [SCRIPT_PATH, invalidFile], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });

    expect(invalidRun.status).toBe(1);
    expect(invalidRun.stderr).toContain('Invalid commit message:');
  });
});
