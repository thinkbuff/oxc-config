import type { OxfmtConfig } from 'oxfmt';

export type FormatConfig = OxfmtConfig;

export type FormatPresetName = 'jsx-single-attribute' | 'jsdoc';

export type CreateFormatConfigOptions = FormatConfig & {
  presets?: FormatPresetName[];
  workspaceScopes?: string[];
  includeDefaultIgnorePatterns?: boolean;
  includeDefaultImportGroups?: boolean;
};
