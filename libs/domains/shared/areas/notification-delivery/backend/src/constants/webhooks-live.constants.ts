import { NOTIFICATION_DELIVERY_AREA } from '@forepath/notification-delivery-api';
import { live, liveEntity } from '@forepath/shared/backend/util-live';

import { WebhookEndpointEntity } from '../entities/webhook-endpoint.entity';
import { WebhooksLiveAccess } from '../guards/webhooks-live.access';

/** New, changed and deleted webhooks, and those that fail. */
export const WEBHOOKS_LIVE = live(NOTIFICATION_DELIVERY_AREA, {
  access: WebhooksLiveAccess,
  scope: 'webhooks:admin',
  entities: [liveEntity(WebhookEndpointEntity)],
});
