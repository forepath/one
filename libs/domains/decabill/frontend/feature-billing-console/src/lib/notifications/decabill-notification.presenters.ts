import { inject, type EnvironmentProviders } from '@angular/core';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import type {
  NotificationLink,
  ServerNotificationEvent,
} from '@forepath/shared/frontend/data-access-notification-center';
import {
  notificationNumberParam,
  notificationParam,
  provideRouteNotificationPresenters,
  type NotificationFormat,
  type NotificationPresenter,
  type NotificationPresenterSet,
} from '@forepath/shared/frontend/feature-notification-center';

import { collectContributorNotificationPresenters } from '../contributors/contributor-ui.registry';
import { CONTRIBUTOR_UI_MODULES } from '../contributors/contributor-ui.tokens';
import type { ContributorUiModule } from '../contributors/contributor-ui.types';

import type { DecabillNotificationContext } from './decabill-notification.types';

const link = (commands: readonly unknown[], queryParams?: NotificationLink['queryParams']): NotificationLink => ({
  commands,
  ...(queryParams ? { queryParams } : {}),
});

/** Number of an entity or its short id (`''` without either). */
function label(event: ServerNotificationEvent, numberKey: string, idKey?: string): string {
  return notificationParam(event, numberKey) || (idKey ? notificationParam(event, idKey).slice(0, 8) : '');
}

function money(event: ServerNotificationEvent, format: NotificationFormat, key = 'totalGross'): string {
  return format.money(notificationParam(event, key), notificationParam(event, 'currency') || 'EUR');
}

function period(event: ServerNotificationEvent): string {
  const year = notificationParam(event, 'periodYear');
  const month = notificationNumberParam(event, 'periodMonth');

  return month > 0 ? `${String(month).padStart(2, '0')}/${year}` : year;
}

/** Plain-text default message of a module notice in the console language. */
function noticeDefaultMessage(event: ServerNotificationEvent, locale: string): string {
  const messages = event.defaultMessage;
  const preferred = locale.toLowerCase().startsWith('de') ? messages?.de : messages?.en;

  return (preferred || messages?.en || messages?.de || '').trim();
}

/** Links of the viewer's console (customer pages or administration pages). */
export function createDecabillNotificationContext(isStaff: () => boolean): DecabillNotificationContext {
  return {
    isStaff,
    serviceLink(event, tab = 'details') {
      const subscriptionId = notificationParam(event, 'subscriptionId');
      const itemId = notificationParam(event, 'itemId');

      if (!subscriptionId || !itemId) {
        return null;
      }

      return link([
        isStaff() ? '/administration/subscriptions' : '/subscriptions',
        subscriptionId,
        'services',
        itemId,
        tab,
      ]);
    },
  };
}

/**
 * Presenters of the Decabill live notifications (server events of `BILLING_IN_APP_NOTIFICATION_RULES` and module
 * notices `addon.notice`): titles and messages via `$localize`, links into the viewer's console. Contributor modules
 * add the presenters of their own event types and notice codes.
 */
