import type { ESTree } from '@oxlint/plugins';

export const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

const SKIP_AST_KEYS = new Set(['parent', 'loc', 'range', 'tokens', 'comments']);

export type NodeWithParent = ESTree.Node & { parent?: ESTree.Node };

export function walkAst(node: unknown, visit: (candidate: ESTree.Node) => boolean | void): boolean {
  if (!node || typeof node !== 'object') {
    return false;
  }

  if (Array.isArray(node)) {
    return node.some((item) => walkAst(item, visit));
  }

  const astNode = node as ESTree.Node;

  if (typeof astNode.type !== 'string') {
    return false;
  }

  if (visit(astNode) === true) {
    return true;
  }

  const record = astNode as unknown as Record<string, unknown>;

  for (const key of Object.keys(record)) {
    if (SKIP_AST_KEYS.has(key)) {
      continue;
    }

    if (walkAst(record[key], visit)) {
      return true;
    }
  }

  return false;
}

export function walkContains(node: unknown, matcher: (candidate: ESTree.Node) => boolean): boolean {
  return walkAst(node, (candidate) => (matcher(candidate) ? true : undefined));
}

export function findEnclosingFunction(node: ESTree.Node): ESTree.Node | null {
  let cursor = (node as NodeWithParent).parent;

  while (cursor) {
    if (FUNCTION_TYPES.has(cursor.type)) {
      return cursor;
    }

    cursor = (cursor as NodeWithParent).parent;
  }

  return null;
}

export function isMethodCall(node: ESTree.Node, name: string): node is ESTree.CallExpression {
  return (
    node.type === 'CallExpression' &&
    node.callee?.type === 'MemberExpression' &&
    !node.callee.computed &&
    node.callee.property?.type === 'Identifier' &&
    node.callee.property.name === name
  );
}
