import type { SwarmVolumeKind } from '../constants/container-swarm-volumes.constants';

export type ComposeVariables = ReadonlyArray<readonly [string, string]>;

/** Local data a service uses. */
export interface ComposeMount {
  kind: SwarmVolumeKind;
  /** What it is called in the stack: volume name, path of the server, or `<service>:<path>` without a name. */
  key: string;
  target: string;
  readOnly: boolean;
  /** Path on the server (`bind` and `device`). */
  path: string | null;
  /** Docker volume the file names itself; null: Docker's own name for the stack. */
  volumeName: string | null;
  /** No volume of an earlier deployment can hold its data (volumes without a name are new for every container). */
  anonymous: boolean;
}

export type ComposeServiceMode = 'replicated' | 'global' | 'replicated-job' | 'global-job';

export interface ComposeStorageService {
  service: string;
  image: string;
  mode: ComposeServiceMode;
  replicas: number;
  startFirst: boolean;
  /** Null: not set in the file. */
  graceSeconds: number | null;
  constraints: string[];
  mounts: ComposeMount[];
  /** Read-only paths of the server that have to exist. */
  readOnlyPaths: string[];
  /** Every path in the container that has a mount. */
  targets: string[];
}

export interface StorageProblem {
  code: 'relative_path' | 'unreadable_mount' | 'replicas';
  service: string;
  value: string;
}

export interface ComposeStorage {
  services: ComposeStorageService[];
  problems: StorageProblem[];
}

/** What the file for the swarm needs to know. */
export interface ComposeStoragePlan {
  /** Volume id by key. */
  volumes: Record<string, string>;
  /** By service: the image as it was checked, and volumes it declares that the file does not mention. */
  images: Record<string, { image: string; volumes: Array<{ key: string; target: string }> }>;
}

export interface ReadMount {
  entry: unknown;
  mount: ComposeMount | null;
  target: string;
  readOnlyPath?: string;
  problem?: StorageProblem;
}
