import type { CreateFormatConfigOptions, FormatConfig, FormatPresetName } from './format/types.ts';
import type { LintConfig, LintPresetToggleOptions } from './lint/types.ts';

export type * from './format/types.ts';
export type * from './lint/types.ts';

export type CreateOxcConfigOptions = LintPresetToggleOptions & {
  workspaceScopes?: string[];
  formatPresets?: FormatPresetName[];
  format?: CreateFormatConfigOptions;
  lint?: LintConfig;
};

export type OxcConfigResult = {
  fmt: FormatConfig;
  lint: LintConfig;
};
