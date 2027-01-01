import {
  enqueueUnitJob,
  getTenantIdOrDefault,
  WebhookHttpClient,
  WebhookSignatureService,
} from '@forepath/shared/backend';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';

import {
  ALERT_CHANNEL_PAUSE_AFTER,
  ALERT_CHANNEL_PAUSE_MS,
  ALERT_DELIVERY_JOB_NAME,
  ALERT_DELIVERY_MAX_ATTEMPTS,
  ALERT_DELIVERY_MAX_IN_FLIGHT,
  ALERT_DELIVERY_QUEUE_NAME,
  ALERT_DELIVERY_TIMEOUT_MS,
  ALERT_DELIVERY_TOTAL_TIMEOUT_MS,
  type AlertDeliveryError,
  type AlertDeliveryStatus,
  type AlertMessageKind,
} from '../constants/alert-manager.constants';
import { alertMessagesPerHour } from '../constants/alert-manager.settings';
import type { AlertChannelEntity } from '../entities/alert-channel.entity';
import type { AlertDeliveryEntity, AlertIncidentEntity } from '../entities/alert-incident.entity';
import { AlertChannelsRepository } from '../repositories/alert-channels.repository';
import { AlertDeliveriesRepository, AlertIncidentsRepository } from '../repositories/alert-incidents.repository';
import { isEmailChannel } from '../utils/alert-channel.utils';
import { alertRequestBody, type AlertMessage, type AlertNoticeMessage } from '../utils/alert-message.utils';
import { CustomerShare } from '../utils/customer-share.utils';

import { AlertEmailService } from './alert-email.service';
import { AlertLimitsService } from './alert-limits.service';

const HOUR_MS = 3_600_000;
const STALE_MS = 5 * 60_000;

export interface AlertDeliveryJobPayload {
  tenantId: string;
  deliveryId: string;
  /** Customer whose share of running requests the message needs; missing for emails. */
  shareOf?: string;
  /** How often the message had to wait for the share. */
  waits?: number;
  /** What the add-on says about its notice. Only kept with the job: a message queued again goes without it. */
  message?: AlertNoticeMessage;
}

/** Thrown to let the queue try again; carries no address. */
export class AlertDeliveryRetryError extends Error {}

/** Enough requests of this customer are running: the worker takes the message up again shortly. */
export class AlertDeliveryBusyError extends Error {}

/**
 * Messages to channels. Checks only write them down and queue them; the worker sends each one on its own, so a slow
 * receiver never holds up a check.
 */
@Injectable()
export class AlertDeliveryService {
  private readonly logger = new Logger(AlertDeliveryService.name);
  private readonly http = new WebhookHttpClient();
  private readonly signatures = new WebhookSignatureService();
  /** Slow receivers of one customer never take all places of the worker. */
  private readonly share = new CustomerShare(ALERT_DELIVERY_MAX_IN_FLIGHT);

  constructor(
    private readonly channels: AlertChannelsRepository,
    private readonly deliveries: AlertDeliveriesRepository,
    private readonly incidents: AlertIncidentsRepository,
    private readonly emails: AlertEmailService,
    private readonly limits: AlertLimitsService,
    @InjectQueue(ALERT_DELIVERY_QUEUE_NAME) private readonly queue: Queue,
  ) {}

  /** Queues a message of an alert to the channels of its rule (null: the default channel, empty: none). */
  async queueIncident(
    incident: AlertIncidentEntity,
    kind: Exclude<AlertMessageKind, 'test'>,
    channelIds: string[] | null,
    message?: AlertNoticeMessage,
  ): Promise<void> {
    for (const channel of await this.receivers(incident.userId, channelIds)) {
      if (kind === 'resolved' && !channel.sendResolved) continue;

      await this.queueFor(channel, kind, incident.id, message);
    }
  }

  async queueTest(channel: AlertChannelEntity): Promise<void> {
    await this.queueFor(channel, 'test', null);
  }

  /** Queues open messages again whose job got lost. */
  async requeueStale(now: Date): Promise<void> {
    for (const delivery of await this.deliveries.findStale(new Date(now.getTime() - STALE_MS))) {
      await this.enqueue(delivery.id, delivery.kind, null);
    }
  }

