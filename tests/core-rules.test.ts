import { describe, expect, it } from 'vite-plus/test';

import { createLintConfig } from '../src/lint.ts';
import corePlugin from '../src/plugins/core.ts';
import { createOxcWorkspace } from './helpers/oxc-runner.ts';

function createCoreLintConfig() {
  return createLintConfig({
    strict: true,
    options: {
      typeAware: false,
      typeCheck: false,
    },
  });
}

describe('thinkbuff/core custom rules', () => {
  it('exposes the 2 general-purpose core rules', () => {
    expect(Object.keys(corePlugin.rules).sort()).toEqual([
      'no-dynamic-query-selector',
      'padding-line-between-statements',
    ]);
  });

  describe('no-dynamic-query-selector', () => {
    it('flags unescaped interpolation and concatenation while allowing CSS.escape() and static selectors', () => {
      const ws = createOxcWorkspace('oxc-core-qs-');

      ws.write(
        'bad.ts',
        [
          'export function findBad(el: ParentNode, id: string, cls: string) {',
          '  const first = document.querySelector(`#${id}`);',
          "  const list = el.querySelectorAll('.' + cls);",
          '',
          '  return [first, list];',
          '}',
          '',
        ].join('\n'),
      );

      ws.write(
        'ok.ts',
        [
          'export function findSafe(el: ParentNode, id: string, cls: string) {',
          '  const a = document.querySelector(`#${CSS.escape(id)}`);',
          "  const b = el.querySelectorAll('.' + CSS.escape(cls));",
          '  const c = document.querySelector(\'[data-role="panel"]\');',
          '',
          '  return [a, b, c];',
          '}',
          '',
        ].join('\n'),
      );

      const bad = ws
        .lint(createCoreLintConfig(), 'bad.ts')
        .filter((item) => item.code === 'thinkbuff(no-dynamic-query-selector)');
      const ok = ws
        .lint(createCoreLintConfig(), 'ok.ts')
        .filter((item) => item.code === 'thinkbuff(no-dynamic-query-selector)');

      expect(bad).toHaveLength(2);
      expect(ok).toEqual([]);
    });
  });

  describe('padding-line-between-statements', () => {
    it('flags missing blank lines, ignores switch-case returns, and autofixes cleanly', () => {
      const ws = createOxcWorkspace('oxc-core-padding-');

      ws.write(
        'bad.ts',
        [
          'export function run(flag: boolean, mode: number) {',
          '  if (flag) {',
          '    return 1;',
          '  }',
          '  const x = 2;',
          '  for (let i = 0; i < mode; i += 1) {',
          '    if (i > 10) {',
          '      break;',
          '    }',
          '  }',
          '  const y = x + mode;',
          '  switch (mode) {',
          '    case 1:',
          '      return y;',
          '    default:',
          '      break;',
          '  }',
          '  const z = y + 1;',
          '  return z;',
          '}',
          '',
        ].join('\n'),
      );

      const beforeFix = ws
        .lint(createCoreLintConfig(), 'bad.ts')
        .filter((item) => item.code === 'thinkbuff(padding-line-between-statements)');

      expect(beforeFix).toHaveLength(4);
      expect(beforeFix.map((item) => item.message)).toEqual([
        'Expected a blank line after IfStatement.',
        'Expected a blank line after ForStatement.',
        'Expected a blank line after SwitchStatement.',
        'Expected a blank line before return statement.',
      ]);

      ws.lint(createCoreLintConfig(), 'bad.ts', { fix: true });

      const afterFix = ws
        .lint(createCoreLintConfig(), 'bad.ts')
        .filter((item) => item.code === 'thinkbuff(padding-line-between-statements)');

      expect(afterFix).toEqual([]);
      expect(ws.read('bad.ts')).toBe(
        [
          'export function run(flag: boolean, mode: number) {',
          '  if (flag) {',
          '    return 1;',
          '  }',
          '',
          '  const x = 2;',
          '  for (let i = 0; i < mode; i += 1) {',
          '    if (i > 10) {',
          '      break;',
          '    }',
          '  }',
          '',
          '  const y = x + mode;',
          '  switch (mode) {',
          '    case 1:',
          '      return y;',
          '    default:',
          '      break;',
          '  }',
          '',
          '  const z = y + 1;',
          '',
          '  return z;',
          '}',
          '',
        ].join('\n'),
      );
    });

    it('reports and inserts only a single blank line when a control-flow block is followed directly by return', () => {
      const ws = createOxcWorkspace('oxc-core-padding-if-return-');

      ws.write(
        'if-return.ts',
        ['export function pick(flag: boolean) {', '  if (flag) {', '    return 1;', '  }', '  return 2;', '}', ''].join(
          '\n',
        ),
      );

      const diagnostics = ws
        .lint(createCoreLintConfig(), 'if-return.ts')
        .filter((item) => item.code === 'thinkbuff(padding-line-between-statements)');

      expect(diagnostics).toHaveLength(1);

      ws.lint(createCoreLintConfig(), 'if-return.ts', { fix: true });

      expect(ws.read('if-return.ts')).toBe(
        [
          'export function pick(flag: boolean) {',
          '  if (flag) {',
          '    return 1;',
          '  }',
          '',
          '  return 2;',
          '}',
          '',
        ].join('\n'),
      );
    });

    it('preserves CRLF line endings when autofixing', () => {
      const ws = createOxcWorkspace('oxc-core-padding-crlf-');

      ws.write('crlf.ts', ['export function compute() {', '  const x = 1;', '  return x;', '}', ''].join('\r\n'));

      ws.lint(createCoreLintConfig(), 'crlf.ts', { fix: true });

      expect(ws.read('crlf.ts')).toBe(
        ['export function compute() {', '  const x = 1;', '', '  return x;', '}', ''].join('\r\n'),
      );
    });
  });
});
