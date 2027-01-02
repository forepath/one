import type { NotificationListener, NotificationsApi } from '@decabill/notifications-api';
import { EVENT_DELIVERY, type EventDelivery } from '@forepath/notification-delivery-api';
import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Inject, Injectable } from '@nestjs/common';

/** Sends every event to the webhooks and tells the listeners of this process. */
@Injectable()
export class NotificationPublisherService implements NotificationsApi {
  constructor(@Inject(EVENT_DELIVERY) private readonly events: EventDelivery) {}

  addListener(listener: NotificationListener): () => void {
    return this.events.addListener(({ type, scopeKey, data, clientId }) => listener(type, scopeKey, data, clientId));
  }

  publish(type: string, data: Record<string, unknown>, userId?: string): void {
    this.events.publish({ type, scopeKey: getTenantIdOrDefault(), clientId: userId, data });
  }

  publishInTenant(tenantId: string | null, type: string, data: Record<string, unknown>, userId?: string): void {
    const payload = { tenantId, ...data };

    if (tenantId) runWithTenantId(tenantId, () => this.publish(type, payload, userId));
    else this.publish(type, payload, userId);
  }
}
