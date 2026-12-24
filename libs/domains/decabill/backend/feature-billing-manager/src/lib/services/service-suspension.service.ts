import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { incrementCounter } from '@forepath/shared/backend/util-otel/metrics';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import {
  CustomerCloudCredentialsService,
  resolveItemCredentials,
} from '../cloud-accounts/services/customer-cloud-credentials.service';
import {
  ProvisioningStatus,
  ServiceSuspensionSource,
  SubscriptionItemEntity,
} from '../entities/subscription-item.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { resolveItemProvider } from '../utils/provider-selection.utils';
import { isLiveAccessibleSubscriptionStatus } from '../utils/subscription-live-access.utils';

import { BillingAuditLogService } from './billing-audit-log.service';
import type { ProviderSuspensionState } from './provider-module-registry.service';
import { ProvisioningDispatchService } from './provisioning-dispatch.service';

export const SUSPENSION_REASON_MAX_LENGTH = 500;

/** Message customers get for any action on a suspended service. */
export const SUSPENDED_SERVICE_MESSAGE = 'This service is suspended. Please contact support.';

export const SUSPENDED_CUSTOMER_ORDER_MESSAGE =
  'New orders are not possible while one of your services is suspended. Please contact support.';

export interface SuspendServiceParams {
  subscriptionId: string;
  itemId: string;
  source: ServiceSuspensionSource;
  reason?: string | null;
  actorUserId?: string | null;
}

export interface SuspensionResult {
  itemId: string;
  suspended: boolean;
  /** Whether the provider powered the service off / on (false: the provider has no suspension hooks). */
  providerApplied: boolean;
}

/**
 * Suspends and unsuspends deployed services (subscription items). A suspension blocks every customer action on the
 * service (power, rename, SSH key, configuration changes, cancellation, container manager); admins keep full access.
 * Servers are powered off through the provider's `suspendServer` hook and their original power state is restored on
 * unsuspend. Sources: `admin` (manual, e.g. abuse; never lifted automatically) and `dunning` (lifted when the
 * customer's dunning clears).
 */
