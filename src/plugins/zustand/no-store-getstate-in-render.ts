import { type ESTree, defineRule } from '@oxlint/plugins';

import { FUNCTION_TYPES, type NodeWithParent } from '../shared/ast.ts';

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

function boundName(fn: ESTree.Node): string | null {
  if ((fn.type === 'FunctionDeclaration' || fn.type === 'FunctionExpression') && fn.id?.name) {
    return fn.id.name;
  }

  const parent = (fn as NodeWithParent).parent;

  if (parent?.type === 'VariableDeclarator' && parent.id?.type === 'Identifier') {
    return parent.id.name;
  }

  return null;
}

export const noStoreGetStateInRenderRule = defineRule({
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
        'use*Store.getState() in a component/hook render body reads once and never re-subscribes — use a selector for reactive reads; getState() is for event-time reads.',
    },
  },
  createOnce(context) {
    let storeNameRegex = DEFAULT_STORE_NAME_PATTERN;

    function checkCall(node: ESTree.CallExpression): void {
      const callee = node.callee;

      if (callee?.type !== 'MemberExpression' || callee.computed) {
        return;
      }

      if (callee.property?.type !== 'Identifier' || callee.property.name !== 'getState') {
        return;
      }

      if (callee.object?.type !== 'Identifier' || !storeNameRegex.test(callee.object.name)) {
        return;
      }

      let cursor = (node as NodeWithParent).parent;

      while (cursor) {
        if (FUNCTION_TYPES.has(cursor.type)) {
          const name = boundName(cursor);

          if (name !== null && (/^[A-Z]/.test(name) || /^use[A-Z]/.test(name))) {
            context.report({
              node,
              message:
                'use*Store.getState() at render time never re-subscribes — use a selector (use*Store(s => …)) for reactive reads, or move the read inside an event handler/effect.',
            });
          }

          return;
        }

        cursor = (cursor as NodeWithParent).parent;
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
