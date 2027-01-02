import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type { EmailDelivery } from '../types/email-delivery.types';
import type { EventDelivery } from '../types/event-delivery.types';
import type { InAppDelivery } from '../types/in-app-delivery.types';

/** Scope of applications without tenants. */
export const INSTANCE_SCOPE_KEY = 'instance';

export const EVENT_DELIVERY = areaApi<EventDelivery>('notification-delivery', 1, 'events');
export const EMAIL_DELIVERY = areaApi<EmailDelivery>('notification-delivery', 1, 'emails');
export const IN_APP_DELIVERY = areaApi<InAppDelivery>('notification-delivery', 1, 'in-app');
