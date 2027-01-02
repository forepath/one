import { NotificationRoutingGroup } from '@decabill/notifications-api';
import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

import { asString, subject } from '../utils/email-subject.utils';

const planParams = (ctx: Record<string, unknown>) => ({ planName: asString(ctx.planName) });
const addonParams = (ctx: Record<string, unknown>) => ({ addonName: asString(ctx.addonName) });

export const SUBSCRIPTIONS_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'subscription-renewal-reminder': (ctx, translate) => {
    const billInAdvance = ctx.billInAdvance === true;

    if (translate) {
      return translate(
        billInAdvance
          ? 'email.subscriptionRenewalReminder.subjectCharge'
          : 'email.subscriptionRenewalReminder.subjectRenewal',
        planParams(ctx),
      );
    }

    return billInAdvance
      ? `Upcoming subscription charge: ${asString(ctx.planName)}`
      : `Upcoming subscription renewal: ${asString(ctx.planName)}`;
  },
  'withdrawal-confirmation': subject('email.withdrawalConfirmation.subject', () => 'Confirm your statutory withdrawal'),
  'subscription-created': subject(
    'email.subscriptionCreated.subject',
    (ctx) => `Order confirmation: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-cancel-scheduled': subject(
    'email.subscriptionCancelScheduled.subject',
    (ctx) => `Cancellation scheduled: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-canceled': subject(
    'email.subscriptionCanceled.subject',
    (ctx) => `Subscription ended: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-resumed': subject(
    'email.subscriptionResumed.subject',
    (ctx) => `Subscription resumed: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-withdrawn': subject(
    'email.subscriptionWithdrawn.subject',
    (ctx) => `Withdrawal completed: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-config-change-requested': subject(
    'email.subscriptionConfigChangeRequested.subject',
    (ctx) => `Configuration change received: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-config-change-applied': subject(
    'email.subscriptionConfigChangeApplied.subject',
    (ctx) => `Configuration change applied: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-config-change-failed': subject(
    'email.subscriptionConfigChangeFailed.subject',
    (ctx) => `Configuration change failed: ${asString(ctx.planName)}`,
    planParams,
  ),
  'price-change': subject('email.priceChange.subject', () => 'Your subscription prices have been updated'),
  'addon-activated': subject(
    'email.addonActivated.subject',
    (ctx) => `Addon activated: ${asString(ctx.addonName)}`,
    addonParams,
  ),
  'addon-deactivated': subject(
    'email.addonDeactivated.subject',
    (ctx) => `Addon deactivated: ${asString(ctx.addonName)}`,
    addonParams,
  ),
  'addon-provision-failed': subject(
    'email.addonProvisionFailed.subject',
    (ctx) => `Addon provisioning failed: ${asString(ctx.addonName)}`,
    addonParams,
  ),
  'addon-teardown-failed': subject(
    'email.addonTeardownFailed.subject',
    (ctx) => `Addon teardown failed: ${asString(ctx.addonName)}`,
    addonParams,
  ),
  'ssh-access-granted': subject(
    'email.sshAccessGranted.subject',
    (ctx) => `SSH access key revealed: ${asString(ctx.planName)}`,
    planParams,
  ),
};

/** Which route of a customer counts. `null`: always to the fixed recipient. */
export const SUBSCRIPTIONS_EMAIL_ROUTING = {
  'subscription.renewal_reminder': NotificationRoutingGroup.CONTRACTS,
  'withdrawal.confirmation_requested': null,
  'subscription.created': NotificationRoutingGroup.SALES,
  'subscription.cancel_scheduled': NotificationRoutingGroup.CONTRACTS,
  'subscription.canceled': NotificationRoutingGroup.CONTRACTS,
  'subscription.resumed': NotificationRoutingGroup.CONTRACTS,
  'subscription.withdrawn': NotificationRoutingGroup.CONTRACTS,
  'subscription.config_change_requested': NotificationRoutingGroup.SERVICE,
  'subscription.config_changed': NotificationRoutingGroup.SERVICE,
  'subscription.config_change_failed': NotificationRoutingGroup.SERVICE,
  'subscription.price_changed': NotificationRoutingGroup.CONTRACTS,
  'subscription.ssh_access_granted': null,
  'addon.activated': NotificationRoutingGroup.SERVICE,
  'addon.deactivated': NotificationRoutingGroup.SERVICE,
  'addon.provision_failed': NotificationRoutingGroup.SERVICE,
  'addon.teardown_failed': NotificationRoutingGroup.SERVICE,
} as const;
