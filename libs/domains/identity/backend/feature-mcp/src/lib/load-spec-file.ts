import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Loader of an API document shipped with the backend: next to the bundle (`spec/`), or in the workspace during
 * development and tests.
 */
export function createSpecFileLoader(bundleDirectory: string, workspaceDirectory: string, fileName: string) {
  return (): string => {
    const candidates = [join(bundleDirectory, 'spec', fileName), resolve(process.cwd(), workspaceDirectory, fileName)];
    const path = candidates.find((candidate) => existsSync(candidate));

    if (!path) {
      throw new Error(`${fileName} not found`);
    }

    return readFileSync(path, 'utf8');
  };
}
