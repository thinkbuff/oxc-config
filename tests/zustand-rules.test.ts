import { describe, expect, it } from 'vite-plus/test';

import { createLintConfig } from '../src/lint.ts';
import type { ZustandPresetOptions } from '../src/lint/types.ts';
import zustandPlugin from '../src/plugins/zustand.ts';
import { createOxcWorkspace } from './helpers/oxc-runner.ts';

function createZustandConfig(zustand: boolean | ZustandPresetOptions = true) {
  return createLintConfig({
    zustand,
    options: {
      typeAware: false,
      typeCheck: false,
    },
  });
}

describe('thinkbuff/zustand custom rules', () => {
  it('exposes the 3 Zustand rules', () => {
    expect(Object.keys(zustandPlugin.rules).sort()).toEqual([
      'no-fresh-selector-reference',
      'no-store-getstate-in-render',
      'persist-merge-undefined-safe',
    ]);
  });

  describe('no-store-getstate-in-render', () => {
    it('flags use*Store.getState() in components and hooks while allowing event handlers and plain helpers', () => {
      const ws = createOxcWorkspace('oxc-zustand-getstate-');

      ws.write(
        'bad.tsx',
        [
          'declare const useDataStore: { getState: () => { count: number } };',
          '',
          'export function MyPanel() {',
          '  return useDataStore.getState().count;',
          '}',
          '',
          'export const MyArrowPanel = () => useDataStore.getState().count;',
          '',
          'export function usePanelCount() {',
          '  return useDataStore.getState().count;',
          '}',
          '',
        ].join('\n'),
      );

      ws.write(
        'ok.tsx',
        [
          'declare const useDataStore: { getState: () => { count: number } };',
          '',
          'export function MyPanel() {',
          '  const onClick = () => useDataStore.getState().count;',
          '',
          '  return onClick;',
          '}',
          '',
          'export function readOutsideReact() {',
          '  return useDataStore.getState().count;',
          '}',
          '',
        ].join('\n'),
      );

      const config = createZustandConfig();
      const bad = ws.lint(config, 'bad.tsx').filter((item) => item.code === 'thinkbuff(no-store-getstate-in-render)');
      const ok = ws.lint(config, 'ok.tsx').filter((item) => item.code === 'thinkbuff(no-store-getstate-in-render)');

      expect(bad).toHaveLength(3);
      expect(ok).toEqual([]);
    });

    it('supports custom storeNamePattern', () => {
      const ws = createOxcWorkspace('oxc-zustand-pattern-');

      ws.write(
        'custom.tsx',
        [
          'declare const appState: { getState: () => number };',
          '',
          'export function MyPanel() {',
          '  return appState.getState();',
          '}',
          '',
        ].join('\n'),
      );

      const defaultDiagnostics = ws
        .lint(createZustandConfig(), 'custom.tsx')
        .filter((item) => item.code === 'thinkbuff(no-store-getstate-in-render)');
      const customDiagnostics = ws
        .lint(createZustandConfig({ storeNamePattern: '^appState$' }), 'custom.tsx')
        .filter((item) => item.code === 'thinkbuff(no-store-getstate-in-render)');

      expect(defaultDiagnostics).toEqual([]);
      expect(customDiagnostics).toHaveLength(1);
    });
  });

  describe('persist-merge-undefined-safe', () => {
    it('flags unguarded and type-casted access in persist merge/migrate while allowing optional chaining, guards, and non-persist merge objects', () => {
      const ws = createOxcWorkspace('oxc-zustand-persist-');

      ws.write(
        'bad.ts',
        [
          'type State = { items: string[]; version: number };',
          'declare function persist(initializer: unknown, opts: unknown): unknown;',
          '',
          'export const config = persist(() => ({}), {',
          '  merge: (persisted: unknown, current: State) => ({',
          '    ...current,',
          '    items: (persisted as State).items,',
          '  }),',
          '  migrate: (persisted: State) => ({',
          '    version: persisted.version,',
          '  }),',
          '});',
          '',
        ].join('\n'),
      );

      ws.write(
        'ok.ts',
        [
          'type State = { items?: string[]; version?: number };',
          'declare function persist(initializer: unknown, opts: unknown): unknown;',
          '',
          'export const config = persist(() => ({}), {',
          '  merge: (persisted: unknown, current: State) => ({',
          '    ...current,',
          '    items: (persisted as State | undefined)?.items ?? [],',
          '  }),',
          '  migrate(persisted: State | undefined) {',
          '    if (!persisted) {',
          '      return { version: 1 };',
          '    }',
          '',
          '    return { version: persisted.version };',
          '  },',
          '  other: (persisted: State) => persisted.version,',
          '});',
          '',
          'export const guardedTernary = persist(() => ({}), {',
          '  merge: (persisted: State | undefined, current: State) => ({',
          '    ...current,',
          '    items: persisted ? persisted.items : [],',
          '  }),',
          '});',
          '',
          'export const plainUtility = {',
          '  merge(a: State, b: State) {',
          '    return { ...a, ...b, count: a.items?.length ?? b.version };',
          '  },',
          '};',
          '',
        ].join('\n'),
      );

      const config = createZustandConfig();
      const bad = ws.lint(config, 'bad.ts').filter((item) => item.code === 'thinkbuff(persist-merge-undefined-safe)');
      const ok = ws.lint(config, 'ok.ts').filter((item) => item.code === 'thinkbuff(persist-merge-undefined-safe)');

      expect(bad).toHaveLength(2);
      expect(ok).toEqual([]);
    });
  });

  describe('no-fresh-selector-reference', () => {
    it('flags fresh object, array, ternary, logical fallback, cast, and nested branch returns while allowing stable selectors and useShallow', () => {
      const ws = createOxcWorkspace('oxc-zustand-selector-');

      ws.write(
        'bad.tsx',
        [
          'type State = { a: number; b: number; list?: string[] };',
          'declare function useAppStore<T>(selector: (state: State) => T): T;',
          '',
          'export function Demo() {',
          '  const pair = useAppStore((s) => ({ a: s.a, b: s.b }));',
          '  const tuple = useAppStore((s) => [s.a, s.b]);',
          '  const fallback = useAppStore((s) => (s.list ? s.list : []));',
          '  const nullish = useAppStore((s) => s.list ?? []);',
          '  const cast = useAppStore((s) => ({ a: s.a }) as { a: number });',
          '  const nested = useAppStore((s) => {',
          '    if (!s.list) {',
          '      return [];',
          '    }',
          '',
          '    return s.list;',
          '  });',
          '',
          '  return [pair, tuple, fallback, nullish, cast, nested];',
          '}',
          '',
        ].join('\n'),
      );

      ws.write(
        'ok.tsx',
        [
          'type State = { a: number; b: number; list?: string[] };',
          'const EMPTY: string[] = [];',
          'declare function useAppStore<T>(selector: (state: State) => T): T;',
          'declare function useShallow<T>(selector: (state: State) => T): (state: State) => T;',
          '',
          'export function Demo() {',
          '  const a = useAppStore((s) => s.a);',
          '  const list = useAppStore((s) => s.list ?? EMPTY);',
          '  const shallow = useAppStore(useShallow((s) => ({ a: s.a, b: s.b })));',
          '  const withHelper = useAppStore((s) => {',
          '    const make = () => ({ a: s.a });',
          '    void make;',
          '',
          '    return s.a;',
          '  });',
          '',
          '  return [a, list, shallow, withHelper];',
          '}',
          '',
        ].join('\n'),
      );

      const config = createZustandConfig();
      const bad = ws.lint(config, 'bad.tsx').filter((item) => item.code === 'thinkbuff(no-fresh-selector-reference)');
      const ok = ws.lint(config, 'ok.tsx').filter((item) => item.code === 'thinkbuff(no-fresh-selector-reference)');

      expect(bad).toHaveLength(6);
      expect(ok).toEqual([]);
    });

    it('supports custom storeNamePattern across multiple files', () => {
      const ws = createOxcWorkspace('oxc-zustand-selector-pattern-');

      ws.write(
        'a.tsx',
        [
          'declare function appStore<T>(selector: (s: { x: number }) => T): T;',
          'export const bad = () => appStore((s) => ({ x: s.x }));',
          '',
        ].join('\n'),
      );

      ws.write(
        'b.tsx',
        [
          'declare function otherFn<T>(selector: (s: { x: number }) => T): T;',
          'export const ok = () => otherFn((s) => ({ x: s.x }));',
          '',
        ].join('\n'),
      );

      const diagnostics = ws
        .lint(createZustandConfig({ storeNamePattern: '^appStore$' }), ['a.tsx', 'b.tsx'])
        .filter((item) => item.code === 'thinkbuff(no-fresh-selector-reference)');

      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]?.filename).toContain('a.tsx');
    });
  });
});
