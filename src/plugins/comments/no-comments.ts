import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { type Comment, type Context, type Node, type SourceCode, defineRule } from '@oxlint/plugins';

import { createMtimeJsonCache, evaluateRatchetLimit, resolveOptionPath, toRepoRelativePath } from './ratchet.ts';

const DEFAULT_AUDIT_ENV_KEY = 'THINKBUFF_OXLINT_NO_COMMENTS_AUDIT';
const AUDIT_MESSAGE_PREFIX = '__NO_COMMENTS_AUDIT__:';
const AUDIT_LIST_MODE = 'list';
const LIST_MESSAGE_PREFIX = '__NO_COMMENTS_LIST__:';
const PREVIEW_MAX_LENGTH = 100;

const TEST_FILE_PATTERN = /(?:^|\/)(?:tests|__tests__)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/;

const VUE_PUBLIC_CONTRACT_MACROS = new Set([
  'defineProps',
  'defineEmits',
  'defineModel',
  'defineSlots',
  'defineExpose',
]);

const EXEMPT_DIRECTIVE_PATTERN =
  /^\s*(?:(?:eslint|oxlint)-(?:disable(?:-next-line|-line)?|enable)\b|@ts-(?:expect-error|ignore|nocheck|check)\b|\/\s*<reference\b|(?:v8|c8|istanbul)\s+ignore\b|(?:prettier|oxfmt)-ignore\b)|(?:@license\b|SPDX-License-Identifier:)/;

type AstNode = Node & {
  type: string;
  range: [number, number];
  [key: string]: unknown;
};

type CommentAuditKind = 'banned' | 'exported-jsdoc' | 'directive';

type CommentAuditEntry = {
  kind: CommentAuditKind;
  startLine: number;
  endLine: number;
  preview: string;
};

export type NoCommentsRuleOptions = {
  rootDir?: string;
  baselinePath?: string;
  auditEnvKey?: string;
  allowTestFiles?: boolean;
  exemptPatterns?: string[];
};

type ClassifyOptions = {
  allowTestFiles?: boolean;
  exemptRegexes?: readonly RegExp[];
};

const getCachedNoCommentsBaseline = createMtimeJsonCache<Readonly<Record<string, number>>>();

function isTestFilePath(relativePath: string): boolean {
  return TEST_FILE_PATTERN.test(relativePath);
}

function isExemptDirectiveComment(
  comment: Pick<Comment, 'type' | 'value'>,
  extraExemptRegexes: readonly RegExp[] = [],
): boolean {
  if (comment.type === 'Shebang') {
    return true;
  }

  if (EXEMPT_DIRECTIVE_PATTERN.test(comment.value)) {
    return true;
  }

  return extraExemptRegexes.some((pattern) => pattern.test(comment.value));
}

function isJsDocComment(comment: Pick<Comment, 'type' | 'value'>): boolean {
  return comment.type === 'Block' && comment.value.startsWith('*') && !comment.value.startsWith('**');
}

function isAstNode(value: unknown): value is AstNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    typeof (value as { type?: unknown }).type === 'string' &&
    'range' in value &&
    Array.isArray((value as { range?: unknown }).range)
  );
}

function markAttachedJsDoc(sourceCode: SourceCode, node: AstNode | null | undefined, allowedStarts: Set<number>): void {
  if (!node) {
    return;
  }

  const leading = sourceCode.getCommentsBefore(node);

  if (leading.length === 0) {
    return;
  }

  const immediate = leading[leading.length - 1];

  if (!immediate || !isJsDocComment(immediate)) {
    return;
  }

  const gap = sourceCode.text.slice(immediate.range[1], node.range[0]);

  if (/\r?\n[ \t]*\r?\n/.test(gap)) {
    return;
  }

  allowedStarts.add(immediate.range[0]);
}

