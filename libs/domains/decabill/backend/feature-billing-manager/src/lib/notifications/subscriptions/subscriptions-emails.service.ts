import { CUSTOMER_EMAILS, type CustomerEmailsApi, type CustomerEmail } from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import type { SubscriptionEntity } from '../../entities/subscription.entity';
import { BILLING_MESSAGES } from '../../i18n/billing-messages';
import type { LanguageCarrier } from '../../services/billing-output-language.service';

import { SUBSCRIPTIONS_EMAIL_ROUTING } from './subscriptions-emails.constants';
import type { PriceChangeEmail, SubscriptionCreatedEmailOptions } from './subscriptions-emails.types';

type SubscriptionEmailEvent = keyof typeof SUBSCRIPTIONS_EMAIL_ROUTING;

const HOUR_MS = 60 * 60 * 1000;
const numberContext = ({ number }: SubscriptionEntity): { subscriptionNumber?: string } =>
  number ? { subscriptionNumber: number } : {};

@Injectable()
export class SubscriptionsEmailsService {
  constructor(@Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>) {}

  /** The next period or charge is near. Without a date the email says "soon". `false` when no email was queued. */
  async publishRenewalReminder(
    subscription: SubscriptionEntity,
    planName: string,
    renewalDate: Date | string | null | undefined,
    options?: { billInAdvance?: boolean; periodEndDate?: Date | string | null },
  ): Promise<boolean> {
    return await this.send(
      subscription,
      'subscription.renewal_reminder',
      'subscription-renewal-reminder',
      ({ dateLabel }) => {
        const renewalDateLabel = dateLabel(renewalDate);
        const periodEndDate = dateLabel(options?.periodEndDate);

        return {
          planName,
          ...(renewalDateLabel ? { renewalDate: renewalDateLabel } : {}),
          subscriptionId: subscription.id,
          billInAdvance: options?.billInAdvance === true,
          ...(periodEndDate ? { periodEndDate } : {}),
        };
      },
    );
  }

