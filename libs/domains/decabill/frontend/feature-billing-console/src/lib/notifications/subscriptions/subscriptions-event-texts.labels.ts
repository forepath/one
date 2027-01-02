import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function subscriptionsEventTexts(): WebhookEventTexts {
  return {
    'backorder.canceled': {
      label: $localize`:@@webhookEvent-backorder-canceled-label:Backorder canceled`,
      description: $localize`:@@webhookEvent-backorder-canceled-description:A backorder for an unavailable server configuration was canceled.`,
    },
    'backorder.created': {
      label: $localize`:@@webhookEvent-backorder-created-label:Backorder created`,
      description: $localize`:@@webhookEvent-backorder-created-description:A backorder was created because the requested server configuration was not available.`,
    },
    'backorder.fulfilled': {
      label: $localize`:@@webhookEvent-backorder-fulfilled-label:Backorder fulfilled`,
      description: $localize`:@@webhookEvent-backorder-fulfilled-description:A backorder was fulfilled and its subscription could be set up.`,
    },
    'subscription.cancel_scheduled': {
      label: $localize`:@@webhookEvent-subscription-cancel_scheduled-label:Subscription cancellation scheduled`,
      description: $localize`:@@webhookEvent-subscription-cancel_scheduled-description:Sent when a subscription is set to be canceled at a later date.`,
    },
    'subscription.canceled': {
      label: $localize`:@@webhookEvent-subscription-canceled-label:Subscription canceled`,
      description: $localize`:@@webhookEvent-subscription-canceled-description:Sent when a subscription is canceled.`,
    },
    'subscription.config_change_failed': {
      label: $localize`:@@webhookEvent-subscription-config_change_failed-label:Subscription configuration change failed`,
      description: $localize`:@@webhookEvent-subscription-config_change_failed-description:Sent when a requested configuration change of a subscription could not be applied.`,
    },
    'subscription.config_change_requested': {
      label: $localize`:@@webhookEvent-subscription-config_change_requested-label:Subscription configuration change requested`,
      description: $localize`:@@webhookEvent-subscription-config_change_requested-description:Sent when a configuration change of a subscription is requested.`,
    },
    'subscription.config_changed': {
      label: $localize`:@@webhookEvent-subscription-config_changed-label:Subscription configuration changed`,
      description: $localize`:@@webhookEvent-subscription-config_changed-description:Sent when a configuration change of a subscription has been applied.`,
    },
    'subscription.confirmation_pending': {
      label: $localize`:@@webhookEvent-subscription-confirmation_pending-label:Subscription awaiting confirmation`,
      description: $localize`:@@webhookEvent-subscription-confirmation_pending-description:Sent when a plan order waits for an administrator to confirm it.`,
    },
    'subscription.confirmed': {
      label: $localize`:@@webhookEvent-subscription-confirmed-label:Subscription confirmed`,
      description: $localize`:@@webhookEvent-subscription-confirmed-description:Sent when an administrator confirms a plan order; the subscription starts.`,
    },
    'subscription.created': {
      label: $localize`:@@webhookEvent-subscription-created-label:Subscription created`,
      description: $localize`:@@webhookEvent-subscription-created-description:Sent when a subscription is created for a customer.`,
    },
    'subscription.period_charged': {
      label: $localize`:@@webhookEvent-subscription-period_charged-label:Subscription period charged`,
      description: $localize`:@@webhookEvent-subscription-period_charged-description:Sent when a billing period of a subscription, including its usage charges, is charged.`,
    },
    'subscription.price_changed': {
      label: $localize`:@@webhookEvent-subscription-price_changed-label:Subscription price changed`,
      description: $localize`:@@webhookEvent-subscription-price_changed-description:Sent when the price of a subscription changes, for example by a scheduled price adjustment.`,
    },
    'subscription.provision_failed': {
      label: $localize`:@@webhookEvent-subscription-provision_failed-label:Subscription provisioning failed`,
      description: $localize`:@@webhookEvent-subscription-provision_failed-description:Sent when the services of a subscription could not be provisioned.`,
    },
    'subscription.provisioned': {
      label: $localize`:@@webhookEvent-subscription-provisioned-label:Subscription provisioned`,
      description: $localize`:@@webhookEvent-subscription-provisioned-description:Sent when the services of a subscription have been provisioned.`,
    },
    'subscription.declined': {
      label: $localize`:@@webhookEvent-subscription-declined-label:Subscription declined`,
      description: $localize`:@@webhookEvent-subscription-declined-description:Sent when an administrator declines a plan order.`,
    },
    'subscription.resumed': {
      label: $localize`:@@webhookEvent-subscription-resumed-label:Subscription resumed`,
      description: $localize`:@@webhookEvent-subscription-resumed-description:Sent when a scheduled cancellation of a subscription is withdrawn and the subscription continues.`,
    },
    'subscription.service.removed': {
      label: $localize`:@@webhookEvent-subscription-service-removed-label:Subscription service removed`,
      description: $localize`:@@webhookEvent-subscription-service-removed-description:Sent when a provisioned service of a subscription is removed.`,
    },
    'subscription.service.renamed': {
      label: $localize`:@@webhookEvent-subscription-service-renamed-label:Subscription service renamed`,
      description: $localize`:@@webhookEvent-subscription-service-renamed-description:Sent when a provisioned service of a subscription is renamed.`,
    },
    'subscription.service.restarted': {
      label: $localize`:@@webhookEvent-subscription-service-restarted-label:Subscription service restarted`,
      description: $localize`:@@webhookEvent-subscription-service-restarted-description:Sent when a provisioned service of a subscription is restarted.`,
    },
    'subscription.service.started': {
      label: $localize`:@@webhookEvent-subscription-service-started-label:Subscription service started`,
      description: $localize`:@@webhookEvent-subscription-service-started-description:Sent when a provisioned service of a subscription is started.`,
    },
    'subscription.service.stopped': {
      label: $localize`:@@webhookEvent-subscription-service-stopped-label:Subscription service stopped`,
      description: $localize`:@@webhookEvent-subscription-service-stopped-description:Sent when a provisioned service of a subscription is stopped.`,
    },
    'subscription.service.suspended': {
      label: $localize`:@@webhookEvent-subscription-service-suspended-label:Subscription service suspended`,
      description: $localize`:@@webhookEvent-subscription-service-suspended-description:Sent when a service of a subscription is suspended, by an admin or because of overdue invoices.`,
    },
    'subscription.service.unsuspended': {
      label: $localize`:@@webhookEvent-subscription-service-unsuspended-label:Subscription service unsuspended`,
      description: $localize`:@@webhookEvent-subscription-service-unsuspended-description:Sent when the suspension of a subscription service is lifted.`,
    },
    'subscription.ssh_access_granted': {
      label: $localize`:@@webhookEvent-subscription-ssh_access_granted-label:SSH access granted`,
      description: $localize`:@@webhookEvent-subscription-ssh_access_granted-description:Sent when SSH access to a provisioned server of a subscription is granted.`,
    },
    'subscription.updated': {
      label: $localize`:@@webhookEvent-subscription-updated-label:Subscription updated`,
      description: $localize`:@@webhookEvent-subscription-updated-description:Sent when the details of a subscription are changed.`,
    },
    'withdrawal_request.accepted': {
      label: $localize`:@@webhookEvent-withdrawal_request-accepted-label:Withdrawal request accepted`,
      description: $localize`:@@webhookEvent-withdrawal_request-accepted-description:Sent when a request to withdraw stock from a warehouse is accepted.`,
    },
    'withdrawal_request.cancelled': {
      label: $localize`:@@webhookEvent-withdrawal_request-cancelled-label:Withdrawal request cancelled`,
      description: $localize`:@@webhookEvent-withdrawal_request-cancelled-description:Sent when a pending request is cancelled because its subscription or order ended.`,
    },
    'withdrawal_request.created': {
      label: $localize`:@@webhookEvent-withdrawal_request-created-label:Withdrawal request created`,
      description: $localize`:@@webhookEvent-withdrawal_request-created-description:Sent when a request to withdraw stock from a warehouse is created, for example when an offer is accepted.`,
    },
    'withdrawal_request.rejected': {
      label: $localize`:@@webhookEvent-withdrawal_request-rejected-label:Withdrawal request rejected`,
      description: $localize`:@@webhookEvent-withdrawal_request-rejected-description:Sent when a request to withdraw stock from a warehouse is rejected.`,
    },
  };
}
