/** Local data of swarm services: every volume stays on one server, and only starts there. */

export type SwarmVolumeKind = 'volume' | 'bind' | 'device' | 'plugin';
export type SwarmVolumeState =
  | 'planned'
  | 'question'
  | 'copying'
  | 'moving'
  | 'ready'
  | 'waiting'
  | 'missing'
  | 'outdated'
  | 'failed';
export type SwarmVolumeCopyState = 'creating' | 'ready' | 'missing' | 'outdated' | 'retired' | 'deleting';

export type SwarmVolumeReason =
  | 'found_data'
  | 'kept_data'
  | 'server_unchecked'
  | 'searching'
  | 'new_image_volume'
  | 'per_server'
  | 'server_down'
  | 'server_drained'
  | 'server_left'
  | 'folder_missing'
  | 'folder_empty'
  | 'older_data'
  | 'name_taken'
  | 'path_missing'
  | 'guard_missing'
  | 'copy_failed'
  | 'copy_in_use'
  | 'no_space'
  | 'still_in_use'
  | 'restoring'
  | 'deleting';

/** Data that was there before the volume was protected. */
export interface SwarmVolumeCandidate {
  itemId: string;
  serverName: string;
  source: string;
  /** Null: not measured. */
  bytes: number | null;
  /** Kept volume of an earlier stack. */
  name?: string;
  /** The volume cannot continue with it. */
  usable?: false;
}

/** What a volume waits for. A decision sends it back as it was shown: if it is another one by now, nothing happens. */
export interface SwarmVolumeQuestion {
  state: SwarmVolumeState;
  reason: SwarmVolumeReason | null;
  itemIds: string[];
  /** Servers that could not be searched: the answer goes on without them. */
  unchecked?: string[];
}

export interface SwarmVolumeCopy {
  itemId: string;
  serverName: string | null;
  state: SwarmVolumeCopyState;
  seenAt: string | null;
  /** Last restore into it, and when that backup was made (null: not known). */
  restoredAt: string | null;
  backupAt: string | null;
}

export interface SwarmVolume {
  id: string;
  /** Null: every stack that names it means the same volume. */
  stack: string | null;
  key: string;
  kind: SwarmVolumeKind;
  path: string | null;
  directory: string;
  fromImage: boolean;
  perServer: boolean;
  /** Empty: kept, but not used by a stack. */
  services: string[];
  itemId: string | null;
  serverName: string | null;
  state: SwarmVolumeState;
  reason: SwarmVolumeReason | null;
  candidates: SwarmVolumeCandidate[];
  /** Servers that could not be searched for earlier data and may have some. */
  unchecked: Array<{ itemId: string; serverName: string }>;
  /** Null: nothing has to be decided. */
  question: SwarmVolumeQuestion | null;
  /** Null: no data yet. */
  placedAt: string | null;
  copies: SwarmVolumeCopy[];
}

/** Volume of a stack before it is saved. */
export interface SwarmStackVolume {
  key: string;
  kind: SwarmVolumeKind;
  path: string | null;
  fromImage: boolean;
  perServer: boolean;
  services: string[];
  isNew: boolean;
  /** Its data is on the server already. */
  fixed: boolean;
  itemId: string | null;
  serverName: string | null;
  servers: string[];
  question: 'renamed' | 'per_server' | null;
  /** `usable` false: the volume cannot continue with this data, it only starts without. */
  kept: Array<{ volumeId: string; stack: string | null; key: string; serverName: string | null; usable: boolean }>;
}

export interface SwarmStackPreview {
  volumes: SwarmStackVolume[];
}

export interface SwarmStackVolumeChoice {
  key: string;
  itemId?: string;
  volumeId?: string;
  startEmpty?: boolean;
  perServer?: boolean;
}

export interface SwarmVolumeDecision {
  action: 'take_over' | 'start_empty' | 'accept';
  question: SwarmVolumeQuestion;
  itemId?: string;
  source?: string;
}

export interface SwarmVolumeMove {
  itemId: string;
  /** `current`: cancels an open move; `itemId` is the server that still has the data. */
  data: 'restored' | 'empty' | 'current';
  serverOff?: boolean;
  acceptOlder?: boolean;
  /** From the answer that showed what was restored. */
  confirm?: string;
}

/** Data that was restored on the new server of a volume. */
export interface SwarmRestoredVolume {
  id: string;
  key: string;
  restoredAt: string | null;
  backupAt: string | null;
}

/** What a deletion deletes, as the API shows it before it does. */
export interface SwarmDeletedVolume {
  id: string;
  key: string;
  kind: SwarmVolumeKind;
  /** Folder of the customer: it stays. */
  path: string | null;
  /** Nobody uses the volume, so its entry goes as well; otherwise only old copies. */
  entry: boolean;
  copies: Array<{ itemId: string; serverName: string | null; lastUsedAt: string | null; serverGone: boolean }>;
  /** Servers that could not be asked: a copy may stay there in `directory`. */
  skipped: Array<{ itemId: string; serverName: string | null }>;
  directory: string;
}

export type SwarmVolumeKeptReason =
  | 'in_use'
  | 'restoring'
  | 'changing'
  | 'deleting'
  | 'unreachable'
  | 'unconfirmed'
  | 'outside'
  | 'backup'
  | 'suspended'
  | 'last_copy'
  | 'unclear'
  | 'set_aside'
  | 'failed';

/** Volume whose services a change of the swarm stops. */
export interface SwarmAffectedVolume {
  id: string;
  stack: string | null;
  key: string;
  services: string[];
  serverName: string | null;
}
