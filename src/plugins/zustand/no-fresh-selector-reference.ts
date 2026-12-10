import { type ESTree, defineRule } from '@oxlint/plugins';

import { FUNCTION_TYPES } from '../shared/ast.ts';
import { DEFAULT_STORE_NAME_PATTERN, parseStoreNameRegex } from './store-name.ts';

function isFresh(expr: ESTree.Node | null | undefined): boolean {
  if (!expr) {
    return false;
  }

  if (
    expr.type === 'TSAsExpression' ||
    expr.type === 'TSSatisfiesExpression' ||
    expr.type === 'TSNonNullExpression' ||
    expr.type === 'ParenthesizedExpression'
  ) {
    return isFresh(expr.expression);
  }

  if (expr.type === 'ObjectExpression' || expr.type === 'ArrayExpression') {
    return true;
  }

  if (expr.type === 'ConditionalExpression') {
    return isFresh(expr.consequent) || isFresh(expr.alternate);
  }

  if (expr.type === 'LogicalExpression') {
    return isFresh(expr.left) || isFresh(expr.right);
  }

  return false;
}

function hasFreshReturn(node: unknown): boolean {
  if (!node || typeof node !== 'object') {
    return false;
  }

  if (Array.isArray(node)) {
    return node.some((item) => hasFreshReturn(item));
  }

  const astNode = node as ESTree.Node;

  if (typeof astNode.type !== 'string' || FUNCTION_TYPES.has(astNode.type)) {
    return false;
  }

  if (astNode.type === 'ReturnStatement') {
    return isFresh(astNode.argument);
  }

  const record = astNode as unknown as Record<string, unknown>;

  for (const [key, value] of Object.entries(record)) {
    if (key === 'parent' || key === 'loc' || key === 'range') {
      continue;
    }

    if (hasFreshReturn(value)) {
      return true;
    }
  }

  return false;
}

export const noFreshSelectorReferenceRule = defineRule({
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: {
          storeNamePattern: { type: 'string' },
        },
        additionalProperties: false,
      },
    ],
    docs: {
      description:
        'use*Store selectors returning fresh object/array references loop useSyncExternalStore — wrap in useShallow or return a stable module constant.',
    },
  },
  createOnce(context) {
    let storeNameRegex = DEFAULT_STORE_NAME_PATTERN;

    function checkCall(node: ESTree.CallExpression): void {
      const callee = node.callee;

      if (callee?.type !== 'Identifier' || !storeNameRegex.test(callee.name)) {
        return;
      }

      const arg = node.arguments[0];

      if (arg?.type !== 'ArrowFunctionExpression' && arg?.type !== 'FunctionExpression') {
        return;
      }

      const body = arg.body;

      if (!body) {
        return;
      }

      if (body.type !== 'BlockStatement') {
        if (isFresh(body)) {
          context.report({
            node,
            message:
              'Selector returns a fresh reference — useSyncExternalStore re-renders forever. Wrap in useShallow or return a stable module constant.',
          });
        }

        return;
      }

      if (hasFreshReturn(body.body)) {
        context.report({
          node,
          message:
            'Selector returns a fresh reference — useSyncExternalStore re-renders forever. Wrap in useShallow or return a stable module constant.',
        });
      }
    }

    return {
      Program() {
        storeNameRegex = parseStoreNameRegex(context.options?.[0]);
      },
      CallExpression: checkCall,
    };
  },
});
