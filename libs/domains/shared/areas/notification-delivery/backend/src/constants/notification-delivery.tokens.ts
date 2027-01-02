import type {
  EmailAttachments,
  InAppNotices,
  InAppNotificationRecipientResolver,
  InAppViewers,
} from '@forepath/notification-delivery-api';
import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';

export const NOTIFICATION_DELIVERY_OPTIONS = areaToken<ResolvedDeliveryOptions>('notification-delivery', 'options');

/** What the application brings, under the names that its options give. */
export const IN_APP_VIEWERS = areaToken<InAppViewers>('notification-delivery', 'viewers');
export const IN_APP_RECIPIENTS = areaToken<InAppNotificationRecipientResolver>('notification-delivery', 'recipients');
export const IN_APP_NOTICES = areaToken<InAppNotices>('notification-delivery', 'notices');
export const EMAIL_ATTACHMENTS = areaToken<EmailAttachments>('notification-delivery', 'email-attachments');