  /** Queue job: sends one message. Throws while another attempt makes sense. */
  async deliver(deliveryId: string, shareOf?: string, message?: AlertNoticeMessage): Promise<void> {
    // Before any query: a customer with slow receivers can have many messages waiting.
    if (shareOf && this.share.isFull(shareOf)) throw new AlertDeliveryBusyError();

    const delivery = await this.deliveries.findById(deliveryId);

    if (!delivery || delivery.status !== 'queued') return;

    const channel = await this.channels.findById(delivery.channelId);

    if (!channel) return;

    const refusal = unusable(channel, delivery.kind);

    if (refusal) {
      await this.finish(delivery, channel, 'skipped', refusal, null);

      return;
    }

    const incident = delivery.incidentId ? await this.incidents.findById(delivery.incidentId) : null;

    if (delivery.kind !== 'test' && !incident) {
      await this.finish(delivery, channel, 'skipped', 'internal', null);

      return;
    }

    const attempts = delivery.attempts + 1;
    const attempt = async () => {
      await this.deliveries.updateQueued(delivery.id, { attempts });

      return await this.send(channel, { ...toMessage(delivery.kind, incident), message }, delivery.id);
    };
    // Emails only go to the email queue.
    const { error, httpStatus } = isEmailChannel(channel.kind)
      ? await attempt()
      : await this.share.run(channel.userId, () => new AlertDeliveryBusyError(), attempt);

    if (!error) {
      await this.finish(delivery, channel, 'sent', null, httpStatus);

      return;
    }

    // Somebody waits for the result of a test and can send another one: it is never repeated.
    const final =
      delivery.kind === 'test' ||
      attempts >= ALERT_DELIVERY_MAX_ATTEMPTS ||
      error === 'address_refused' ||
      error === 'no_address';

    if (final) {
      await this.finish(delivery, channel, 'failed', error, httpStatus);

      return;
    }

    throw new AlertDeliveryRetryError(`Alert message ${delivery.id} was not delivered (${error})`);
  }

  private async receivers(userId: string, channelIds: string[] | null): Promise<AlertChannelEntity[]> {
    if (channelIds?.length === 0) return [];

    const chosen = channelIds ? await this.channels.findOfUser(userId, channelIds) : [];

    if (chosen.length > 0) return chosen;

    await this.channels.ensureLogin(userId);

    return (await this.channels.findByUser(userId)).filter((channel) => channel.isDefault);
  }

  private async queueFor(
    channel: AlertChannelEntity,
    kind: AlertMessageKind,
    incidentId: string | null,
    message?: AlertNoticeMessage,
  ): Promise<void> {
    const refusal =
      unusable(channel, kind) ??
      ((await this.deliveries.countSince(channel.id, new Date(Date.now() - HOUR_MS))) >= alertMessagesPerHour()
        ? 'rate_limited'
        : (await this.limits.takeMessage(channel.userId))
          ? null
          : 'rate_limited');
    const delivery = await this.deliveries.create({
      channelId: channel.id,
      incidentId,
      kind,
      status: refusal ? 'skipped' : 'queued',
      error: refusal,
      finishedAt: refusal ? new Date() : null,
    });

    if (refusal) {
      await this.channels.update(channel.id, { lastStatus: 'skipped', lastError: refusal });

      return;
    }

    await this.enqueue(delivery.id, kind, isEmailChannel(channel.kind) ? null : channel.userId, message);
  }

  /** A queue that is down must not fail the check: the maintenance job queues the message again. */
  private async enqueue(
    deliveryId: string,
    kind: AlertMessageKind,
    shareOf: string | null,
    message?: AlertNoticeMessage,
  ): Promise<void> {
    try {
      await enqueueUnitJob<AlertDeliveryJobPayload>({
        queue: this.queue,
        jobName: ALERT_DELIVERY_JOB_NAME,
        payload: {
          tenantId: getTenantIdOrDefault(),
          deliveryId,
          ...(shareOf ? { shareOf } : {}),
          ...(message ? { message } : {}),
        },
        jobIdNamespace: 'alert-delivery',
        jobIdParts: [deliveryId],
        opts: {
          attempts: kind === 'test' ? 1 : ALERT_DELIVERY_MAX_ATTEMPTS,
          backoff: { type: 'exponential', delay: 20_000 },
        },
      });
    } catch (error) {
      this.logger.warn(`Queueing alert message ${deliveryId} failed: ${(error as Error).message}`);
    }
  }

