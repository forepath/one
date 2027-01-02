import type { SwarmVolumeKeptReason, SwarmVolumeReason } from '../constants/container-swarm-volumes.constants';
import type { SwarmAvailability, SwarmNodeState, SwarmRole } from '../constants/container-swarm.constants';
import type { SwarmStackVolumeChoiceDto, SwarmStackVolumeDto } from '../dto/container-swarm-volume.dto';
import type { ContainerSwarmStackEntity } from '../entities/container-swarm-stack.entity';
import type { ContainerSwarmVolumeCopyEntity } from '../entities/container-swarm-volume-copy.entity';
import type { ContainerSwarmVolumeEntity } from '../entities/container-swarm-volume.entity';

import type { ComposeMount, ComposeStorage } from './compose-storage.types';
import type { SwarmNodeFactsRecord } from './swarms.types';

/** Server as far as placement needs it. */
export interface PlacementNode {
  itemId: string;
  role: SwarmRole;
  availability: SwarmAvailability;
  state: SwarmNodeState;
  dockerNodeId: string | null;
  facts: SwarmNodeFactsRecord | null;
}

/** One volume of a stack with everybody who uses it. */
export interface StackVolume {
  /** Empty when the file names the Docker volume itself. */
  stackName: string;
  key: string;
  kind: ComposeMount['kind'];
  path: string | null;
  earlierName: string | null;
  fromImage: boolean;
  perServer: boolean;
  /** Names of the volume in the file (or its path); several may mean the same Docker volume. */
  mountKeys: string[];
  /** Used by global and by other services: cannot be both. */
  mixed: boolean;
  users: SwarmVolumeUser[];
}

export interface ImageVolume {
  key: string;
  target: string;
}

export interface ServiceStorageFacts {
  name: string;
  stack: string | null;
  /** Ids of Decabill volumes it mounts. */
  volumeIds: string[];
  /** Local data without the protection of Decabill. */
  open: boolean;
}

export interface SwarmVolumeMeta {
  id: string;
  stack: string;
  services: string[];
  volume: string;
}

export interface SwarmVolumeStatus {
  /** `ready`, `running`, `locked` (being checked), or why it cannot start. */
  state: string;
  count: number;
  used: boolean;
  held: boolean;
  /** A restore wrote to it, if it left a note. */
  restored: SwarmVolumeRestore | null;
}

/** Seconds since 1970. */
export interface SwarmVolumeRestore {
  at: number;
  /** When the backup was made; null: not known. */
  backupAt: number | null;
}

export interface SwarmVolumeInspection {
  data: 'filled' | 'empty' | 'none';
  count: number;
  /** Running containers with the volume. */
  users: number;
  restored: SwarmVolumeRestore | null;
}

/** Running container that uses a volume. */
export interface SwarmVolumeContainer {
  volumeId: string;
  /** Empty: not started by Swarm. */
  serviceId: string;
  name: string;
}

export interface SwarmVolumeSearch {
  /** Docker volume an earlier deployment used; null: none can exist. */
  name: string | null;
  /** Path of the customer: only this is looked at. */
  path: string | null;
  stack: string;
  volume: string;
  /** Where services mount it. Volumes without a name are found through their containers. */
  users: ReadonlyArray<{ service: string; target: string }>;
}

export interface SwarmFoundData {
  /** Position in the search. */
  index: number;
  /** `docker:<volume>`, `folder:<id>` or `path` (data at the path of the customer). */
  source: string;
  bytes: number;
  /** Containers that use it right now. */
  users: number;
}

export interface SwarmImageFacts {
  /** Reference with the digest that was looked at, if the registry named one. */
  image: string;
  volumes: string[];
}

/** Service that uses a volume, and what else decides where it may run. */
export interface SwarmVolumeUser {
  stack: string;
  service: string;
  target: string;
  constraints: string[];
}

/** Data of an earlier deployment, or a kept volume, that could be taken over. */
export interface SwarmVolumeCandidate {
  itemId: string;
  serverName: string;
  /**
   * `docker:<volume>`, `folder:<id>`, `path` (data at the path of the customer) or `volume:<id>` (kept volume).
   * {@link UNCHECKED_SOURCE}: no data, but a server that could not be searched.
   */
  source: string;
  /** Null: not measured. */
  bytes: number | null;
  /** Kept volume: stack and name it had. */
  name?: string;
  /** `false`: kept data the volume cannot go on with. */
  usable?: false;
}

/** What the customer decided; done by the reconciler, then cleared. */
export type SwarmVolumeDecision =
  /**
   * Start with an empty volume: nothing was found that belongs to it, or the data is gone for good. `itemIds`: the
   * servers the customer was shown; without a directory yet there are none. `unchecked`: servers the customer goes on
   * without although they could not be searched; one that is back before the first start is searched after all.
   */
  | { action: 'start_empty'; itemIds?: string[]; unchecked?: string[] }
  | { action: 'take_over'; itemId: string; source: string; unchecked?: string[] }
  /** Go on with older data on these servers. */
  | { action: 'accept'; itemIds: string[] }
  /** Its data is being deleted: set while the request works on it, and until the last large folder is gone. */
  | { action: 'delete' }
  /** To another server, where the data was restored (or shall start empty). */
  | {
      action: 'move';
      itemId: string;
      data: 'restored' | 'empty';
      /** The customer confirmed that the old server is switched off. */
      serverOff: boolean;
      /** What the customer was shown about the restore. */
      restoredAt?: string | null;
      backupAt?: string | null;
    };

