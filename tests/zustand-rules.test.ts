import { describe, expect, it } from 'vite-plus/test';

import zustandPlugin from '../src/plugins/zustand.ts';

type AnyNode = Record<string, unknown> & { type: string; parent?: AnyNode };

function attachParents(node: unknown, parent?: AnyNode): void {
  if (!node || typeof node !== 'object') {
    return;
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      attachParents(item, parent);
    }

    return;
  }

  const ast = node as AnyNode;

  if (typeof ast.type === 'string') {
    if (parent) {
      ast.parent = parent;
    }

    for (const [key, value] of Object.entries(ast)) {
      if (key === 'parent') {
        continue;
      }

      attachParents(value, ast);
    }
  }
}

function runZustandRule(ruleName: keyof typeof zustandPlugin.rules, ast: AnyNode, options: unknown[] = []): string[] {
  attachParents(ast);
  const messages: string[] = [];
  const rule = zustandPlugin.rules[ruleName] as unknown as {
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

      for (const [key, value] of Object.entries(current)) {
        if (key === 'parent') {
          continue;
        }

        visit(value);
      }
    }
  }

  visit(ast);

  return messages;
}

describe('thinkbuff/zustand custom rules', () => {
  it('exposes the 3 Zustand rules', () => {
    expect(Object.keys(zustandPlugin.rules).sort()).toEqual([
      'no-fresh-selector-reference',
      'no-store-getstate-in-render',
      'persist-merge-undefined-safe',
    ]);
  });

  it('flags use*Store.getState() in component render body and supports custom storeNamePattern', () => {
    const badAst: AnyNode = {
      type: 'Program',
      body: [
        {
          type: 'FunctionDeclaration',
          id: { type: 'Identifier', name: 'MyPanel' },
          params: [],
          body: {
            type: 'BlockStatement',
            body: [
              {
                type: 'ExpressionStatement',
                expression: {
                  type: 'CallExpression',
                  callee: {
                    type: 'MemberExpression',
                    computed: false,
                    object: { type: 'Identifier', name: 'useDataStore' },
                    property: { type: 'Identifier', name: 'getState' },
                  },
                  arguments: [],
                },
              },
            ],
          },
        },
      ],
    };

    const customStoreAst: AnyNode = {
      type: 'Program',
      body: [
        {
          type: 'FunctionDeclaration',
          id: { type: 'Identifier', name: 'MyPanel' },
          params: [],
          body: {
            type: 'BlockStatement',
            body: [
              {
                type: 'ExpressionStatement',
                expression: {
                  type: 'CallExpression',
                  callee: {
                    type: 'MemberExpression',
                    computed: false,
                    object: { type: 'Identifier', name: 'appState' },
                    property: { type: 'Identifier', name: 'getState' },
                  },
                  arguments: [],
                },
              },
            ],
          },
        },
      ],
    };

    const okAst: AnyNode = {
      type: 'Program',
      body: [
        {
          type: 'FunctionDeclaration',
          id: { type: 'Identifier', name: 'MyPanel' },
          params: [],
          body: {
            type: 'BlockStatement',
            body: [
              {
                type: 'FunctionDeclaration',
                id: { type: 'Identifier', name: 'onClick' },
                params: [],
                body: {
                  type: 'BlockStatement',
                  body: [
                    {
                      type: 'ExpressionStatement',
                      expression: {
                        type: 'CallExpression',
                        callee: {
                          type: 'MemberExpression',
                          computed: false,
                          object: { type: 'Identifier', name: 'useDataStore' },
                          property: { type: 'Identifier', name: 'getState' },
                        },
                        arguments: [],
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    };

    expect(runZustandRule('no-store-getstate-in-render', badAst)).toHaveLength(1);
    expect(runZustandRule('no-store-getstate-in-render', customStoreAst)).toEqual([]);
    expect(
      runZustandRule('no-store-getstate-in-render', customStoreAst, [{ storeNamePattern: '^appState$' }]),
    ).toHaveLength(1);
    expect(runZustandRule('no-store-getstate-in-render', okAst)).toEqual([]);
  });

  it('flags non-optional member access on persistedState in persist merge/migrate', () => {
    const badAst: AnyNode = {
      type: 'ObjectExpression',
      properties: [
        {
          type: 'Property',
          key: { type: 'Identifier', name: 'merge' },
          value: {
            type: 'ArrowFunctionExpression',
            params: [{ type: 'Identifier', name: 'persisted' }],
            body: {
              type: 'MemberExpression',
              optional: false,
              computed: false,
              object: { type: 'Identifier', name: 'persisted' },
              property: { type: 'Identifier', name: 'items' },
            },
          },
        },
      ],
    };

    const okAst: AnyNode = {
      type: 'ObjectExpression',
      properties: [
        {
          type: 'Property',
          key: { type: 'Identifier', name: 'merge' },
          value: {
            type: 'ArrowFunctionExpression',
            params: [{ type: 'Identifier', name: 'persisted' }],
            body: {
              type: 'MemberExpression',
              optional: true,
              computed: false,
              object: { type: 'Identifier', name: 'persisted' },
              property: { type: 'Identifier', name: 'items' },
            },
          },
        },
      ],
    };

    expect(runZustandRule('persist-merge-undefined-safe', badAst)).toHaveLength(1);
    expect(runZustandRule('persist-merge-undefined-safe', okAst)).toEqual([]);
  });

  it('flags store selectors returning fresh references and supports custom storeNamePattern', () => {
    const badAst: AnyNode = {
      type: 'Program',
      body: [
        {
          type: 'CallExpression',
          callee: { type: 'Identifier', name: 'useAppStore' },
          arguments: [
            {
              type: 'ArrowFunctionExpression',
              params: [{ type: 'Identifier', name: 's' }],
              body: {
                type: 'ObjectExpression',
                properties: [],
              },
            },
          ],
        },
      ],
    };

    const customStoreAst: AnyNode = {
      type: 'Program',
      body: [
        {
          type: 'CallExpression',
          callee: { type: 'Identifier', name: 'useCustomState' },
          arguments: [
            {
              type: 'ArrowFunctionExpression',
              params: [{ type: 'Identifier', name: 's' }],
              body: {
                type: 'ArrayExpression',
                elements: [],
              },
            },
          ],
        },
      ],
    };

    const okAst: AnyNode = {
      type: 'Program',
      body: [
        {
          type: 'CallExpression',
          callee: { type: 'Identifier', name: 'useAppStore' },
          arguments: [
            {
              type: 'ArrowFunctionExpression',
              params: [{ type: 'Identifier', name: 's' }],
              body: {
                type: 'MemberExpression',
                computed: false,
                object: { type: 'Identifier', name: 's' },
                property: { type: 'Identifier', name: 'count' },
              },
            },
          ],
        },
      ],
    };

    expect(runZustandRule('no-fresh-selector-reference', badAst)).toHaveLength(1);
    expect(
      runZustandRule('no-fresh-selector-reference', customStoreAst, [{ storeNamePattern: '^useCustomState$' }]),
    ).toHaveLength(1);
    expect(runZustandRule('no-fresh-selector-reference', okAst)).toEqual([]);
  });
});