function walkTypeForSignatures(
  sourceCode: SourceCode,
  node: unknown,
  allowedStarts: Set<number>,
  referencedTypeNames?: Set<string>,
): void {
  if (!isAstNode(node)) {
    return;
  }

  if (
    node.type === 'TSPropertySignature' ||
    node.type === 'TSMethodSignature' ||
    node.type === 'TSIndexSignature' ||
    node.type === 'TSCallSignatureDeclaration' ||
    node.type === 'TSConstructSignatureDeclaration'
  ) {
    markAttachedJsDoc(sourceCode, node, allowedStarts);
  }

  if (
    referencedTypeNames &&
    node.type === 'TSTypeReference' &&
    isAstNode(node.typeName) &&
    node.typeName.type === 'Identifier' &&
    typeof node.typeName.name === 'string'
  ) {
    referencedTypeNames.add(node.typeName.name);
  }

  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') {
      continue;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        walkTypeForSignatures(sourceCode, item, allowedStarts, referencedTypeNames);
      }
    } else if (isAstNode(value)) {
      walkTypeForSignatures(sourceCode, value, allowedStarts, referencedTypeNames);
    }
  }
}

function walkExportedObjectExpression(sourceCode: SourceCode, node: unknown, allowedStarts: Set<number>): void {
  if (!isAstNode(node)) {
    return;
  }

  if (
    node.type === 'TSAsExpression' ||
    node.type === 'TSSatisfiesExpression' ||
    node.type === 'TSNonNullExpression' ||
    node.type === 'ParenthesizedExpression'
  ) {
    walkExportedObjectExpression(sourceCode, node.expression, allowedStarts);
    walkTypeForSignatures(sourceCode, node.typeAnnotation, allowedStarts);

    return;
  }

  if (node.type === 'ObjectExpression' && Array.isArray(node.properties)) {
    for (const prop of node.properties) {
      if (!isAstNode(prop) || prop.type !== 'Property') {
        continue;
      }

      markAttachedJsDoc(sourceCode, prop, allowedStarts);
      walkExportedObjectExpression(sourceCode, prop.value, allowedStarts);
    }
  }
}

function collectDeclarationAllowedJsDoc(
  sourceCode: SourceCode,
  declaration: unknown,
  allowedStarts: Set<number>,
): void {
  if (!isAstNode(declaration)) {
    return;
  }

  if (declaration.type === 'TSInterfaceDeclaration') {
    const body = declaration.body;

    if (isAstNode(body) && Array.isArray(body.body)) {
      for (const member of body.body) {
        walkTypeForSignatures(sourceCode, member, allowedStarts);
      }
    }

    return;
  }

  if (declaration.type === 'TSTypeAliasDeclaration') {
    walkTypeForSignatures(sourceCode, declaration.typeAnnotation, allowedStarts);

    return;
  }

  if (declaration.type === 'TSEnumDeclaration') {
    const body = declaration.body;
    const members = isAstNode(body) && Array.isArray(body.members) ? body.members : declaration.members;

    if (Array.isArray(members)) {
      for (const member of members) {
        if (isAstNode(member)) {
          markAttachedJsDoc(sourceCode, member, allowedStarts);
        }
      }
    }

    return;
  }

  if (declaration.type === 'ClassDeclaration') {
    const body = declaration.body;

    if (isAstNode(body) && Array.isArray(body.body)) {
      for (const member of body.body) {
        if (!isAstNode(member)) {
          continue;
        }

        const isPrivate =
          member.accessibility === 'private' || (isAstNode(member.key) && member.key.type === 'PrivateIdentifier');

        if (isPrivate) {
          continue;
        }

        markAttachedJsDoc(sourceCode, member, allowedStarts);
      }
    }

    return;
  }

  if (declaration.type === 'FunctionDeclaration' || declaration.type === 'TSDeclareFunction') {
    if (Array.isArray(declaration.params)) {
      for (const param of declaration.params) {
        walkTypeForSignatures(sourceCode, param, allowedStarts);
      }
    }

    walkTypeForSignatures(sourceCode, declaration.returnType, allowedStarts);

    return;
  }

  if (declaration.type === 'VariableDeclaration' && Array.isArray(declaration.declarations)) {
    for (const declarator of declaration.declarations) {
      if (!isAstNode(declarator)) {
        continue;
      }

      if (isAstNode(declarator.id)) {
        walkTypeForSignatures(sourceCode, declarator.id.typeAnnotation, allowedStarts);
      }

      walkExportedObjectExpression(sourceCode, declarator.init, allowedStarts);
    }
  }
}

