import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { resolveItemProvider } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import {
  CustomerCloudCredentialsService,
  resolveItemCredentials,
} from '../../cloud-accounts/services/customer-cloud-credentials.service';
import type { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionStatus, type SubscriptionEntity } from '../../entities/subscription.entity';
import { SubscriptionsEventsService } from '../../notifications/subscriptions/subscriptions-events.service';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';
import { ProvisioningDispatchService } from '../../services/provisioning-dispatch.service';
import {
  SERVER_TEARDOWN_CLAIM_MS,
  SERVER_TEARDOWN_ERROR_MAX_LENGTH,
  SERVER_TEARDOWN_NOTIFY_ATTEMPT,
  SERVER_TEARDOWN_RETRY_BATCH,
  serverTeardownBackoffMs,
} from '../constants/server-teardown.constants';

type TeardownSubscription = Pick<SubscriptionEntity, 'id' | 'number' | 'userId'>;

export interface DueServerTeardown {
  tenantId: string;
  subscriptionId: string;
  itemId: string;
}

/**
 * Deletes servers of ended services on the platform's provider accounts. The subscription ends whether or not the
 * provider answers; a server that could not be deleted keeps costing money, so the deletion is retried until it
 * succeeds or an admin marks the server as deleted. Servers in customer cloud accounts are not handled here (they are
 * left to the customer, see `SubscriptionTeardownService`).
 */
@Injectable()
export class ServerTeardownService {
  private readonly logger = new Logger(ServerTeardownService.name);

  constructor(
    private readonly items: SubscriptionItemsRepository,
    private readonly subscriptions: SubscriptionsRepository,
    private readonly provisioning: ProvisioningDispatchService,
    private readonly notifications: SubscriptionsEventsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Optional() private readonly cloudCredentials?: CustomerCloudCredentialsService,
  ) {}

  /** Deletes the server; a failure is recorded for the retry job. Resolves the error text, or `null` when deleted. */
  async deleteServer(subscription: TeardownSubscription, item: SubscriptionItemEntity): Promise<string | null> {
    const providerReference = item.providerReference;

    if (!providerReference) return null;

    const provider = resolveItemProvider(item);

    try {
      if (!provider) throw new Error('The provider of the server is unknown');

      const credentials = await resolveItemCredentials(this.cloudCredentials, item, provider);

      await this.provisioning.deprovision(provider, providerReference, credentials);
    } catch (error) {
      return await this.recordFailure(subscription, item, provider, providerReference, error);
    }

    await this.finish(subscription, item, provider, providerReference, 'deleted');

    return null;
  }

  /** Coordinator job (all tenants): deletes the servers whose next attempt is due. */
  findDue(now = new Date()): Promise<DueServerTeardown[]> {
    return this.items.findDueServerTeardowns(now, SERVER_TEARDOWN_RETRY_BATCH);
  }

  /** Deletes one due server, unless another worker took it. A failure plans the next try. */
  async retry(due: DueServerTeardown, now = new Date()): Promise<void> {
    const until = new Date(now.getTime() + SERVER_TEARDOWN_CLAIM_MS);

    if (!(await this.items.claimServerTeardown(due.itemId, now, until))) return;

    const { subscription, item } = await this.load(due.subscriptionId, due.itemId);

    await this.deleteServer(subscription, item);
  }

  /** Admin action: tries the deletion right away. */
  async retryNow(subscriptionId: string, itemId: string, actorUserId: string): Promise<void> {
    const { subscription, item } = await this.loadLeftover(subscriptionId, itemId);
    const error = await this.deleteServer(subscription, item);

    await this.audit('subscription.service.deletion_retried', 'Deletion of a leftover server retried', item, {
      subscriptionId,
      actorUserId,
      deleted: error === null,
    });

    if (error !== null) {
      throw new BadRequestException(error);
    }
  }

