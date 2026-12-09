import { readFileSync, statSync } from 'node:fs';

import { type Comment, type Context, defineRule } from '@oxlint/plugins';

import { resolveOptionPath, toRepoRelativePath } from './no-comments.ts';

const DEFAULT_AUDIT_ENV_KEY = 'THINKBUFF_OXLINT_BANNED_WORDING_AUDIT';
const AUDIT_MESSAGE_PREFIX = '__BANNED_WORDING_AUDIT__:';

export type BannedWordingTerm = {
  term: string;
  replacement: string;
};

export type BannedWordingHit = BannedWordingTerm & {
  line: number;
};

export type BannedWordingFileLimit = Readonly<Record<string, number>>;

export type BannedWordingLimitDiff = {
  term: string;
  actual: number;
  allowed: number;
  status: 'ok' | 'exceeded' | 'below';
};

export type NoBannedWordingOptions = {
  rootDir?: string;
  termsPath?: string;
  terms?: BannedWordingTerm[];
  baselinePath?: string;
  auditEnvKey?: string;
};

const termsCache = new Map<string, { mtimeMs: number; data: readonly BannedWordingTerm[] }>();
const baselineCache = new Map<string, { mtimeMs: number; data: Readonly<Record<string, BannedWordingFileLimit>> }>();

export function loadBannedWordingTerms(filePath: string): BannedWordingTerm[] {
  return JSON.parse(readFileSync(filePath, 'utf8')) as BannedWordingTerm[];
}

export function getCachedBannedWordingTerms(filePath: string): readonly BannedWordingTerm[] {
  const { mtimeMs } = statSync(filePath);
  const cached = termsCache.get(filePath);

  if (!cached || cached.mtimeMs !== mtimeMs) {
    termsCache.set(filePath, { mtimeMs, data: loadBannedWordingTerms(filePath) });
  }

  return termsCache.get(filePath)?.data ?? [];
}

export function loadBannedWordingBaseline(filePath: string): Readonly<Record<string, BannedWordingFileLimit>> {
  return JSON.parse(readFileSync(filePath, 'utf8')) as Record<string, BannedWordingFileLimit>;
}

function getCachedBannedWordingBaseline(filePath: string): Readonly<Record<string, BannedWordingFileLimit>> {
  const { mtimeMs } = statSync(filePath);
  const cached = baselineCache.get(filePath);

  if (!cached || cached.mtimeMs !== mtimeMs) {
    baselineCache.set(filePath, { mtimeMs, data: loadBannedWordingBaseline(filePath) });
  }

  return baselineCache.get(filePath)?.data ?? {};
}

export function evaluateBannedWordingLimit(actualCount: number, allowedCount: number): 'ok' | 'exceeded' | 'below' {
  if (actualCount > allowedCount) {
    return 'exceeded';
  }

  return actualCount < allowedCount ? 'below' : 'ok';
}

export function compareBannedWordingCounts(
  actual: Readonly<Record<string, number>>,
  allowed: Readonly<Record<string, number>>,
): BannedWordingLimitDiff[] {
  const terms = new Set([...Object.keys(actual), ...Object.keys(allowed)]);

  return [...terms]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((term) => {
      const actualCount = actual[term] ?? 0;
      const allowedCount = allowed[term] ?? 0;

      return {
        term,
        actual: actualCount,
        allowed: allowedCount,
        status: evaluateBannedWordingLimit(actualCount, allowedCount),
      };
    })
    .filter((diff) => diff.status !== 'ok');
}

export function findBannedWordingHits(text: string, terms: readonly BannedWordingTerm[]): BannedWordingHit[] {
  const hits: BannedWordingHit[] = [];

  for (const { term, replacement } of terms) {
    if (term.length === 0) {
      continue;
    }

    let index = text.indexOf(term);

    while (index >= 0) {
      const line = (text.slice(0, index).match(/\n/g) ?? []).length + 1;
      hits.push({ term, replacement, line });
      index = text.indexOf(term, index + term.length);
    }
  }

  return hits.sort((a, b) => a.line - b.line);
}

