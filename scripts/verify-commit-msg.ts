import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ALLOWED_TYPES = [
  'feat',
  'fix',
  'perf',
  'refactor',
  'docs',
  'build',
  'chore',
  'test',
  'style',
  'ci',
  'revert',
] as const;

export const MAX_HEADER_LENGTH = 100;

export type CommitValidationResult = {
  valid: boolean;
  exempt?: boolean;
  header: string;
  errors: string[];
};

export type RangeCommitFailure = {
  hash: string;
  header: string;
  errors: string[];
};

const ALLOWED_TYPE_SET = new Set<string>(ALLOWED_TYPES);
const HEADER_PATTERN = /^(?<type>[a-z]+)(?:\((?<scope>[a-z0-9][a-z0-9._/-]*)\))?(?<breaking>!)?: (?<subject>\S.*)$/;
const GIT_SCISSORS_PATTERN = /^# -+ >8 -+/;
const EXEMPT_PATTERNS = [/^Merge\b/, /^Revert "/, /^(?:fixup|squash|amend)! /];
const FENCE_PATTERN = /^\s*(?:```|~~~)/;
const BREAKING_FOOTER_PATTERN = /^BREAKING[ -]CHANGE:(?<rest>.*)$/;
const TRAILER_PATTERN = /^(?:(?:BREAKING[ -]CHANGE|[A-Za-z][A-Za-z0-9-]*): |[A-Za-z][A-Za-z0-9-]* #\S+)/;

function normalizeCommitMessage(rawMessage: string): string[] {
  const rawLines = rawMessage.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n');
  const lines: string[] = [];

  for (const line of rawLines) {
    if (GIT_SCISSORS_PATTERN.test(line)) {
      break;
    }

    if (line.startsWith('#')) {
      continue;
    }

    lines.push(line);
  }

  while (lines.length > 0 && (lines.at(-1) ?? '').trim() === '') {
    lines.pop();
  }

  return lines;
}

function isExemptHeader(header: string): boolean {
  return EXEMPT_PATTERNS.some((pattern) => pattern.test(header));
}

function diagnoseHeaderMismatch(header: string): string {
  if (/^[A-Z]+(?:\(|!?:)/.test(header)) {
    return 'Commit type must be lowercase. Expected format: <type>(<scope>)?!?: <subject>';
  }

  if (/^[a-z]+\([^)]+\)!?:/.test(header) && !/^[a-z]+\([a-z0-9][a-z0-9._/-]*\)!?:/.test(header)) {
    return 'Commit scope may only contain lowercase letters, digits, ".", "_", "/", and "-"';
  }

  if (/^[a-z]+(?:\([^)]*\))?!?:\S/.test(header)) {
    return 'Commit header must have a single space after ":". Expected format: <type>(<scope>)?!?: <subject>';
  }

  if (/^[a-z]+(?:\([^)]*\))?!?:\s*$/.test(header)) {
    return 'Commit subject must not be empty. Expected format: <type>(<scope>)?!?: <subject>';
  }

  return 'Commit header does not match expected format: <type>(<scope>)?!?: <subject>';
}

function hasBlankLineBeforeFooterBlock(lines: readonly string[], footerIndex: number): boolean {
  let prevIndex = footerIndex - 1;

  while (prevIndex >= 1 && TRAILER_PATTERN.test(lines[prevIndex] ?? '')) {
    prevIndex -= 1;
  }

  if (prevIndex === 0) {
    return true;
  }

  return (lines[prevIndex] ?? '').trim() === '';
}

function validateBodyListLine(line: string, lineNumber: number): string | undefined {
  if (/^\s*\*(?:\s|$)/.test(line)) {
    return `Line ${String(lineNumber)}: use "- " instead of "*" for unordered list items`;
  }

  if (/^\s*•/.test(line)) {
    return `Line ${String(lineNumber)}: use "- " instead of "•" for unordered list items`;
  }

  if (/^\s*-\s*$/.test(line)) {
    return `Line ${String(lineNumber)}: unordered list item must not be empty`;
  }

  if (/^\s*-\s{2,}\S/.test(line)) {
    return `Line ${String(lineNumber)}: use a single space after "-" in unordered list items`;
  }

  if (/^\s*-(?![-\d])\S/.test(line)) {
    return `Line ${String(lineNumber)}: add a space after "-" in unordered list items`;
  }

  return undefined;
}

function validateBodyAndFooters(lines: readonly string[]): string[] {
  const errors: string[] = [];

  if ((lines[1] ?? '').trim() !== '') {
    errors.push('A blank line is required between the commit header and body or footer');
  }

  let inCodeBlock = false;

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const lineNumber = i + 1;

    if (FENCE_PATTERN.test(line)) {
      inCodeBlock = !inCodeBlock;
      continue;
    }

    if (inCodeBlock) {
      continue;
    }

    const breakingMatch = BREAKING_FOOTER_PATTERN.exec(line);

    if (breakingMatch) {
      const rest = breakingMatch.groups?.rest ?? '';

      if (!/^ \S/.test(rest)) {
        errors.push(
          `Line ${String(lineNumber)}: BREAKING CHANGE footer must have a single space and non-empty description after ":"`,
        );
      }

      if (!hasBlankLineBeforeFooterBlock(lines, i)) {
        errors.push(`Line ${String(lineNumber)}: a blank line is required before the BREAKING CHANGE footer block`);
      }

      continue;
    }

    const listError = validateBodyListLine(line, lineNumber);

    if (listError) {
      errors.push(listError);
    }
  }

  return errors;
}

export function validateCommitMessage(rawMessage: string): CommitValidationResult {
  const lines = normalizeCommitMessage(rawMessage);
  const header = (lines[0] ?? '').trimEnd();

  if (lines.length === 0 || header.trim() === '') {
    return {
      valid: false,
      header,
      errors: ['Commit message must not be empty'],
    };
  }

  if (isExemptHeader(header)) {
    return {
      valid: true,
      exempt: true,
      header,
      errors: [],
    };
  }

  const errors: string[] = [];

  if (header.length > MAX_HEADER_LENGTH) {
    errors.push(`Commit header must not exceed ${String(MAX_HEADER_LENGTH)} characters (got ${String(header.length)})`);
  }

  const match = HEADER_PATTERN.exec(header);

  if (!match) {
    errors.push(diagnoseHeaderMismatch(header));
  } else {
    const type = match.groups?.type ?? '';
    const subject = match.groups?.subject ?? '';

    if (!ALLOWED_TYPE_SET.has(type)) {
      errors.push(`Unsupported commit type "${type}". Allowed types: ${ALLOWED_TYPES.join(', ')}`);
    }

    if (/^[A-Z]/.test(subject)) {
      errors.push('Commit subject must start with a lowercase letter when starting with an English word');
    }
  }

  if (lines.length > 1) {
    errors.push(...validateBodyAndFooters(lines));
  }

  return {
    valid: errors.length === 0,
    header,
    errors,
  };
}

export function validateCommitRange(range: string): RangeCommitFailure[] {
  const output = execFileSync('git', ['log', '--format=%H%x1f%B%x1e', range], {
    encoding: 'utf8',
  });
  const failures: RangeCommitFailure[] = [];

  for (const record of output.split('\x1e')) {
    const trimmed = record.trim();

    if (trimmed === '') {
      continue;
    }

    const separatorIndex = trimmed.indexOf('\x1f');

    if (separatorIndex === -1) {
      continue;
    }

    const hash = trimmed.slice(0, separatorIndex).trim();
    const body = trimmed.slice(separatorIndex + 1);
    const result = validateCommitMessage(body);

    if (!result.valid) {
      failures.push({
        hash: hash.slice(0, 7),
        header: result.header,
        errors: result.errors,
      });
    }
  }

  return failures;
}

function buildUsageExamples(): string[] {
  return [
    `Allowed types: ${ALLOWED_TYPES.join(', ')}`,
    'Examples:',
    '  feat: add commit message verification script',
    '  fix(lint): handle empty override array',
    '  chore(release): v0.0.3',
    '  feat(lint)!: require node 24',
    '',
    '  - Update engines.node to ^24.11.0 || >=26.0.0',
    '',
    '  BREAKING CHANGE: drop support for Node.js 22',
  ];
}

export function formatFailureReport(errors: readonly string[], header?: string): string {
  const lines = ['Invalid commit message:'];

  if (header !== undefined && header !== '') {
    lines.push(`Header: ${header}`);
  }

  for (const error of errors) {
    lines.push(`  - ${error}`);
  }

  lines.push('');
  lines.push(...buildUsageExamples());

  return lines.join('\n');
}

function main(argv: readonly string[]): void {
  if (argv[0] === '--range') {
    const range = argv[1];

    if (!range) {
      process.stderr.write('Usage: vpx ./scripts/verify-commit-msg.ts --range <base>..<head>\n');
      process.exitCode = 1;

      return;
    }

    const failures = validateCommitRange(range);

    if (failures.length > 0) {
      const blocks = failures.map(
        (failure) => `[${failure.hash}] ${failure.header}\n${failure.errors.map((err) => `  - ${err}`).join('\n')}`,
      );

      process.stderr.write(
        `Invalid commit messages found:\n\n${blocks.join('\n\n')}\n\n${buildUsageExamples().join('\n')}\n`,
      );
      process.exitCode = 1;
    }

    return;
  }

  const filePath = argv[0];

  if (!filePath) {
    process.stderr.write('Usage: vpx ./scripts/verify-commit-msg.ts <commit-msg-file | --range <base>..<head>>\n');
    process.exitCode = 1;

    return;
  }

  const content = readFileSync(filePath, 'utf8');
  const result = validateCommitMessage(content);

  if (!result.valid) {
    process.stderr.write(`${formatFailureReport(result.errors, result.header)}\n`);
    process.exitCode = 1;
  }
}

const isMainModule = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  main(process.argv.slice(2));
}
