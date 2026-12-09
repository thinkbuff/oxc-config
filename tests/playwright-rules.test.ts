import { describe, expect, it } from 'vite-plus/test';

import playwrightPlugin from '../src/plugins/playwright.ts';

type AnyNode = Record<string, unknown> & { type: string; parent?: AnyNode };

function runPlaywrightRule(
  ruleName: keyof typeof playwrightPlugin.rules,
  ast: AnyNode,
  options: unknown[] = [],
): string[] {
  const messages: string[] = [];
  const rule = playwrightPlugin.rules[ruleName] as unknown as {
    createOnce: (ctx: {
      options: unknown[];
      report: (entry: { message: string }) => void;
    }) => Record<string, (node: AnyNode) => void>;
  };

  const visitors = rule.createOnce({
    options,
    report(entry) {
      messages.push(entry.message);
    },
  });

  function visit(node: unknown): void {
    if (!node || typeof node !== 'object') {
      return;
    }

    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item);
      }

      return;
    }

    const current = node as AnyNode;

    if (typeof current.type === 'string') {
      visitors[current.type]?.(current);

      for (const value of Object.values(current)) {
        visit(value);
      }
    }
  }

  visit(ast);

  return messages;
}

function memberCall(objName: string, methodName: string, args: AnyNode[] = []): AnyNode {
  return {
    type: 'CallExpression',
    callee: {
      type: 'MemberExpression',
      computed: false,
      object: { type: 'Identifier', name: objName },
      property: { type: 'Identifier', name: methodName },
    },
    arguments: args,
  };
}

function addInitScriptSetItem(keyExpr: AnyNode): AnyNode {
  return memberCall('page', 'addInitScript', [
    {
      type: 'ArrowFunctionExpression',
      params: [],
      body: {
        type: 'BlockStatement',
        body: [
          {
            type: 'ExpressionStatement',
            expression: memberCall('localStorage', 'setItem', [keyExpr, { type: 'Literal', value: '{}' }]),
          },
        ],
      },
    },
  ]);
}

function testBlock(statements: AnyNode[]): AnyNode {
  return {
    type: 'ExpressionStatement',
    expression: {
      type: 'CallExpression',
      callee: { type: 'Identifier', name: 'test' },
      arguments: [
        { type: 'Literal', value: 'case' },
        {
          type: 'ArrowFunctionExpression',
          async: true,
          params: [],
          body: { type: 'BlockStatement', body: statements },
        },
      ],
    },
  };
}

describe('thinkbuff/playwright custom rules', () => {
  it('exposes the 2 general-purpose Playwright rules', () => {
    expect(Object.keys(playwrightPlugin.rules).sort()).toEqual([
      'exact-numeric-locators',
      'no-init-script-storage-with-reload',
    ]);
  });

  describe('exact-numeric-locators', () => {
    it('flags digit-ending locator names without exact: true', () => {
      const badAst: AnyNode = {
        type: 'Program',
        body: [
          memberCall('page', 'getByRole', [
            { type: 'Literal', value: 'button' },
            {
              type: 'ObjectExpression',
              properties: [
                {
                  type: 'Property',
                  kind: 'init',
                  method: false,
                  key: { type: 'Identifier', name: 'name' },
                  value: { type: 'Literal', value: 'Select row 1' },
                },
              ],
            },
          ]),
        ],
      };

      const okAst: AnyNode = {
        type: 'Program',
        body: [
          memberCall('page', 'getByRole', [
            { type: 'Literal', value: 'button' },
            {
              type: 'ObjectExpression',
              properties: [
                {
                  type: 'Property',
                  kind: 'init',
                  method: false,
                  key: { type: 'Identifier', name: 'name' },
                  value: { type: 'Literal', value: 'Select row 1' },
                },
                {
                  type: 'Property',
                  kind: 'init',
                  method: false,
                  key: { type: 'Identifier', name: 'exact' },
                  value: { type: 'Literal', value: true },
                },
              ],
            },
          ]),
        ],
      };

      expect(runPlaywrightRule('exact-numeric-locators', badAst)).toHaveLength(1);
      expect(runPlaywrightRule('exact-numeric-locators', okAst)).toEqual([]);
    });
  });

  describe('no-init-script-storage-with-reload', () => {
    it('flags arbitrary localStorage keys inside addInitScript with reload or multiple goto', () => {
      const ast: AnyNode = {
        type: 'Program',
        body: [
          testBlock([
            {
              type: 'ExpressionStatement',
              expression: addInitScriptSetItem({ type: 'Literal', value: 'any-persisted-key' }),
            },
            { type: 'ExpressionStatement', expression: memberCall('page', 'goto', [{ type: 'Literal', value: '/' }]) },
            { type: 'ExpressionStatement', expression: memberCall('page', 'reload') },
          ]),
        ],
      };

      expect(runPlaywrightRule('no-init-script-storage-with-reload', ast)).toHaveLength(1);
    });

    it('flags file-local helper wrapping addInitScript with multiple goto navigations', () => {
      const ast: AnyNode = {
        type: 'Program',
        body: [
          {
            type: 'FunctionDeclaration',
            id: { type: 'Identifier', name: 'seedState' },
            params: [],
            body: {
              type: 'BlockStatement',
              body: [
                {
                  type: 'ExpressionStatement',
                  expression: addInitScriptSetItem({ type: 'Literal', value: 'user-state' }),
                },
              ],
            },
          },
          testBlock([
            {
              type: 'ExpressionStatement',
              expression: { type: 'CallExpression', callee: { type: 'Identifier', name: 'seedState' }, arguments: [] },
            },
            { type: 'ExpressionStatement', expression: memberCall('page', 'goto', [{ type: 'Literal', value: '/' }]) },
            { type: 'ExpressionStatement', expression: memberCall('page', 'goto', [{ type: 'Literal', value: '/' }]) },
          ]),
        ],
      };

      expect(runPlaywrightRule('no-init-script-storage-with-reload', ast)).toHaveLength(1);
    });

    it('allows __e2e_ prefix by default, configured ignoreKeys, and single-navigation addInitScript', () => {
      const ast: AnyNode = {
        type: 'Program',
        body: [
          testBlock([
            {
              type: 'ExpressionStatement',
              expression: addInitScriptSetItem({ type: 'Literal', value: '__e2e_fault_mode' }),
            },
            {
              type: 'ExpressionStatement',
              expression: addInitScriptSetItem({ type: 'Literal', value: 'feature-flag' }),
            },
            { type: 'ExpressionStatement', expression: memberCall('page', 'goto', [{ type: 'Literal', value: '/' }]) },
            { type: 'ExpressionStatement', expression: memberCall('page', 'reload') },
          ]),
          testBlock([
            {
              type: 'ExpressionStatement',
              expression: addInitScriptSetItem({ type: 'Literal', value: 'single-nav-key' }),
            },
            { type: 'ExpressionStatement', expression: memberCall('page', 'goto', [{ type: 'Literal', value: '/' }]) },
          ]),
        ],
      };

      expect(runPlaywrightRule('no-init-script-storage-with-reload', ast)).toHaveLength(1);
      expect(runPlaywrightRule('no-init-script-storage-with-reload', ast, [{ ignoreKeys: ['feature-flag'] }])).toEqual(
        [],
      );
    });
  });
});
