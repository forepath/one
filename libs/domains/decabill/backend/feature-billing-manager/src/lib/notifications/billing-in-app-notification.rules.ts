import type { InAppNotificationSeverity } from '@forepath/shared/backend';

import type { BillingNotificationEventType } from './billing-notification.events';

/**
 * Who receives a live (in-app) notification of a billing event:
 * - `customer`: the owning customer (`profile:<customerProfileId>`, falls back to `user:<clientId>`) plus staff with
 *   the "customer events" preference (`staff:customer-events`).
 * - `signer`: only the account of the invited party (`user:<data.userId>`).
 * - `staff`: admins and managers (`staff:admins`).
 */
export type BillingInAppAudienceKind = 'customer' | 'signer' | 'staff';

/** A whitelisted param: the payload key, or `[eventKey, payloadKey]` to rename it for the console. */
export type BillingInAppParamSpec = string | readonly [string, string];

export interface BillingInAppNotificationRule {
  audience: BillingInAppAudienceKind;
  /** Fixed severity or one derived from the payload (`null` = no live notification for this payload). */
  severity: InAppNotificationSeverity | ((data: Readonly<Record<string, unknown>>) => InAppNotificationSeverity | null);
  /**
   * Params sent to the consoles: ids, numbers, names and codes only. Never emails, addresses, IBANs, secrets, scan
   * paths, logs or provider error texts (`errorMessage`, `error`, `message` are never whitelisted).
   */
  params: readonly BillingInAppParamSpec[];
  /**
   * Problem events: key of the condition (`<event type>:<target id>`); the stored notification stays a current problem
   * until a "back to normal" event resolves the key (`null` = not resolvable for this payload).
   */
  resolveKey?: (data: Readonly<Record<string, unknown>>) => string | null;
  /**
   * "Back to normal" events: key of the condition they end. The registrar resolves it (stored notifications of the key
   * turn resolved for all recipients) and publishes the event as usual.
   */
  resolves?: (data: Readonly<Record<string, unknown>>) => string | null;
}

/** The resolved live notification of one published billing event. */
export interface BillingInAppNotificationDraft {
  type: BillingNotificationEventType;
  audience: BillingInAppAudienceKind;
  severity: InAppNotificationSeverity;
  params: Record<string, string | number | boolean | null>;
  /** Condition key of a problem event (see {@link BillingInAppNotificationRule.resolveKey}). */
  resolveKey?: string;
}

