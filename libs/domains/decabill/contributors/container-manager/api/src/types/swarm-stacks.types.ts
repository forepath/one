/** `blocked`: a volume waits for its server or for a decision. The running version stays as it is. */
export type SwarmStackState = 'pending' | 'deploying' | 'deployed' | 'blocked' | 'failed' | 'removing';

/** What the customer chose for one volume of a stack with local data. */
export interface SwarmStackVolumeChoice {
  /** Name of the volume in the file, or its path on the server. */
  key: string;
  /** Server it is pinned to. Without it, one is chosen. */
  itemId?: string;
  /** Kept volume whose data continues under this name. */
  volumeId?: string;
  /** Uses no kept volume. */
  startEmpty?: boolean;
  /** Global services: every server has data of its own. */
  perServer?: boolean;
}

export interface OwnedStackInput {
  name: string;
  composeYaml: string;
  env?: string;
  volumes?: SwarmStackVolumeChoice[];
}

/** One volume of a stack with local data, as it would be saved. */
export interface SwarmStackVolume {
  key: string;
  kind: 'volume' | 'bind' | 'device' | 'plugin';
  path: string | null;
  fromImage: boolean;
  perServer: boolean;
  services: string[];
  isNew: boolean;
  /** Its data is on the server already. */
  fixed: boolean;
  itemId: string | null;
  serverName: string | null;
  /** Servers that can be chosen. */
  servers: string[];
  /** `renamed`: kept data may belong to it. `per_server`: separate data on every server has to be confirmed. */
  question: 'renamed' | 'per_server' | null;
  /** `usable` is `false` when the volume cannot go on with this data. `startEmpty` confirms that it starts without. */
  kept: Array<{ volumeId: string; stack: string | null; key: string; serverName: string | null; usable: boolean }>;
}

export interface OwnedStackInfo {
  id: string;
  state: SwarmStackState;
  error: string | null;
  /** Raised with every save: tells the result of an earlier deploy from the one waited for. */
  revision: number;
  /** Volumes that wait for a decision of the customer. */
  openVolumes: number;
  /** Names of servers that could not be searched for earlier data of these volumes, for example because they are off. */
  uncheckedServers: string[];
  /** Of its files, see `swarms.hashFiles`. Tells whether a deployment was saved before a process stopped. */
  contentHash: string;
}

/** Service of a stack as Docker counts it. */
export interface SwarmServiceRuntime {
  service: string;
  /** Running tasks on servers that answer. Docker itself also counts those on a server that is lost. */
  running: number;
  /** Tasks Docker still takes for running, on servers it has lost, or has not heard of since its leader changed. */
  lost: { down: number; unknown: number };
  wanted: number;
  /** One-time service: it has completed. `null` for a service that keeps running. */
  completed: boolean | null;
  /** Docker is still replacing containers. */
  updating: boolean;
  /** Ids of the running tasks. */
  tasks: string[];
  /** Last failure of a task. */
  error: string | null;
  /** Ids of the tasks that ended with an error of their own, as far as Docker remembers them. */
  failures: string[];
  /** It runs, but only just again: it ended with an error more than once in the last minutes. */
  unsteady: boolean;
}
