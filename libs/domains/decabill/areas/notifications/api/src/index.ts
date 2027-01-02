import type {
  InAppNotices,
  InAppNotificationRecipientResolver,
  InAppViewers,
} from '@forepath/notification-delivery-api';
import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type { CustomerEmailsApi, NotificationsApi } from './notifications.api';

export const NOTIFICATIONS_API = areaApi<NotificationsApi>('notifications');
/** On the server, inject it with the languages of `util-i18n`. */
export const CUSTOMER_EMAILS = areaApi<CustomerEmailsApi>('notifications', 1, 'customer-emails');
/** What the area `notification-delivery` asks for. */
export const IN_APP_NOTICE_SOURCE = areaApi<InAppNotices>('notifications', 1, 'in-app-notices');
export const IN_APP_RECIPIENT_SOURCE = areaApi<InAppNotificationRecipientResolver>(
  'notifications',
  1,
  'in-app-recipients',
);
export const IN_APP_VIEWER_SOURCE = areaApi<InAppViewers>('notifications', 1, 'in-app-viewers');

export type { CustomerEmailsApi, NotificationsApi } from './notifications.api';
export * from './constants/notification-routing.constants';
export * from './constants/notification-sources.tokens';
export * from './types/customer-emails.types';
export * from './types/event-listener.types';
export * from './types/notices.types';
export * from './types/notification-preferences.types';
export * from './types/notification-routing-form.types';
export * from './types/notification-routing.types';
export * from './types/recipients.types';
export * from './utils/notification-routing-form.utils';
export * from './utils/notification-routing.utils';
