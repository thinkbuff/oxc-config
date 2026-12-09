import { type ESTree, defineRule } from '@oxlint/plugins';

function isCssEscapeCall(expr: ESTree.Node | null | undefined): boolean {
  if (expr?.type !== 'CallExpression') {
    return false;
  }

  const callee = expr.callee;

  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object.type === 'Identifier' &&
    callee.object.name === 'CSS' &&
    callee.property.type === 'Identifier' &&
    callee.property.name === 'escape'
  );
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
        const callee = node.callee;

        if (callee.type !== 'MemberExpression' || callee.computed) {
          return;
        }

        if (
          callee.property.type !== 'Identifier' ||
          (callee.property.name !== 'querySelector' && callee.property.name !== 'querySelectorAll')
        ) {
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
