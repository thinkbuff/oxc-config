import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEV_PLUGIN_CANDIDATES = ['../plugins.ts', './plugins.ts'];

const BUILT_PLUGIN_CANDIDATES = [
  './plugins.mjs',
  '../plugins.mjs',
  './plugins/index.mjs',
  '../plugins/index.mjs',
  './plugins.js',
  '../plugins.js',
  './plugins/index.js',
  '../plugins/index.js',
];

export function resolveThinkbuffPluginSpecifier(): string {
  const selfUrl = import.meta.url;
  const candidates = selfUrl.endsWith('.ts') ? DEV_PLUGIN_CANDIDATES : BUILT_PLUGIN_CANDIDATES;

  for (const relativePath of candidates) {
    const resolvedPath = fileURLToPath(new URL(relativePath, selfUrl));

    if (existsSync(resolvedPath)) {
      return resolvedPath;
    }
  }

  return fileURLToPath(new URL(candidates[0] ?? '../plugins.mjs', selfUrl));
}
