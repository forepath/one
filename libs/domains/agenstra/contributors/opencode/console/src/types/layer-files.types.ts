/** Whose files are meant. An environment has none of its own. */
export interface LayerFilesTarget {
  scope: 'global' | 'workspace';
  clientId: string | null;
}

export type OpencodeLayerFileEntryKind = 'file' | 'directory';

export interface OpencodeLayerFileDto {
  id: string;
  scope: 'global' | 'workspace';
  clientId?: string | null;
  path: string;
  emittedPath: string;
  entryKind: OpencodeLayerFileEntryKind;
  content: string;
  contentSha: string;
  updatedAt: string;
}

export interface OpencodeLayerFileListEntryDto {
  name: string;
  path: string;
  entryKind: OpencodeLayerFileEntryKind;
}

export interface OpencodeLayerFileListDto {
  path: string;
  entries: OpencodeLayerFileListEntryDto[];
}

/** Entry of the file tree. Directories without `children` are not loaded. */
export interface LayerFileNode {
  name: string;
  path: string;
  type: OpencodeLayerFileEntryKind;
  children?: LayerFileNode[];
  expanded?: boolean;
  loading?: boolean;
}

/** Entry that gets its name right now. */
export interface LayerFileDraft {
  parentPath: string;
  type: OpencodeLayerFileEntryKind;
}

/** What the file tree shows, as its stores need it. */
export interface LayerFileTreeHost {
  target: () => LayerFilesTarget;
  /** Directory at the top of the tree. */
  root: () => string;
  /** File in the editor. */
  openPath: () => string | null;
  reportError: (message: string | null) => void;
}
