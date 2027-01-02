import type { ServiceRecord, SubscriptionRecord } from '@forepath/decabill/backend/util-contributor-host';

/** Who calls: the owning customer (`userId`) or an admin; `actorUserId` is recorded. */
export interface BackupActor {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

export interface BackupServiceContext {
  subscription: SubscriptionRecord;
  item: ServiceRecord;
  ownerUserId: string;
  serviceName: string;
  modules: { containerManager: boolean; applicationStore: boolean };
}

export interface BackupHostExecOptions {
  purpose?: string;
  timeoutMs?: number;
  mode?: 'interactive' | 'durable';
  /** stdin (credentials): never logged, purged from stored agent operations. */
  input?: string;
  waitForSshMs?: number;
}

/** The add-on on one service. */
export interface BackupAddonContext {
  subscriptionId: string;
  subscriptionItemId?: string;
  addonId: string;
}

/** What is written down about a change. Never secrets in `context`. */
export interface BackupAuditAction {
  resourceType: 'target' | 'plan' | 'backup' | 'restore' | 'recovery_kit';
  action: string;
  resourceId: string;
  subscriptionId?: string;
  itemId?: string;
  context?: Record<string, unknown>;
}