  private async send(
    channel: AlertChannelEntity,
    message: AlertMessage,
    deliveryId: string,
  ): Promise<{ error: AlertDeliveryError | null; httpStatus: number | null }> {
    try {
      const language = await this.emails.language(channel.userId);

      if (isEmailChannel(channel.kind)) {
        const to =
          channel.kind === 'login_email'
            ? await this.emails.loginEmail(channel.userId)
            : (channel.target.email ?? null);

        if (!to) return { error: 'no_address', httpStatus: null };

        await this.emails.sendMessage(to, message, language, deliveryId);

        return { error: null, httpStatus: null };
      }

      if (!channel.target.url) return { error: 'no_address', httpStatus: null };

      const kind = channel.kind as Parameters<typeof alertRequestBody>[0];
      const body = alertRequestBody(kind, message, language);
      const result = await this.http.deliver({
        url: channel.target.url,
        method: 'POST',
        timeoutMs: ALERT_DELIVERY_TIMEOUT_MS,
        // Nothing is sent after this: a repeated attempt never overlaps with a late one.
        signal: AbortSignal.timeout(ALERT_DELIVERY_TOTAL_TIMEOUT_MS),
        auth: { authType: 'none' },
        body,
        headers: channel.target.signingSecret
          ? {
              'Forepath-Signature': this.signatures.sign(JSON.stringify(body), channel.target.signingSecret),
              'Forepath-Event-Id': deliveryId,
            }
          : {},
      });

      return {
        error: result.success ? null : deliveryErrorOf(result.httpStatus ?? null, result.errorMessage),
        httpStatus: result.httpStatus ?? null,
      };
    } catch (error) {
      this.logger.warn(`Alert message ${deliveryId} failed: ${(error as Error).message}`);

      return { error: 'internal', httpStatus: null };
    }
  }

  private async finish(
    delivery: AlertDeliveryEntity,
    channel: AlertChannelEntity,
    status: Exclude<AlertDeliveryStatus, 'queued'>,
    error: AlertDeliveryError | null,
    httpStatus: number | null,
  ): Promise<void> {
    const now = new Date();

    if (!(await this.deliveries.updateQueued(delivery.id, { status, error, httpStatus, finishedAt: now }))) return;

    await this.channels.update(channel.id, {
      lastStatus: status,
      lastError: error,
      ...(status === 'sent' ? { lastSentAt: now, failureCount: 0, pausedUntil: null } : {}),
    });

    // An error of the receiver's server counts like no answer.
    if (status === 'failed' && (error === 'timeout' || error === 'unreachable' || (httpStatus ?? 0) >= 500)) {
      await this.channels.countFailure(
        channel.id,
        ALERT_CHANNEL_PAUSE_AFTER,
        new Date(now.getTime() + ALERT_CHANNEL_PAUSE_MS),
      );
    }
  }
}

/** A switched off or paused channel can still be tested; a test that arrives ends the pause. */
function unusable(channel: AlertChannelEntity, kind: AlertMessageKind): AlertDeliveryError | null {
  if (!channel.confirmedAt) return 'channel_unconfirmed';

  if (kind === 'test') return null;

  if (!channel.enabled) return 'channel_disabled';

  return channel.pausedUntil && channel.pausedUntil.getTime() > Date.now() ? 'channel_paused' : null;
}

/** Fixed codes: answers and network details of the receiver are not shown. */
function deliveryErrorOf(httpStatus: number | null, message: string | undefined): AlertDeliveryError {
  if (httpStatus) return 'rejected';

  if (message?.includes('timed out')) return 'timeout';

  return message?.startsWith('Webhook URL') && !message.includes('could not be resolved')
    ? 'address_refused'
    : 'unreachable';
}

function toMessage(kind: AlertMessageKind, incident: AlertIncidentEntity | null): AlertMessage {
  return {
    kind,
    incidentId: incident?.id ?? null,
    ruleName: incident?.ruleName ?? '',
    ruleNameDe: incident?.ruleNameDe ?? null,
    severity: incident?.severity ?? 'info',
    serviceName: incident?.serviceName ?? '',
    subscriptionId: incident?.subscriptionId ?? null,
    itemId: incident?.subscriptionItemId ?? null,
    value: incident?.value ?? null,
    threshold: incident?.threshold ?? null,
    unit: incident?.unit ?? null,
    startedAt: incident?.startedAt ?? new Date(),
    resolvedAt: kind === 'resolved' ? (incident?.resolvedAt ?? null) : null,
  };
}
