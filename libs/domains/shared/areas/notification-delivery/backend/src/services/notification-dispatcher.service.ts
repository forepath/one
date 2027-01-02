import { randomUUID } from 'crypto';

import type { EventDelivery, PublishedEvent, PublishedEventListener } from '@forepath/notification-delivery-api';
import { EventListeners } from '@forepath/shared/backend/util-contributors';
import { recordSharedCounter } from '@forepath/shared/backend/util-otel';
import { JobEnqueuer } from '@forepath/shared/backend/util-queue';
import { isWebhookSensitiveEventType } from '@forepath/shared/backend/util-webhook';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { NOTIFICATIONS_API_VERSION, WEBHOOK_THROTTLED_EVENT_TYPES } from '../constants/notification-delivery.constants';
import { NOTIFICATION_DELIVERY_SETTINGS } from '../constants/notification-delivery.settings';
import { NOTIFICATION_DELIVERY_OPTIONS } from '../constants/notification-delivery.tokens';
import { webhookDeliverJob } from '../jobs/webhook-deliver.job';
import { WebhookEndpointsRepository } from '../repositories/webhook-endpoints.repository';
import type { NotificationEventEnvelope, WebhookDeliverJobPayload } from '../types/delivery.types';
import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';
import type { NotificationDeliverySettings } from '../types/notification-delivery-settings.types';

@Injectable()
export class NotificationDispatcherService implements EventDelivery {
  private readonly logger = new Logger(NotificationDispatcherService.name);
  private readonly observers = new Set<PublishedEventListener>();

  constructor(
    private readonly endpointsRepository: WebhookEndpointsRepository,
    @Inject(NOTIFICATION_DELIVERY_OPTIONS) private readonly options: ResolvedDeliveryOptions,
    private readonly jobs: JobEnqueuer,
    @Inject(NOTIFICATION_DELIVERY_SETTINGS.token) private readonly settings: NotificationDeliverySettings,
    @Optional() private readonly listeners?: EventListeners,
  ) {}

  publish(event: PublishedEvent): void {
    void this.dispatch(event).catch((error: Error) => {
      this.logger.warn(`Failed to publish notification ${event.type}: ${error.message}`);
    });

    for (const listener of this.observers) {
      try {
        listener(event);
      } catch {
        // A listener never stops an event.
      }
    }
  }

  addListener(listener: PublishedEventListener): () => void {
    this.observers.add(listener);

    return () => this.observers.delete(listener);
  }

  /** Queues the event for every webhook that wants it. */
  async dispatch(context: PublishedEvent): Promise<void> {
    this.recordEventEmitted(context);
    void this.listeners?.deliver(context);

    const endpoints = await this.endpointsRepository.listForDispatch(context.scopeKey, context.type);
    // Defence in depth: sensitive payloads never go out as GET query strings, even if a stored subscription predates
    // the policy (the policy is otherwise only enforced when an endpoint is saved).
    const sensitive = isWebhookSensitiveEventType(context.type);
    const matching = endpoints.filter(
      (endpoint) =>
        this.matchesClientFilter(endpoint.clientId, context.clientId) &&
        !(sensitive && String(endpoint.httpMethod).toUpperCase() === 'GET'),
    );

    if (matching.length === 0) {
      return;
    }

    const envelope = this.buildEnvelope(context);

    await Promise.all(
      matching.map(async (endpoint) => {
        const payload: WebhookDeliverJobPayload = {
          endpointId: endpoint.id,
          eventId: envelope.id,
          eventType: context.type,
          scopeKey: context.scopeKey,
          clientId: context.clientId,
          envelope,
          attempt: 1,
        };

        await this.jobs.enqueue(webhookDeliverJob, payload, {
          id: ['webhook', ...this.buildJobIdParts(context, envelope.id, endpoint.id)],
        });

        recordSharedCounter('notifications.events.published_total', {
          channel: 'webhook',
          event_type: context.type,
          ...(this.options.applicationId ? { app: this.options.applicationId } : {}),
        });
      }),
    );
  }

  buildEnvelope(context: PublishedEvent): NotificationEventEnvelope {
    const tenantId = this.options.scopeMode === 'tenant_id' ? context.scopeKey : null;

    return {
      id: randomUUID(),
      object: 'event',
      type: context.type,
      created: new Date().toISOString(),
      api_version: NOTIFICATIONS_API_VERSION,
      application: this.options.applicationId,
      tenant_id: tenantId,
      client_id: context.clientId ?? null,
      data: {
        object: context.data,
      },
    };
  }

  /**
   * Generic business event counter, recorded for every published event before endpoint matching
   * (so it counts events even when no webhook is subscribed). Labels are low-cardinality only:
   * app, event type and, in tenant scope mode, the configured tenant id.
   */
  private recordEventEmitted(context: PublishedEvent): void {
    recordSharedCounter('notifications.events.emitted_total', {
      app: this.options.applicationId || 'unknown',
      event_type: context.type,
      ...(this.options.scopeMode === 'tenant_id' && context.scopeKey ? { tenant_id: context.scopeKey } : {}),
    });
  }

  private matchesClientFilter(endpointClientId: string | null | undefined, eventClientId: string | undefined): boolean {
    if (!endpointClientId) {
      return true;
    }

    return !!eventClientId && endpointClientId === eventClientId;
  }

  private buildJobIdParts(
    context: PublishedEvent,
    eventId: string,
    endpointId: string,
  ): Array<string | number | undefined> {
    if ((WEBHOOK_THROTTLED_EVENT_TYPES as readonly string[]).includes(context.type)) {
      const bucket = Math.floor(Date.now() / this.settings.chatThrottleMs);

      return [context.type, endpointId, context.clientId ?? 'global', bucket];
    }

    return [eventId, endpointId];
  }
}
