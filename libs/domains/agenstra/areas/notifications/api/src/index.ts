import type {
  InAppNotices,
  InAppNotificationRecipientResolver,
  InAppViewers,
} from '@forepath/notification-delivery-api';
import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type { AgenstraEventsApi, ProviderNoticesApi } from './notifications.api';

export const AGENSTRA_EVENTS = areaApi<AgenstraEventsApi>('notifications');
/** On the server, inject it with `ProviderNotifySink` of the host API. */
export const PROVIDER_NOTICES = areaApi<ProviderNoticesApi>('notifications', 1, 'provider-notices');
/** What the area `notification-delivery` asks for. */
export const IN_APP_NOTICE_SOURCE = areaApi<InAppNotices>('notifications', 1, 'in-app-notices');
export const IN_APP_RECIPIENT_SOURCE = areaApi<InAppNotificationRecipientResolver>(
  'notifications',
  1,
  'in-app-recipients',
);
export const IN_APP_VIEWER_SOURCE = areaApi<InAppViewers>('notifications', 1, 'in-app-viewers');

export type { AgenstraEventsApi, ProviderNoticesApi } from './notifications.api';
export * from './constants/notification-sources.tokens';
export * from './constants/provider-labels.constants';
export * from './constants/provider-notices.constants';
export * from './types/agenstra-events.types';
export * from './types/console-sessions.types';
export * from './types/notice-rules.types';
export * from './utils/event-dates.utils';
export * from './utils/notice-data.utils';
