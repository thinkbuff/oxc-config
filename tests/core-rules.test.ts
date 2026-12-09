import { describe, expect, it } from 'vite-plus/test';

import corePlugin from '../src/plugins/core.ts';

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

function runCoreRule(
  ruleName: keyof typeof corePlugin.rules,
  ast: AnyNode,
  options: unknown[] = [],
  filename = 'src/example.ts',
): string[] {
  attachParents(ast);
  const messages: string[] = [];
  const rule = corePlugin.rules[ruleName] as unknown as {
    createOnce: (ctx: {
      filename: string;
      options: unknown[];
      report: (entry: { message: string }) => void;
    }) => Record<string, (node: AnyNode) => void>;
  };

  const visitors = rule.createOnce({
    filename,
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

describe('thinkbuff/core custom rules', () => {
  it('exposes the 2 general-purpose core rules', () => {
    expect(Object.keys(corePlugin.rules).sort()).toEqual([
      'no-dynamic-query-selector',
      'padding-line-between-statements',
    ]);
  });

  describe('no-dynamic-query-selector', () => {
    it('flags unescaped interpolation and allows CSS.escape()', () => {
      const badAst: AnyNode = {
        type: 'Program',
        body: [
          {
            type: 'CallExpression',
            callee: {
              type: 'MemberExpression',
              computed: false,
              object: { type: 'Identifier', name: 'document' },
              property: { type: 'Identifier', name: 'querySelector' },
            },
            arguments: [
              {
                type: 'TemplateLiteral',
                expressions: [{ type: 'Identifier', name: 'id' }],
                quasis: [
                  { type: 'TemplateElement', value: { raw: '#', cooked: '#' } },
                  { type: 'TemplateElement', value: { raw: '', cooked: '' } },
                ],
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
            callee: {
              type: 'MemberExpression',
              computed: false,
              object: { type: 'Identifier', name: 'document' },
              property: { type: 'Identifier', name: 'querySelector' },
            },
            arguments: [
              {
                type: 'TemplateLiteral',
                expressions: [
                  {
                    type: 'CallExpression',
                    callee: {
                      type: 'MemberExpression',
                      computed: false,
                      object: { type: 'Identifier', name: 'CSS' },
                      property: { type: 'Identifier', name: 'escape' },
                    },
                    arguments: [{ type: 'Identifier', name: 'id' }],
                  },
                ],
                quasis: [
                  { type: 'TemplateElement', value: { raw: '#', cooked: '#' } },
                  { type: 'TemplateElement', value: { raw: '', cooked: '' } },
                ],
              },
            ],
          },
        ],
      };

      expect(runCoreRule('no-dynamic-query-selector', badAst)).toHaveLength(1);
      expect(runCoreRule('no-dynamic-query-selector', okAst)).toEqual([]);
    });
  });

  describe('padding-line-between-statements', () => {
    it('requires a blank line before return and after if blocks and offers whitespace fix', () => {
      const code = 'function run(flag: boolean) {\n  if (flag) {\n    return 1;\n  }\n  const x = 2;\n  return x;\n}';
      const ifStmt: AnyNode = {
        type: 'IfStatement',
        range: [30, 59],
        consequent: { type: 'BlockStatement', range: [40, 59], body: [] },
      };
      const constStmt: AnyNode = {
        type: 'VariableDeclaration',
        range: [62, 74],
      };
      const returnStmt: AnyNode = {
        type: 'ReturnStatement',
        range: [77, 86],
      };
      const fnBody: AnyNode = {
        type: 'BlockStatement',
        range: [26, 88],
        body: [ifStmt, constStmt, returnStmt],
      };

      attachParents(fnBody);

      const reports: Array<{ message: string; fixed?: unknown }> = [];
      const rule = corePlugin.rules['padding-line-between-statements'] as unknown as {
        create: (ctx: {
          sourceCode: { text: string; getTokenBefore: (node: AnyNode) => { range: [number, number] } };
          report: (entry: {
            message: string;
            fix?: (fixer: { insertTextAfter: (t: unknown, s: string) => unknown }) => unknown;
          }) => void;
        }) => Record<string, (node: AnyNode) => void>;
      };

      const visitors = rule.create({
        sourceCode: {
          text: code,
          getTokenBefore: () => ({ range: [0, 1] }),
        },
        report(entry) {
          reports.push({
            message: entry.message,
            fixed: entry.fix?.({ insertTextAfter: (_token, text) => text }),
          });
        },
      });

      visitors['IfStatement:exit']?.(ifStmt);
      visitors.ReturnStatement?.(returnStmt);

      expect(reports).toHaveLength(2);
      expect(reports[0]?.message).toContain('IfStatement');
      expect(reports[0]?.fixed).toBe('\n');
      expect(reports[1]?.message).toContain('return statement');
      expect(reports[1]?.fixed).toBe('\n');
    });
  });
});
