import type { ComposeStorage, ComposeVariables } from './compose-storage.types';

/** Limits of one container of a service; null: no limit. */
export interface ContainerLimits {
  cpus: number | null;
  memoryBytes: number | null;
  pids: number | null;
}

export interface ComposeServiceLimits extends ContainerLimits {
  service: string;
  /** Containers the service runs (1 without a number in the file). */
  replicas: number;
  /** A value uses a variable or cannot be read: change it in the file. */
  dynamic: boolean;
}

export type ComposeLimitsInput = Record<string, ContainerLimits>;

/** Published ports `from` to `to` of one protocol. */
export interface PublishedPortRange {
  protocol: 'tcp' | 'udp';
  from: number;
  to: number;
}

/**
 * What Docker ignores or cannot do in a swarm (`build`, `container_name`, …) and what services with local data should
 * know: `stop_first` (never two containers at once), `short_grace` (little time to stop), `unlocked_volume` (pinned,
 * but its driver cannot be locked on the server).
 */
export interface StackHint {
  code: 'ignored_option' | 'build_unsupported' | 'stop_first' | 'short_grace' | 'unlocked_volume';
  service: string;
  value: string;
}

export interface ComposeInspection {
  limits: ComposeServiceLimits[];
  hints: StackHint[];
}

/** Everything a stack is checked for before it is saved: one look at the file. */
export interface ComposeCheck extends ComposeInspection {
  /** Sets labels that are reserved for add-ons. */
  reserved: boolean;
  /** Joins or declares a network that belongs to an add-on. */
  moduleNetwork: string | null;
  ports: PublishedPortRange[];
  storage: ComposeStorage;
}

export interface ComposeCheckInput {
  envText: string;
  env: ComposeVariables;
  portLimit: number;
}

export interface ComposeJobOwner {
  /** Customer the file belongs to: one job of a customer runs at a time, and customers take turns. */
  customer: string;
  /** No user waits: the job may wait longer and always gets a place, but no better turn. */
  background?: boolean;
}
