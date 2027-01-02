import type { AgenstraEvent, AgenstraEventListener, AgenstraEventsApi } from '@agenstra/notifications-api';
import { EVENT_DELIVERY, type EventDelivery, INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { Inject, Injectable } from '@nestjs/common';

/** Sends every event to the webhooks and the consoles, and tells the listeners of this process. */
@Injectable()
export class AgenstraEventsService implements AgenstraEventsApi {
  constructor(@Inject(EVENT_DELIVERY) private readonly events: EventDelivery) {}

  addListener(listener: AgenstraEventListener): () => void {
    return this.events.addListener(({ type, clientId, data }) => listener(type, clientId, data));
  }

  publish(type: string, { clientId, data }: AgenstraEvent): void {
    this.events.publish({ type, scopeKey: INSTANCE_SCOPE_KEY, clientId, data });
  }
}