function collectVueMacroExpression(
  sourceCode: SourceCode,
  expr: unknown,
  allowedStarts: Set<number>,
  referencedTypeNames: Set<string>,
): void {
  if (!isAstNode(expr) || expr.type !== 'CallExpression') {
    return;
  }

  const callee = expr.callee;

  if (!isAstNode(callee) || callee.type !== 'Identifier' || typeof callee.name !== 'string') {
    return;
  }

  if (callee.name === 'withDefaults' && Array.isArray(expr.arguments) && expr.arguments[0]) {
    collectVueMacroExpression(sourceCode, expr.arguments[0], allowedStarts, referencedTypeNames);

    return;
  }

  if (!VUE_PUBLIC_CONTRACT_MACROS.has(callee.name)) {
    return;
  }

  walkTypeForSignatures(sourceCode, expr.typeArguments, allowedStarts, referencedTypeNames);

  if (Array.isArray(expr.arguments) && expr.arguments[0]) {
    walkExportedObjectExpression(sourceCode, expr.arguments[0], allowedStarts);
  }
}

function collectVuePublicContractJsDoc(
  sourceCode: SourceCode,
  statements: unknown[],
  allowedStarts: Set<number>,
): void {
  const referencedTypeNames = new Set<string>();
  const localTypes = new Map<string, AstNode>();

  for (const stmt of statements) {
    if (!isAstNode(stmt)) {
      continue;
    }

    if (
      (stmt.type === 'TSInterfaceDeclaration' || stmt.type === 'TSTypeAliasDeclaration') &&
      isAstNode(stmt.id) &&
      typeof stmt.id.name === 'string'
    ) {
      localTypes.set(stmt.id.name, stmt);
    }

    if (stmt.type === 'ExpressionStatement') {
      collectVueMacroExpression(sourceCode, stmt.expression, allowedStarts, referencedTypeNames);
    } else if (stmt.type === 'VariableDeclaration' && Array.isArray(stmt.declarations)) {
      for (const declarator of stmt.declarations) {
        if (isAstNode(declarator)) {
          collectVueMacroExpression(sourceCode, declarator.init, allowedStarts, referencedTypeNames);
        }
      }
    }
  }

  for (const typeName of referencedTypeNames) {
    const decl = localTypes.get(typeName);

    if (decl) {
      markAttachedJsDoc(sourceCode, decl, allowedStarts);
      collectDeclarationAllowedJsDoc(sourceCode, decl, allowedStarts);
    }
  }
}

function collectAmbientModuleJsDoc(sourceCode: SourceCode, stmt: AstNode, allowedStarts: Set<number>): void {
  markAttachedJsDoc(sourceCode, stmt, allowedStarts);
  const body = stmt.body;

  if (!isAstNode(body) || !Array.isArray(body.body)) {
    return;
  }

  for (const inner of body.body) {
    if (!isAstNode(inner)) {
      continue;
    }

    markAttachedJsDoc(sourceCode, inner, allowedStarts);

    if (
      inner.type === 'ExportNamedDeclaration' ||
      inner.type === 'ExportDefaultDeclaration' ||
      inner.type === 'ExportAllDeclaration'
    ) {
      collectDeclarationAllowedJsDoc(sourceCode, inner.declaration, allowedStarts);
    } else {
      collectDeclarationAllowedJsDoc(sourceCode, inner, allowedStarts);
    }
  }
}

function registerLocalDeclaration(localDeclarations: Map<string, AstNode[]>, name: string, node: AstNode): void {
  const existing = localDeclarations.get(name);

  if (existing) {
    existing.push(node);
  } else {
    localDeclarations.set(name, [node]);
  }
}

