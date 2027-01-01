import {
  type AnyJobDefinition,
  emailDeliverJob,
  queueHistoryCleanupJob,
  updateCheckJob,
  webhookDeliverJob,
  webhookDeliveryRetentionJob,
} from '@forepath/shared/backend';

import { alertDeliveryJob } from '../contributors/alert-manager/jobs/alert-delivery.job';

import { accountingCatchUpJob } from './accounting-catch-up.job';
import { accountingFxRatesJob } from './accounting-fx-rates.job';
import { accountingProcessorSyncJob } from './accounting-processor-sync.job';
import { addonMetricsCollectJob } from './addon-metrics-collect.job';
import { addonMetricsRetentionJob } from './addon-metrics-retention.job';
import { adminBillNowJob } from './admin-bill-now.job';
import { articleOrderBackorderJob } from './article-order-backorder.job';
import { backorderRetryJob } from './backorder-retry.job';
import { contributorCollectJob } from './contributor-collect.job';
import { costCenterAllocationJob } from './cost-center-allocation.job';
import { costCenterCatchUpJob } from './cost-center-catch-up.job';
import { datevExportJob } from './datev-export.job';
import { documentCompletionJob } from './document-completion.job';
import { documentExpirationJob } from './document-expiration.job';
import { documentRemindersJob } from './document-reminders.job';
import { dunningJob } from './dunning.job';
import { invoiceAutoPaymentJob } from './invoice-auto-payment.job';
import { invoiceOverdueJob } from './invoice-overdue.job';
import { meterCollectJob } from './meter-collect.job';
import { nodeAgentMaintenanceJob } from './node-agent-maintenance.job';
import { offerExpirationJob } from './offer-expiration.job';
import { offerFulfillmentJob } from './offer-fulfillment.job';
import { offerInvoiceReleaseJob } from './offer-invoice-release.job';
import { openPositionInvoiceJob } from './open-position-invoice.job';
import { planPriceMigrateJob } from './plan-price-migrate.job';
import { priceRecalcJob } from './price-recalc.job';
import { renewalReminderJob } from './renewal-reminder.job';
import { scriptPayloadCleanupJob } from './script-payload-cleanup.job';
import { searchIndexSyncJob } from './search-index-sync.job';
import { searchReindexJob } from './search-reindex.job';
import { serverTeardownRetryJob } from './server-teardown-retry.job';
import { spoolerJob } from './spooler.job';
import { storedFilesBackfillJob } from './stored-files-backfill.job';
import { subscriptionBillingJob } from './subscription-billing.job';
import { subscriptionConfigChangeJob } from './subscription-config-change.job';
import { subscriptionExpirationJob } from './subscription-expiration.job';
import { subscriptionInstantCancelJob } from './subscription-instant-cancel.job';
import { subscriptionItemUpdateJob } from './subscription-item-update.job';
import { subscriptionProvisioningJob } from './subscription-provisioning.job';
import { subscriptionWithdrawalJob } from './subscription-withdrawal.job';
import { vatIdValidationJob } from './vat-id-validation.job';
import { vehicleRemindersJob } from './vehicle-reminders.job';

/** Every background job of the billing manager. Each one is described in its own file. */
export const BILLING_JOBS: readonly AnyJobDefinition[] = [
  emailDeliverJob,
  webhookDeliverJob,
  webhookDeliveryRetentionJob,
  updateCheckJob,
  queueHistoryCleanupJob('maintenance'),
  alertDeliveryJob,
  accountingCatchUpJob,
  accountingFxRatesJob,
  accountingProcessorSyncJob,
  addonMetricsCollectJob,
  addonMetricsRetentionJob,
  adminBillNowJob,
  articleOrderBackorderJob,
  backorderRetryJob,
  contributorCollectJob,
  costCenterAllocationJob,
  costCenterCatchUpJob,
  datevExportJob,
  documentCompletionJob,
  documentExpirationJob,
  documentRemindersJob,
  dunningJob,
  invoiceAutoPaymentJob,
  invoiceOverdueJob,
  meterCollectJob,
  nodeAgentMaintenanceJob,
  offerExpirationJob,
  offerFulfillmentJob,
  offerInvoiceReleaseJob,
  openPositionInvoiceJob,
  planPriceMigrateJob,
  priceRecalcJob,
  renewalReminderJob,
  scriptPayloadCleanupJob,
  searchIndexSyncJob,
  searchReindexJob,
  serverTeardownRetryJob,
  spoolerJob,
  storedFilesBackfillJob,
  subscriptionBillingJob,
  subscriptionConfigChangeJob,
  subscriptionExpirationJob,
  subscriptionInstantCancelJob,
  subscriptionItemUpdateJob,
  subscriptionProvisioningJob,
  subscriptionWithdrawalJob,
  vatIdValidationJob,
  vehicleRemindersJob,
];