export type SwarmVolumePatch = Partial<
  Omit<ContainerSwarmVolumeEntity, 'id' | 'tenantId' | 'swarmId' | 'swarm' | 'createdAt' | 'updatedAt'>
>;

export type SwarmVolumeCopyPatch = Partial<
  Pick<ContainerSwarmVolumeCopyEntity, 'state' | 'count' | 'used' | 'held' | 'restoredAt' | 'backupAt' | 'seenAt'>
>;

export type SwarmVolumeInput = Pick<
  ContainerSwarmVolumeEntity,
  'swarmId' | 'stackName' | 'key' | 'kind' | 'path' | 'earlierName' | 'perServer' | 'users' | 'itemId' | 'serverName'
> &
  Partial<Pick<ContainerSwarmVolumeEntity, 'decision' | 'state' | 'reason' | 'candidates' | 'fromImage'>>;

/** One volume of a stack that is about to be saved. */
export interface PlannedVolume {
  wanted: StackVolume;
  /** What is saved for it already, or the kept volume it takes over. */
  row: ContainerSwarmVolumeEntity | null;
  itemId: string | null;
  serverName: string | null;
  /** Servers it may be pinned to. */
  servers: string[];
  question: SwarmStackVolumeDto['question'];
  adoptable: ContainerSwarmVolumeEntity[];
}

export interface StackStoragePlan {
  volumes: PlannedVolume[];
  /** Volumes the stack no longer uses. */
  released: ContainerSwarmVolumeEntity[];
  stack: string;
  /** What the plan is based on, compared again when it is saved. */
  basis: string;
}

export interface StackStorageInput {
  stack: string;
  storage: ComposeStorage;
  choices: readonly SwarmStackVolumeChoiceDto[];
}

/** `id` null: a copy that was begun and has no entry yet. */
export type DeletedCopy = Pick<ContainerSwarmVolumeCopyEntity, 'itemId' | 'state'> & { id: string | null };

export type VolumeRow = Pick<
  ContainerSwarmVolumeEntity,
  'id' | 'stackName' | 'key' | 'kind' | 'path' | 'earlierName' | 'users'
>;

export interface HostFailure {
  reason: SwarmVolumeReason | null;
  unreachable: boolean;
  error: string;
}

/** Why data cannot be deleted. */
export interface VolumeKept {
  kept: SwarmVolumeKeptReason;
  /** Container that uses it. */
  user: string | null;
}

/** `deleting`: the folder is out of reach and goes on being deleted on the server. */
export interface VolumeDeletion {
  lastUsedAt: Date | null;
  deleting?: true;
}

type VolumeHostStatus = Map<string, SwarmVolumeStatus> | 'unreachable' | 'no_guard';

/** Volumes of a swarm, their directories, and what the servers said about them in this pass. */
export interface SwarmVolumesView {
  rows: ContainerSwarmVolumeEntity[];
  copies: ContainerSwarmVolumeCopyEntity[];
  /** By server; missing: not asked. */
  status: Map<string, VolumeHostStatus>;
  /** Labels on the servers, as far as this pass changed them. */
  labels: Map<string, Set<string>>;
}

/** Volumes as they can change together with their stack. */
export interface SwarmStorageVolumes {
  listBySwarmId(swarmId: string): Promise<ContainerSwarmVolumeEntity[]>;
  create(params: SwarmVolumeInput): Promise<ContainerSwarmVolumeEntity>;
  patch(id: string, patch: SwarmVolumePatch): Promise<void>;
  /** `false`: its data is being deleted, so nothing was changed. */
  patchKept(id: string, patch: SwarmVolumePatch): Promise<boolean>;
  delete(id: string): Promise<void>;
}

/** Stacks as they can change together with their volumes. */
export interface SwarmStorageStacks {
  create(
    params: Pick<ContainerSwarmStackEntity, 'swarmId' | 'name' | 'composeYaml' | 'envFile' | 'publishedPorts'> &
      Partial<Pick<ContainerSwarmStackEntity, 'ownerModule' | 'ownerRef'>>,
  ): Promise<ContainerSwarmStackEntity>;
  requeue(
    stack: ContainerSwarmStackEntity,
    files?: Pick<ContainerSwarmStackEntity, 'composeYaml' | 'envFile' | 'publishedPorts'>,
  ): Promise<void>;
  markRemoving(stack: ContainerSwarmStackEntity): Promise<void>;
  delete(id: string): Promise<void>;
}

/** Volumes and stacks that change together or not at all. */
export interface SwarmStorageTransaction {
  volumes: SwarmStorageVolumes;
  stacks: SwarmStorageStacks;
}
