import {
  AdminBillNowJobName,
  DatevExportJobName,
  DocumentSigningJobName,
  DunningJobName,
  SpoolerJobName,
  VatIdValidationJobName,
} from '@forepath/decabill/backend';
import {
  buildCoordinatorJobId,
  envCronOrDefault,
  getWebhookDeliveryRetentionCoordinatorIntervalMs,
  UPDATE_CHECK_JOB_NAME,
  WEBHOOK_DELIVERY_RETENTION_COORDINATOR,
} from '@forepath/shared/backend';

/** Central registry for billing-manager BullMQ queues, job names, and coordinator schedules. */

export const BILLING_QUEUE_NAME = 'billing';

export const BillingJobName = {
  SUBSCRIPTION_BILLING_COORDINATOR: 'subscription-billing.coordinator',
  SUBSCRIPTION_BILLING_UNIT: 'subscription-billing.unit',
  SUBSCRIPTION_EXPIRATION_COORDINATOR: 'subscription-expiration.coordinator',
  SUBSCRIPTION_EXPIRATION_UNIT: 'subscription-expiration.unit',
  SUBSCRIPTION_WITHDRAWAL_COORDINATOR: 'subscription-withdrawal.coordinator',
  SUBSCRIPTION_WITHDRAWAL_UNIT: 'subscription-withdrawal.unit',
  SUBSCRIPTION_INSTANT_CANCEL_COORDINATOR: 'subscription-instant-cancel.coordinator',
  SUBSCRIPTION_INSTANT_CANCEL_UNIT: 'subscription-instant-cancel.unit',
  SUBSCRIPTION_PROVISIONING_COORDINATOR: 'subscription-provisioning.coordinator',
  SUBSCRIPTION_PROVISIONING_UNIT: 'subscription-provisioning.unit',
  SUBSCRIPTION_CONFIG_CHANGE_COORDINATOR: 'subscription-config-change.coordinator',
  SUBSCRIPTION_CONFIG_CHANGE_UNIT: 'subscription-config-change.unit',
  SCRIPT_PAYLOAD_CLEANUP_COORDINATOR: 'script-payload-cleanup.coordinator',
  ADDON_METRICS_COLLECT_COORDINATOR: 'addon-metrics-collect.coordinator',
  SERVER_TEARDOWN_RETRY_COORDINATOR: 'server-teardown-retry.coordinator',
  NODE_AGENT_MAINTENANCE_COORDINATOR: 'node-agent-maintenance.coordinator',
  INVOICE_OVERDUE_COORDINATOR: 'invoice-overdue.coordinator',
  INVOICE_OVERDUE_UNIT: 'invoice-overdue.unit',
  OPEN_POSITION_INVOICE_COORDINATOR: 'open-position-invoice.coordinator',
  OPEN_POSITION_INVOICE_UNIT: 'open-position-invoice.unit',
  INVOICE_AUTO_PAYMENT_COORDINATOR: 'invoice-auto-payment.coordinator',
  INVOICE_AUTO_PAYMENT_UNIT: 'invoice-auto-payment.unit',
  RENEWAL_REMINDER_COORDINATOR: 'renewal-reminder.coordinator',
  RENEWAL_REMINDER_UNIT: 'renewal-reminder.unit',
  SUBSCRIPTION_ITEM_UPDATE_COORDINATOR: 'subscription-item-update.coordinator',
  SUBSCRIPTION_ITEM_UPDATE_UNIT: 'subscription-item-update.unit',
  BACKORDER_RETRY_COORDINATOR: 'backorder-retry.coordinator',
  BACKORDER_RETRY_UNIT: 'backorder-retry.unit',
  ARTICLE_ORDER_BACKORDER_COORDINATOR: 'article-order-backorder.coordinator',
  ARTICLE_ORDER_BACKORDER_UNIT: 'article-order-backorder.unit',
  ADMIN_BILL_NOW_COORDINATOR: AdminBillNowJobName.COORDINATOR,
  ADMIN_BILL_NOW_UNIT: AdminBillNowJobName.UNIT,
  DATEV_EXPORT_COORDINATOR: DatevExportJobName.COORDINATOR,
  DATEV_EXPORT_UNIT: DatevExportJobName.UNIT,
  PRICE_RECALC_COORDINATOR: 'price-recalc.coordinator',
  PRICE_RECALC_UNIT: 'price-recalc.unit',
  PLAN_PRICE_MIGRATE_UNIT: 'plan-price-migrate.unit',
  METER_COLLECT_COORDINATOR: 'meter-collect.coordinator',
  METER_COLLECT_UNIT: 'meter-collect.unit',
  CONTRIBUTOR_COLLECT_COORDINATOR: 'contributor-collect.coordinator',
  CONTRIBUTOR_COLLECT_UNIT: 'contributor-collect.unit',
  VAT_ID_VALIDATION_UNIT: VatIdValidationJobName.UNIT,
  WEBHOOK_DELIVERY_RETENTION_COORDINATOR,
  UPDATE_CHECK: UPDATE_CHECK_JOB_NAME,
  ACCOUNTING_CATCH_UP_COORDINATOR: 'accounting-catch-up.coordinator',
  ACCOUNTING_FX_RATES_COORDINATOR: 'accounting-fx-rates.coordinator',
  ACCOUNTING_PROCESSOR_SYNC_COORDINATOR: 'accounting-processor-sync.coordinator',
  COST_CENTER_CATCH_UP_COORDINATOR: 'cost-center-catch-up.coordinator',
  COST_CENTER_ALLOCATION_COORDINATOR: 'cost-center-allocation.coordinator',
  VEHICLE_REMINDERS_COORDINATOR: 'vehicle-reminders.coordinator',
  SEARCH_REINDEX_COORDINATOR: 'search-reindex.coordinator',
  SEARCH_REINDEX_UNIT: 'search-reindex.unit',
  SEARCH_INDEX_SYNC_UNIT: 'search-index-sync.unit',
  STORED_FILES_BACKFILL_COORDINATOR: 'stored-files.backfill.coordinator',
  STORED_FILES_BACKFILL_UNIT: 'stored-files.backfill.unit',
  OFFER_EXPIRATION_COORDINATOR: 'offer-expiration.coordinator',
  OFFER_EXPIRATION_UNIT: 'offer-expiration.unit',
  OFFER_FULFILLMENT_COORDINATOR: 'offer-fulfillment.coordinator',
  OFFER_FULFILLMENT_UNIT: 'offer-fulfillment.unit',
  OFFER_INVOICE_RELEASE_COORDINATOR: 'offer-invoice-release.coordinator',
  OFFER_INVOICE_RELEASE_UNIT: 'offer-invoice-release.unit',
  DOCUMENT_COMPLETION_COORDINATOR: 'document-completion.coordinator',
  DOCUMENT_COMPLETION_UNIT: 'document-completion.unit',
  DOCUMENT_REMINDERS_COORDINATOR: DocumentSigningJobName.REMINDERS_COORDINATOR,
  DOCUMENT_REMINDERS_UNIT: DocumentSigningJobName.REMINDERS_UNIT,
  DOCUMENT_EXPIRATION_COORDINATOR: DocumentSigningJobName.EXPIRATION_COORDINATOR,
  DOCUMENT_EXPIRATION_UNIT: DocumentSigningJobName.EXPIRATION_UNIT,
  SPOOLER_COORDINATOR: SpoolerJobName.COORDINATOR,
  SPOOLER_UNIT: SpoolerJobName.UNIT,
  DUNNING_COORDINATOR: DunningJobName.COORDINATOR,
  DUNNING_UNIT: DunningJobName.UNIT,
} as const;

