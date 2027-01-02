import type { NetworkChangeFile, NetworkManagerChangeStatus } from '@decabill/network-manager-api';
import type { ServiceRecord, SubscriptionAddonRecord } from '@forepath/decabill/backend/util-contributor-host';

/** Outcome of one commit-confirm change on the host. */
export type NetworkHostChangeOutcome =
  /** Applied and confirmed through a new connection: the change stays. */
  | 'applied'
  /** Apply failed on the host; the previous state was restored at once. */
  | 'failed'
  /** Applied (or interrupted) but not confirmed: the host restores the previous state by itself. */
  | 'rollback_pending'
  /** The confirmation found the rollback already done. */
  | 'rolled_back'
  /** Another change holds the host lock (another API replica): nothing was touched. */
  | 'busy';

export interface NetworkAccessOptions {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

/** Access-checked service of one request. */
export interface NetworkTarget {
  item: ServiceRecord;
  ownerUserId: string;
  moduleRow: SubscriptionAddonRecord;
}

/** Catalog add-on settings of the module (admin defaults only; order-time values are never trusted). */
export interface NetworkManagerAddonConfig {
  customerAccess: 'read' | 'write';
  rollbackSeconds: number;
  uninstallOnDeactivation: boolean;
}

/** What a change does on the host and in the database (see `runChange`). */
export interface PlannedChange {
  kind: string;
  details: Record<string, unknown>;
  files: NetworkChangeFile[];
  apply: string;
  rollback: string;
  /** No host change (e.g. removing a rule of a backend that is not running). */
  localOnly?: boolean;
  /** No effect on connectivity (rules of a firewall that is off): applied once under the host lock, no rollback. */
  direct?: boolean;
  /** The change script carries secrets (owner files): never kept by the node agent path. */
  sensitive?: boolean;
  audit: { action: string; resourceType: string; resourceId: string };
  /** Persists the Decabill rows; runs only after the change was confirmed. */
  onApplied?: () => Promise<void>;
  /** Nothing to change (module API: desired state reached): no change row, no host work. */
  noop?: boolean;
}

/** How a change ended. The id is `null` when there was nothing to change. */
export interface NetworkChangeOutcome {
  changeId: string | null;
  status: NetworkManagerChangeStatus;
}