@Injectable()
export class ServiceSuspensionService {
  private readonly logger = new Logger(ServiceSuspensionService.name);

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly provisioningDispatchService: ProvisioningDispatchService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly auditLog: BillingAuditLogService,
    @Optional() private readonly cloudCredentials?: CustomerCloudCredentialsService,
  ) {}

  /** Customer paths: rejects actions on a suspended service. */
  async assertItemNotSuspended(subscriptionId: string, itemId: string): Promise<void> {
    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (item?.suspendedAt) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }
  }

  /** Customer paths: rejects subscription-level actions (cancel, withdraw, resume, config change) while suspended. */
  async assertSubscriptionNotSuspended(subscriptionId: string): Promise<void> {
    if (await this.subscriptionItemsRepository.hasSuspendedItem(subscriptionId)) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }
  }

  /** Customer order paths without a subscription yet (backorder retries): rejected while any service is suspended. */
  async assertCustomerHasNoSuspendedService(userId: string): Promise<void> {
    const items = await this.subscriptionItemsRepository.findLiveProvisionedByUserId(userId);

    if (items.some((item) => !!item.suspendedAt)) {
      throw new ForbiddenException(SUSPENDED_CUSTOMER_ORDER_MESSAGE);
    }
  }

  async suspend(params: SuspendServiceParams): Promise<SuspensionResult> {
    const { item, ownerUserId } = await this.loadItem(params.subscriptionId, params.itemId);
    const reason = this.normalizeReason(params.reason);

    // Services in the customer's own cloud account: no manual suspension (incl. taking over a dunning suspension).
    // Automated suspensions (dunning) still apply.
    if (params.source === ServiceSuspensionSource.ADMIN && item.customerCloudAccountId) {
      throw new BadRequestException({
        message: 'Services running in a customer cloud account cannot be suspended manually',
        code: 'customer_cloud_manual_suspension',
      });
    }

    if (item.suspendedAt) {
      // An admin taking over a dunning suspension keeps the service off but stops automatic lifting.
      if (params.source === ServiceSuspensionSource.ADMIN && item.suspensionSource !== ServiceSuspensionSource.ADMIN) {
        await this.subscriptionItemsRepository.updateSuspension(item.id, {
          suspendedAt: item.suspendedAt,
          suspensionSource: ServiceSuspensionSource.ADMIN,
          suspensionReason: reason ?? item.suspensionReason ?? null,
          suspendedByUserId: params.actorUserId ?? null,
          suspensionState: item.suspensionState ?? null,
        });
        await this.audit('subscription.service.suspend', item, ownerUserId, params.actorUserId, {
          takenOverFrom: item.suspensionSource,
        });

        return { itemId: item.id, suspended: true, providerApplied: false };
      }

      if (params.source === ServiceSuspensionSource.ADMIN) {
        throw new BadRequestException('Service is already suspended');
      }

      return { itemId: item.id, suspended: true, providerApplied: false };
    }

    const suspendedAt = new Date();

    if (
      !(await this.subscriptionItemsRepository.claimSuspension(item.id, {
        suspendedAt,
        source: params.source,
        reason,
        actorUserId: params.actorUserId ?? null,
      }))
    ) {
      // Suspended concurrently: handle it like an existing suspension (admin takeover or no-op).
      return await this.suspend(params);
    }

    const provider = resolveItemProvider(item);
    let state: ProviderSuspensionState = {};
    let providerApplied = false;

    if (provider && item.providerReference && this.provisioningDispatchService.supportsSuspension(provider)) {
      try {
        state = await this.provisioningDispatchService.suspendServer(
          provider,
          item.providerReference,
          await resolveItemCredentials(this.cloudCredentials, item, provider),
        );
        providerApplied = true;
      } catch (error) {
        const message = (error as Error).message;

        await this.subscriptionItemsRepository.clearSuspension(item.id, suspendedAt);
        this.logger.warn(`Suspending service ${item.id} at provider ${provider} failed: ${message}`);
        await this.audit('subscription.service.suspend', item, ownerUserId, params.actorUserId, {
          failed: true,
          error: message.slice(0, 300),
        });

        throw new BadRequestException(`The provider could not suspend the service: ${message}`);
      }
    }

    await this.subscriptionItemsRepository.setSuspensionState(item.id, suspendedAt, state);
    this.billingNotificationPublisher.publish(
      'subscription.service.suspended',
      { subscriptionId: item.subscriptionId, itemId: item.id, source: params.source, suspendedAt },
      ownerUserId,
    );
    await this.audit('subscription.service.suspend', item, ownerUserId, params.actorUserId, {
      source: params.source,
      reason,
      providerApplied,
      wasRunning: state.wasRunning ?? null,
    });
    incrementCounter('forepath.decabill', 'decabill.services.suspended', {
      tenant_id: getTenantIdOrDefault(),
      source: params.source,
    });

    return { itemId: item.id, suspended: true, providerApplied };
  }

  /**
   * Lifts a suspension. With `onlySource`, only a suspension of that source is lifted (dunning never lifts an admin
   * suspension).
   */
  async unsuspend(params: {
    subscriptionId: string;
    itemId: string;
    actorUserId?: string | null;
    onlySource?: ServiceSuspensionSource;
  }): Promise<SuspensionResult> {
    const { item, ownerUserId } = await this.loadItem(params.subscriptionId, params.itemId, { allowEnded: true });

    if (!item.suspendedAt) {
      if (params.onlySource) {
        return { itemId: item.id, suspended: false, providerApplied: false };
      }

      throw new BadRequestException('Service is not suspended');
    }

    if (params.onlySource && item.suspensionSource !== params.onlySource) {
      return { itemId: item.id, suspended: true, providerApplied: false };
    }

    const provider = resolveItemProvider(item);
    let providerApplied = false;
    const subscription = item.subscription;
    const live = subscription ? isLiveAccessibleSubscriptionStatus(subscription.status) : false;

    if (live && provider && item.providerReference && this.provisioningDispatchService.supportsSuspension(provider)) {
      try {
        await this.provisioningDispatchService.unsuspendServer(
          provider,
          item.providerReference,
          (item.suspensionState ?? {}) as ProviderSuspensionState,
          await resolveItemCredentials(this.cloudCredentials, item, provider),
        );
        providerApplied = true;
      } catch (error) {
        const message = (error as Error).message;

        this.logger.warn(`Unsuspending service ${item.id} at provider ${provider} failed: ${message}`);
        await this.audit('subscription.service.unsuspend', item, ownerUserId, params.actorUserId, {
          failed: true,
          error: message.slice(0, 300),
        });

        throw new BadRequestException(`The provider could not restore the service: ${message}`);
      }
    }

    await this.subscriptionItemsRepository.clearSuspension(item.id, new Date(item.suspendedAt));
    this.billingNotificationPublisher.publish(
      'subscription.service.unsuspended',
      { subscriptionId: item.subscriptionId, itemId: item.id, source: item.suspensionSource },
      ownerUserId,
    );
    await this.audit('subscription.service.unsuspend', item, ownerUserId, params.actorUserId, {
      source: item.suspensionSource,
      providerApplied,
    });

    return { itemId: item.id, suspended: false, providerApplied };
  }

  /** Suspends all deployed services of a customer (dunning). Failures are logged; returns the number suspended. */
  async suspendCustomerForDunning(
    userId: string,
    reason: string,
    options: { createdAfter?: Date | null } = {},
  ): Promise<number> {
    const items = await this.subscriptionItemsRepository.findLiveProvisionedByUserId(userId);
    const after = options.createdAfter?.getTime();
    let count = 0;

    for (const item of items.filter(
      (candidate) => !candidate.suspendedAt && (after === undefined || new Date(candidate.createdAt).getTime() > after),
    )) {
      try {
        await this.suspend({
          subscriptionId: item.subscriptionId,
          itemId: item.id,
          source: ServiceSuspensionSource.DUNNING,
          reason,
        });
        count++;
      } catch (error) {
        this.logger.warn(`Dunning suspension of service ${item.id} failed: ${(error as Error).message}`);
      }
    }

    return count;
  }

  /** Lifts the dunning suspensions of a customer (admin suspensions stay). Returns the number lifted. */
  async liftDunningSuspensions(userId: string): Promise<number> {
    const items = await this.subscriptionItemsRepository.findLiveProvisionedByUserId(userId);
    let count = 0;

    for (const item of items.filter((candidate) => candidate.suspensionSource === ServiceSuspensionSource.DUNNING)) {
      try {
        const result = await this.unsuspend({
          subscriptionId: item.subscriptionId,
          itemId: item.id,
          onlySource: ServiceSuspensionSource.DUNNING,
        });

        if (!result.suspended) {
          count++;
        }
      } catch (error) {
        this.logger.warn(`Lifting dunning suspension of service ${item.id} failed: ${(error as Error).message}`);
      }
    }

    return count;
  }

  private async loadItem(
    subscriptionId: string,
    itemId: string,
    options: { allowEnded?: boolean } = {},
  ): Promise<{ item: SubscriptionItemEntity; ownerUserId: string }> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!options.allowEnded && !isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!options.allowEnded && item.provisioningStatus !== ProvisioningStatus.ACTIVE) {
      throw new BadRequestException('Only deployed services can be suspended');
    }

    item.subscription = item.subscription ?? subscription;

    return { item, ownerUserId: subscription.userId };
  }

  private normalizeReason(reason: string | null | undefined): string | null {
    // eslint-disable-next-line no-control-regex
    const trimmed = (reason ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();

    return trimmed ? trimmed.slice(0, SUSPENSION_REASON_MAX_LENGTH) : null;
  }

  private async audit(
    process: string,
    item: SubscriptionItemEntity,
    ownerUserId: string,
    actorUserId: string | null | undefined,
    context: Record<string, unknown>,
  ): Promise<void> {
    await this.auditLog.log({
      process,
      level: context['failed'] ? 'warn' : 'info',
      message:
        process === 'subscription.service.suspend'
          ? context['failed']
            ? 'Service suspension failed'
            : 'Service suspended'
          : context['failed']
            ? 'Lifting the service suspension failed'
            : 'Service unsuspended',
      userId: ownerUserId,
      correlationId: item.id,
      context: { subscriptionId: item.subscriptionId, itemId: item.id, actorUserId: actorUserId ?? null, ...context },
    });
  }
}
