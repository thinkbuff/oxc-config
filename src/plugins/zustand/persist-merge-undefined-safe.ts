import { type ESTree, defineRule } from '@oxlint/plugins';

import { FUNCTION_TYPES, type NodeWithParent } from '../shared/ast.ts';

function firstParamOfPersistCallback(fn: ESTree.Node): string | null {
  const parent = (fn as NodeWithParent).parent;

  if (
    parent?.type !== 'Property' ||
    parent.key?.type !== 'Identifier' ||
    (parent.key.name !== 'merge' && parent.key.name !== 'migrate')
  ) {
    return null;
  }

  const param = (fn as ESTree.ArrowFunctionExpression).params?.[0];

  return param?.type === 'Identifier' ? param.name : null;
}

export const persistMergeUndefinedSafeRule = defineRule({
  meta: {
    type: 'problem',
    docs: {
      description:
        'persist merge/migrate callbacks run with persistedState === undefined on empty storage — member access must be optional or guarded.',
    },
  },
  createOnce(context) {
    function checkMember(node: ESTree.MemberExpression): void {
      if (node.optional === true) {
        return;
      }

      const object = node.object;
      let name: string | null = null;

      if (object.type === 'Identifier') {
        name = object.name;
      } else if (object.type === 'TSAsExpression' && object.expression.type === 'Identifier') {
        name = object.expression.name;
      }

      if (!name) {
        return;
      }

      let cursor = (node as NodeWithParent).parent;

      while (cursor) {
        if (FUNCTION_TYPES.has(cursor.type)) {
          if (firstParamOfPersistCallback(cursor) === name) {
            context.report({
              node,
              message:
                'persist merge/migrate may run with persistedState === undefined (zustand v5 hydrates empty storage through merge) — access it optionally (`?.`) or guard it.',
            });
          }

          return;
        }

        cursor = (cursor as NodeWithParent).parent;
      }
    }

    return {
      MemberExpression: checkMember,
    };
  },
});