  /** Code for the withdrawal that the law grants. It checks the address, so it is never rerouted. */
  async publishWithdrawalConfirmation(
    to: string,
    code: string,
    expiresAt: Date,
    owner?: LanguageCarrier | null,
  ): Promise<void> {
    const count = Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / HOUR_MS));

    await this.emails.sendTo({
      eventType: 'withdrawal.confirmation_requested',
      to,
      language: owner?.language,
      templateKey: 'withdrawal-confirmation',
      context: ({ language }) => ({
        code,
        expiryText: BILLING_MESSAGES.translate(language, 'email.withdrawalConfirmation.expiryHours', { count }),
      }),
    });
  }

  async publishSubscriptionCreated(
    subscription: SubscriptionEntity,
    planName: string,
    options?: SubscriptionCreatedEmailOptions,
  ): Promise<void> {
    const start = options?.startPrices;

    await this.send(subscription, 'subscription.created', 'subscription-created', ({ amount, date }) => {
      const periodEndDate = date(subscription.currentPeriodEnd);
      const price = (value: number): string => amount(value, subscription.currency || 'EUR');

      return {
        planName,
        billInAdvance: options?.billInAdvance === true,
        ...(start?.setupFee ? { setupFee: price(start.setupFee) } : {}),
        ...(start?.firstPrice !== undefined && start.renewalPrice !== undefined
          ? {
              firstPrice: price(start.firstPrice),
              firstPeriodEndDate: date(start.firstPeriodEndsAt),
              renewalPrice: price(start.renewalPrice),
            }
          : {}),
        ...numberContext(subscription),
        ...(periodEndDate ? { periodEndDate } : {}),
        ...(options?.addons?.length
          ? {
              addons: options.addons.map(({ name, periodPrice }) => ({
                name,
                ...(periodPrice != null && Number.isFinite(Number(periodPrice))
                  ? { periodPrice: price(Number(periodPrice)) }
                  : {}),
              })),
            }
          : {}),
      };
    });
  }

  /** The three emails about configuration changes name no values, because they can contain credentials of add-ons. */
  async publishConfigChangeRequested(subscription: SubscriptionEntity, planName: string): Promise<void> {
    await this.sendNamed(subscription, 'subscription.config_change_requested', 'subscription-config-change-requested', {
      planName,
    });
  }

  async publishConfigChangeApplied(subscription: SubscriptionEntity, planName: string): Promise<void> {
    await this.sendNamed(subscription, 'subscription.config_changed', 'subscription-config-change-applied', {
      planName,
    });
  }

  async publishConfigChangeFailed(subscription: SubscriptionEntity, planName: string): Promise<void> {
    await this.sendNamed(subscription, 'subscription.config_change_failed', 'subscription-config-change-failed', {
      planName,
    });
  }

  async publishAddonActivated(subscription: SubscriptionEntity, planName: string, addonName: string): Promise<void> {
    await this.sendNamed(subscription, 'addon.activated', 'addon-activated', { planName, addonName });
  }

  async publishAddonDeactivated(subscription: SubscriptionEntity, planName: string, addonName: string): Promise<void> {
    await this.sendNamed(subscription, 'addon.deactivated', 'addon-deactivated', { planName, addonName });
  }

  async publishAddonProvisionFailed(
    subscription: SubscriptionEntity,
    planName: string,
    addonName: string,
  ): Promise<void> {
    await this.sendNamed(subscription, 'addon.provision_failed', 'addon-provision-failed', { planName, addonName });
  }

  async publishAddonTeardownFailed(
    subscription: SubscriptionEntity,
    planName: string,
    addonName: string,
  ): Promise<void> {
    await this.sendNamed(subscription, 'addon.teardown_failed', 'addon-teardown-failed', { planName, addonName });
  }

  async publishSubscriptionWithdrawn(subscription: SubscriptionEntity, planName: string): Promise<void> {
    await this.send(subscription, 'subscription.withdrawn', 'subscription-withdrawn', ({ date }) => {
      const withdrawnAt = date(subscription.withdrawnAt);

      return { planName, ...numberContext(subscription), ...(withdrawnAt ? { withdrawnAt } : {}) };
    });
  }

  async publishSubscriptionCancelScheduled(subscription: SubscriptionEntity, planName: string): Promise<void> {
    await this.sendEnd(subscription, 'subscription.cancel_scheduled', 'subscription-cancel-scheduled', planName);
  }

  async publishSubscriptionCanceled(subscription: SubscriptionEntity, planName: string): Promise<void> {
    await this.sendEnd(subscription, 'subscription.canceled', 'subscription-canceled', planName);
  }

  async publishSubscriptionResumed(subscription: SubscriptionEntity, planName: string): Promise<void> {
    await this.send(subscription, 'subscription.resumed', 'subscription-resumed', () => ({ planName }));
  }

  /** Somebody looked at the SSH key. A security notice, so it is never rerouted. Never has the key. */
  async publishSshAccessGranted(
    subscription: SubscriptionEntity,
    planName: string,
    context: { itemId: string; hostname?: string; grantedAt: Date },
  ): Promise<void> {
    await this.send(subscription, 'subscription.ssh_access_granted', 'ssh-access-granted', ({ dateTimeUtc }) => ({
      planName,
      subscriptionNumber: subscription.number ?? '',
      hostname: context.hostname ?? '',
      grantedAt: dateTimeUtc(context.grantedAt),
    }));
  }

  /** One email for all subscriptions of a customer. Each has its own currency. */
  async publishPriceChangedConsolidated({
    tenantId,
    userId,
    runDate,
    withdrawalPeriodDays,
    changes,
  }: PriceChangeEmail): Promise<void> {
    if (changes.length === 0) return;

    await this.emails.send({
      eventType: 'subscription.price_changed',
      userId,
      routing: SUBSCRIPTIONS_EMAIL_ROUTING['subscription.price_changed'],
      templateKey: 'price-change',
      correlationId: `price-recalc:${tenantId}:${userId}:${runDate}`,
      context: ({ amount }) => ({
        withdrawalPeriodDays,
        changes: changes.map((change) => {
          const price = (value: number): string => amount(value, change.currency || 'EUR');

          return {
            ...(change.subscriptionNumber ? { subscriptionNumber: change.subscriptionNumber } : {}),
            productName: change.productName,
            oldNet: price(change.oldNet),
            oldTax: price(change.oldTax),
            oldTotal: price(change.oldTotal),
            newNet: price(change.newNet),
            newTax: price(change.newTax),
            newTotal: price(change.newTotal),
          };
        }),
      }),
    });
  }

  private async send(
    { userId }: SubscriptionEntity,
    eventType: SubscriptionEmailEvent,
    templateKey: string,
    context: CustomerEmail<OutputLanguage>['context'],
  ): Promise<boolean> {
    return await this.emails.send({
      eventType,
      userId,
      routing: SUBSCRIPTIONS_EMAIL_ROUTING[eventType],
      templateKey,
      context,
    });
  }

  private async sendNamed(
    subscription: SubscriptionEntity,
    eventType: SubscriptionEmailEvent,
    templateKey: string,
    names: { planName: string; addonName?: string },
  ): Promise<void> {
    await this.send(subscription, eventType, templateKey, () => ({ ...names, ...numberContext(subscription) }));
  }

  private async sendEnd(
    subscription: SubscriptionEntity,
    eventType: SubscriptionEmailEvent,
    templateKey: string,
    planName: string,
  ): Promise<void> {
    await this.send(subscription, eventType, templateKey, ({ date }) => {
      const effectiveDate = date(subscription.cancelEffectiveAt);

      return { planName, ...(effectiveDate ? { effectiveDate } : {}) };
    });
  }
}