export type BillingJobName = (typeof BillingJobName)[keyof typeof BillingJobName];

export interface BillingRepeatableJobDefinition {
  name: BillingJobName;
  coordinatorJobId: string;
  everyMs?: number;
  pattern?: string;
  tz?: string;
}

function parseIntervalMs(envKey: string, fallback: number): number {
  const raw = process.env[envKey]?.trim();

  if (!raw) {
    return fallback;
  }

  const normalized = raw.toLowerCase();
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/.exec(normalized);

  if (!match) {
    const parsed = parseInt(raw, 10);

    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }

  const value = parseFloat(match[1]);
  const unit = match[2] ?? 'ms';

  if (!Number.isFinite(value) || value <= 0) {
    return fallback;
  }

  switch (unit) {
    case 'ms':
      return Math.trunc(value);
    case 's':
      return Math.trunc(value * 1000);
    case 'm':
      return Math.trunc(value * 60_000);
    case 'h':
      return Math.trunc(value * 3_600_000);
    case 'd':
      return Math.trunc(value * 86_400_000);
    default:
      return fallback;
  }
}

function parseBooleanEnv(envKey: string, fallback: boolean): boolean {
  const raw = process.env[envKey];

  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }

  const normalized = raw.trim().toLowerCase();

  if (normalized === 'true' || normalized === '1') {
    return true;
  }

  if (normalized === 'false' || normalized === '0') {
    return false;
  }

  return fallback;
}

