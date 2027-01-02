import type {
  ContainerExecOptions,
  ContainerExecResult,
  ContainerHostOverview,
  ContainerHostTarget,
  ContainerInventory,
} from './types/container-hosts.types';
import type {
  ContainerActor,
  ContainerProjectOwner,
  OwnedProject,
  OwnedProjectInput,
} from './types/container-projects.types';
import type {
  OwnedStackInfo,
  OwnedStackInput,
  SwarmServiceRuntime,
  SwarmStackVolume,
} from './types/swarm-stacks.types';
import type { SwarmActor, SwarmInfo } from './types/swarms.types';

/** Docker on one server of a customer. */
export interface ContainerHostsApi {
  /**
   * The server of a service. Refuses it with an error for the client when the add-on is not active there or the server
   * cannot be used. Everything below takes a target as it comes from here.
   */
  getTarget(subscriptionId: string, itemId: string): Promise<ContainerHostTarget>;
  /** Runs a script on the server. `input` goes to its standard input. */
  exec(target: ContainerHostTarget, script: string, options?: ContainerExecOptions): Promise<ContainerExecResult>;
  /** Docker networks and resources of the server. Throws when it does not answer. */
  getOverview(target: ContainerHostTarget): Promise<ContainerHostOverview>;
  /** Projects, volumes and swarm services on the server. Throws when Docker or the server does not answer. */
  getInventory(subscriptionId: string, itemId: string): Promise<ContainerInventory>;
  /** For work that nobody waits for: a server that did not answer a moment ago is not asked again during it. */
  inBackground<T>(work: () => T): T;
}

/**
 * Compose projects that another add-on manages. Containers shows them with their owner and refuses its own changes.
 * One of the same name that belongs to somebody else is never touched.
 */
export interface ContainerProjectsApi {
  /** Creates or updates the project. */
  deployOwned(
    target: ContainerHostTarget,
    owner: ContainerProjectOwner,
    input: OwnedProjectInput,
    actor?: ContainerActor,
  ): Promise<void>;
  /** Fine when the project is gone already. */
  removeOwned(
    target: ContainerHostTarget,
    owner: ContainerProjectOwner,
    name: string,
    options: { volumes?: boolean },
    actor?: ContainerActor,
  ): Promise<void>;
  /** The project is on the server, and nobody who owned it exists any more (see `CONTAINER_PROJECT_OWNERS`). */
  isLeftOver(target: ContainerHostTarget, name: string): Promise<boolean>;
  listOwned(itemId: string, ownerModule: string): Promise<OwnedProject[]>;
  /** The service ends and its server goes away: only the records are deleted. */
  deleteOwnedRows(itemId: string, ownerModule: string): Promise<void>;
}

/**
 * Swarms of a customer, and stacks that another add-on manages in them. Stacks go through the same checks as those of
 * customers: local data is pinned to its server, and open questions stay with the customer.
 */
export interface ContainerSwarmsApi {
  /** The swarm, or 404 when it is not one of the customer's. The only method that checks who asks. */
  getSwarm(swarmId: string, actor: SwarmActor): Promise<SwarmInfo>;
  listByUser(userId: string): Promise<SwarmInfo[]>;
  /** Those that still exist. */
  listByIds(swarmIds: readonly string[]): Promise<SwarmInfo[]>;

  /** Refuses what can never work. The answer is the local data of the stack and what has to be decided about it. */
  previewOwned(
    swarmId: string,
    owner: ContainerProjectOwner,
    input: OwnedStackInput,
    actor: SwarmActor,
  ): Promise<SwarmStackVolume[]>;
  /** Fingerprint of the files of a stack, to compare with the one of `OwnedStackInfo`. */
  hashFiles(composeYaml: string, env: string | null | undefined): string;
  /** Saves the stack. It is deployed in the background. */
  deployOwned(
    swarmId: string,
    owner: ContainerProjectOwner,
    input: OwnedStackInput,
    actor: SwarmActor,
  ): Promise<OwnedStackInfo>;
  /** New containers for the services that keep running. */
  restartOwned(swarmId: string, owner: ContainerProjectOwner, name: string, actor: SwarmActor): Promise<void>;
  /** Removed in the background. Its data stays until it is deleted. */
  removeOwned(swarmId: string, owner: ContainerProjectOwner, name: string, actor: SwarmActor): Promise<void>;
  /** Ids of the volumes that the stack leaves behind, to be asked before it is removed. */
  listOwnedVolumes(swarmId: string, owner: ContainerProjectOwner, name: string, actor: SwarmActor): Promise<string[]>;
  findOwnedStack(swarmId: string, owner: ContainerProjectOwner, name: string): Promise<OwnedStackInfo | null>;
  /** Stacks of an add-on in several swarms by the reference of their owner, for lists. */
  listOwnedStacks(swarmIds: readonly string[], ownerModule: string): Promise<Map<string, OwnedStackInfo>>;

  /** Deletes the data of a volume nobody uses. The caller has the customer's confirmation. Fine when it is gone. */
  deleteReleasedVolume(swarmId: string, volumeId: string, actor: SwarmActor): Promise<void>;
  /** Removes a network that came with a stack (`decabill-swarm-*`). `false` while something still uses it. */
  removeNetwork(swarmId: string, network: string): Promise<boolean>;

  /** Services by stack, of every stack or of one. `null` when no manager answers. */
  findRuntime(swarmId: string, stack?: string): Promise<Map<string, SwarmServiceRuntime[]> | null>;
  /** Runs a command in the running container of a service, on whichever server that is. */
  execInService(
    swarmId: string,
    stack: string,
    service: string,
    command: readonly string[],
    options?: { timeoutMs?: number },
  ): Promise<ContainerExecResult>;
}

/** What other areas and contributors may use. Except where it says so, nothing checks who asks. */
export interface ContainerManagerApi {
  readonly hosts: ContainerHostsApi;
  readonly projects: ContainerProjectsApi;
  readonly swarms: ContainerSwarmsApi;
}
