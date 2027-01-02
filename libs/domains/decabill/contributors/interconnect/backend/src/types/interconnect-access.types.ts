import type {
  ServiceRecord,
  SubscriptionAddonRecord,
  SubscriptionRecord,
} from '@forepath/decabill/backend/util-contributor-host';

import type { InterconnectCustomerAccess } from './interconnect-model.types';

/** Caller of an Interconnect operation: a customer (`userId`) or an admin / manager (`asAdmin`). */
export interface InterconnectAccessOptions {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

/** What a caller may change (admins: everything). */
export interface InterconnectCustomerState {
  /** Nothing can be changed (`INTERCONNECT_CUSTOMER_ACCESS=read`, or the catalog add-on is inactive). */
  readOnly: boolean;
  /** No service has Interconnect yet: only the networks themselves can be created, edited and deleted. */
  serviceRequired: boolean;
}

/** A service (subscription item) with Interconnect active. */
export interface InterconnectServiceTarget {
  subscription: SubscriptionRecord;
  item: ServiceRecord;
  moduleRow: SubscriptionAddonRecord;
}

/** Catalog add-on settings of Interconnect (admin defaults only; order-time values are never trusted). */
export interface InterconnectAddonConfig {
  customerAccess: InterconnectCustomerAccess;
  uninstallOnDeactivation: boolean;
}
