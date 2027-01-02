import type { ServiceRecord, SubscriptionRecord } from '@forepath/decabill/backend/util-contributor-host';

export interface UpdateManagerAccessOptions {
  userId?: string;
  asAdmin?: boolean;
  /** Admin user acting on a service (audit). */
  actorUserId?: string;
}

export interface UpdateManagerAccess {
  subscription: SubscriptionRecord;
  item: ServiceRecord;
}

/** What somebody did, for the audit log and the webhook. */
export interface UpdateManagerActionTarget {
  action: string;
  resourceType: string;
  resourceId: string;
  manager?: string;
  packageCount?: number;
}