function indexTopLevelLocalDeclarations(statements: unknown[]): Map<string, AstNode[]> {
  const localDeclarations = new Map<string, AstNode[]>();

  for (const stmt of statements) {
    if (!isAstNode(stmt)) {
      continue;
    }

    if (
      (stmt.type === 'FunctionDeclaration' ||
        stmt.type === 'TSDeclareFunction' ||
        stmt.type === 'ClassDeclaration' ||
        stmt.type === 'TSInterfaceDeclaration' ||
        stmt.type === 'TSTypeAliasDeclaration' ||
        stmt.type === 'TSEnumDeclaration') &&
      isAstNode(stmt.id) &&
      typeof stmt.id.name === 'string'
    ) {
      registerLocalDeclaration(localDeclarations, stmt.id.name, stmt);
    } else if (stmt.type === 'VariableDeclaration' && Array.isArray(stmt.declarations)) {
      for (const declarator of stmt.declarations) {
        if (
          isAstNode(declarator) &&
          isAstNode(declarator.id) &&
          declarator.id.type === 'Identifier' &&
          typeof declarator.id.name === 'string'
        ) {
          registerLocalDeclaration(localDeclarations, declarator.id.name, stmt);
        }
      }
    }
  }

  return localDeclarations;
}

function collectAllowedJsDocStarts(sourceCode: SourceCode, relativePath: string): Set<number> {
  const allowedStarts = new Set<number>();
  const program = sourceCode.ast as unknown as AstNode;
  const statements = Array.isArray(program.body) ? program.body : [];
  const isDts = relativePath.endsWith('.d.ts');
  const exportedLocalNames = new Set<string>();

  for (const stmt of statements) {
    if (!isAstNode(stmt)) {
      continue;
    }

    if (
      stmt.type === 'ExportNamedDeclaration' ||
      stmt.type === 'ExportDefaultDeclaration' ||
      stmt.type === 'ExportAllDeclaration'
    ) {
      markAttachedJsDoc(sourceCode, stmt, allowedStarts);
      collectDeclarationAllowedJsDoc(sourceCode, stmt.declaration, allowedStarts);

      if (stmt.type === 'ExportNamedDeclaration' && !stmt.source && Array.isArray(stmt.specifiers)) {
        for (const specifier of stmt.specifiers) {
          if (
            isAstNode(specifier) &&
            isAstNode(specifier.local) &&
            specifier.local.type === 'Identifier' &&
            typeof specifier.local.name === 'string'
          ) {
            exportedLocalNames.add(specifier.local.name);
          }
        }
      } else if (
        stmt.type === 'ExportDefaultDeclaration' &&
        isAstNode(stmt.declaration) &&
        stmt.declaration.type === 'Identifier' &&
        typeof stmt.declaration.name === 'string'
      ) {
        exportedLocalNames.add(stmt.declaration.name);
      }
    } else if (isDts && (stmt.type === 'TSModuleDeclaration' || stmt.type === 'TSGlobalDeclaration')) {
      collectAmbientModuleJsDoc(sourceCode, stmt, allowedStarts);
    }
  }

  if (exportedLocalNames.size > 0) {
    const localDeclarations = indexTopLevelLocalDeclarations(statements);

    for (const name of exportedLocalNames) {
      for (const decl of localDeclarations.get(name) ?? []) {
        markAttachedJsDoc(sourceCode, decl, allowedStarts);
        collectDeclarationAllowedJsDoc(sourceCode, decl, allowedStarts);
      }
    }
  }

  if (relativePath.endsWith('.vue')) {
    collectVuePublicContractJsDoc(sourceCode, statements, allowedStarts);
  }

  return allowedStarts;
}

function buildCommentPreview(comment: Pick<Comment, 'value'>): string {
  const normalized = comment.value.replace(/^\*+/, '').replace(/\s+/g, ' ').trim();

  return normalized.length > PREVIEW_MAX_LENGTH ? `${normalized.slice(0, PREVIEW_MAX_LENGTH)}…` : normalized;
}

