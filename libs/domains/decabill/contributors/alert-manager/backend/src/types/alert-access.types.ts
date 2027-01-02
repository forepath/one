import type {
  ServiceRecord,
  SubscriptionAddonRecord,
  SubscriptionRecord,
} from '@forepath/decabill/backend/util-contributor-host';

/** Who calls: the owning customer (`userId`) or an admin; `actorUserId` is recorded. */
export interface AlertActor {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

export interface AlertServiceContext {
  subscription: SubscriptionRecord;
  item: ServiceRecord;
  ownerUserId: string;
  serviceName: string;
  /** Active add-ons of the service. */
  addons: SubscriptionAddonRecord[];
}
