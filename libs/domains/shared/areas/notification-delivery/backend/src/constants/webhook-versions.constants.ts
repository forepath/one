import { version } from '@forepath/shared/backend/util-versions';

import { WebhookEndpointEntity } from '../entities/webhook-endpoint.entity';

/** What an administrator can edit. */
export const WEBHOOK_ENDPOINT_VERSION = version(WebhookEndpointEntity, [
  'name',
  'url',
  'httpMethod',
  'subscribedEvents',
  'enabled',
  'authType',
  'authHeaderName',
  'authValue',
  'clientId',
  'deliveryLogRetentionDays',
  'deliveryLogMaxEntries',
]);
