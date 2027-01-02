import type { ServicePlanEntity } from '../../entities/service-plan.entity';
import type { BillingNotificationEventType } from '../billing-notification.events';

export type SubscriptionPlanBillingFields = Pick<ServicePlanEntity, 'billInAdvance' | 'billingIntervalType'>;

export type SubscriptionWebhookEventType =
  | 'subscription.created'
  | 'subscription.updated'
  | 'subscription.cancel_scheduled'
  | 'subscription.canceled'
  | 'subscription.resumed'
  | 'subscription.config_change_requested'
  | 'subscription.config_changed'
  | 'subscription.config_change_failed'
  | 'subscription.ssh_access_granted'
  | 'subscription.provisioned'
  | 'subscription.provision_failed'
  | 'subscription.confirmation_pending'
  | 'subscription.confirmed'
  | 'subscription.declined';

/**
 * Config-change webhook context. Only identifiers and status live here: the requested payload can
 * carry addon credentials and must never leave the database.
 */
export type ConfigChangeNotificationContext = {
  configChangeId: string;
  appliedSteps?: string[];
  billingOutcome?: string | null;
  errorCode?: string | null;
};

export type SubscriptionsEventType = Extract<
  BillingNotificationEventType,
  `subscription.${string}` | `addon.${string}` | `backorder.${string}`
>;
