import type { FormatConfig } from './types.ts';

type SortImportsObject = Exclude<NonNullable<FormatConfig['sortImports']>, boolean>;

export const BASE_FORMAT_IGNORE_PATTERNS: string[] = [
  '**/dist/**',
  '**/node_modules/**',
  '**/*.tsbuildinfo',
  'pnpm-lock.yaml',
  'CHANGELOG.md',
];

export const DEFAULT_IMPORT_CUSTOM_GROUPS: NonNullable<SortImportsObject['customGroups']> = [
  { groupName: 'vite', elementNamePattern: ['vite', 'vite-plus', 'vite-plus/**'] },
  { groupName: 'vite-plugins', elementNamePattern: ['@vitejs/**', 'vite-**'] },
];

export const DEFAULT_IMPORT_GROUPS: NonNullable<SortImportsObject['groups']> = [
  'builtin',
  'vite',
  { newlinesBetween: false },
  'vite-plugins',
  'external',
  ['internal', 'subpath'],
  ['parent', 'sibling', 'index'],
  'style',
  'unknown',
];

export const STANDARD_IMPORT_GROUPS: NonNullable<SortImportsObject['groups']> = [
  'builtin',
  'external',
  ['internal', 'subpath'],
  ['parent', 'sibling', 'index'],
  'style',
  'unknown',
];

export const baseFormat: FormatConfig = {
  semi: true,
  singleQuote: true,
  printWidth: 120,
  tabWidth: 2,
  trailingComma: 'all',
  sortPackageJson: true,
  sortImports: {
    customGroups: [...DEFAULT_IMPORT_CUSTOM_GROUPS],
    groups: [...DEFAULT_IMPORT_GROUPS],
  },
  ignorePatterns: [...BASE_FORMAT_IGNORE_PATTERNS],
};