  /** Admin action: the server is already gone (e.g. deleted at the provider); ends the retries without a provider call. */
  async markDeleted(subscriptionId: string, itemId: string, actorUserId: string): Promise<void> {
    const { subscription, item } = await this.loadLeftover(subscriptionId, itemId);
    const providerReference = item.providerReference as string;

    await this.finish(subscription, item, resolveItemProvider(item), providerReference, 'marked_deleted');
    await this.audit('subscription.service.marked_deleted', 'Leftover server marked as deleted', item, {
      subscriptionId,
      actorUserId,
      providerReference,
    });
  }

  private async load(
    subscriptionId: string,
    itemId: string,
  ): Promise<{ subscription: SubscriptionEntity; item: SubscriptionItemEntity }> {
    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);
    const item = await this.items.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      throw new NotFoundException('Subscription item not found');
    }

    return { subscription, item };
  }

  /** Only servers of ended subscriptions on platform accounts; never a server that is still in use. */
  private async loadLeftover(subscriptionId: string, itemId: string) {
    const loaded = await this.load(subscriptionId, itemId);

    if (
      loaded.subscription.status !== SubscriptionStatus.CANCELED ||
      !loaded.item.providerReference ||
      loaded.item.customerCloudAccountId
    ) {
      throw new BadRequestException('The service has no leftover server');
    }

    return loaded;
  }

  private async recordFailure(
    subscription: TeardownSubscription,
    item: SubscriptionItemEntity,
    provider: string | null,
    providerReference: string,
    cause: unknown,
  ): Promise<string | null> {
    const message = ((cause as Error)?.message || String(cause)).slice(0, SERVER_TEARDOWN_ERROR_MAX_LENGTH);
    const now = new Date();
    const attempts = (item.teardownAttempts ?? 0) + 1;

    this.logger.warn(
      `Failed to delete server ${providerReference} of subscription ${subscription.id} (attempt ${attempts}): ${message}`,
    );

    const recorded = await this.items.recordServerTeardownFailure(item.id, providerReference, {
      attempts,
      failedAt: item.teardownFailedAt ?? now,
      nextAt: new Date(now.getTime() + serverTeardownBackoffMs(attempts)),
      error: message,
    });

    // Another attempt removed the server meanwhile: this one only failed because it was already gone.
    if (!recorded) return null;

    if (attempts === SERVER_TEARDOWN_NOTIFY_ATTEMPT) {
      this.notifications.publish(
        'subscription.service.deletion_failed',
        { ...this.payload(subscription, item, provider, providerReference), attempts },
        subscription.userId,
      );
    }

    return message;
  }

  private async finish(
    subscription: TeardownSubscription,
    item: SubscriptionItemEntity,
    provider: string | null,
    providerReference: string,
    resolution: 'deleted' | 'marked_deleted',
  ): Promise<void> {
    if (!(await this.items.completeServerTeardown(item.id, providerReference))) return;

    this.notifications.publish(
      'subscription.service.removed',
      { subscriptionId: subscription.id, itemId: item.id },
      subscription.userId,
    );

    if ((item.teardownAttempts ?? 0) >= SERVER_TEARDOWN_NOTIFY_ATTEMPT) {
      this.notifications.publish(
        'subscription.service.deletion_resolved',
        { ...this.payload(subscription, item, provider, providerReference), resolution },
        subscription.userId,
      );
    }
  }

  private payload(
    subscription: TeardownSubscription,
    item: SubscriptionItemEntity,
    provider: string | null,
    providerReference: string,
  ): Record<string, unknown> {
    return {
      subscriptionId: subscription.id,
      subscriptionNumber: subscription.number,
      itemId: item.id,
      providerId: provider,
      providerReference,
    };
  }

  private async audit(
    process: string,
    message: string,
    item: SubscriptionItemEntity,
    context: Record<string, unknown>,
  ): Promise<void> {
    await this.auditLog.log({
      process,
      level: 'warn',
      message,
      userId: item.subscription?.userId,
      correlationId: `server-teardown:${item.id}`,
      context: { itemId: item.id, ...context },
    });
  }
}
