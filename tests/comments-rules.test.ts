import { utimesSync } from 'node:fs';

import { describe, expect, it } from 'vite-plus/test';

import { createLintConfig } from '../src/lint.ts';
import type { CommentsPresetOptions } from '../src/lint/types.ts';
import commentsPlugin from '../src/plugins/comments.ts';
import { createMtimeJsonCache } from '../src/plugins/comments/ratchet.ts';
import { createOxcWorkspace } from './helpers/oxc-runner.ts';

function createCommentsConfig(comments: CommentsPresetOptions) {
  return createLintConfig({
    comments,
    options: {
      typeAware: false,
      typeCheck: false,
    },
  });
}

describe('thinkbuff/comments custom rules', () => {
  it('exposes only the 2 comments rules on the plugin interface', () => {
    expect(Object.keys(commentsPlugin.rules).sort()).toEqual(['no-banned-wording', 'no-comments']);
  });

  it('refreshes mtime-cached JSON files when file mtime changes', () => {
    const ws = createOxcWorkspace('oxc-ratchet-cache-');
    const readJson = createMtimeJsonCache<Array<{ term: string; replacement: string }>>();
    const termsPath = ws.write('terms.json', JSON.stringify([{ term: 'foo', replacement: 'bar' }]));

    expect(readJson(termsPath)).toEqual([{ term: 'foo', replacement: 'bar' }]);

    ws.write('terms.json', JSON.stringify([{ term: 'baz', replacement: 'qux' }]));
    const bumped = new Date(Date.now() + 5000);
    utimesSync(termsPath, bumped, bumped);

    expect(readJson(termsPath)).toEqual([{ term: 'baz', replacement: 'qux' }]);
  });

  describe('no-comments', () => {
    it('allows exported JSDoc, public class members, directives, and exemptPatterns while flagging implementation and private JSDoc', () => {
      const ws = createOxcWorkspace('oxc-no-comments-');

      ws.write(
        'sample.ts',
        [
          '/** Public API docs */',
          'export class Client {',
          '  /** Public method docs */',
          '  public ping(): string {',
          '    // oxlint-disable-next-line no-console',
          '    // NOTE: exempted by pattern',
          '    // disallowed implementation comment',
          "    return 'pong';",
          '  }',
          '',
          '  /** Private member JSDoc is disallowed */',
          '  private secret(): number {',
          '    return 1;',
          '  }',
          '}',
          '',
          '/** Non-exported JSDoc is disallowed */',
          'function internalHelper(): number {',
          '  return 2;',
          '}',
          '',
          'export const keep = internalHelper;',
          '',
        ].join('\n'),
      );

      const diagnostics = ws
        .lint(
          createCommentsConfig({
            noComments: {
              rootDir: ws.dir,
              exemptPatterns: ['^\\s*NOTE:'],
            },
            noBannedWording: false,
          }),
          'sample.ts',
        )
        .filter((item) => item.code === 'thinkbuff(no-comments)');

      expect(diagnostics).toHaveLength(3);
    });

    it('allows JSDoc on .d.ts ambient modules and Vue <script setup> public contract macros', () => {
      const ws = createOxcWorkspace('oxc-no-comments-contracts-');

      ws.write(
        'env.d.ts',
        [
          '/** Ambient module docs */',
          "declare module 'virtual:demo' {",
          '  /** Exported ambient symbol */',
          '  export const version: string;',
          '}',
          '',
        ].join('\n'),
      );

      ws.write(
        'Widget.vue',
        [
          '<script setup lang="ts">',
          '/** Component props contract */',
          'interface Props {',
          '  /** Visible label */',
          '  label: string;',
          '}',
          'withDefaults(defineProps<Props>(), { label: "ok" });',
          '// banned comment inside vue script',
          '</script>',
          '<template><div /></template>',
          '',
        ].join('\n'),
      );

      const config = createCommentsConfig({
        noComments: { rootDir: ws.dir },
        noBannedWording: false,
      });

      const dtsDiagnostics = ws.lint(config, 'env.d.ts').filter((item) => item.code === 'thinkbuff(no-comments)');
      const vueDiagnostics = ws.lint(config, 'Widget.vue').filter((item) => item.code === 'thinkbuff(no-comments)');

      expect(dtsDiagnostics).toEqual([]);
      expect(vueDiagnostics).toHaveLength(1);
    });

    it('restricts test-file comments by default and honors allowTestFiles: true', () => {
      const ws = createOxcWorkspace('oxc-no-comments-tests-');

      ws.write('sample.test.ts', ['/** JSDoc in test file */', '// helper note', 'export const x = 1;', ''].join('\n'));

      const strictDiagnostics = ws
        .lint(
          createCommentsConfig({
            noComments: { rootDir: ws.dir },
            noBannedWording: false,
          }),
          'sample.test.ts',
        )
        .filter((item) => item.code === 'thinkbuff(no-comments)');

      const allowedDiagnostics = ws
        .lint(
          createCommentsConfig({
            noComments: { rootDir: ws.dir, allowTestFiles: true },
            noBannedWording: false,
          }),
          'sample.test.ts',
        )
        .filter((item) => item.code === 'thinkbuff(no-comments)');

      expect(strictDiagnostics).toHaveLength(2);
      expect(allowedDiagnostics).toEqual([]);
    });

    it('enforces baseline ratcheting (ok, exceeded, below) and audit modes (1 and list)', () => {
      const ws = createOxcWorkspace('oxc-no-comments-baseline-');

      ws.write('sample.ts', ['export const value = 1;', '// comment one', '// comment two', ''].join('\n'));
      ws.write('baseline.json', JSON.stringify({ 'sample.ts': 2 }));

      const config = createCommentsConfig({
        noComments: { rootDir: ws.dir, baselinePath: './baseline.json' },
        noBannedWording: false,
      });

      const exact = ws.lint(config, 'sample.ts').filter((item) => item.code === 'thinkbuff(no-comments)');
      expect(exact).toEqual([]);

      const countAudit = ws
        .lint(config, 'sample.ts', { env: { THINKBUFF_OXLINT_NO_COMMENTS_AUDIT: '1' } })
        .filter((item) => item.code === 'thinkbuff(no-comments)');
      expect(countAudit).toHaveLength(1);
      expect(countAudit[0]?.message).toBe('__NO_COMMENTS_AUDIT__:sample.ts:2');

      const listAudit = ws
        .lint(config, 'sample.ts', { env: { THINKBUFF_OXLINT_NO_COMMENTS_AUDIT: 'list' } })
        .filter((item) => item.code === 'thinkbuff(no-comments)');
      expect(listAudit).toHaveLength(1);
      expect(listAudit[0]?.message).toContain('__NO_COMMENTS_LIST__:');
      expect(listAudit[0]?.message).toContain('"comment one"');

      ws.write(
        'sample.ts',
        ['export const value = 1;', '// comment one', '// comment two', '// comment three', ''].join('\n'),
      );
      const exceeded = ws.lint(config, 'sample.ts').filter((item) => item.code === 'thinkbuff(no-comments)');
      expect(exceeded).toHaveLength(1);
      expect(exceeded[0]?.message).toContain('exceeds the baseline limit (2)');

      ws.write('sample.ts', ['export const value = 1;', '// comment one', ''].join('\n'));
      const below = ws.lint(config, 'sample.ts').filter((item) => item.code === 'thinkbuff(no-comments)');
      expect(below).toHaveLength(1);
      expect(below[0]?.message).toContain('dropped from baseline 2 to 1');
    });
  });

  describe('no-banned-wording', () => {
    it('is a safe no-op without terms and enforces inline terms, termsPath, baseline ratcheting, and audit env', () => {
      const ws = createOxcWorkspace('oxc-wording-');

      ws.write('sample.ts', ['// legacy-hack and magic-value', 'export const x = 1;', ''].join('\n'));

      const noopDiagnostics = ws
        .lint(
          createCommentsConfig({
            noComments: false,
            noBannedWording: { rootDir: ws.dir },
          }),
          'sample.ts',
        )
        .filter((item) => item.code === 'thinkbuff(no-banned-wording)');
      expect(noopDiagnostics).toEqual([]);

      ws.write('terms.json', JSON.stringify([{ term: 'legacy-hack', replacement: 'explicit adapter' }]));
      ws.write('baseline.json', JSON.stringify({ 'sample.ts': { 'legacy-hack': 1, 'magic-value': 1 } }));

      const config = createCommentsConfig({
        noComments: false,
        noBannedWording: {
          rootDir: ws.dir,
          termsPath: './terms.json',
          terms: [{ term: 'magic-value', replacement: 'named constant' }],
          baselinePath: './baseline.json',
        },
      });

      const exact = ws.lint(config, 'sample.ts').filter((item) => item.code === 'thinkbuff(no-banned-wording)');
      expect(exact).toEqual([]);

      const audit = ws
        .lint(config, 'sample.ts', { env: { THINKBUFF_OXLINT_BANNED_WORDING_AUDIT: '1' } })
        .filter((item) => item.code === 'thinkbuff(no-banned-wording)');
      expect(audit).toHaveLength(1);
      expect(audit[0]?.message).toBe(
        '__BANNED_WORDING_AUDIT__:{"file":"sample.ts","counts":{"legacy-hack":1,"magic-value":1}}',
      );

      ws.write('sample.ts', ['// legacy-hack twice: legacy-hack', 'export const x = 1;', ''].join('\n'));
      const diffDiagnostics = ws
        .lint(config, 'sample.ts')
        .filter((item) => item.code === 'thinkbuff(no-banned-wording)');
      expect(diffDiagnostics).toHaveLength(2);
      expect(diffDiagnostics.some((item) => item.message.includes('use "explicit adapter" instead'))).toBe(true);
      expect(diffDiagnostics.some((item) => item.message.includes('dropped from baseline 1 to 0'))).toBe(true);
    });
  });
});
