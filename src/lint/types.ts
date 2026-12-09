import type { OxlintConfig } from 'oxlint';

export type LintConfig = OxlintConfig;

export type LintOverride = NonNullable<OxlintConfig['overrides']>[number];

export type LintPluginName = NonNullable<OxlintConfig['plugins']>[number];

export type ExternalPluginEntry = NonNullable<OxlintConfig['jsPlugins']>[number];

export type LintRules = NonNullable<OxlintConfig['rules']>;

export type LintPresetName = 'strict' | 'react' | 'zustand' | 'vue' | 'testing' | 'playwright' | 'comments';

export type BaseLintOptions = {
  vitePlus?: boolean;
  includeDefaultIgnorePatterns?: boolean;
  nodeConfigFiles?: false | string[];
  rules?: LintRules;
};

export type StrictPresetOptions = {
  maxParams?: number | false;
  filenameCase?: false | 'kebabCase' | 'camelCase' | 'pascalCase' | 'snakeCase';
  filenameCaseIgnore?: string[];
  paddingLine?: boolean;
  disablePlugins?: LintPluginName[];
  rules?: LintRules;
};

export type ReactPresetOptions = {
  files?: string[];
  rules?: LintRules;
};

export type ZustandPresetOptions = {
  files?: string[];
  storeNamePattern?: string;
  rules?: LintRules;
};

export type VuePresetOptions = {
  configFiles?: string[];
  rules?: LintRules;
};

export type TestingPresetOptions = {
  files?: string[];
  rules?: LintRules;
};

export type PlaywrightPresetOptions = {
  files?: string[];
  ignoreStorageKeys?: string[];
  ignoreStorageKeyPrefixes?: string[];
  rules?: LintRules;
};

export type NoCommentsRuleOptions = {
  rootDir?: string;
  baselinePath?: string;
  auditEnvKey?: string;
  allowTestFiles?: boolean;
  exemptPatterns?: string[];
};

export type BannedWordingTerm = {
  term: string;
  replacement: string;
};

export type NoBannedWordingRuleOptions = {
  rootDir?: string;
  termsPath?: string;
  terms?: BannedWordingTerm[];
  baselinePath?: string;
  auditEnvKey?: string;
};

export type CommentsPresetOptions = {
  files?: string[];
  noComments?: boolean | NoCommentsRuleOptions;
  noBannedWording?: boolean | NoBannedWordingRuleOptions;
  rules?: LintRules;
};

export type CreateLintConfigOptions = LintConfig & {
  vitePlus?: boolean;
  base?: BaseLintOptions;
  strict?: boolean | StrictPresetOptions;
  react?: boolean | ReactPresetOptions;
  zustand?: boolean | ZustandPresetOptions;
  vue?: boolean | VuePresetOptions;
  testing?: boolean | TestingPresetOptions;
  playwright?: boolean | PlaywrightPresetOptions;
  comments?: boolean | CommentsPresetOptions;
  disablePlugins?: LintPluginName[];
};
