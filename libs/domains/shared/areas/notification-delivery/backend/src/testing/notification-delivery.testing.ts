import { NOTIFICATION_DELIVERY_SETTINGS } from '../constants/notification-delivery.settings';
import type { NotificationDeliverySettings } from '../types/notification-delivery-settings.types';

/** The defaults, as far as a test does not say otherwise. */
export const deliverySettings = (
  changed: Partial<NotificationDeliverySettings> = {},
): NotificationDeliverySettings => ({
  ...NOTIFICATION_DELIVERY_SETTINGS.values,
  ...changed,
});
