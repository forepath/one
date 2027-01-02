import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';

import type { NOTIFICATION_DELIVERY_SETTINGS } from '../constants/notification-delivery.settings';

export type NotificationDeliverySettings = SettingsOf<typeof NOTIFICATION_DELIVERY_SETTINGS>;
