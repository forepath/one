import { OUTPUT_LANGUAGE, type OutputLanguageApi } from '@decabill/platform-api';
import {
  CUSTOMER_CLOUD_TEARDOWN_MAX_ATTEMPTS,
  isDomainProvider,
  resolveItemProvider as resolveSubscriptionItemProvider,
} from '@forepath/decabill/backend/util-contributor-host';
import { openPositionCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { CustomerCloudAccountNoticesService } from '../cloud-accounts/services/customer-cloud-account-notices.service';
import {
  CustomerCloudCredentialsService,
  resolveItemCredentials,
} from '../cloud-accounts/services/customer-cloud-credentials.service';
import { HostnameReservationService } from '../dns/services/hostname-reservation.service';
import { LeasedHostnameDnsService } from '../dns/services/leased-hostname-dns.service';
import { ServiceHostnameDnsService } from '../dns/services/service-hostname-dns.service';
import { BillingIntervalType } from '../entities/service-plan.entity';
import type { SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { type SubscriptionEntity, SubscriptionStatus } from '../entities/subscription.entity';
import { NodeAgentAdminService } from '../node-agents/services/node-agent-admin.service';
import { SubscriptionsEmailsService } from '../notifications/subscriptions/subscriptions-emails.service';
import { SubscriptionsEventsService } from '../notifications/subscriptions/subscriptions-events.service';
import { OpenPositionsRepository } from '../repositories/open-positions.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { ScriptDeliveryService } from '../servers/services/script-delivery.service';
import { SubscriptionShippingService } from '../shipping/services/subscription-shipping.service';
import { SubscriptionShopService } from '../shop/services/subscription-shop.service';
import { ServerTeardownService } from '../subscriptions/services/server-teardown.service';
import { customerLineLanguage, lineText } from '../utils/line-text.util';

import { AddonLifecycleService } from './addon-lifecycle.service';
import { CustomerBillingLockService } from './customer-billing-lock.service';
import { ProvisioningDispatchService } from './provisioning-dispatch.service';
import { SubscriptionChargePeriodService } from './subscription-charge-period.service';
import { WithdrawalRefundService } from './withdrawal-refund.service';

export interface TeardownOptions {
  withdrawn?: boolean;
  skipOpenPosition?: boolean;
  billUntil?: Date;
}

@Injectable()
export class SubscriptionTeardownService {
  private readonly logger = new Logger(SubscriptionTeardownService.name);

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly provisioningDispatchService: ProvisioningDispatchService,
    private readonly openPositionsRepository: OpenPositionsRepository,
    private readonly hostnameReservationService: HostnameReservationService,
    private readonly serviceHostnameDnsService: ServiceHostnameDnsService,
    private readonly withdrawalRefundService: WithdrawalRefundService,
    private readonly billingNotificationPublisher: SubscriptionsEventsService,
    private readonly billingEmailPublisher: SubscriptionsEmailsService,
    private readonly addonLifecycleService: AddonLifecycleService,
    private readonly serverTeardown: ServerTeardownService,
    private readonly chargePeriods: SubscriptionChargePeriodService,
    @Optional() private readonly subscriptionShop?: SubscriptionShopService,
    @Optional() private readonly subscriptionShipping?: SubscriptionShippingService,
    @Optional() private readonly scriptDeliveryService?: ScriptDeliveryService,
    @Optional() private readonly nodeAgentAdmin?: NodeAgentAdminService,
    @Optional() @Inject(OUTPUT_LANGUAGE) private readonly languages?: OutputLanguageApi,
    @Optional() private readonly leasedHostnameDns?: LeasedHostnameDnsService,
    @Optional() private readonly cloudCredentials?: CustomerCloudCredentialsService,
    @Optional() private readonly cloudAccountNotices?: CustomerCloudAccountNoticesService,
    @Optional() private readonly billingLock?: CustomerBillingLockService,
  ) {}

  /**
   * Completes a queued statutory withdrawal: applies the prorated refund when the
   * subscription was provisioned within the withdrawal period, then tears down the
   * instance. The withdrawal timestamp and phase are read from the subscription so the
   * refund proration matches the moment the customer withdrew, not when the job runs.
   */
  async processWithdrawal(subscriptionId: string): Promise<void> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
    const withdrawnAt = subscription.withdrawnAt ?? new Date();
    const billInAdvance = plan.billInAdvance === true || plan.billingIntervalType === BillingIntervalType.ONCE;

    // Shipping of the goods is refunded (dropped before it is billed, credited once billed).
    await this.exclusively(
      subscription,
      async () => await this.subscriptionShipping?.refundOnWithdrawal(subscription, plan, withdrawnAt),
    );

    // Setup fees come back in full, also of plans billed afterwards.
    await this.exclusively(
      subscription,
      async () => await this.withdrawalRefundService.refundSetupFees(subscription, withdrawnAt),
    );

    if (billInAdvance) {
      await this.exclusively(subscription, async () => {
        const unbilled = await this.openPositionsRepository.findUnbilledPeriodCharges(subscription.id);

        if (unbilled.length > 0) {
          // Case B (also covers unprovisioned advance): shrink prepaid debt to the used window.
          // Prefer this over crediting an older invoice from a prior period.
          await this.openPositionsRepository.limitUnbilledPeriodCharges(subscription.id, withdrawnAt);
        } else {
          // Case A: current period already invoiced, partial credit on the billable invoice. A service that was never
          // delivered was not used at all, and one-time plans have no unused time: the whole price is given back.
          await this.withdrawalRefundService.applyProvisionedWithdrawalRefund(
            subscription,
            withdrawnAt,
            subscription.withdrawPhase === 'unprovisioned' || plan.billingIntervalType === BillingIntervalType.ONCE,
          );
        }
      });
    }

    await this.teardownImmediate(subscriptionId, {
      withdrawn: true,
      billUntil: withdrawnAt,
      skipOpenPosition:
        subscription.withdrawPhase === 'unprovisioned' ||
        (billInAdvance && subscription.withdrawPhase === 'withdrawal_period'),
    });
  }

  /**
   * Completes a queued admin instant cancel: prepaid plans settle like statutory
   * withdrawal advance cases; arrear plans bill used time via teardown open position.
   */
  async processInstantCancel(subscriptionId: string): Promise<void> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
    const cutoff = subscription.instantCanceledAt ?? new Date();
    const billInAdvance = plan.billInAdvance === true;

    if (billInAdvance) {
      await this.exclusively(subscription, async () => {
        const unbilled = await this.openPositionsRepository.findUnbilledPeriodCharges(subscription.id);

        if (unbilled.length > 0) {
          await this.openPositionsRepository.limitUnbilledPeriodCharges(subscription.id, cutoff);
        } else {
          await this.withdrawalRefundService.applyProvisionedWithdrawalRefund(subscription, cutoff);
        }
      });

      await this.teardownImmediate(subscriptionId, {
        withdrawn: false,
        billUntil: cutoff,
        skipOpenPosition: true,
      });

      return;
    }

    await this.teardownImmediate(subscriptionId, {
      withdrawn: false,
      billUntil: cutoff,
      skipOpenPosition: false,
    });
  }

  async teardownImmediate(subscriptionId: string, options: TeardownOptions = {}): Promise<void> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
    const items = await this.subscriptionItemsRepository.findBySubscription(subscription.id);

    this.logger.log(`Tearing down subscription ${subscription.id} with ${items.length} item(s)`);

    const billUntil = options.billUntil ?? new Date();

    // Before anything is removed: when the charge cannot be recorded, the job fails and runs again from the start.
    // One-time plans are charged once, at their start; running periods up to the end of the subscription.
    if (!options.skipOpenPosition && plan.billingIntervalType !== BillingIntervalType.ONCE) {
      await this.exclusively(
        subscription,
        async () => await this.recordFinalCharge(subscription, billUntil, options.withdrawn === true),
      );
    }

    const providerByItemId = new Map<string, string>();

    for (const item of items) {
      const provider = this.resolveItemProvider(item);

      if (provider) {
        providerByItemId.set(item.id, provider);
      }
    }

    await this.addonLifecycleService.teardownForSubscription({
      subscription,
      plan,
      items,
      providerByItemId,
    });

    for (const item of items) {
      if (item.hostname) {
        try {
          await this.serviceHostnameDnsService.deleteHostnameRecord(item);
        } catch (error) {
          this.logger.warn(
            `Failed to remove DNS record for ${item.hostname} (subscription ${subscription.id}): ${(error as Error).message}`,
          );
        }

        try {
          await this.hostnameReservationService.releaseHostname(item.id);
        } catch (error) {
          this.logger.warn(`Failed to release hostname for item ${item.id}: ${(error as Error).message}`);
        }
      }

      // Labels add-ons leased for the service (e.g. web addresses of applications) and their records; modules
      // normally clean up in their own teardown, this catches what they left.
      await this.releaseLeasedLabels(item.id, subscription.id);

      // A removed service never fetches its cloud-init payload anymore (never throws).
      await this.scriptDeliveryService?.wipeForItem(item.id);
      // Its node agent is refused from now on, open operations are canceled (never throws).
      await this.nodeAgentAdmin?.revokeForItem(item.id, 'Service removed');

      const provider = this.resolveItemProvider(item);

      // Domains are never deleted at the registrar: they expire (see the Domain add-on).
      if (isDomainProvider(provider)) continue;

      if (item.providerReference && provider && item.serviceType && item.customerCloudAccountId) {
        await this.deprovisionInCustomerCloud(subscription, item, provider);
      } else if (item.providerReference && item.serviceType && !item.customerCloudAccountId) {
        // A failed deletion never blocks the end of the subscription: it is recorded and retried by a job.
        await this.serverTeardown
          .deleteServer(subscription, item)
          .catch((error: unknown) =>
            this.logger.error(
              `Could not record the failed deletion of server ${item.providerReference} (subscription ${subscription.id}): ${(error as Error).message}`,
            ),
          );
      }
    }

    const canceled = await this.subscriptionsRepository.update(subscription.id, {
      status: SubscriptionStatus.CANCELED,
      ...(options.withdrawn ? { withdrawnAt: billUntil } : {}),
    });

    this.billingNotificationPublisher.publishSubscription('subscription.canceled', canceled, plan);
    // Open lendings become due for return; paid goods still ship unless the customer withdrew (refunded).
    await this.subscriptionShop?.onEnded(canceled, { releaseAll: options.withdrawn === true });

    if (options.withdrawn) {
      await this.billingEmailPublisher.publishSubscriptionWithdrawn(canceled, plan.name);
    } else {
      await this.billingEmailPublisher.publishSubscriptionCanceled(canceled, plan.name);
    }
  }

  /** No invoice of the customer is created meanwhile: it could charge what is being given back. */
  private async exclusively(subscription: SubscriptionEntity, settle: () => Promise<void>): Promise<void> {
    await (this.billingLock ? this.billingLock.run(subscription.userId, settle) : settle());
  }

  /** Charges the time up to the end of the subscription; nothing when it is charged already (repeated job). */
  private async recordFinalCharge(
    subscription: SubscriptionEntity,
    billUntil: Date,
    withdrawn: boolean,
  ): Promise<void> {
    const billFrom = await this.chargePeriods.nextChargeStart(subscription);

    if (billUntil <= billFrom) {
      return;
    }

    // The position's text is printed on the customer's next invoice: in the customer's language.
    const language = await customerLineLanguage(this.languages, subscription.userId);

    await this.openPositionsRepository.create({
      subscriptionId: subscription.id,
      userId: subscription.userId,
      description: lineText(language, withdrawn ? 'subscriptionWithdrawn' : 'subscriptionNumbered', {
        number: subscription.number,
      }),
      billFrom,
      billUntil,
      skipIfNoBillableAmount: true,
      ...openPositionCurrency(subscription.currency),
    });
  }

  /**
   * Deletes the server of a service that runs in the customer's own cloud account. The account's credentials may be
   * revoked meanwhile: up to `CUSTOMER_CLOUD_TEARDOWN_MAX_ATTEMPTS` tries (short backoff), then the subscription ends
   * anyway and the server is left in the customer's cloud (customer and staff are notified; it is their account).
   */
  private async deprovisionInCustomerCloud(
    subscription: { id: string; number: string; userId: string },
    item: SubscriptionItemEntity,
    provider: string,
  ): Promise<void> {
    let lastError: unknown;
    let attempts = item.customerCloudTeardownAttempts ?? 0;

    for (let attempt = 0; attempt < CUSTOMER_CLOUD_TEARDOWN_MAX_ATTEMPTS; attempt += 1) {
      try {
        const credentials = await resolveItemCredentials(this.cloudCredentials, item, provider);

        await this.provisioningDispatchService.deprovision(provider, item.providerReference!, credentials);
        await this.subscriptionItemsRepository.clearProviderReference(item.id);
        this.billingNotificationPublisher.publish(
          'subscription.service.removed',
          { subscriptionId: subscription.id, itemId: item.id },
          subscription.userId,
        );

        return;
      } catch (error) {
        lastError = error;
        attempts += 1;
        await this.subscriptionItemsRepository
          .recordCustomerCloudTeardownFailure(item.id, attempts)
          .catch(() => undefined);

        if (attempt < CUSTOMER_CLOUD_TEARDOWN_MAX_ATTEMPTS - 1) {
          await new Promise((resolve) => setTimeout(resolve, this.customerCloudTeardownBackoffMs * (attempt + 1)));
        }
      }
    }

    this.logger.warn(
      `Failed to delete server ${item.providerReference} in customer cloud account ${item.customerCloudAccountId} ` +
        `(subscription ${subscription.id}); left in the customer's cloud: ${(lastError as Error)?.message ?? lastError}`,
    );
    await this.subscriptionItemsRepository.markLeftInCustomerCloud(item.id, new Date()).catch(() => undefined);
    this.billingNotificationPublisher.publish(
      'subscription.service.left_in_customer_cloud',
      {
        subscriptionId: subscription.id,
        subscriptionNumber: subscription.number,
        itemId: item.id,
        customerCloudAccountId: item.customerCloudAccountId,
        providerReference: item.providerReference,
      },
      subscription.userId,
    );
    await this.cloudAccountNotices?.serverLeftInCustomerCloud(subscription, item).catch(() => undefined);
  }

  /** Backoff between customer cloud teardown attempts (ms × attempt); tests set it to 0. */
  customerCloudTeardownBackoffMs = 5_000;

  private resolveItemProvider(item: {
    configSnapshot?: Record<string, unknown> | null;
    serviceType?: { provider?: string | null; allowedProviders?: string[] | null } | null;
  }): string | null {
    return resolveSubscriptionItemProvider(item);
  }

  private async releaseLeasedLabels(itemId: string, subscriptionId: string): Promise<void> {
    let leases: Awaited<ReturnType<HostnameReservationService['listLeases']>> = [];

    try {
      leases = await this.hostnameReservationService.listLeases(itemId);
    } catch (error) {
      this.logger.warn(`Failed to list leased labels of item ${itemId}: ${(error as Error).message}`);

      return;
    }

    for (const lease of leases) {
      try {
        await this.leasedHostnameDns?.unpublish(lease);
        await this.hostnameReservationService.releaseLease(lease.id);
      } catch (error) {
        this.logger.warn(
          `Failed to release leased label ${lease.hostname} (subscription ${subscriptionId}): ${(error as Error).message}`,
        );
      }
    }
  }
}