export function decabillNotificationPresenters(
  context: DecabillNotificationContext,
  modules: readonly ContributorUiModule[],
): NotificationPresenterSet {
  const staff = () => context.isStaff();
  const contributed = collectContributorNotificationPresenters(modules, context);
  const subscriptionsLink = (event: ServerNotificationEvent): NotificationLink =>
    context.serviceLink(event) ?? link([staff() ? '/administration/subscriptions' : '/subscriptions']);
  const invoiceLink = (event: ServerNotificationEvent): NotificationLink =>
    staff()
      ? link(['/administration/billing'], { 'inv-q': notificationParam(event, 'invoiceNumber') || undefined })
      : link(['/invoices']);
  const offerLink = (event: ServerNotificationEvent): NotificationLink =>
    staff()
      ? link(['/administration/offers'], { 'off-q': notificationParam(event, 'offerNumber') || undefined })
      : link(['/offers']);
  const documentLink = (event: ServerNotificationEvent, sign = false): NotificationLink => {
    const documentId = notificationParam(event, 'documentId');

    if (!documentId) {
      return link([staff() ? '/administration/documents' : '/documents']);
    }

    return staff()
      ? link(['/administration/documents', documentId, ...(sign ? ['sign'] : [])])
      : link(['/documents', documentId]);
  };
  const adminServiceLink = (event: ServerNotificationEvent): NotificationLink | null => {
    const subscriptionId = notificationParam(event, 'subscriptionId');
    const itemId = notificationParam(event, 'itemId');

    return subscriptionId && itemId
      ? link(['/administration/subscriptions', subscriptionId, 'services', itemId, 'details'])
      : null;
  };
  /** Ended services have no service page: the list, searched for the subscription. */
  const endedSubscriptionLink = (event: ServerNotificationEvent): NotificationLink =>
    staff()
      ? link(['/administration/subscriptions'], {
          'sub-q': notificationParam(event, 'subscriptionNumber') || undefined,
        })
      : link(['/subscriptions']);
  const addonName = (event: ServerNotificationEvent) =>
    notificationParam(event, 'addonName') || notificationParam(event, 'addonKey');
  const sourceLabel = (event: ServerNotificationEvent): string => {
    const moduleKey = notificationParam(event, 'moduleKey') || event.source;

    return contributed.sources[moduleKey] ?? moduleKey;
  };
  const cloudAccountLink = (event: ServerNotificationEvent): NotificationLink => {
    const accountId = notificationParam(event, 'customerCloudAccountId');

    // Staff open the customer's accounts from the customer profile; customers their own account page.
    if (staff()) {
      return link(['/administration/customer-profiles']);
    }

    return accountId ? link(['/cloud-accounts', accountId]) : link(['/cloud-accounts']);
  };
  const dnsAccountLink = (event: ServerNotificationEvent): NotificationLink => {
    const accountId = notificationParam(event, 'customerDnsAccountId');

    if (staff()) {
      return link(['/administration/customer-profiles']);
    }

    return link(['/cloud-accounts', 'dns', ...(accountId ? [accountId] : [])]);
  };
  const types: Record<string, NotificationPresenter> = {
    // Add-ons.
    'addon.activated': {
      title: $localize`:@@decabillNotifications-addonActivatedTitle:Add-on activated`,
      message: (event) =>
        $localize`:@@decabillNotifications-addonActivatedMessage:${addonName(event)}:addon: is now active on ${label(event, 'subscriptionNumber', 'subscriptionId')}:subscription:.`,
      link: subscriptionsLink,
    },
    'addon.deactivated': {
      title: $localize`:@@decabillNotifications-addonDeactivatedTitle:Add-on removed`,
      message: (event) =>
        $localize`:@@decabillNotifications-addonDeactivatedMessage:${addonName(event)}:addon: was removed from ${label(event, 'subscriptionNumber', 'subscriptionId')}:subscription:.`,
      link: subscriptionsLink,
    },
    'addon.provision_failed': {
      title: $localize`:@@decabillNotifications-addonProvisionFailedTitle:Add-on setup failed`,
      message: (event) =>
        $localize`:@@decabillNotifications-addonProvisionFailedMessage:${addonName(event)}:addon: could not be set up on ${label(event, 'subscriptionNumber', 'subscriptionId')}:subscription:.`,
      link: subscriptionsLink,
    },
    'addon.teardown_failed': {
      title: $localize`:@@decabillNotifications-addonTeardownFailedTitle:Add-on removal failed`,
      message: (event) =>
        $localize`:@@decabillNotifications-addonTeardownFailedMessage:${addonName(event)}:addon: could not be removed from ${label(event, 'subscriptionNumber', 'subscriptionId')}:subscription:.`,
      link: subscriptionsLink,
    },
    'addon.action_performed': {
      title: (event) => sourceLabel(event),
      message: (event) =>
        $localize`:@@decabillNotifications-addonActionFailedMessage:The action "${notificationParam(event, 'action')}:action:" on ${notificationParam(event, 'resourceType')}:resource: failed.`,
      link: (event) => context.serviceLink(event),
    },
    'addon.collection_failed': {
      title: $localize`:@@decabillNotifications-addonCollectionFailedTitle:Add-on status unavailable`,
      message: (event) =>
        $localize`:@@decabillNotifications-addonCollectionFailedMessage:${addonName(event)}:addon: could not read the state of a service.`,
      link: adminServiceLink,
    },
    'addon.notice': {
      title: (event, format) => {
        const presenter = contributed.notices[notificationParam(event, 'code')];

        return presenter ? textOf(presenter.title, event, format) : sourceLabel(event);
      },
      message: (event, format) => {
        const presenter = contributed.notices[notificationParam(event, 'code')];

        return presenter
          ? textOf(presenter.message, event, format)
          : noticeDefaultMessage(event, format.locale) ||
              $localize`:@@decabillNotifications-addonNoticeFallbackMessage:${sourceLabel(event)}:module: reported: ${notificationParam(event, 'code')}:code:`;
      },
      link: (event) =>
        contributed.notices[notificationParam(event, 'code')]?.link?.(event) ?? context.serviceLink(event),
      severity: (event) => contributed.notices[notificationParam(event, 'code')]?.severity?.(event) ?? event.severity,
    },
    // Services.
    'subscription.provisioned': {
      title: $localize`:@@decabillNotifications-subscriptionProvisionedTitle:Service ready`,
      message: (event) =>
        notificationParam(event, 'hostname')
          ? $localize`:@@decabillNotifications-subscriptionProvisionedHostMessage:${notificationParam(event, 'hostname')}:hostname: is set up and ready to use.`
          : $localize`:@@decabillNotifications-subscriptionProvisionedMessage:The service of ${label(event, 'subscriptionNumber', 'subscriptionId')}:subscription: is set up and ready to use.`,
      link: subscriptionsLink,
    },
    'subscription.provision_failed': {
      title: $localize`:@@decabillNotifications-subscriptionProvisionFailedTitle:Service setup failed`,
      message: (event) =>
        $localize`:@@decabillNotifications-subscriptionProvisionFailedMessage:The service of ${label(event, 'subscriptionNumber', 'subscriptionId')}:subscription: could not be set up.`,
      link: subscriptionsLink,
    },
    'subscription.config_changed': {
      title: $localize`:@@decabillNotifications-configChangedTitle:Configuration changed`,
      message: (event) =>
        $localize`:@@decabillNotifications-configChangedMessage:The configuration change of ${label(event, 'subscriptionNumber', 'subscriptionId')}:subscription: was applied.`,
      link: subscriptionsLink,
    },
    'subscription.config_change_failed': {
      title: $localize`:@@decabillNotifications-configChangeFailedTitle:Configuration change failed`,
      message: (event) =>
        $localize`:@@decabillNotifications-configChangeFailedMessage:The configuration change of ${label(event, 'subscriptionNumber', 'subscriptionId')}:subscription: could not be applied.`,
      link: subscriptionsLink,
    },
    'subscription.service.suspended': {
      title: $localize`:@@decabillNotifications-serviceSuspendedTitle:Service suspended`,
      message: $localize`:@@decabillNotifications-serviceSuspendedMessage:A service was suspended. Customer actions are blocked until it is reactivated.`,
      link: (event) => context.serviceLink(event),
    },
    'subscription.service.unsuspended': {
      title: $localize`:@@decabillNotifications-serviceUnsuspendedTitle:Service reactivated`,
      message: $localize`:@@decabillNotifications-serviceUnsuspendedMessage:A suspended service is available again.`,
      link: (event) => context.serviceLink(event),
    },
    'subscription.service.deletion_failed': {
      title: $localize`:@@decabillNotifications-serverDeletionFailedTitle:Server not deleted`,
      message: (event) =>
        $localize`:@@decabillNotifications-serverDeletionFailedMessage:The server ${notificationParam(event, 'providerReference')}:server: of the ended subscription ${label(event, 'subscriptionNumber', 'subscriptionId')}:number: could not be deleted at the provider and may still cause costs. The deletion is retried automatically.`,
      link: endedSubscriptionLink,
    },
    'subscription.service.deletion_resolved': {
      title: $localize`:@@decabillNotifications-serverDeletionResolvedTitle:Server deleted`,
      message: (event) =>
        $localize`:@@decabillNotifications-serverDeletionResolvedMessage:The server ${notificationParam(event, 'providerReference')}:server: of the ended subscription ${label(event, 'subscriptionNumber', 'subscriptionId')}:number: is gone.`,
      link: endedSubscriptionLink,
    },
    'subscription.service.left_in_customer_cloud': {
      title: $localize`:@@decabillNotifications-serviceLeftInCustomerCloudTitle:Server left in your cloud account`,
      message: $localize`:@@decabillNotifications-serviceLeftInCustomerCloudMessage:A service ended, but its server could not be deleted in the cloud account. Delete it with the provider.`,
      link: endedSubscriptionLink,
    },
    // Customer cloud accounts.
    'customer_cloud_account.locked': {
      title: $localize`:@@decabillNotifications-customerCloudAccountLockedTitle:Cloud account locked`,
      message: (event) =>
        $localize`:@@decabillNotifications-customerCloudAccountLockedMessage:The cloud account "${notificationParam(event, 'name')}:name:" was locked. It cannot be used for new orders; running services keep working.`,
      link: cloudAccountLink,
    },
    'customer_cloud_account.unlocked': {
      title: $localize`:@@decabillNotifications-customerCloudAccountUnlockedTitle:Cloud account unlocked`,
      message: (event) =>
        $localize`:@@decabillNotifications-customerCloudAccountUnlockedMessage:The cloud account "${notificationParam(event, 'name')}:name:" was unlocked. It can be used for new orders again.`,
      link: cloudAccountLink,
    },
    'customer_cloud_account.verification_failed': {
      title: $localize`:@@decabillNotifications-customerCloudAccountInvalidTitle:Cloud account credentials rejected`,
      message: (event) =>
        $localize`:@@decabillNotifications-customerCloudAccountInvalidMessage:The provider rejected the credentials of the cloud account "${notificationParam(event, 'name')}:name:". Update them to manage its services again.`,
      link: cloudAccountLink,
    },
    'customer_cloud_account.verified': {
      title: $localize`:@@decabillNotifications-customerCloudAccountVerifiedTitle:Cloud account verified`,
      message: (event) =>
        $localize`:@@decabillNotifications-customerCloudAccountVerifiedMessage:The credentials of the cloud account "${notificationParam(event, 'name')}:name:" work again.`,
      link: cloudAccountLink,
    },
    // Own DNS accounts of customers.
    'customer_dns_account.locked': {
      title: $localize`:@@decabillNotifications-customerDnsAccountLockedTitle:DNS account locked`,
      message: (event) =>
        $localize`:@@decabillNotifications-customerDnsAccountLockedMessage:The DNS account "${notificationParam(event, 'name')}:name:" was locked. No further domains can be added; connected domains keep working.`,
      link: dnsAccountLink,
    },
    'customer_dns_account.unlocked': {
      title: $localize`:@@decabillNotifications-customerDnsAccountUnlockedTitle:DNS account unlocked`,
      message: (event) =>
        $localize`:@@decabillNotifications-customerDnsAccountUnlockedMessage:The DNS account "${notificationParam(event, 'name')}:name:" was unlocked. Domains can be added again.`,
      link: dnsAccountLink,
    },
    'customer_dns_account.verification_failed': {
      title: $localize`:@@decabillNotifications-customerDnsAccountInvalidTitle:DNS account credentials rejected`,
      message: (event) =>
        $localize`:@@decabillNotifications-customerDnsAccountInvalidMessage:The provider rejected the credentials of the DNS account "${notificationParam(event, 'name')}:name:". Update them to manage its domains again.`,
      link: dnsAccountLink,
    },
    'customer_dns_account.verified': {
      title: $localize`:@@decabillNotifications-customerDnsAccountVerifiedTitle:DNS account verified`,
      message: (event) =>
        $localize`:@@decabillNotifications-customerDnsAccountVerifiedMessage:The credentials of the DNS account "${notificationParam(event, 'name')}:name:" work again.`,
      link: dnsAccountLink,
    },
    // Payments and documents.
    'payment.succeeded': {
      title: $localize`:@@decabillNotifications-paymentSucceededTitle:Payment received`,
      message: (event, format) =>
        $localize`:@@decabillNotifications-paymentSucceededMessage:Invoice ${label(event, 'invoiceNumber', 'invoiceId')}:invoice: over ${money(event, format)}:amount: was paid.`,
      link: invoiceLink,
    },
    'payment.failed': {
      title: $localize`:@@decabillNotifications-paymentFailedTitle:Payment failed`,
      message: (event, format) =>
        $localize`:@@decabillNotifications-paymentFailedMessage:The payment of invoice ${label(event, 'invoiceNumber', 'invoiceId')}:invoice: over ${money(event, format)}:amount: failed.`,
      link: invoiceLink,
    },
    'invoice.issued': {
      title: $localize`:@@decabillNotifications-invoiceIssuedTitle:New invoice`,
      message: (event, format) =>
        $localize`:@@decabillNotifications-invoiceIssuedMessage:Invoice ${label(event, 'invoiceNumber', 'invoiceId')}:invoice: over ${money(event, format)}:amount: was issued.`,
      link: invoiceLink,
    },
    'offer.sent': {
      title: $localize`:@@decabillNotifications-offerSentTitle:New offer`,
      message: (event) =>
        $localize`:@@decabillNotifications-offerSentMessage:Offer ${label(event, 'offerNumber', 'offerId')}:offer: was sent.`,
      link: offerLink,
    },
    'document.party.invited': {
      title: $localize`:@@decabillNotifications-signatureRequestedTitle:Signature requested`,
      message: (event) =>
        $localize`:@@decabillNotifications-signatureRequestedMessage:Document ${label(event, 'number', 'documentId')}:document: is waiting for your signature.`,
      link: (event) => documentLink(event, true),
    },
    'document.completed': {
      title: $localize`:@@decabillNotifications-documentCompletedTitle:Document completed`,
      message: (event) =>
        $localize`:@@decabillNotifications-documentCompletedMessage:All parties have signed document ${label(event, 'number', 'documentId')}:document:.`,
      link: (event) => documentLink(event),
    },
    // Operations (admins and managers).
    'node_agent.offline': {
      title: $localize`:@@decabillNotifications-nodeAgentOfflineTitle:Node agent offline`,
      message: (event) =>
        $localize`:@@decabillNotifications-nodeAgentOfflineMessage:The node agent of ${notificationParam(event, 'hostname') || notificationParam(event, 'nodeAgentId').slice(0, 8)}:host: stopped reporting.`,
      link: adminServiceLink,
    },
    'node_agent.online': {
      title: $localize`:@@decabillNotifications-nodeAgentOnlineTitle:Node agent online`,
      message: (event) =>
        $localize`:@@decabillNotifications-nodeAgentOnlineMessage:The node agent of ${notificationParam(event, 'hostname') || notificationParam(event, 'nodeAgentId').slice(0, 8)}:host: is connected again.`,
      link: adminServiceLink,
    },
    'node_action.failed': {
      title: $localize`:@@decabillNotifications-nodeActionFailedTitle:Node action failed`,
      message: (event) =>
        $localize`:@@decabillNotifications-nodeActionFailedMessage:An action (${notificationParam(event, 'purpose')}:purpose:) failed on ${notificationParam(event, 'hostname') || notificationParam(event, 'nodeAgentId').slice(0, 8)}:host:.`,
      link: adminServiceLink,
    },
    'datev_export.completed': {
      title: $localize`:@@decabillNotifications-datevExportCompletedTitle:DATEV export ready`,
      message: (event) =>
        $localize`:@@decabillNotifications-datevExportCompletedMessage:The DATEV export for ${period(event)}:period: is ready (${notificationNumberParam(event, 'bookingCount')}:count: bookings).`,
      link: () => link(['/administration/datev-exports']),
    },
    'datev_export.failed': {
      title: $localize`:@@decabillNotifications-datevExportFailedTitle:DATEV export failed`,
      message: (event) =>
        $localize`:@@decabillNotifications-datevExportFailedMessage:The DATEV export for ${period(event)}:period: failed.`,
      link: () => link(['/administration/datev-exports']),
    },
    'datev.debtor_range_exhausted': {
      title: $localize`:@@decabillNotifications-debtorRangeExhaustedTitle:DATEV debtor numbers used up`,
      message: (event) =>
        $localize`:@@decabillNotifications-debtorRangeExhaustedMessage:All debtor account numbers from ${notificationParam(event, 'rangeStart')}:start: to ${notificationParam(event, 'rangeEnd')}:end: are assigned. Extend the range in the settings.`,
      link: () => link(['/administration/settings']),
    },
    'datev.creditor_range_exhausted': {
      title: $localize`:@@decabillNotifications-creditorRangeExhaustedTitle:DATEV creditor numbers used up`,
      message: (event) =>
        $localize`:@@decabillNotifications-creditorRangeExhaustedMessage:All creditor account numbers from ${notificationParam(event, 'rangeStart')}:start: to ${notificationParam(event, 'rangeEnd')}:end: are assigned. Extend the range in the settings.`,
      link: () => link(['/administration/settings']),
    },
    'accounting.bank_import.failed': {
      title: $localize`:@@decabillNotifications-bankImportFailedTitle:Bank import failed`,
      message: $localize`:@@decabillNotifications-bankImportFailedMessage:A bank statement could not be imported.`,
      link: () => link(['/administration/accounting', 'banking']),
    },
    'accounting.financial_account.sync_failed': {
      title: $localize`:@@decabillNotifications-financialAccountSyncFailedTitle:Balance sync failed`,
      message: (event) =>
        $localize`:@@decabillNotifications-financialAccountSyncFailedMessage:The balance of the ${notificationParam(event, 'processor') || notificationParam(event, 'kind')}:account: account could not be synchronized.`,
      link: () => link(['/administration/accounting', 'banking']),
    },
    'spool_job.failed': {
      title: $localize`:@@decabillNotifications-spoolJobFailedTitle:Spooler job failed`,
      message: (event) =>
        $localize`:@@decabillNotifications-spoolJobFailedMessage:A spooler job (${notificationParam(event, 'kind')}:kind:) failed after ${notificationNumberParam(event, 'attempts')}:attempts: attempts.`,
      link: () => link(['/administration/spooler']),
    },
    'search.reindex.failed': {
      title: $localize`:@@decabillNotifications-searchReindexFailedTitle:Search index rebuild failed`,
      message: $localize`:@@decabillNotifications-searchReindexFailedMessage:The search index could not be rebuilt. Search results may be incomplete.`,
    },
    'oss.threshold_exceeded': {
      title: $localize`:@@decabillNotifications-ossThresholdTitle:OSS threshold exceeded`,
      message: (event, format) =>
        $localize`:@@decabillNotifications-ossThresholdMessage:Cross-border B2C sales of ${notificationParam(event, 'calendarYear')}:year: exceed ${format.money(notificationParam(event, 'thresholdEur'), 'EUR')}:threshold:. Destination country VAT applies from now on.`,
      link: () => link(['/administration/accounting', 'vat-returns']),
    },
    'application.dependency_health_changed': {
      title: $localize`:@@decabillNotifications-dependencyHealthTitle:Platform status changed`,
      message: (event) =>
        $localize`:@@decabillNotifications-dependencyHealthMessage:${notificationParam(event, 'dependency')}:dependency: of ${notificationParam(event, 'serviceName')}:service: is now ${notificationParam(event, 'currentStatus')}:status:.`,
      link: () => link(['/updates']),
    },
    // Contributor event types (host management add-ons) last: core presenters win on conflicts.
    ...Object.fromEntries(Object.entries(contributed.types).filter(([type]) => !CORE_TYPES.has(type))),
  };

  return { types, sources: contributed.sources };
}

/** Types presented by the core (contributors cannot replace them). */
const CORE_TYPES = new Set(['addon.notice', 'addon.action_performed', 'addon.collection_failed']);

function textOf(
  value: NotificationPresenter['title'],
  event: ServerNotificationEvent,
  format: NotificationFormat,
): string {
  return typeof value === 'function' ? value(event, format) : value;
}

/**
 * Registers the Decabill presenters from the lazily loaded console routes. Links follow the viewer: admins and
 * managers open administration pages, customers their own pages.
 */
export function provideDecabillNotificationPresenters(): EnvironmentProviders {
  return provideRouteNotificationPresenters(() => {
    const modules = inject(CONTRIBUTOR_UI_MODULES);
    let staff = false;

    // App-lifetime subscription (the console routes are never destroyed while signed in).
    inject(AuthenticationFacade).canAccessBillingAdministration$.subscribe((value) => (staff = value));

    return decabillNotificationPresenters(
      createDecabillNotificationContext(() => staff),
      modules,
    );
  });
}
