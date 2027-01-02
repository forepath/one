/** CPU, memory and process limits of one container; null: no limit. */
export interface ResourceLimits {
  cpus: number | null;
  memoryBytes: number | null;
  pids: number | null;
}

/** Limits as they are typed; empty: no limit. */
export interface ResourceLimitsRow {
  name: string;
  /** Extra text beside the name, e.g. the current usage. */
  note?: string | null;
  /** Cannot be changed here. */
  locked?: boolean;
  cpus: string;
  /** MiB. */
  memory: string;
  pids: string;
}

/** What a server has and what the limits of its containers add up to. */
export interface HostResources {
  memoryBytes: number;
  limitedMemoryBytes: number;
}
