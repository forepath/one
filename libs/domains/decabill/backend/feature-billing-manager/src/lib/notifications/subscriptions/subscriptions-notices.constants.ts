import { eventKey, type EventNotice } from '@forepath/shared/backend/util-contributors';

import type { BillingNotificationEventType } from '../billing-notification.events';

const ADDON_PROVISION_FAILED_KEY = eventKey('addon.provision_failed', 'subscriptionId', 'addonId');
const PROVISION_FAILED_KEY = eventKey('subscription.provision_failed', 'id');
const CONFIG_CHANGE_FAILED_KEY = eventKey('subscription.config_change_failed', 'id');
const SERVICE_SUSPENDED_KEY = eventKey('subscription.service.suspended', 'itemId');
const SERVER_DELETION_FAILED_KEY = eventKey('subscription.service.deletion_failed', 'itemId');
const ADDON: EventNotice['params'] = [
  'subscriptionId',
  'subscriptionNumber',
  'planName',
  'addonId',
  'addonKey',
  'addonName',
  'subscriptionAddonId',
];
const SERVICE_ITEM: EventNotice['params'] = ['subscriptionId', 'itemId'];
const SUBSCRIPTION: EventNotice['params'] = [
  ['subscriptionId', 'id'],
  ['subscriptionNumber', 'number'],
];
const SERVER_DELETION: EventNotice['params'] = [
  ...SERVICE_ITEM,
  'subscriptionNumber',
  'providerId',
  'providerReference',
];

/** Messages in the consoles. Events that are not listed only go to webhooks. */
export const SUBSCRIPTIONS_NOTICES = {
  // Add-on lifecycle.
  'addon.activated': {
    audience: 'customer',
    severity: 'success',
    params: ADDON,
    resolves: ADDON_PROVISION_FAILED_KEY,
  },
  'addon.deactivated': { audience: 'customer', severity: 'info', params: ADDON },
  'addon.provision_failed': {
    audience: 'customer',
    severity: 'danger',
    params: ADDON,
    resolveKey: ADDON_PROVISION_FAILED_KEY,
  },
  'addon.teardown_failed': { audience: 'customer', severity: 'danger', params: ADDON },
  'addon.action_performed': {
    audience: 'customer',
    // Synchronous actions are confirmed by the console that triggered them; only failed asynchronous outcomes
    // (`status`, e.g. a commit-confirm network change) are announced. Applied / rolled back changes have own events.
    severity: (data) => (data['status'] === 'failed' ? 'danger' : null),
    params: [...SERVICE_ITEM, 'moduleKey', 'action', 'resourceType', 'resourceId', 'changeId', 'status'],
  },
  // Services.
  'subscription.provisioned': {
    audience: 'customer',
    severity: 'success',
    params: [...SUBSCRIPTION, 'itemId', 'hostname', 'service'],
    resolves: PROVISION_FAILED_KEY,
  },
  'subscription.provision_failed': {
    audience: 'customer',
    severity: 'danger',
    params: [...SUBSCRIPTION, 'itemId'],
    resolveKey: PROVISION_FAILED_KEY,
  },
  'subscription.config_changed': {
    audience: 'customer',
    severity: 'success',
    params: [...SUBSCRIPTION, 'configChangeId'],
    resolves: CONFIG_CHANGE_FAILED_KEY,
  },
  'subscription.config_change_failed': {
    audience: 'customer',
    severity: 'danger',
    params: [...SUBSCRIPTION, 'configChangeId', 'errorCode'],
    resolveKey: CONFIG_CHANGE_FAILED_KEY,
  },
  'subscription.service.suspended': {
    audience: 'customer',
    severity: 'warning',
    params: [...SERVICE_ITEM, 'source'],
    resolveKey: SERVICE_SUSPENDED_KEY,
  },
  'subscription.service.unsuspended': {
    audience: 'customer',
    severity: 'success',
    params: [...SERVICE_ITEM, 'source'],
    resolves: SERVICE_SUSPENDED_KEY,
  },
  'subscription.service.left_in_customer_cloud': {
    audience: 'customer',
    severity: 'warning',
    params: [...SERVICE_ITEM, 'subscriptionNumber', 'customerCloudAccountId'],
  },
  // Operations (admins and managers).
  'subscription.service.deletion_failed': {
    audience: 'staff',
    severity: 'danger',
    params: SERVER_DELETION,
    resolveKey: SERVER_DELETION_FAILED_KEY,
  },
  'subscription.service.deletion_resolved': {
    audience: 'staff',
    severity: 'success',
    params: SERVER_DELETION,
    resolves: SERVER_DELETION_FAILED_KEY,
  },
  'addon.collection_failed': {
    audience: 'staff',
    severity: 'warning',
    params: ['subscriptionId', 'itemId', 'addonId', 'addonKey', 'addonName', 'planName'],
  },
} satisfies Partial<Record<BillingNotificationEventType, EventNotice>>;
