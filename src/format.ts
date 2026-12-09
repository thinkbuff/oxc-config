import {
  BASE_FORMAT_IGNORE_PATTERNS,
  DEFAULT_IMPORT_CUSTOM_GROUPS,
  DEFAULT_IMPORT_GROUPS,
  STANDARD_IMPORT_GROUPS,
  baseFormat,
} from './format/base.ts';
import { formatPresets, jsdocFormat, jsxSingleAttributeFormat } from './format/presets.ts';
import type { CreateFormatConfigOptions, FormatConfig } from './format/types.ts';

type SortImportsObject = Exclude<NonNullable<FormatConfig['sortImports']>, boolean>;
type SortImportsCustomGroup = NonNullable<SortImportsObject['customGroups']>[number];
type SortImportsGroupEntry = NonNullable<SortImportsObject['groups']>[number];
type JsdocObject = Exclude<NonNullable<FormatConfig['jsdoc']>, boolean>;

function dedupeStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const item of values) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }

  return out;
}

function mergeCustomGroups(
  baseGroups: readonly SortImportsCustomGroup[] | undefined,
  extraGroups: readonly SortImportsCustomGroup[] | undefined,
): SortImportsCustomGroup[] | undefined {
  if (!baseGroups && !extraGroups) {
    return undefined;
  }

  const merged: SortImportsCustomGroup[] = [];
  const indexByName = new Map<string, number>();

  for (const group of [...(baseGroups ?? []), ...(extraGroups ?? [])]) {
    if (group.groupName && indexByName.has(group.groupName)) {
      const idx = indexByName.get(group.groupName) ?? 0;
      const prev = merged[idx] ?? {};
      merged[idx] = {
        ...prev,
        ...group,
        elementNamePattern:
          prev.elementNamePattern || group.elementNamePattern
            ? dedupeStrings([...(prev.elementNamePattern ?? []), ...(group.elementNamePattern ?? [])])
            : undefined,
      };
      continue;
    }

    const clone: SortImportsCustomGroup = {
      ...group,
      ...(group.elementNamePattern ? { elementNamePattern: dedupeStrings(group.elementNamePattern) } : {}),
    };

    if (group.groupName) {
      indexByName.set(group.groupName, merged.length);
    }

    merged.push(clone);
  }

  return merged;
}

function mergeSortImports(
  baseValue: FormatConfig['sortImports'],
  nextValue: FormatConfig['sortImports'],
): FormatConfig['sortImports'] {
  if (nextValue === undefined) {
    return baseValue;
  }

  if (typeof nextValue === 'boolean' || typeof baseValue !== 'object' || baseValue === null) {
    return nextValue;
  }

  return {
    ...baseValue,
    ...nextValue,
    customGroups: mergeCustomGroups(baseValue.customGroups, nextValue.customGroups),
    groups: nextValue.groups ?? baseValue.groups,
    internalPattern:
      baseValue.internalPattern || nextValue.internalPattern
        ? dedupeStrings([...(baseValue.internalPattern ?? []), ...(nextValue.internalPattern ?? [])])
        : undefined,
  };
}

function mergeJsdoc(baseValue: FormatConfig['jsdoc'], nextValue: FormatConfig['jsdoc']): FormatConfig['jsdoc'] {
  if (nextValue === undefined) {
    return baseValue;
  }

  if (typeof nextValue === 'boolean' || typeof baseValue !== 'object' || baseValue === null) {
    return nextValue;
  }

  return {
    ...(baseValue as JsdocObject),
    ...(nextValue as JsdocObject),
  };
}

function buildWorkspaceScopePatch(
  workspaceScopes: readonly string[],
  activeBaseGroups: readonly SortImportsGroupEntry[],
): FormatConfig | undefined {
  const scopes = dedupeStrings(workspaceScopes);

  if (scopes.length === 0) {
    return undefined;
  }

  const externalIndex = activeBaseGroups.indexOf('external');
  const groups =
    externalIndex >= 0
      ? [...activeBaseGroups.slice(0, externalIndex + 1), 'workspace', ...activeBaseGroups.slice(externalIndex + 1)]
      : [...activeBaseGroups, 'workspace'];

  return {
    sortImports: {
      customGroups: [
        {
          groupName: 'workspace',
          elementNamePattern: scopes,
        },
      ],
      groups,
    },
  };
}

export function mergeFormatConfig(...configs: Array<FormatConfig | undefined>): FormatConfig {
  const result: FormatConfig = {};

  for (const config of configs) {
    if (!config) {
      continue;
    }

    const { ignorePatterns, overrides, sortImports, jsdoc, ...rest } = config;
    Object.assign(result, rest);

    if (ignorePatterns !== undefined) {
      result.ignorePatterns = dedupeStrings([...(result.ignorePatterns ?? []), ...ignorePatterns]);
    }

    if (overrides !== undefined) {
      result.overrides = [...(result.overrides ?? []), ...overrides];
    }

    if (sortImports !== undefined) {
      result.sortImports = mergeSortImports(result.sortImports, sortImports);
    }

    if (jsdoc !== undefined) {
      result.jsdoc = mergeJsdoc(result.jsdoc, jsdoc);
    }
  }

  return result;
}

export function createFormatConfig(options: CreateFormatConfigOptions = {}): FormatConfig {
  const {
    presets = [],
    workspaceScopes = [],
    includeDefaultIgnorePatterns = true,
    includeDefaultImportGroups = true,
    ...overrides
  } = options;

  const activeGroups = includeDefaultImportGroups ? DEFAULT_IMPORT_GROUPS : STANDARD_IMPORT_GROUPS;
  const startingBase: FormatConfig = {
    ...baseFormat,
    sortImports: includeDefaultImportGroups
      ? {
          customGroups: [...DEFAULT_IMPORT_CUSTOM_GROUPS],
          groups: [...DEFAULT_IMPORT_GROUPS],
        }
      : {
          groups: [...STANDARD_IMPORT_GROUPS],
        },
    ...(includeDefaultIgnorePatterns ? { ignorePatterns: [...BASE_FORMAT_IGNORE_PATTERNS] } : { ignorePatterns: [] }),
  };

  const presetConfigs = presets.map((name) => formatPresets[name]);
  const scopePatch = buildWorkspaceScopePatch(workspaceScopes, activeGroups);

  return mergeFormatConfig(startingBase, ...presetConfigs, scopePatch, overrides);
}

export {
  BASE_FORMAT_IGNORE_PATTERNS,
  DEFAULT_IMPORT_CUSTOM_GROUPS,
  DEFAULT_IMPORT_GROUPS,
  STANDARD_IMPORT_GROUPS,
  baseFormat,
  formatPresets,
  jsdocFormat,
  jsxSingleAttributeFormat,
};

export type * from './format/types.ts';
