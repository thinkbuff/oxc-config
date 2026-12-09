import { BASE_LINT_IGNORE_PATTERNS, baseLint, createBaseLintConfig } from './lint/base.ts';
import { commentsLint, createCommentsLintConfig } from './lint/comments.ts';
import { createPlaywrightLintConfig, playwrightLint } from './lint/playwright.ts';
import { resolveThinkbuffPluginSpecifier } from './lint/plugin-specifier.ts';
import { createReactLintConfig, reactLint } from './lint/react.ts';
import { createStrictLintConfig, strictLint } from './lint/strict.ts';
import { createTestingLintConfig, testingLint } from './lint/testing.ts';
import type { CreateLintConfigOptions, ExternalPluginEntry, LintConfig, LintPluginName } from './lint/types.ts';
import { VUE_IGNORE_PATTERNS, createVueLintConfig, vueLint } from './lint/vue.ts';
import { createZustandLintConfig, zustandLint } from './lint/zustand.ts';

function dedupeItems<T>(items: readonly T[]): T[] {
  const seen = new Set<T>();
  const out: T[] = [];

  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }

  return out;
}

function mergeJsPlugins(
  existing: readonly ExternalPluginEntry[],
  incoming: readonly ExternalPluginEntry[],
): ExternalPluginEntry[] {
  const out = [...existing];
  const indexByKey = new Map<string, number>();

  for (let i = 0; i < out.length; i += 1) {
    const entry = out[i];

    if (entry !== undefined) {
      const key = typeof entry === 'string' ? entry : entry.name;
      indexByKey.set(key, i);
    }
  }

  for (const entry of incoming) {
    const key = typeof entry === 'string' ? entry : entry.name;
    const existingIndex = indexByKey.get(key);

    if (existingIndex !== undefined) {
      out[existingIndex] = entry;
    } else {
      indexByKey.set(key, out.length);
      out.push(entry);
    }
  }

  return out;
}

export function mergeLintConfig(...configs: Array<LintConfig | undefined>): LintConfig {
  const result: LintConfig = {};

  for (const config of configs) {
    if (!config) {
      continue;
    }

    if (config.plugins) {
      result.plugins = dedupeItems([...(result.plugins ?? []), ...config.plugins]);
    }

    if (config.jsPlugins === null) {
      result.jsPlugins = null;
    } else if (config.jsPlugins) {
      const prev = Array.isArray(result.jsPlugins) ? result.jsPlugins : [];
      result.jsPlugins = mergeJsPlugins(prev, config.jsPlugins);
    }

    if (config.options) {
      result.options = { ...result.options, ...config.options };
    }

    if (config.env) {
      result.env = { ...result.env, ...config.env };
    }

    if (config.globals) {
      result.globals = { ...result.globals, ...config.globals };
    }

    if (config.settings) {
      result.settings = { ...result.settings, ...config.settings };
    }

    if (config.rules) {
      result.rules = { ...result.rules, ...config.rules };
    }

    if (config.ignorePatterns) {
      result.ignorePatterns = dedupeItems([...(result.ignorePatterns ?? []), ...config.ignorePatterns]);
    }

    if (config.overrides) {
      result.overrides = [...(result.overrides ?? []), ...config.overrides];
    }
  }

  return result;
}

function resolveToggleConfig<T extends object>(
  toggle: boolean | T | undefined,
  factory: (opts: T) => LintConfig,
): LintConfig | undefined {
  if (!toggle) {
    return undefined;
  }

  return typeof toggle === 'object' ? factory(toggle) : factory({} as T);
}

function applyDisablePlugins(config: LintConfig, disablePlugins: readonly LintPluginName[] | undefined): LintConfig {
  if (!disablePlugins || disablePlugins.length === 0 || !config.plugins) {
    return config;
  }

  const disabled = new Set(disablePlugins);

  return {
    ...config,
    plugins: config.plugins.filter((plugin) => !disabled.has(plugin)),
  };
}

export function createLintConfig(options: CreateLintConfigOptions = {}): LintConfig {
  const {
    vitePlus = false,
    base,
    strict,
    react,
    zustand,
    vue,
    testing,
    playwright,
    comments,
    disablePlugins,
    ...userOverrides
  } = options;

  const baseConfig = createBaseLintConfig({
    ...base,
    vitePlus: base?.vitePlus ?? vitePlus,
  });

  const merged = mergeLintConfig(
    baseConfig,
    resolveToggleConfig(strict, createStrictLintConfig),
    resolveToggleConfig(vue, createVueLintConfig),
    resolveToggleConfig(react, createReactLintConfig),
    resolveToggleConfig(zustand, createZustandLintConfig),
    resolveToggleConfig(comments, createCommentsLintConfig),
    resolveToggleConfig(testing, createTestingLintConfig),
    resolveToggleConfig(playwright, createPlaywrightLintConfig),
    userOverrides,
  );

  return applyDisablePlugins(merged, disablePlugins);
}

export {
  BASE_LINT_IGNORE_PATTERNS,
  VUE_IGNORE_PATTERNS,
  baseLint,
  commentsLint,
  createBaseLintConfig,
  createCommentsLintConfig,
  createPlaywrightLintConfig,
  createReactLintConfig,
  createStrictLintConfig,
  createTestingLintConfig,
  createVueLintConfig,
  createZustandLintConfig,
  playwrightLint,
  reactLint,
  resolveThinkbuffPluginSpecifier,
  strictLint,
  testingLint,
  vueLint,
  zustandLint,
};

export type * from './lint/types.ts';
