import type { AdminFileManagerEntry } from '@decabill/files-api';

export interface FileTreeNode {
  entry: AdminFileManagerEntry;
  /** 0 at the top. */
  depth: number;
  isExpanded: boolean;
}
