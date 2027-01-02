import { defineJobTarget } from '@forepath/shared/backend/util-queue';

import type { AlertDeliveryJobPayload } from '../types/alert-delivery.types';

import { ALERT_DELIVERY_MAX_ATTEMPTS } from './alert-manager.constants';

/** Own queue: receivers belong to customers and may never answer. */
export const alertDeliveryTarget = defineJobTarget<AlertDeliveryJobPayload>({
  name: 'alert-delivery',
  queue: 'alerts',
  id: ({ deliveryId }) => ['alert-delivery', deliveryId],
  attempts: ALERT_DELIVERY_MAX_ATTEMPTS,
  backoff: '20s',
});
