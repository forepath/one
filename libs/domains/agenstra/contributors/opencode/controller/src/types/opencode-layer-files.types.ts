export type OpencodeLayerFileScope = 'global' | 'workspace';

export type OpencodeLayerFileEntryKind = 'file' | 'directory';

/** Layer for all workspaces, or of one. `clientId` is `null` for the first. */
export interface OpencodeLayerOwner {
  scope: OpencodeLayerFileScope;
  clientId: string | null;
}

/** Names one file or folder of a layer. */
export interface OpencodeLayerPath extends OpencodeLayerOwner {
  path: string;
}
