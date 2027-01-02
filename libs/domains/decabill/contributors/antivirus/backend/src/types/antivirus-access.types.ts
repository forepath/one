import { type SubscriptionRecord } from '@forepath/decabill/backend/util-contributor-host';
import { type ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { type SubscriptionAddonRecord } from '@forepath/decabill/backend/util-contributor-host';

export interface AntivirusAccessOptions {
  userId?: string;
  asAdmin?: boolean;
  /** Admin user acting on a service (audit). */
  actorUserId?: string;
}

export interface AntivirusAccess {
  subscription: SubscriptionRecord;
  item: ServiceRecord;
  addonRow: SubscriptionAddonRecord;
}
