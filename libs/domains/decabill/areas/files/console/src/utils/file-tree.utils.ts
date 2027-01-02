import type { AdminFileManagerEntry, AdminFileManagerView } from '@decabill/files-api';

import type { FileTreeNode } from '../types/file-tree-node.types';

import { buildFileExplorerCacheKey } from './file-path.utils';

/** Turns the loaded folders into lines, with the contents of an open folder right below it. */
export function listTreeNodes(state: {
  view: AdminFileManagerView;
  viewTenantId: string | null;
  expandedPaths: readonly string[];
  directoriesByPath: Readonly<Record<string, readonly AdminFileManagerEntry[]>>;
}): FileTreeNode[] {
  const expanded = new Set(state.expandedPaths);
  const listFolder = (path: string, depth: number): FileTreeNode[] => {
    const entries = state.directoriesByPath[buildFileExplorerCacheKey(state.view, state.viewTenantId, path)] ?? [];

    return entries.flatMap((entry) => {
      const isExpanded = entry.type === 'directory' && expanded.has(entry.path);

      return [{ entry, depth, isExpanded }, ...(isExpanded ? listFolder(entry.path, depth + 1) : [])];
    });
  };

  return listFolder('', 0);
}
