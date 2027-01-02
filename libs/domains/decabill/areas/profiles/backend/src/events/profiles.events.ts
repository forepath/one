import { type EventDefinition, event } from '@forepath/shared/backend/util-contributors';
import type { Type } from '@nestjs/common';

import { ROUTING_NOTICE_EMAIL } from '../constants/routing-notice-email.constants';
import {
  AccountCustomDataPayload,
  AccountTrustLevelPayload,
  CustomerProfilePayload,
  CustomerReferencePayload,
  EmployeeProfilePayload,
  RoutingChangedPayload,
  SupplierCustomDataPayload,
  SupplierProfilePayload,
  SupplierTrustLevelPayload,
} from '../dto/profile-events.dto';

/** Only an email. Other systems hear of the change through `customer_profile.updated`. */
export const ROUTING_CHANGED_EVENT = 'customer_profile.notification_routing_changed';

interface Payloads {
  profile: Type<object>;
  customData: Type<object>;
  trust: Type<object>;
}

const profileEvents = (kind: string, scope: string, { profile, customData, trust }: Payloads): EventDefinition[] => [
  ...['created', 'updated', 'deleted'].map((change) =>
    event(`${kind}_profile.${change}`, { payload: profile, scope, webhook: true }),
  ),
  ...['added', 'updated', 'deleted'].map((change) =>
    event(`${kind}_profile.custom_data_${change}`, { payload: customData, scope, webhook: true }),
  ),
  event(`${kind}_trust.level_changed`, { payload: trust, scope, webhook: true }),
];

export const PROFILE_EVENTS = [
  ...profileEvents('customer', 'customer_profile:read', {
    profile: CustomerProfilePayload,
    customData: AccountCustomDataPayload,
    trust: AccountTrustLevelPayload,
  }),
  event(ROUTING_CHANGED_EVENT, {
    payload: RoutingChangedPayload,
    scope: 'customer_profile:read',
    webhook: false,
    email: ROUTING_NOTICE_EMAIL,
  }),
  ...profileEvents('supplier', 'supplier_profile:admin', {
    profile: SupplierProfilePayload,
    customData: SupplierCustomDataPayload,
    trust: SupplierTrustLevelPayload,
  }),
  ...profileEvents('employee', 'employee_profile:admin', {
    profile: EmployeeProfilePayload,
    customData: AccountCustomDataPayload,
    trust: AccountTrustLevelPayload,
  }),
  ...['created', 'updated', 'deleted'].map((change) =>
    event(`customer_reference.${change}`, {
      payload: CustomerReferencePayload,
      scope: 'references:read',
      webhook: true,
    }),
  ),
];
