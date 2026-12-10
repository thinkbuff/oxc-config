import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export type RatchetStatus = 'ok' | 'exceeded' | 'below';

export function resolveOptionPath(targetPath: string, rootDir: string): string {
  return path.isAbsolute(targetPath) ? targetPath : path.resolve(rootDir, targetPath);
}

export function toRepoRelativePath(filename: string, rootDir: string = process.cwd()): string {
  const absolute = path.isAbsolute(filename) ? filename : path.resolve(rootDir, filename);

  return path.relative(rootDir, absolute).split(path.sep).join('/');
}

export function evaluateRatchetLimit(actualCount: number, allowedCount: number): RatchetStatus {
  if (actualCount > allowedCount) {
    return 'exceeded';
  }

  return actualCount < allowedCount ? 'below' : 'ok';
}

export function createMtimeJsonCache<T>(): (filePath: string) => T {
  const cache = new Map<string, { mtimeMs: number; data: T }>();

  return function readCachedJson(filePath: string): T {
    const { mtimeMs } = statSync(filePath);
    const cached = cache.get(filePath);

    if (cached && cached.mtimeMs === mtimeMs) {
      return cached.data;
    }

    const data = JSON.parse(readFileSync(filePath, 'utf8')) as T;
    cache.set(filePath, { mtimeMs, data });

    return data;
  };
}
