/** What a server in memory has. */
export interface Host {
  id: string;
  subscriptionId: string;
  address: string;
  up: boolean;
  missing: string[];
  ending: boolean;
  member: boolean;
  docker: { state: string; nodeId: string | null; marker: string | null; nftables?: boolean };
  /** Directories of volumes by id. */
  volumes: Map<string, HostVolume>;
  /** What the search for earlier data finds: `<source> <bytes> <users>`. */
  earlier: string[];
  /** Exit code of the next attempt to create a volume. */
  createError?: number;
  /** Exit code of a look at a folder that is being deleted. */
  deletion?: number;
  /** The service ended and its server was deleted. */
  deleted?: boolean;
  /** Answers Decabill, but does not reach the other servers. */
  cut?: boolean;
  /** State of the copy of earlier data. */
  copy?: string;
}

export interface HostVolume {
  data: 'filled' | 'empty' | 'none';
  count: number;
  used: boolean;
  held: boolean;
  /** Docker has another volume with its name. */
  taken?: boolean;
  /** Running containers (of a service Docker does not know any more). */
  users: number;
  /** Note of a restore: `<time> <time of the backup>`. */
  restored?: string;
  /** Exit code when it is to be deleted: check, then the deletion itself. */
  keep?: [number, number];
  /** Seconds since 1970. */
  lastUsed?: number;
}

export interface DockerNode {
  id: string;
  host: Host;
  role: string;
  availability: string;
  tasks: number;
  labels: Set<string>;
  /** Docker counts its vote; only managers have one, and a demoted one may keep it. */
  voter: boolean;
}
