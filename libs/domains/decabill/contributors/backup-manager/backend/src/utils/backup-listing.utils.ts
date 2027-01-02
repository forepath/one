import type { BackupBrowseEntry } from '../types/backup-results.types';

import { toCount, parseJsonObject } from './backup-parse-values.utils';
import { isSafeBackupPath } from './backup-path.utils';

/** Direct children of `folder` from `restic ls --json`. */
export function parseBackupListing(
  stdout: string | undefined,
  folder: string,
  limit: number,
): { entries: BackupBrowseEntry[]; truncated: boolean } {
  const prefix = folder === '/' ? '/' : `${folder}/`;
  const entries: BackupBrowseEntry[] = [];
  let truncated = false;

  for (const line of (stdout ?? '').split('\n')) {
    if (!line.startsWith('{')) continue;

    const node = parseJsonObject(line);
    const path = node['path'];

    if (node['struct_type'] !== 'node' && node['message_type'] !== 'node') continue;

    if (typeof path !== 'string' || !isSafeBackupPath(path, 4096) || !path.startsWith(prefix)) continue;

    const name = path.slice(prefix.length);

    if (!name || name.includes('/')) continue;

    if (entries.length >= limit) {
      truncated = true;
      break;
    }

    const modified = typeof node['mtime'] === 'string' ? new Date(node['mtime']) : null;

    entries.push({
      name,
      path,
      type: node['type'] === 'dir' || node['type'] === 'file' || node['type'] === 'symlink' ? node['type'] : 'other',
      size: toCount(node['size']),
      modifiedAt: modified && !Number.isNaN(modified.getTime()) ? modified.toISOString() : null,
    });
  }

  entries.sort((a, b) => Number(b.type === 'dir') - Number(a.type === 'dir') || a.name.localeCompare(b.name));

  return { entries, truncated };
}
