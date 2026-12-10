export const DEFAULT_STORE_NAME_PATTERN = /^use[A-Z]\w*Store$/;

export type ZustandStoreRuleOptions = {
  storeNamePattern?: string;
};

export function parseStoreNameRegex(raw: unknown): RegExp {
  const opts = raw && typeof raw === 'object' ? (raw as ZustandStoreRuleOptions) : undefined;

  if (typeof opts?.storeNamePattern === 'string' && opts.storeNamePattern.length > 0) {
    return new RegExp(opts.storeNamePattern);
  }

  return DEFAULT_STORE_NAME_PATTERN;
}
