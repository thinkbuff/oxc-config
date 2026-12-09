import { createFormatConfig, mergeFormatConfig } from './format.ts';
import { VUE_IGNORE_PATTERNS, createLintConfig, mergeLintConfig } from './lint.ts';
import type { CreateOxcConfigOptions, OxcConfigResult } from './types.ts';

export function createOxcConfig(options: CreateOxcConfigOptions = {}): OxcConfigResult {
  const {
    workspaceScopes,
    formatPresets,
    vitePlus = true,
    format: formatOptions,
    lint: lintOptions,
    base,
    strict,
    react,
    zustand,
    vue,
    testing,
    playwright,
    comments,
    disablePlugins,
  } = options;

  const {
    presets: formatOptionPresets,
    workspaceScopes: formatWorkspaceScopes,
    includeDefaultIgnorePatterns = true,
    includeDefaultImportGroups,
    ignorePatterns: formatIgnorePatterns,
    ...formatOverrides
  } = formatOptions ?? {};

  const combinedScopes = [...(workspaceScopes ?? []), ...(formatWorkspaceScopes ?? [])];
  const isVueEnabled = Boolean(vue);
  const vueIgnores = isVueEnabled && includeDefaultIgnorePatterns ? VUE_IGNORE_PATTERNS : [];
  const combinedIgnorePatterns =
    vueIgnores.length > 0 || formatIgnorePatterns !== undefined
      ? [...vueIgnores, ...(formatIgnorePatterns ?? [])]
      : undefined;

  const fmt = createFormatConfig({
    ...formatOverrides,
    presets: formatOptionPresets ?? formatPresets,
    workspaceScopes: combinedScopes,
    includeDefaultIgnorePatterns,
    ...(includeDefaultImportGroups !== undefined ? { includeDefaultImportGroups } : {}),
    ...(combinedIgnorePatterns !== undefined ? { ignorePatterns: combinedIgnorePatterns } : {}),
  });

  const lint = createLintConfig({
    ...lintOptions,
    vitePlus,
    base,
    strict,
    react,
    zustand,
    vue,
    testing,
    playwright,
    comments,
    disablePlugins,
  });

  return { fmt, lint };
}

export { createFormatConfig, createLintConfig, mergeFormatConfig, mergeLintConfig };

export type * from './types.ts';