/** Non-empty string value of a payload key, or `null`. */
function idOf(data: Readonly<Record<string, unknown>>, key: string): string | null {
  const value = data[key];

  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** `<prefix>:<id>` of a payload id (`null` without id). */
function keyed(prefix: string, ...keys: string[]): (data: Readonly<Record<string, unknown>>) => string | null {
  return (data) => {
    const ids = keys.map((key) => idOf(data, key));

    return ids.every((id) => id !== null) ? `${prefix}:${ids.join(':')}` : null;
  };
}

/**
 * Condition keys of the resolvable problem events (stored notifications of a key turn resolved when the matching
 * "back to normal" event arrives). Subscription payloads carry the subscription id as `id`, invoice payloads the
 * invoice id as `id`.
 */
export const BILLING_RESOLVE_KEYS = {
  antivirusThreat: keyed('antivirus_threat', 'itemId'),
  serviceSuspended: keyed('subscription.service.suspended', 'itemId'),
  provisionFailed: keyed('subscription.provision_failed', 'id'),
  configChangeFailed: keyed('subscription.config_change_failed', 'id'),
  addonProvisionFailed: keyed('addon.provision_failed', 'subscriptionId', 'addonId'),
  paymentFailed: keyed('payment.failed', 'id'),
  serverDeletionFailed: keyed('subscription.service.deletion_failed', 'itemId'),
  nodeAgentOffline: keyed('node_agent.offline', 'nodeAgentId'),
  systemUpdateFailed: keyed('system_update.failed', 'itemId', 'action'),
  appInstallationFailed: keyed('app_installation.failed', 'installationId'),
  backupProblem: keyed('backup.problem', 'planId'),
  alert: keyed('alert', 'alertId'),
  domainProblem: keyed('domain.problem', 'domainId'),
  appRepositorySyncFailed: keyed('app_repository.sync_failed', 'repositoryId'),
  customerDnsAccountInvalid: keyed('customer_dns_account.verification_failed', 'customerDnsAccountId'),
  customerCloudAccountInvalid: keyed('customer_cloud_account.verification_failed', 'customerCloudAccountId'),
  customerDnsAccountLocked: keyed('customer_dns_account.locked', 'customerDnsAccountId'),
  customerCloudAccountLocked: keyed('customer_cloud_account.locked', 'customerCloudAccountId'),
} as const;

/** Resolve key of open Antivirus threats of a service (resolved by the Antivirus service, not by an event). */
export function antivirusThreatResolveKey(itemId: string): string {
  return `antivirus_threat:${itemId}`;
}

const SERVICE_ITEM: readonly BillingInAppParamSpec[] = ['subscriptionId', 'itemId'];
const SERVER_DELETION: readonly BillingInAppParamSpec[] = [
  ...SERVICE_ITEM,
  'subscriptionNumber',
  'providerId',
  'providerReference',
];
const DOMAIN: readonly BillingInAppParamSpec[] = [...SERVICE_ITEM, 'domainId', 'name', 'action', 'expiresAt'];
const BACKUP: readonly BillingInAppParamSpec[] = [...SERVICE_ITEM, 'backupId', 'serviceName', 'planId', 'planName'];
const BACKUP_RESTORE: readonly BillingInAppParamSpec[] = [
  ...SERVICE_ITEM,
  'restoreId',
  'backupId',
  'serviceName',
  'scope',
];
const ALERT: readonly BillingInAppParamSpec[] = [
  ...SERVICE_ITEM,
  'serviceName',
  'alertId',
  'ruleId',
  'ruleName',
  'ruleNameDe',
  'value',
  'threshold',
  'unit',
];
const APP_INSTALLATION: readonly BillingInAppParamSpec[] = [
  ...SERVICE_ITEM,
  // Instead of a service, for applications in swarms.
  'swarmId',
  'installationId',
  'app',
  'name',
  'version',
];
const SUBSCRIPTION: readonly BillingInAppParamSpec[] = [
  ['subscriptionId', 'id'],
  ['subscriptionNumber', 'number'],
];
const ADDON: readonly BillingInAppParamSpec[] = [
  'subscriptionId',
  'subscriptionNumber',
  'planName',
  'addonId',
  'addonKey',
  'addonName',
  'subscriptionAddonId',
];
const INVOICE: readonly BillingInAppParamSpec[] = [
  ['invoiceId', 'id'],
  'invoiceNumber',
  'subscriptionId',
  'currency',
  'totalGross',
  'balanceDue',
];
const NODE_AGENT: readonly BillingInAppParamSpec[] = [
  'nodeAgentId',
  ['itemId', 'subscriptionItemId'],
  'subscriptionId',
  'hostname',
];
const INTERCONNECT_PEERING: readonly BillingInAppParamSpec[] = ['peeringId', 'networkId', 'peerNetworkId'];
const DATEV_EXPORT: readonly BillingInAppParamSpec[] = [
  ['exportId', 'id'],
  'scope',
  'periodYear',
  'periodMonth',
  'bookingCount',
  'invoiceCount',
];
const DATEV_RANGE: readonly BillingInAppParamSpec[] = ['rangeStart', 'rangeEnd', 'allocationScope'];

/** Dependency states of the instance heartbeat (`healthy`, `degraded`, `unknown`, `not_applicable`). */
function dependencyHealthSeverity(data: Readonly<Record<string, unknown>>): InAppNotificationSeverity {
  const status = String(data['currentStatus'] ?? '');

  if (status === 'healthy' || status === 'not_applicable') {
    return 'success';
  }

  return status === 'degraded' ? 'danger' : 'warning';
}

/**
 * Live notification catalog of Decabill. Events not listed here are webhooks only. `addon.notice` is not listed: the
 * module sink (`BillingNotificationSinkService`) publishes it itself (rate limited, with the module's default message).
 */
export const BILLING_IN_APP_NOTIFICATION_RULES: Partial<
  Record<BillingNotificationEventType, BillingInAppNotificationRule>
> = {
  // Host management add-ons.
  'antivirus_threat.detected': {
    audience: 'customer',
    severity: 'danger',
    params: [...SERVICE_ITEM, 'scanId', 'kind', 'infectedFiles'],
    // Resolved by the Antivirus service once no open findings remain on the server.
    resolveKey: BILLING_RESOLVE_KEYS.antivirusThreat,
  },
  'antivirus_scan.completed': {
    audience: 'customer',
    // Findings are announced by `antivirus_threat.detected` (danger) right after.
    severity: 'success',
    params: [...SERVICE_ITEM, 'scanId', 'kind', 'scannedFiles', 'infectedFiles'],
  },
  'antivirus_scan.failed': {
    audience: 'customer',
    severity: 'warning',
    params: [...SERVICE_ITEM, 'scanId', 'kind'],
  },
  'system_update.completed': {
    audience: 'customer',
    // A refresh only reloads the package lists (the console shows its result): no "updates installed" notification.
    severity: (data) => (data['action'] === 'refresh' ? null : 'success'),
    params: [...SERVICE_ITEM, 'runId', 'action', 'manager', 'packageCount'],
    // A later finished task of the same action and service ends a failed one (an install does not end a failed
    // upgrade); a package list refresh ends nothing.
    resolves: (data) => (data['action'] === 'refresh' ? null : BILLING_RESOLVE_KEYS.systemUpdateFailed(data)),
  },
  'system_update.failed': {
    audience: 'customer',
    severity: 'danger',
    params: [...SERVICE_ITEM, 'runId', 'action', 'manager', 'packageCount', 'exitCode'],
    resolveKey: BILLING_RESOLVE_KEYS.systemUpdateFailed,
  },
  'network_change.applied': {
    audience: 'customer',
    // IDS / IPS put back by itself, for example after a restart of the server: nobody has changed anything.
    severity: (data) => (data['kind'] === 'ips.repair' ? null : 'success'),
    params: [...SERVICE_ITEM, 'changeId', 'kind'],
  },
  'network_change.rolled_back': {
    audience: 'customer',
    severity: 'warning',
    params: [...SERVICE_ITEM, 'changeId', 'kind'],
  },
  'firewall_rule.created': {
    audience: 'customer',
    severity: 'info',
    params: [...SERVICE_ITEM, 'ruleId', 'backend'],
  },
  'firewall_rule.deleted': {
    audience: 'customer',
    severity: 'info',
    params: [...SERVICE_ITEM, 'ruleId', 'backend'],
  },
  // Interconnect (peering events to both sides). Network create / update / delete and a member leaving are confirmed
  // by the console that triggered them; member join / failure and link up / down reach the console as resolvable
  // add-on notices of the service (`interconnect.join_failed`, `interconnect.link_down`): webhooks only here.
  'interconnect_peering.requested': { audience: 'customer', severity: 'info', params: INTERCONNECT_PEERING },
  'interconnect_peering.accepted': { audience: 'customer', severity: 'info', params: INTERCONNECT_PEERING },
  'interconnect_peering.revoked': { audience: 'customer', severity: 'info', params: INTERCONNECT_PEERING },
  // Application Store (values, secrets and outputs are never in the payload).
  'app_installation.installed': {
    audience: 'customer',
    severity: 'success',
    params: APP_INSTALLATION,
    resolves: BILLING_RESOLVE_KEYS.appInstallationFailed,
  },
  'app_installation.updated': {
    audience: 'customer',
    severity: 'success',
    params: [...APP_INSTALLATION, 'previousVersion'],
    resolves: BILLING_RESOLVE_KEYS.appInstallationFailed,
  },
  'app_installation.uninstalled': { audience: 'customer', severity: 'info', params: APP_INSTALLATION },
  'app_installation.failed': {
    audience: 'customer',
    severity: 'danger',
    params: [...APP_INSTALLATION, 'operation'],
    resolveKey: BILLING_RESOLVE_KEYS.appInstallationFailed,
  },
  'app_installation.taken_down': { audience: 'customer', severity: 'warning', params: APP_INSTALLATION },
  'domain.activated': {
    audience: 'customer',
    severity: 'success',
    params: DOMAIN,
    resolves: BILLING_RESOLVE_KEYS.domainProblem,
  },
  'domain.failed': {
    audience: 'customer',
    severity: 'danger',
    params: [...DOMAIN, 'errorCode'],
    resolveKey: BILLING_RESOLVE_KEYS.domainProblem,
  },
  'domain.renewed': {
    audience: 'customer',
    severity: 'success',
    params: DOMAIN,
    resolves: BILLING_RESOLVE_KEYS.domainProblem,
  },
  'domain.renewal_failed': {
    audience: 'customer',
    severity: 'danger',
    params: [...DOMAIN, 'errorCode'],
    resolveKey: BILLING_RESOLVE_KEYS.domainProblem,
  },
  'domain.expiring': { audience: 'customer', severity: 'warning', params: DOMAIN },
  'domain.expired': { audience: 'customer', severity: 'danger', params: DOMAIN },
  'domain.verification_required': { audience: 'customer', severity: 'warning', params: DOMAIN },
  'domain.transfer_out': { audience: 'customer', severity: 'warning', params: DOMAIN },
  'domain.ended': {
    audience: 'customer',
    severity: 'info',
    params: DOMAIN,
    resolves: BILLING_RESOLVE_KEYS.domainProblem,
  },
  // Backups: nightly successes stay quiet (they end an open problem); a completed manual one is seen in the console.
  'backup.completed': {
    audience: 'customer',
    severity: () => null,
    params: BACKUP,
    resolves: BILLING_RESOLVE_KEYS.backupProblem,
  },
  'backup.failed': {
    audience: 'customer',
    severity: 'danger',
    params: [...BACKUP, 'errorCode'],
    resolveKey: BILLING_RESOLVE_KEYS.backupProblem,
  },
  'backup.overdue': {
    audience: 'customer',
    severity: 'warning',
    params: [...SERVICE_ITEM, 'serviceName', 'planId', 'planName', 'lastSuccessAt'],
    resolveKey: BILLING_RESOLVE_KEYS.backupProblem,
  },
  'backup_restore.completed': { audience: 'customer', severity: 'success', params: BACKUP_RESTORE },
  'backup_restore.failed': { audience: 'customer', severity: 'danger', params: [...BACKUP_RESTORE, 'errorCode'] },
  'backup_target.missing': { audience: 'customer', severity: 'warning', params: [...SERVICE_ITEM, 'serviceName'] },
  // Alerts on a notice of an add-on stay quiet: the notice itself already shows.
  'alert.triggered': {
    audience: 'customer',
    severity: (data) => (data['noticeCode'] ? null : (data['severity'] as InAppNotificationSeverity)),
    params: ALERT,
    resolveKey: BILLING_RESOLVE_KEYS.alert,
  },
  'alert.resolved': {
    audience: 'customer',
    severity: (data) => (!data['noticeCode'] && data['reason'] === 'recovered' ? 'success' : null),
    params: ALERT,
    resolves: BILLING_RESOLVE_KEYS.alert,
  },
  // Domains of customers (name only); adding, changing and deleting is confirmed by the console itself.
  'dns_zone.activated': { audience: 'customer', severity: 'success', params: [['zoneId', 'id'], 'name'] },
  'dns_zone.expiring': { audience: 'customer', severity: 'warning', params: [['zoneId', 'id'], 'name', 'removalAt'] },
  'dns_zone.expired': { audience: 'customer', severity: 'warning', params: [['zoneId', 'id'], 'name'] },
  'dns_zone.records_left': {
    audience: 'customer',
    severity: 'warning',
    params: [['zoneId', 'id'], 'name', 'records'],
  },
  // Own DNS accounts of customers, like the cloud accounts: names and codes only, never credentials.
  // Locked by staff, like suspended services; the unlock ends the notice.
  'customer_dns_account.locked': {
    audience: 'customer',
    severity: 'warning',
    params: ['customerDnsAccountId', 'name', 'providerType'],
    resolveKey: BILLING_RESOLVE_KEYS.customerDnsAccountLocked,
  },
  'customer_dns_account.unlocked': {
    audience: 'customer',
    severity: 'success',
    params: ['customerDnsAccountId', 'name', 'providerType'],
    resolves: BILLING_RESOLVE_KEYS.customerDnsAccountLocked,
  },
  'customer_dns_account.verification_failed': {
    audience: 'customer',
    severity: 'danger',
    params: ['customerDnsAccountId', 'name', 'providerType', 'verificationErrorCode'],
    resolveKey: BILLING_RESOLVE_KEYS.customerDnsAccountInvalid,
  },
  'customer_dns_account.verified': {
    audience: 'customer',
    severity: () => null,
    params: ['customerDnsAccountId', 'name', 'providerType'],
    resolves: BILLING_RESOLVE_KEYS.customerDnsAccountInvalid,
  },
  'app_repository.synced': {
    audience: 'staff',
    // Routine refreshes stay quiet; a sync after a failure ends the failure.
    severity: () => null,
    params: ['repositoryId', 'name'],
    resolves: BILLING_RESOLVE_KEYS.appRepositorySyncFailed,
  },
  'app_repository.sync_failed': {
    audience: 'staff',
    severity: 'warning',
    params: ['repositoryId', 'name'],
    resolveKey: BILLING_RESOLVE_KEYS.appRepositorySyncFailed,
  },
  // Add-on lifecycle.
  'addon.activated': {
    audience: 'customer',
    severity: 'success',
    params: ADDON,
    resolves: BILLING_RESOLVE_KEYS.addonProvisionFailed,
  },
  'addon.deactivated': { audience: 'customer', severity: 'info', params: ADDON },
  'addon.provision_failed': {
    audience: 'customer',
    severity: 'danger',
    params: ADDON,
    resolveKey: BILLING_RESOLVE_KEYS.addonProvisionFailed,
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
    resolves: BILLING_RESOLVE_KEYS.provisionFailed,
  },
  'subscription.provision_failed': {
    audience: 'customer',
    severity: 'danger',
    params: [...SUBSCRIPTION, 'itemId'],
    resolveKey: BILLING_RESOLVE_KEYS.provisionFailed,
  },
  'subscription.config_changed': {
    audience: 'customer',
    severity: 'success',
    params: [...SUBSCRIPTION, 'configChangeId'],
    resolves: BILLING_RESOLVE_KEYS.configChangeFailed,
  },
  'subscription.config_change_failed': {
    audience: 'customer',
    severity: 'danger',
    params: [...SUBSCRIPTION, 'configChangeId', 'errorCode'],
    resolveKey: BILLING_RESOLVE_KEYS.configChangeFailed,
  },
  'subscription.service.suspended': {
    audience: 'customer',
    severity: 'warning',
    params: [...SERVICE_ITEM, 'source'],
    resolveKey: BILLING_RESOLVE_KEYS.serviceSuspended,
  },
  'subscription.service.unsuspended': {
    audience: 'customer',
    severity: 'success',
    params: [...SERVICE_ITEM, 'source'],
    resolves: BILLING_RESOLVE_KEYS.serviceSuspended,
  },
  'subscription.service.left_in_customer_cloud': {
    audience: 'customer',
    severity: 'warning',
    params: [...SERVICE_ITEM, 'subscriptionNumber', 'customerCloudAccountId'],
  },
  // Customer cloud accounts (own provider credentials): names and codes only, never credentials.
  // Locked by staff, like suspended services; the unlock ends the notice.
  'customer_cloud_account.locked': {
    audience: 'customer',
    severity: 'warning',
    params: ['customerCloudAccountId', 'name', 'providerId'],
    resolveKey: BILLING_RESOLVE_KEYS.customerCloudAccountLocked,
  },
  'customer_cloud_account.unlocked': {
    audience: 'customer',
    severity: 'success',
    params: ['customerCloudAccountId', 'name', 'providerId'],
    resolves: BILLING_RESOLVE_KEYS.customerCloudAccountLocked,
  },
  'customer_cloud_account.verification_failed': {
    audience: 'customer',
    severity: 'danger',
    params: ['customerCloudAccountId', 'name', 'providerId', 'verificationErrorCode'],
    resolveKey: BILLING_RESOLVE_KEYS.customerCloudAccountInvalid,
  },
  'customer_cloud_account.verified': {
    audience: 'customer',
    // Routine verifications stay quiet; a successful one ends a rejected-credentials problem.
    severity: () => null,
    params: ['customerCloudAccountId', 'name', 'providerId'],
    resolves: BILLING_RESOLVE_KEYS.customerCloudAccountInvalid,
  },
  // Payments and documents.
  'payment.succeeded': {
    audience: 'customer',
    severity: 'success',
    params: INVOICE,
    resolves: BILLING_RESOLVE_KEYS.paymentFailed,
  },
  'payment.failed': {
    audience: 'customer',
    severity: 'danger',
    params: INVOICE,
    resolveKey: BILLING_RESOLVE_KEYS.paymentFailed,
  },
  'invoice.issued': { audience: 'customer', severity: 'info', params: INVOICE },
  'offer.sent': { audience: 'customer', severity: 'info', params: ['offerId', 'offerNumber', 'channel'] },
  'document.party.invited': {
    audience: 'signer',
    severity: 'info',
    params: ['documentId', 'number', 'partyId', 'roleKey', 'action'],
  },
  'document.completed': { audience: 'customer', severity: 'success', params: ['documentId', 'number'] },
  // Operations (admins and managers).
  'subscription.service.deletion_failed': {
    audience: 'staff',
    severity: 'danger',
    params: SERVER_DELETION,
    resolveKey: BILLING_RESOLVE_KEYS.serverDeletionFailed,
  },
  'subscription.service.deletion_resolved': {
    audience: 'staff',
    severity: 'success',
    params: SERVER_DELETION,
    resolves: BILLING_RESOLVE_KEYS.serverDeletionFailed,
  },
  'node_agent.offline': {
    audience: 'staff',
    severity: 'warning',
    params: NODE_AGENT,
    resolveKey: BILLING_RESOLVE_KEYS.nodeAgentOffline,
  },
  'node_agent.online': {
    audience: 'staff',
    severity: 'success',
    params: NODE_AGENT,
    resolves: BILLING_RESOLVE_KEYS.nodeAgentOffline,
  },
  'node_action.failed': {
    audience: 'staff',
    severity: 'danger',
    params: [...NODE_AGENT, 'actionId', 'purpose', 'exitCode'],
  },
  'datev_export.completed': { audience: 'staff', severity: 'success', params: DATEV_EXPORT },
  'datev_export.failed': { audience: 'staff', severity: 'danger', params: DATEV_EXPORT },
  'accounting.bank_import.failed': {
    audience: 'staff',
    severity: 'danger',
    params: ['importId', 'financialAccountId', 'format'],
  },
  'accounting.financial_account.sync_failed': {
    audience: 'staff',
    severity: 'warning',
    params: ['financialAccountId', 'kind', 'processor', 'currency', 'errorCode'],
  },
  'spool_job.failed': {
    audience: 'staff',
    severity: 'danger',
    params: ['spoolJobId', 'kind', 'outputTarget', 'documentType', 'documentId', 'attempts', 'errorCode'],
  },
  // `search.reindex.completed` is not relayed: the scheduled reindex (every 15 minutes) would toast every run.
  'search.reindex.failed': { audience: 'staff', severity: 'danger', params: [] },
  'oss.threshold_exceeded': {
    audience: 'staff',
    severity: 'warning',
    params: ['calendarYear', 'crossBorderB2cNetTotal', 'thresholdEur'],
  },
  'datev.debtor_range_exhausted': { audience: 'staff', severity: 'danger', params: DATEV_RANGE },
  'datev.creditor_range_exhausted': { audience: 'staff', severity: 'danger', params: DATEV_RANGE },
  'application.dependency_health_changed': {
    audience: 'staff',
    severity: dependencyHealthSeverity,
    params: ['serviceName', 'dependency', 'previousStatus', 'currentStatus'],
  },
  'addon.collection_failed': {
    audience: 'staff',
    severity: 'warning',
    params: ['subscriptionId', 'itemId', 'addonId', 'addonKey', 'addonName', 'planName'],
  },
};

function ruleOf(type: BillingNotificationEventType): BillingInAppNotificationRule | undefined {
  return Object.prototype.hasOwnProperty.call(BILLING_IN_APP_NOTIFICATION_RULES, type)
    ? BILLING_IN_APP_NOTIFICATION_RULES[type]
    : undefined;
}

/** Condition key a "back to normal" event ends, or `null` (also for events whose live notification is suppressed). */
export function resolvedBillingConditionKey(
  type: BillingNotificationEventType,
  data: Readonly<Record<string, unknown>>,
): string | null {
  return ruleOf(type)?.resolves?.(data ?? {}) ?? null;
}

/** Live notification of a published billing event, or `null` when the event is webhook-only. */
export function resolveBillingInAppNotification(
  type: BillingNotificationEventType,
  data: Readonly<Record<string, unknown>>,
): BillingInAppNotificationDraft | null {
  const rule = ruleOf(type);

  if (!rule) {
    return null;
  }

  const severity = typeof rule.severity === 'function' ? rule.severity(data ?? {}) : rule.severity;

  if (!severity) {
    return null;
  }

  const resolveKey = rule.resolveKey?.(data ?? {}) ?? null;

  return {
    type,
    audience: rule.audience,
    severity,
    params: pickBillingInAppParams(data, rule.params),
    ...(resolveKey ? { resolveKey } : {}),
  };
}

/** Whitelisted primitive params (nested values, functions and unlisted keys are dropped). */
export function pickBillingInAppParams(
  data: Readonly<Record<string, unknown>> | null | undefined,
  specs: readonly BillingInAppParamSpec[],
): Record<string, string | number | boolean | null> {
  const params: Record<string, string | number | boolean | null> = {};

  if (!data || typeof data !== 'object') {
    return params;
  }

  for (const spec of specs) {
    const [target, source] = typeof spec === 'string' ? [spec, spec] : spec;

    if (!Object.prototype.hasOwnProperty.call(data, source)) {
      continue;
    }

    const value = data[source];

    if (value === null) {
      params[target] = null;
    } else if (typeof value === 'string' || typeof value === 'boolean') {
      params[target] = value;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      params[target] = value;
    }
  }

  return params;
}
