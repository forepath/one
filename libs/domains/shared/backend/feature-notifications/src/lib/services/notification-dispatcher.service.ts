import { randomUUID } from 'crypto';

import { EventListeners } from '@forepath/shared/backend/util-contributors';
import { recordSharedCounter } from '@forepath/shared/backend/util-otel';
import { JobEnqueuer } from '@forepath/shared/backend/util-queue';
import { isWebhookSensitiveEventType } from '@forepath/shared/backend/util-webhook';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import {
  NOTIFICATIONS_API_VERSION,
  NOTIFICATIONS_MODULE_OPTIONS,
  WEBHOOK_THROTTLED_EVENT_TYPES,
  getWebhookChatThrottleMs,
} from '../constants/notification.constants';
import type {
  NotificationEventEnvelope,
  NotificationPublishContext,
  WebhookDeliverJobPayload,
} from '../interfaces/notification.interfaces';
import type { NotificationsModuleOptions } from '../interfaces/notifications-module.options';
import { webhookDeliverJob } from '../jobs/webhook-deliver.job';
import { WebhookEndpointsRepository } from '../repositories/webhook-endpoints.repository';

@Injectable()
export class NotificationDispatcherService {
  private readonly logger = new Logger(NotificationDispatcherService.name);

  constructor(
    private readonly endpointsRepository: WebhookEndpointsRepository,
    @Inject(NOTIFICATIONS_MODULE_OPTIONS) private readonly options: NotificationsModuleOptions,
    private readonly jobs: JobEnqueuer,
    @Optional() private readonly listeners?: EventListeners,
  ) {}

  async publish(context: NotificationPublishContext): Promise<void> {
    this.recordEventEmitted(context);
    void this.listeners?.deliver(context);

    const endpoints = await this.endpointsRepository.findMatchingForDispatch(context.scopeKey, context.type);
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

  buildEnvelope(context: NotificationPublishContext): NotificationEventEnvelope {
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

  publishFireAndForget(context: NotificationPublishContext): void {
    void this.publish(context).catch((error: Error) => {
      this.logger.warn(`Failed to publish notification ${context.type}: ${error.message}`);
    });
  }

  /**
   * Generic business event counter, recorded for every published event before endpoint matching
   * (so it counts events even when no webhook is subscribed). Labels are low-cardinality only:
   * app, event type and, in tenant scope mode, the configured tenant id.
   */
  private recordEventEmitted(context: NotificationPublishContext): void {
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
    context: NotificationPublishContext,
    eventId: string,
    endpointId: string,
  ): Array<string | number | undefined> {
    if ((WEBHOOK_THROTTLED_EVENT_TYPES as readonly string[]).includes(context.type)) {
      const bucket = Math.floor(Date.now() / getWebhookChatThrottleMs());

      return [context.type, endpointId, context.clientId ?? 'global', bucket];
    }

    return [eventId, endpointId];
  }
}
