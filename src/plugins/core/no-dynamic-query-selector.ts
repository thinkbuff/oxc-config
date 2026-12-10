import { type ESTree, defineRule } from '@oxlint/plugins';

import { isMethodCall } from '../shared/ast.ts';

function isCssEscapeCall(expr: ESTree.Node | null | undefined): boolean {
  if (!expr || !isMethodCall(expr, 'escape')) {
    return false;
  }

  const callee = expr.callee as ESTree.MemberExpression;

  return callee.object.type === 'Identifier' && callee.object.name === 'CSS';
}

function isSafeSelectorExpr(expr: ESTree.Node): boolean {
  if (expr.type === 'Literal') {
    return typeof expr.value === 'string';
  }

  if (expr.type === 'TemplateLiteral') {
    return expr.expressions.every((entry) => isCssEscapeCall(entry));
  }

  if (expr.type === 'BinaryExpression' && expr.operator === '+') {
    return isSafeSelectorExpr(expr.left) && isSafeSelectorExpr(expr.right);
  }

  return isCssEscapeCall(expr);
}

export const noDynamicQuerySelectorRule = defineRule({
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow unescaped template interpolation or string concatenation in querySelector/querySelectorAll.',
    },
  },
  createOnce(context) {
    return {
      CallExpression(node: ESTree.CallExpression) {
        if (!isMethodCall(node, 'querySelector') && !isMethodCall(node, 'querySelectorAll')) {
          return;
        }

        const selector = node.arguments[0];

        if (!selector) {
          return;
        }

        const isUnsafeTemplate =
          selector.type === 'TemplateLiteral' &&
          selector.expressions.length > 0 &&
          !selector.expressions.every((entry) => isCssEscapeCall(entry));
        const isUnsafeBinary =
          selector.type === 'BinaryExpression' && selector.operator === '+' && !isSafeSelectorExpr(selector);

        if (isUnsafeTemplate || isUnsafeBinary) {
          context.report({
            node: selector,
            message:
              'Do not interpolate dynamic values directly into querySelector()/querySelectorAll() — use a framework ref, CSS.escape(), or match a fixed attribute list by value.',
          });
        }
      },
    };
  },
});
