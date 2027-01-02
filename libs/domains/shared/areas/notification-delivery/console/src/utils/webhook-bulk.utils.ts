import type { Webhook } from '@forepath/notification-delivery-api';
import { firstValueFrom } from 'rxjs';

import type { WebhooksService } from '../services/webhooks.service';
import type { WebhookBulkKind } from '../types/webhooks.types';

/** What a bulk action does with one webhook. */
export function createBulkRun(
  webhooks: Pick<WebhooksService, 'delete' | 'test' | 'update'>,
  kind: WebhookBulkKind,
): (webhook: Webhook) => Promise<unknown> {
  if (kind === 'delete') return ({ id }) => firstValueFrom(webhooks.delete(id));

  if (kind === 'test') {
    return async ({ id }) => {
      const { success, errorMessage, httpStatus } = await firstValueFrom(webhooks.test(id));
      const reason = errorMessage || (httpStatus ? `HTTP ${httpStatus}` : '');

      if (!success) {
        throw new Error(reason || $localize`:@@featureNotifications-testFailed:Test delivery failed.`);
      }
    };
  }

  return ({ id, version }) => firstValueFrom(webhooks.update(id, { enabled: kind === 'enable' }, version));
}
