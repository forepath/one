export type FileTreeClipboardMode = 'copy' | 'cut';

export interface FileTreeClipboardEntry {
  path: string;
  type: 'file' | 'directory';
}

export interface FileTreeClipboardState {
  mode: FileTreeClipboardMode;
  entries: FileTreeClipboardEntry[];
}

/** Minimal node shape used by selection helpers (matches file-tree TreeNode). */
export interface FileTreeSelectableNode {
  path: string;
  type: 'file' | 'directory';
  children?: FileTreeSelectableNode[];
  expanded?: boolean;
}

export type FileTreeSelectionGesture = 'plain' | 'ctrl' | 'shift';

export interface FileTreeSelectionResult {
  selectedPaths: Set<string>;
  /** Anchor for the next Shift-range; updated on plain and Ctrl (not Shift). */
  selectionAnchorPath: string | null;
}