function resolveTerms(opts: NoBannedWordingOptions | undefined, rootDir: string): readonly BannedWordingTerm[] {
  if (!opts) {
    return [];
  }

  const inlineTerms = Array.isArray(opts.terms)
    ? opts.terms.filter(
        (item): item is BannedWordingTerm =>
          Boolean(item) && typeof item.term === 'string' && typeof item.replacement === 'string',
      )
    : [];
  const fileTerms =
    typeof opts.termsPath === 'string' && opts.termsPath.length > 0
      ? getCachedBannedWordingTerms(resolveOptionPath(opts.termsPath, rootDir))
      : [];

  if (fileTerms.length === 0) {
    return inlineTerms;
  }

  if (inlineTerms.length === 0) {
    return fileTerms;
  }

  return [...fileTerms, ...inlineTerms];
}

export const noBannedWordingRule = defineRule({
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: {
          rootDir: { type: 'string' },
          termsPath: { type: 'string' },
          terms: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                term: { type: 'string' },
                replacement: { type: 'string' },
              },
              required: ['term', 'replacement'],
              additionalProperties: false,
            },
          },
          baselinePath: { type: 'string' },
          auditEnvKey: { type: 'string' },
        },
        additionalProperties: false,
      },
    ],
    docs: {
      description: 'Disallow configured banned wording terms inside source comments with optional baseline ratcheting.',
    },
  },
  create(context: Context) {
    const raw = context.options?.[0] as NoBannedWordingOptions | undefined;
    const rootDir =
      typeof raw?.rootDir === 'string' && raw.rootDir.length > 0 ? raw.rootDir : (context.cwd ?? process.cwd());
    const terms = resolveTerms(raw, rootDir);

    if (terms.length === 0) {
      return {};
    }

    const { sourceCode } = context;
    const relativePath = toRepoRelativePath(context.filename, rootDir);
    const baselinePath =
      typeof raw?.baselinePath === 'string' && raw.baselinePath.length > 0
        ? resolveOptionPath(raw.baselinePath, rootDir)
        : undefined;
    const auditEnvKey =
      typeof raw?.auditEnvKey === 'string' && raw.auditEnvKey.length > 0 ? raw.auditEnvKey : DEFAULT_AUDIT_ENV_KEY;

    return {
      Program(node) {
        const hitsByTerm = new Map<string, Array<{ comment: Comment; hit: BannedWordingHit }>>();

        for (const comment of sourceCode.getAllComments()) {
          for (const hit of findBannedWordingHits(comment.value, terms)) {
            const hits = hitsByTerm.get(hit.term) ?? [];
            hits.push({ comment, hit });
            hitsByTerm.set(hit.term, hits);
          }
        }

        if (process.env[auditEnvKey] === '1') {
          if (hitsByTerm.size > 0) {
            context.report({
              node,
              message: `${AUDIT_MESSAGE_PREFIX}${JSON.stringify({
                file: relativePath,
                counts: Object.fromEntries([...hitsByTerm].map(([term, hits]) => [term, hits.length])),
              })}`,
            });
          }

          return;
        }

        const allowedByTerm = baselinePath ? (getCachedBannedWordingBaseline(baselinePath)[relativePath] ?? {}) : {};
        const actualByTerm = Object.fromEntries([...hitsByTerm].map(([term, hits]) => [term, hits.length]));

        for (const diff of compareBannedWordingCounts(actualByTerm, allowedByTerm)) {
          const hits = hitsByTerm.get(diff.term) ?? [];

          if (diff.status === 'exceeded') {
            for (const { comment, hit } of hits.slice(diff.allowed)) {
              context.report({
                loc: comment.loc,
                message: `Comment contains banned wording "${hit.term}"; use "${hit.replacement}" instead.`,
              });
            }

            continue;
          }

          context.report({
            node,
            message: `Banned wording "${diff.term}" count dropped from baseline ${diff.allowed} to ${diff.actual}; update the banned-wording baseline file.`,
          });
        }
      },
    };
  },
});
