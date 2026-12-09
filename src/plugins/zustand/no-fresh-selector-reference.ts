import { type ESTree, defineRule } from '@oxlint/plugins';

const DEFAULT_STORE_NAME_PATTERN = /^use[A-Z]\w*Store$/;

type StoreNamePatternOptions = {
  storeNamePattern?: string;
};

function parseStoreNameRegex(raw: unknown): RegExp {
  const opts = raw && typeof raw === 'object' ? (raw as StoreNamePatternOptions) : undefined;

  if (typeof opts?.storeNamePattern === 'string' && opts.storeNamePattern.length > 0) {
    return new RegExp(opts.storeNamePattern);
  }

  return DEFAULT_STORE_NAME_PATTERN;
}

function isFresh(expr: ESTree.Node | null | undefined): boolean {
  if (!expr) {
    return false;
  }

  if (expr.type === 'ObjectExpression' || expr.type === 'ArrayExpression') {
    return true;
  }

  if (expr.type === 'ConditionalExpression') {
    return isFresh(expr.consequent) || isFresh(expr.alternate);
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

      for (const stmt of body.body) {
        if (stmt.type === 'ReturnStatement' && isFresh(stmt.argument)) {
          context.report({
            node,
            message:
              'Selector returns a fresh reference — useSyncExternalStore re-renders forever. Wrap in useShallow or return a stable module constant.',
          });

          return;
        }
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