/** Repeatable coordinator jobs registered on scheduler role startup. */
/**
 * Repeatable coordinators that were renamed: their old schedulers are removed on startup so they do not keep firing
 * under a job name the processor no longer knows.
 */
export const RENAMED_BILLING_REPEATABLE_JOBS: ReadonlyArray<{ name: string; coordinatorKey: string }> = [
  // "Cloud-Init configs" became "Scripts".
  { name: 'cloud-init-payload-cleanup.coordinator', coordinatorKey: 'cloud-init-payload-cleanup' },
];

export function getBillingRepeatableJobs(): BillingRepeatableJobDefinition[] {
  const jobs: BillingRepeatableJobDefinition[] = [
    {
      name: BillingJobName.SUBSCRIPTION_BILLING_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('subscription-billing'),
      everyMs: parseIntervalMs('BILLING_SCHEDULER_INTERVAL', 60_000),
    },
    {
      name: BillingJobName.SUBSCRIPTION_EXPIRATION_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('subscription-expiration'),
      everyMs: parseIntervalMs('EXPIRATION_SCHEDULER_INTERVAL', 60_000),
    },
    {
      name: BillingJobName.SUBSCRIPTION_WITHDRAWAL_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('subscription-withdrawal'),
      everyMs: parseIntervalMs('WITHDRAWAL_SCHEDULER_INTERVAL', 60_000),
    },
    {
      name: BillingJobName.SUBSCRIPTION_INSTANT_CANCEL_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('subscription-instant-cancel'),
      everyMs: parseIntervalMs('INSTANT_CANCEL_SCHEDULER_INTERVAL', 60_000),
    },
    {
      name: BillingJobName.SUBSCRIPTION_PROVISIONING_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('subscription-provisioning'),
      everyMs: parseIntervalMs('PROVISIONING_SCHEDULER_INTERVAL', 30_000),
    },
    {
      name: BillingJobName.SUBSCRIPTION_CONFIG_CHANGE_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('subscription-config-change'),
      everyMs: parseIntervalMs('CONFIG_CHANGE_SCHEDULER_INTERVAL', 30_000),
    },
    {
      // Remote script payloads (cloud-init stub delivery): wipes content and token of expired payloads (all tenants).
      name: BillingJobName.SCRIPT_PAYLOAD_CLEANUP_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('script-payload-cleanup'),
      everyMs: parseIntervalMs('SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL', 300_000),
    },
    {
      // Script add-on metrics: runs the metrics scripts over SSH, stores the samples, deletes samples past retention.
      name: BillingJobName.ADDON_METRICS_COLLECT_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('addon-metrics-collect'),
      everyMs: parseIntervalMs('BILLING_ADDON_METRICS_COLLECT_INTERVAL', 300_000),
    },
    {
      // Deletes servers of ended services whose deletion failed before (own backoff per server, all tenants).
      name: BillingJobName.SERVER_TEARDOWN_RETRY_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('server-teardown-retry'),
      everyMs: parseIntervalMs('SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL', 60_000),
    },
    {
      // Node agents: expires enrollments and stale actions, reports agents that went offline, purges history and host
      // metric samples past retention (all tenants).
      name: BillingJobName.NODE_AGENT_MAINTENANCE_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('node-agent-maintenance'),
      everyMs: parseIntervalMs('NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL', 60_000),
    },
    {
      name: BillingJobName.INVOICE_OVERDUE_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('invoice-overdue'),
      everyMs: parseIntervalMs('INVOICE_OVERDUE_SCHEDULER_INTERVAL', 86_400_000),
    },
    {
      name: BillingJobName.DUNNING_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('dunning'),
      everyMs: parseIntervalMs('DUNNING_SCHEDULER_INTERVAL', 3_600_000),
    },
    {
      name: BillingJobName.OPEN_POSITION_INVOICE_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('open-position-invoice'),
      everyMs: parseIntervalMs('OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL', 86_400_000),
    },
    {
      name: BillingJobName.INVOICE_AUTO_PAYMENT_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('invoice-auto-payment'),
      everyMs: parseIntervalMs('INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL', 60_000),
    },
    {
      name: BillingJobName.RENEWAL_REMINDER_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('renewal-reminder'),
      everyMs: parseIntervalMs('REMINDER_SCHEDULER_INTERVAL', 3_600_000),
    },
    {
      name: BillingJobName.SUBSCRIPTION_ITEM_UPDATE_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('subscription-item-update'),
      everyMs: parseIntervalMs('SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL', 86_400_000),
    },
    {
      name: BillingJobName.SPOOLER_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('spooler'),
      everyMs: parseIntervalMs('SPOOLER_COORDINATOR_INTERVAL', 60_000),
    },
    {
      name: BillingJobName.BACKORDER_RETRY_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('backorder-retry'),
      everyMs: parseIntervalMs('BACKORDER_RETRY_INTERVAL_MS', 60_000),
    },
    {
      name: BillingJobName.ARTICLE_ORDER_BACKORDER_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('article-order-backorder'),
      everyMs: parseIntervalMs('ARTICLE_ORDER_BACKORDER_INTERVAL_MS', 300_000),
    },
    {
      name: BillingJobName.WEBHOOK_DELIVERY_RETENTION_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('webhook-delivery-retention'),
      everyMs: getWebhookDeliveryRetentionCoordinatorIntervalMs(),
    },
  ];

  if (parseBooleanEnv('BILLING_DATEV_EXPORT_ENABLED', true)) {
    jobs.push({
      name: BillingJobName.DATEV_EXPORT_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('datev-export'),
      pattern: envCronOrDefault('BILLING_DATEV_EXPORT_CRON', '0 0 1 * *'),
      tz: process.env.BILLING_DATEV_EXPORT_TIMEZONE ?? 'Europe/Berlin',
    });
  }

  // Cost center ledger backfill (documents → cost centers) and automatic allocation runs for the previous month (tenants
  // enabling BILLING_COST_CENTER_ALLOCATION_AUTO_RUN; the 5th leaves time for late supplier invoices).
  jobs.push(
    {
      name: BillingJobName.COST_CENTER_CATCH_UP_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('cost-center-catch-up'),
      everyMs: parseIntervalMs('BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS', 5 * 60_000),
    },
    {
      name: BillingJobName.COST_CENTER_ALLOCATION_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('cost-center-allocation'),
      pattern: envCronOrDefault('BILLING_COST_CENTER_ALLOCATION_CRON', '30 3 5 * *'),
      tz: process.env.BILLING_ACCOUNTING_TIMEZONE ?? 'Europe/Berlin',
    },
    {
      // Fleet: maintenance / inspection and licence check reminders (webhooks), recorded position retention.
      name: BillingJobName.VEHICLE_REMINDERS_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('vehicle-reminders'),
      pattern: envCronOrDefault('BILLING_VEHICLE_REMINDERS_CRON', '15 6 * * *'),
      tz: process.env.BILLING_ACCOUNTING_TIMEZONE ?? 'Europe/Berlin',
    },
    {
      // ECB reference rates (published ~16:00 CET): statistics, cost centers and accounting convert foreign-currency
      // amounts. The job fetches only when rates are needed (accounting on, a non-EUR document or functional currency).
      name: BillingJobName.ACCOUNTING_FX_RATES_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('accounting-fx-rates'),
      pattern: envCronOrDefault('BILLING_ACCOUNTING_FX_CRON', '30 16 * * 1-5'),
      tz: 'Europe/Berlin',
    },
  );

  if (parseBooleanEnv('BILLING_ACCOUNTING_ENABLED', false)) {
    // Backfill + retry of failed postings, processor fee / payout sync.
    jobs.push(
      {
        name: BillingJobName.ACCOUNTING_CATCH_UP_COORDINATOR,
        coordinatorJobId: buildCoordinatorJobId('accounting-catch-up'),
        everyMs: parseIntervalMs('BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS', 15 * 60_000),
      },
      {
        name: BillingJobName.ACCOUNTING_PROCESSOR_SYNC_COORDINATOR,
        coordinatorJobId: buildCoordinatorJobId('accounting-processor-sync'),
        pattern: envCronOrDefault('BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON', '15 * * * *'),
        tz: 'Europe/Berlin',
      },
    );
  }

  if (parseBooleanEnv('BILLING_PRICE_RECALC_ENABLED', true)) {
    jobs.push({
      name: BillingJobName.PRICE_RECALC_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('price-recalc'),
      pattern: envCronOrDefault('BILLING_PRICE_RECALC_CRON', '0 0 * * *'),
      tz: process.env.BILLING_PRICE_RECALC_TIMEZONE ?? 'Europe/Berlin',
    });
  }

  if (parseBooleanEnv('BILLING_METER_COLLECT_ENABLED', true)) {
    jobs.push({
      name: BillingJobName.METER_COLLECT_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('meter-collect'),
      everyMs: parseIntervalMs('BILLING_METER_COLLECT_INTERVAL', 60_000),
    });
  }

  if (parseBooleanEnv('BILLING_CONTRIBUTOR_COLLECT_ENABLED', true)) {
    jobs.push({
      name: BillingJobName.CONTRIBUTOR_COLLECT_COORDINATOR,
      coordinatorJobId: buildCoordinatorJobId('contributor-collect'),
      everyMs: parseIntervalMs('BILLING_CONTRIBUTOR_COLLECT_INTERVAL', 30_000),
    });
  }

  jobs.push({
    name: BillingJobName.UPDATE_CHECK,
    coordinatorJobId: buildCoordinatorJobId('update-check'),
    pattern: envCronOrDefault('UPDATE_CHECK_CRON', '0 0 * * *'),
    tz: process.env.UPDATE_CHECK_TIMEZONE ?? 'Europe/Berlin',
  });

  jobs.push({
    name: BillingJobName.SEARCH_REINDEX_COORDINATOR,
    coordinatorJobId: buildCoordinatorJobId('search-reindex'),
    everyMs: parseIntervalMs('SEARCH_REINDEX_INTERVAL', 900_000),
  });

  jobs.push({
    name: BillingJobName.STORED_FILES_BACKFILL_COORDINATOR,
    coordinatorJobId: buildCoordinatorJobId('stored-files-backfill'),
    everyMs: parseIntervalMs('STORED_FILES_BACKFILL_INTERVAL', 300_000),
  });

  jobs.push({
    name: BillingJobName.OFFER_EXPIRATION_COORDINATOR,
    coordinatorJobId: buildCoordinatorJobId('offer-expiration'),
    everyMs: parseIntervalMs('OFFER_EXPIRATION_SCHEDULER_INTERVAL', 3_600_000),
  });

  jobs.push({
    name: BillingJobName.OFFER_FULFILLMENT_COORDINATOR,
    coordinatorJobId: buildCoordinatorJobId('offer-fulfillment'),
    everyMs: parseIntervalMs('OFFER_FULFILLMENT_SCHEDULER_INTERVAL', 60_000),
  });

  jobs.push({
    name: BillingJobName.OFFER_INVOICE_RELEASE_COORDINATOR,
    coordinatorJobId: buildCoordinatorJobId('offer-invoice-release'),
    everyMs: parseIntervalMs('OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL', 300_000),
  });

  jobs.push({
    name: BillingJobName.DOCUMENT_COMPLETION_COORDINATOR,
    coordinatorJobId: buildCoordinatorJobId('document-completion'),
    everyMs: parseIntervalMs('DOCUMENT_COMPLETION_RETRY_INTERVAL', 300_000),
  });

  jobs.push({
    name: BillingJobName.DOCUMENT_REMINDERS_COORDINATOR,
    coordinatorJobId: buildCoordinatorJobId('document-reminders'),
    everyMs: parseIntervalMs('DOCUMENT_REMINDERS_SCHEDULER_INTERVAL', 3_600_000),
  });

  jobs.push({
    name: BillingJobName.DOCUMENT_EXPIRATION_COORDINATOR,
    coordinatorJobId: buildCoordinatorJobId('document-expiration'),
    everyMs: parseIntervalMs('DOCUMENT_EXPIRATION_SCHEDULER_INTERVAL', 900_000),
  });

  return jobs;
}
