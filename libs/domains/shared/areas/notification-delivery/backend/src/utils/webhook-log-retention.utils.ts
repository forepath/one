import type { NotificationDeliverySettings } from '../types/notification-delivery-settings.types';
import type {
  WebhookDeliveryLogRetentionPolicy,
  WebhookDeliveryLogRetentionSource,
} from '../types/webhook-log-retention.types';

export function resolveWebhookDeliveryLogRetentionPolicy(
  endpoint: WebhookDeliveryLogRetentionSource,
  settings: Pick<NotificationDeliverySettings, 'logRetentionDays' | 'logMaxEntries'>,
): WebhookDeliveryLogRetentionPolicy {
  return {
    retentionDays: endpoint.deliveryLogRetentionDays ?? settings.logRetentionDays,
    maxEntries: endpoint.deliveryLogMaxEntries ?? settings.logMaxEntries,
  };
}

export function resolveRetentionCutoff(retentionDays: number, now = Date.now()): Date {
  return new Date(now - retentionDays * 24 * 60 * 60 * 1000);
}