function resolveCommentKind(
  comment: Comment,
  allowedJsDocStarts: ReadonlySet<number>,
  exemptRegexes: readonly RegExp[],
): CommentAuditKind {
  if (isExemptDirectiveComment(comment, exemptRegexes)) {
    return 'directive';
  }

  return allowedJsDocStarts.has(comment.range[0]) ? 'exported-jsdoc' : 'banned';
}

function classifyComments(
  sourceCode: SourceCode,
  relativePath: string,
  options: ClassifyOptions = {},
): Array<{ comment: Comment; kind: CommentAuditKind }> {
  const allComments = sourceCode.getAllComments();

  if (allComments.length === 0) {
    return [];
  }

  const shouldRestrictTestFile = !options.allowTestFiles && isTestFilePath(relativePath);
  const allowedJsDocStarts = shouldRestrictTestFile
    ? new Set<number>()
    : collectAllowedJsDocStarts(sourceCode, relativePath);
  const exemptRegexes = options.exemptRegexes ?? [];

  return allComments.map((comment) => ({
    comment,
    kind: resolveCommentKind(comment, allowedJsDocStarts, exemptRegexes),
  }));
}

type VueScriptBlock = {
  body: string;
  contentStart: number;
};

const vueScriptBlockConsumption = new Map<string, { mtimeMs: number; used: Set<number> }>();

function collectVueScriptBlocks(fileText: string): VueScriptBlock[] {
  const blocks: VueScriptBlock[] = [];
  const pattern = /<script\b[^>]*>([\s\S]*?)<\/script>/g;
  let match: RegExpExecArray | null = pattern.exec(fileText);

  while (match) {
    const body = match[1] ?? '';
    const bodyStart = match.index + match[0].indexOf('>') + 1;
    blocks.push({ body, contentStart: bodyStart + (body.length - body.trimStart().length) });
    match = pattern.exec(fileText);
  }

  return blocks;
}

function getVueScriptLineOffset(relativePath: string, scriptText: string, rootDir: string): number {
  if (!relativePath.endsWith('.vue')) {
    return 0;
  }

  const absolutePath = path.join(rootDir, relativePath);
  let fileText: string;
  let mtimeMs: number;

  try {
    mtimeMs = statSync(absolutePath).mtimeMs;
    fileText = readFileSync(absolutePath, 'utf8');
  } catch {
    return 0;
  }

  const expected = scriptText.trim();
  const candidates = collectVueScriptBlocks(fileText).filter((block) => block.body.trim() === expected);

  if (candidates.length === 0) {
    return 0;
  }

  const cacheKey = `${rootDir}::${relativePath}`;
  let state = vueScriptBlockConsumption.get(cacheKey);

  if (!state || state.mtimeMs !== mtimeMs) {
    state = { mtimeMs, used: new Set<number>() };
    vueScriptBlockConsumption.set(cacheKey, state);
  }

  const unconsumed = candidates.findIndex((_block, index) => !state.used.has(index));
  const chosen = unconsumed >= 0 ? unconsumed : 0;

  if (unconsumed >= 0) {
    state.used.add(chosen);
  } else {
    state.used = new Set<number>([0]);
  }

  const contentStart = candidates[chosen]?.contentStart ?? 0;

  return (fileText.slice(0, contentStart).match(/\n/g) ?? []).length;
}

function classifyFileComments(
  sourceCode: SourceCode,
  relativePath: string,
  rootDir: string = process.cwd(),
  options: ClassifyOptions = {},
): CommentAuditEntry[] {
  const classified = classifyComments(sourceCode, relativePath, options);

  if (classified.length === 0) {
    return [];
  }

  const lineOffset = getVueScriptLineOffset(relativePath, sourceCode.text, rootDir);

  return classified.map(({ comment, kind }) => ({
    kind,
    startLine: comment.loc.start.line + lineOffset,
    endLine: comment.loc.end.line + lineOffset,
    preview: buildCommentPreview(comment),
  }));
}

