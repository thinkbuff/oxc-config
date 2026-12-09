import type { FormatConfig, FormatPresetName } from './types.ts';

export const jsxSingleAttributeFormat: FormatConfig = {
  jsxSingleQuote: false,
  singleAttributePerLine: true,
};

export const jsdocFormat: FormatConfig = {
  jsdoc: {
    capitalizeDescriptions: false,
    lineWrappingStyle: 'balance',
    commentLineStrategy: 'multiline',
    separateTagGroups: true,
  },
};

export const formatPresets: Record<FormatPresetName, FormatConfig> = {
  'jsx-single-attribute': jsxSingleAttributeFormat,
  jsdoc: jsdocFormat,
};
