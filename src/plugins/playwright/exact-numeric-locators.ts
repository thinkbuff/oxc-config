import { type ESTree, defineRule } from '@oxlint/plugins';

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

      if (callee?.type !== 'MemberExpression' || callee.property?.type !== 'Identifier') {
        return;
      }

      if (!['getByRole', 'getByText', 'locator'].includes(callee.property.name)) {
        return;
      }

      for (const arg of node.arguments) {
        if (arg?.type !== 'ObjectExpression') {
          continue;
        }

        let hasExact = false;
        let nameProp: ESTree.ObjectProperty | ESTree.ObjectMethodProperty | null = null;

        for (const prop of arg.properties) {
          if (prop?.type !== 'Property' || prop.kind !== 'init' || prop.method || prop.key?.type !== 'Identifier') {
            continue;
          }

          if (prop.key.name === 'exact' && prop.value?.type === 'Literal' && prop.value.value === true) {
            hasExact = true;
          }

          if (prop.key.name === 'name') {
            nameProp = prop;
          }
        }

        if (hasExact || !nameProp) {
          continue;
        }

        const v = nameProp.value;

        if (v?.type === 'Literal' && typeof v.value === 'string' && /\d$/.test(v.value)) {
          context.report({
            node: nameProp,
            message:
              "Locator name ending in a digit must pass `exact: true` — Playwright name matching is substring-based and collides with longer labels ('Select row 1' also matches 'Select row 10').",
          });
        }
      }
    }

    return {
      CallExpression: checkCall,
    };
  },
});