function findBannedComments(sourceCode: SourceCode, relativePath: string, options: ClassifyOptions = {}): Comment[] {
  return classifyComments(sourceCode, relativePath, options)
    .filter(({ kind }) => kind === 'banned')
    .map(({ comment }) => comment);
}

function parseNoCommentsOptions(
  raw: unknown,
  fallbackRootDir: string,
): {
  rootDir: string;
  baselinePath: string | undefined;
  auditEnvKey: string;
  allowTestFiles: boolean;
  exemptRegexes: RegExp[];
} {
  const opts = raw && typeof raw === 'object' ? (raw as NoCommentsRuleOptions) : undefined;
  const rootDir = typeof opts?.rootDir === 'string' && opts.rootDir.length > 0 ? opts.rootDir : fallbackRootDir;
  const baselinePath =
    typeof opts?.baselinePath === 'string' && opts.baselinePath.length > 0
      ? resolveOptionPath(opts.baselinePath, rootDir)
      : undefined;
  const auditEnvKey =
    typeof opts?.auditEnvKey === 'string' && opts.auditEnvKey.length > 0 ? opts.auditEnvKey : DEFAULT_AUDIT_ENV_KEY;
  const allowTestFiles = opts?.allowTestFiles === true;
  const exemptRegexes = Array.isArray(opts?.exemptPatterns)
    ? opts.exemptPatterns
        .filter((item): item is string => typeof item === 'string' && item.length > 0)
        .map((pattern) => new RegExp(pattern))
    : [];

  return { rootDir, baselinePath, auditEnvKey, allowTestFiles, exemptRegexes };
}

export const noCommentsRule = defineRule({
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: {
          rootDir: { type: 'string' },
          baselinePath: { type: 'string' },
          auditEnvKey: { type: 'string' },
          allowTestFiles: { type: 'boolean' },
          exemptPatterns: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        additionalProperties: false,
      },
    ],
    docs: {
      description:
        'Disallow implementation comments, non-exported JSDoc, and test-file comments with optional ratchet baseline support.',
    },
  },
  create(context: Context) {
    const { sourceCode } = context;
    const { rootDir, baselinePath, auditEnvKey, allowTestFiles, exemptRegexes } = parseNoCommentsOptions(
      context.options?.[0],
      context.cwd ?? process.cwd(),
    );
    const relativePath = toRepoRelativePath(context.filename, rootDir);
    const classifyOpts: ClassifyOptions = { allowTestFiles, exemptRegexes };

    return {
      Program(node) {
        if (allowTestFiles && isTestFilePath(relativePath)) {
          return;
        }

        const auditMode = process.env[auditEnvKey];

        if (auditMode === AUDIT_LIST_MODE) {
          const comments = classifyFileComments(sourceCode, relativePath, rootDir, classifyOpts);

          if (comments.length > 0) {
            context.report({
              node,
              message: `${LIST_MESSAGE_PREFIX}${JSON.stringify({ file: relativePath, comments })}`,
            });
          }

          return;
        }

        const banned = findBannedComments(sourceCode, relativePath, classifyOpts);

        if (auditMode === '1') {
          if (banned.length > 0) {
            context.report({
              node,
              message: `${AUDIT_MESSAGE_PREFIX}${relativePath}:${banned.length}`,
            });
          }

          return;
        }

        const allowed = baselinePath ? (getCachedNoCommentsBaseline(baselinePath)[relativePath] ?? 0) : 0;
        const status = evaluateRatchetLimit(banned.length, allowed);

        if (status === 'exceeded') {
          for (const comment of banned.slice(allowed)) {
            context.report({
              loc: comment.loc,
              message:
                allowed === 0
                  ? 'Implementation comments, non-exported JSDoc, and test-file comments are disallowed; express intent via naming, types, or tests.'
                  : `Restricted comment count (${banned.length}) exceeds the baseline limit (${allowed}); remove newly added comments.`,
            });
          }

          return;
        }

        if (status === 'below') {
          context.report({
            node,
            message: `Restricted comment count dropped from baseline ${allowed} to ${banned.length}; update the no-comments baseline file.`,
          });
        }
      },
    };
  },
});
