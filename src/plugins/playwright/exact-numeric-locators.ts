import { type ESTree, defineRule } from '@oxlint/plugins';

const MESSAGE =
  "Locator name ending in a digit must pass `exact: true` — Playwright name matching is substring-based and collides with longer labels ('Select row 1' also matches 'Select row 10').";

function hasExactTrue(obj: ESTree.Node | null | undefined): boolean {
  if (obj?.type !== 'ObjectExpression') {
    return false;
  }

  return obj.properties.some(
    (prop) =>
      prop?.type === 'Property' &&
      prop.kind === 'init' &&
      !prop.method &&
      prop.key?.type === 'Identifier' &&
      prop.key.name === 'exact' &&
      prop.value?.type === 'Literal' &&
      prop.value.value === true,
  );
}

function isDigitEndingStringLiteral(node: ESTree.Node | null | undefined): boolean {
  return node?.type === 'Literal' && typeof node.value === 'string' && /\d$/.test(node.value);
}

export const exactNumericLocatorsRule = defineRule({
  meta: {
    type: 'problem',
    docs: {
      description:
        'Accessible-name locators ending in a digit must pass `exact: true` — substring matching collides with longer names (Select row 1 vs Select row 10).',
    },
  },
  createOnce(context) {
    function checkCall(node: ESTree.CallExpression): void {
      const callee = node.callee;

      if (callee?.type !== 'MemberExpression' || callee.computed || callee.property?.type !== 'Identifier') {
        return;
      }

      const methodName = callee.property.name;

      if (methodName === 'getByText') {
        const textArg = node.arguments[0];

        if (isDigitEndingStringLiteral(textArg) && !hasExactTrue(node.arguments[1])) {
          context.report({ node: textArg, message: MESSAGE });
        }

        return;
      }

      if (methodName !== 'getByRole' && methodName !== 'locator') {
        return;
      }

      for (const arg of node.arguments) {
        if (arg?.type !== 'ObjectExpression' || hasExactTrue(arg)) {
          continue;
        }

        const nameProp = arg.properties.find(
          (prop): prop is ESTree.ObjectProperty =>
            prop?.type === 'Property' &&
            prop.kind === 'init' &&
            !prop.method &&
            prop.key?.type === 'Identifier' &&
            prop.key.name === 'name',
        );

        if (nameProp && isDigitEndingStringLiteral(nameProp.value)) {
          context.report({ node: nameProp, message: MESSAGE });
        }
      }
    }

    return {
      CallExpression: checkCall,
    };
  },
});
