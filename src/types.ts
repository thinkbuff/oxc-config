import type { CreateFormatConfigOptions, FormatConfig, FormatPresetName } from './format/types.ts';
import type {
  BaseLintOptions,
  CommentsPresetOptions,
  CreateLintConfigOptions,
  LintConfig,
  PlaywrightPresetOptions,
  ReactPresetOptions,
  StrictPresetOptions,
  TestingPresetOptions,
  VuePresetOptions,
  ZustandPresetOptions,
} from './lint/types.ts';

export type * from './format/types.ts';
export type * from './lint/types.ts';

export type CreateOxcConfigOptions = {
  workspaceScopes?: string[];
  formatPresets?: FormatPresetName[];
  vitePlus?: boolean;
  format?: CreateFormatConfigOptions;
  lint?: Omit<
    CreateLintConfigOptions,
    | 'vitePlus'
    | 'base'
    | 'strict'
    | 'react'
    | 'zustand'
    | 'vue'
    | 'testing'
    | 'playwright'
    | 'comments'
    | 'disablePlugins'
  >;
  base?: BaseLintOptions;
  strict?: boolean | StrictPresetOptions;
  react?: boolean | ReactPresetOptions;
  zustand?: boolean | ZustandPresetOptions;
  vue?: boolean | VuePresetOptions;
  testing?: boolean | TestingPresetOptions;
  playwright?: boolean | PlaywrightPresetOptions;
  comments?: boolean | CommentsPresetOptions;
  disablePlugins?: CreateLintConfigOptions['disablePlugins'];
};

export type OxcConfigResult = {
  fmt: FormatConfig;
  lint: LintConfig;
};
