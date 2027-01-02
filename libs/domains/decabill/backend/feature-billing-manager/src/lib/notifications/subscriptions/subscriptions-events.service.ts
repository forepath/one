import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { AddonEntity } from '../../entities/addon.entity';
import type { ServicePlanEntity } from '../../entities/service-plan.entity';
import type { SubscriptionAddonEntity } from '../../entities/subscription-addon.entity';
import type { SubscriptionEntity } from '../../entities/subscription.entity';
import { toIsoString } from '../utils/event-values.utils';

import { toSubscriptionPayload, sanitizeProvisioningErrorMessage } from './subscriptions-event-payloads';
import type {
  SubscriptionsEventType,
  SubscriptionWebhookEventType,
  SubscriptionPlanBillingFields,
  ConfigChangeNotificationContext,
} from './subscriptions-events.types';

@Injectable()
export class SubscriptionsEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: SubscriptionsEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }

  publishSubscription(
    type: SubscriptionWebhookEventType,
    subscription: SubscriptionEntity,
    plan?: SubscriptionPlanBillingFields,
    extras?: { addons?: Array<{ id: string; key: string; name: string; periodPrice?: number }> },
  ): void {
    this.events.publish(
      type,
      {
        ...toSubscriptionPayload(subscription, plan),
        // Add-on period prices are in the subscription currency (`addonsCurrency`, additive; EUR by default).
        ...(extras?.addons && extras.addons.length > 0
          ? { addons: extras.addons, addonsCurrency: subscription.currency || 'EUR' }
          : {}),
      },
      subscription.userId,
    );
  }

  /**
   * Metadata-only SSH access grant webhook. Never include private key material.
   */
  publishSshAccessGranted(params: {
    subscription: SubscriptionEntity;
    itemId: string;
    hostname?: string;
    grantedAt: Date;
  }): void {
    this.events.publish(
      'subscription.ssh_access_granted',
      {
        subscriptionId: params.subscription.id,
        subscriptionNumber: params.subscription.number ?? null,
        itemId: params.itemId,
        hostname: params.hostname ?? null,
        grantedAt: toIsoString(params.grantedAt),
      },
      params.subscription.userId,
    );
  }

  /**
   * Fired when a subscription item finishes cloud provisioning successfully.
   */
  publishSubscriptionProvisioned(params: {
    subscription: SubscriptionEntity;
    plan?: SubscriptionPlanBillingFields;
    itemId: string;
    hostname?: string | null;
    service?: string | null;
    providerReference?: string | null;
    /** Canonical OS image id the server was created from (null for providers without OS image support). */
    osImage?: string | null;
  }): void {
    this.events.publish(
      'subscription.provisioned',
      {
        ...toSubscriptionPayload(params.subscription, params.plan),
        itemId: params.itemId,
        hostname: params.hostname ?? null,
        service: params.service ?? null,
        providerReference: params.providerReference ?? null,
        osImage: params.osImage ?? null,
      },
      params.subscription.userId,
    );
  }

  /**
   * Fired when cloud provisioning fails for a subscription item.
   * Never include secrets from config snapshots. Error text is sanitized for webhooks.
   */
  publishSubscriptionProvisionFailed(params: {
    subscription: SubscriptionEntity;
    plan?: SubscriptionPlanBillingFields;
    itemId: string;
    errorMessage: string;
    providerReference?: string | null;
  }): void {
    this.events.publish(
      'subscription.provision_failed',
      {
        ...toSubscriptionPayload(params.subscription, params.plan),
        itemId: params.itemId,
        errorMessage: sanitizeProvisioningErrorMessage(params.errorMessage),
        providerReference: params.providerReference ?? null,
      },
      params.subscription.userId,
    );
  }

  publishAddon(
    type: 'addon.activated' | 'addon.deactivated' | 'addon.provision_failed' | 'addon.teardown_failed',
    params: {
      subscription: SubscriptionEntity;
      plan: Pick<ServicePlanEntity, 'id' | 'name' | 'billInAdvance' | 'billingIntervalType'>;
      addon: Pick<AddonEntity, 'id' | 'key' | 'name'>;
      subscriptionAddon: Pick<SubscriptionAddonEntity, 'id' | 'status' | 'activatedAt' | 'deactivatedAt'>;
      errorMessage?: string;
    },
  ): void {
    this.events.publish(
      type,
      {
        subscriptionId: params.subscription.id,
        subscriptionNumber: params.subscription.number ?? null,
        planId: params.plan.id,
        planName: params.plan.name,
        billInAdvance: params.plan.billInAdvance,
        billingIntervalType: params.plan.billingIntervalType,
        addonId: params.addon.id,
        addonKey: params.addon.key,
        addonName: params.addon.name,
        subscriptionAddonId: params.subscriptionAddon.id,
        status: params.subscriptionAddon.status,
        activatedAt: toIsoString(params.subscriptionAddon.activatedAt),
        deactivatedAt: toIsoString(params.subscriptionAddon.deactivatedAt),
        ...(params.errorMessage ? { errorMessage: params.errorMessage } : {}),
      },
      params.subscription.userId,
    );
  }

  publishConfigChangeRequested(
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    context: ConfigChangeNotificationContext,
  ): void {
    this.publishConfigChange('subscription.config_change_requested', subscription, plan, context);
  }

  publishConfigChanged(
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    context: ConfigChangeNotificationContext,
  ): void {
    this.publishConfigChange('subscription.config_changed', subscription, plan, context);
  }

  publishConfigChangeFailed(
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    context: ConfigChangeNotificationContext,
  ): void {
    this.publishConfigChange('subscription.config_change_failed', subscription, plan, context);
  }

  publishPeriodCharged(
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    billUntil: Date,
    periodStart: Date,
    periodEnd: Date,
    meterCharges?: Array<Record<string, unknown>>,
  ): void {
    this.events.publish(
      'subscription.period_charged',
      {
        ...toSubscriptionPayload(subscription, plan),
        billUntil: billUntil.toISOString(),
        chargedPeriodStart: periodStart.toISOString(),
        chargedPeriodEnd: periodEnd.toISOString(),
        meterCharges: meterCharges ?? [],
        // Meter charge amounts are in the subscription currency (additive; EUR by default).
        currency: subscription.currency || 'EUR',
      },
      subscription.userId,
    );
  }

  /** Backorders; never the requested config snapshot, provider errors or failure reasons. */
  publishBackorder(
    type: 'backorder.created' | 'backorder.fulfilled' | 'backorder.canceled',
    backorder: { id: string; userId: string; serviceTypeId: string; planId: string; status: string },
    context: { subscriptionId?: string | null } = {},
  ): void {
    this.events.publish(
      type,
      {
        backorderId: backorder.id,
        userId: backorder.userId,
        serviceTypeId: backorder.serviceTypeId,
        planId: backorder.planId,
        status: backorder.status,
        subscriptionId: context.subscriptionId ?? null,
      },
      backorder.userId,
    );
  }

  publishSubscriptionPriceChanged(
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    context: {
      runDate: string;
      productName: string;
      oldNet: number;
      oldTax: number;
      oldTotal: number;
      newNet: number;
      newTax: number;
      newTotal: number;
      /** Currency of the amounts (default: the subscription currency). */
      currency?: string;
    },
  ): void {
    this.events.publish(
      'subscription.price_changed',
      {
        ...toSubscriptionPayload(subscription, plan),
        runDate: context.runDate,
        productName: context.productName,
        oldNet: context.oldNet,
        oldTax: context.oldTax,
        oldTotal: context.oldTotal,
        newNet: context.newNet,
        newTax: context.newTax,
        newTotal: context.newTotal,
        // Amounts are in the subscription currency (EUR unless the subscription was ordered in another currency).
        currency: context.currency || subscription.currency || 'EUR',
      },
      subscription.userId,
    );
  }

  private publishConfigChange(
    type: 'subscription.config_change_requested' | 'subscription.config_changed' | 'subscription.config_change_failed',
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    context: ConfigChangeNotificationContext,
  ): void {
    this.events.publish(
      type,
      {
        ...toSubscriptionPayload(subscription, plan),
        configChangeId: context.configChangeId,
        appliedSteps: context.appliedSteps ?? [],
        billingOutcome: context.billingOutcome ?? null,
        errorCode: context.errorCode ?? null,
      },
      subscription.userId,
    );
  }
}
