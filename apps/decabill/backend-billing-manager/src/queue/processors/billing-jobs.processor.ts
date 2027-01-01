import {
  AccountingCatchUpService,
  AccountingConfigService,
  AccountingFxService,
  AccountingProcessorSyncService,
  AdminBillNowService,
  ArticleOrdersService,
  BackorderRetryJobHandler,
  BillingSettingsService,
  BillingTenantService,
  ScriptDeliveryService,
  AddonMetricsCollectorService,
  NodeAgentMaintenanceJobHandler,
  ServerTeardownService,
  CostCenterAllocationService,
  VehicleRemindersService,
  CostCenterLedgerService,
  ProjectCostValuationService,
  type AdminBillNowCoordinatorPayload,
  DatevExportConfigService,
  DatevExportJobHandler,
  DunningService,
  DatevExportScope,
  InvoiceAutoPaymentJobHandler,
  InvoiceOverdueJobHandler,
  OpenPositionInvoiceJobHandler,
  PriceRecalcJobHandler,
  MeterCollectJobHandler,
  CONTRIBUTOR_COLLECT_QUEUE_NAME,
  ContributorCollectJobHandler,
  type PlanPriceMigrateUnitPayload,
  SearchReindexJobHandler,
  type SearchIndexSyncUnitPayload,
  type SearchReindexUnitPayload,
  StoredFilesBackfillJobHandler,
  OfferExpirationJobHandler,
  DocumentCompletionJobHandler,
  DocumentExpirationJobHandler,
  DocumentRemindersJobHandler,
  OfferFulfillmentJobHandler,
  OfferInvoiceReleaseJobHandler,
  SubscriptionBillingJobHandler,
  SubscriptionConfigChangeJobHandler,
  SubscriptionExpirationJobHandler,
  SubscriptionItemUpdateJobHandler,
  SubscriptionProvisioningJobHandler,
  SubscriptionRenewalReminderJobHandler,
  SubscriptionWithdrawalJobHandler,
  SubscriptionInstantCancelJobHandler,
  VatIdValidationJobHandler,
  SpoolerService,
} from '@forepath/decabill/backend';
import {
  DEFAULT_TENANT,
  EMAIL_DELIVER_JOB_NAME,
  EmailDeliveryService,
  enqueueUnitJob,
  runWithTenantId,
  resolveEmailDeliverJobPayload,
  resolveWebhookDeliverJobPayload,
  UPDATE_CHECK_JOB_NAME,
  UpdateCheckService,
  WEBHOOK_DELIVER_JOB_NAME,
  WEBHOOK_DELIVERY_RETENTION_COORDINATOR,
  WebhookDeliveryRetentionService,
  WebhookDeliveryService,
  type EmailDeliverJobPayload,
  type WebhookDeliverJobPayload,
} from '@forepath/shared/backend';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Optional } from '@nestjs/common';
import { Job, Queue } from 'bullmq';

import { BILLING_QUEUE_NAME, BillingJobName } from '../job-registry';
import {
  requireTenantIdForEnqueue,
  resolveBillingJobTenantId,
  type BillingJobTenantPayload,
} from '../resolve-billing-job-tenant-id';

type TenantScopedPayload = BillingJobTenantPayload;

/**
 * Jobs that call a cloud provider. They run in other processes than the console's API, which re-read settings only every
 * 30 seconds: without a fresh read, an order right after saving credentials would fail for missing credentials.
 */
const PROVIDER_JOBS: ReadonlySet<string> = new Set([
  BillingJobName.SUBSCRIPTION_PROVISIONING_UNIT,
  BillingJobName.SUBSCRIPTION_CONFIG_CHANGE_UNIT,
  BillingJobName.SUBSCRIPTION_EXPIRATION_UNIT,
  BillingJobName.SUBSCRIPTION_WITHDRAWAL_UNIT,
  BillingJobName.SUBSCRIPTION_INSTANT_CANCEL_UNIT,
  BillingJobName.BACKORDER_RETRY_UNIT,
  BillingJobName.PRICE_RECALC_UNIT,
  BillingJobName.SERVER_TEARDOWN_RETRY_COORDINATOR,
]);

@Processor(BILLING_QUEUE_NAME, { concurrency: parseInt(process.env.QUEUE_WORKER_CONCURRENCY ?? '5', 10) })
export class BillingJobsProcessor extends WorkerHost {
  private readonly logger = new Logger(BillingJobsProcessor.name);

  constructor(
    @InjectQueue(BILLING_QUEUE_NAME) private readonly billingQueue: Queue,
    @InjectQueue(CONTRIBUTOR_COLLECT_QUEUE_NAME) private readonly contributorQueue: Queue,
    private readonly billingTenantService: BillingTenantService,
    private readonly subscriptionBilling: SubscriptionBillingJobHandler,
    private readonly subscriptionExpiration: SubscriptionExpirationJobHandler,
    private readonly subscriptionWithdrawal: SubscriptionWithdrawalJobHandler,
    private readonly subscriptionInstantCancel: SubscriptionInstantCancelJobHandler,
    private readonly subscriptionProvisioning: SubscriptionProvisioningJobHandler,
    private readonly subscriptionConfigChange: SubscriptionConfigChangeJobHandler,
    private readonly invoiceOverdue: InvoiceOverdueJobHandler,
    private readonly invoiceAutoPayment: InvoiceAutoPaymentJobHandler,
    private readonly openPositionInvoice: OpenPositionInvoiceJobHandler,
    private readonly renewalReminder: SubscriptionRenewalReminderJobHandler,
    private readonly subscriptionItemUpdate: SubscriptionItemUpdateJobHandler,
    private readonly backorderRetry: BackorderRetryJobHandler,
    private readonly adminBillNow: AdminBillNowService,
    private readonly datevExportConfig: DatevExportConfigService,
    private readonly datevExportJobHandler: DatevExportJobHandler,
    private readonly priceRecalc: PriceRecalcJobHandler,
    private readonly meterCollect: MeterCollectJobHandler,
    private readonly contributorCollect: ContributorCollectJobHandler,
    private readonly vatIdValidationJobHandler: VatIdValidationJobHandler,
    private readonly webhookDeliveryService: WebhookDeliveryService,
    private readonly webhookDeliveryRetentionService: WebhookDeliveryRetentionService,
    private readonly emailDeliveryService: EmailDeliveryService,
    private readonly updateCheckService: UpdateCheckService,
    private readonly searchReindexJobHandler: SearchReindexJobHandler,
    private readonly storedFilesBackfillJobHandler: StoredFilesBackfillJobHandler,
    private readonly offerExpiration: OfferExpirationJobHandler,
    private readonly documentCompletion: DocumentCompletionJobHandler,
    private readonly documentReminders: DocumentRemindersJobHandler,
    private readonly documentExpiration: DocumentExpirationJobHandler,
    private readonly offerFulfillment: OfferFulfillmentJobHandler,
    private readonly offerInvoiceRelease: OfferInvoiceReleaseJobHandler,
    private readonly articleOrders: ArticleOrdersService,
    private readonly accountingCatchUp: AccountingCatchUpService,
    private readonly accountingFx: AccountingFxService,
    private readonly accountingProcessorSync: AccountingProcessorSyncService,
    private readonly accountingConfig: AccountingConfigService,
    private readonly spooler: SpoolerService,
    private readonly dunning: DunningService,
    private readonly costCenterLedger: CostCenterLedgerService,
    private readonly costCenterAllocation: CostCenterAllocationService,
    @Optional() private readonly vehicleReminders?: VehicleRemindersService,
    @Optional() private readonly projectCostValuation?: ProjectCostValuationService,
    @Optional() private readonly scriptDelivery?: ScriptDeliveryService,
    @Optional() private readonly addonMetricsCollector?: AddonMetricsCollectorService,
    @Optional() private readonly nodeAgentMaintenance?: NodeAgentMaintenanceJobHandler,
    @Optional() private readonly serverTeardown?: ServerTeardownService,
    @Optional() private readonly settings?: BillingSettingsService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    if (PROVIDER_JOBS.has(job.name)) {
      await this.settings?.refresh();
    }

    switch (job.name) {
      case WEBHOOK_DELIVER_JOB_NAME:
        await this.runWebhookDeliver(job);
        break;
      case EMAIL_DELIVER_JOB_NAME:
        await this.runEmailDeliver(job);
        break;
      case WEBHOOK_DELIVERY_RETENTION_COORDINATOR:
        await this.webhookDeliveryRetentionService.applyRetentionForAllEndpoints();
        break;
      case BillingJobName.SUBSCRIPTION_BILLING_COORDINATOR:
        await this.runSubscriptionBillingCoordinator();
        break;
      case BillingJobName.SUBSCRIPTION_EXPIRATION_COORDINATOR:
        await this.runSubscriptionExpirationCoordinator();
        break;
      case BillingJobName.SUBSCRIPTION_WITHDRAWAL_COORDINATOR:
        await this.runSubscriptionWithdrawalCoordinator();
        break;
      case BillingJobName.SUBSCRIPTION_INSTANT_CANCEL_COORDINATOR:
        await this.runSubscriptionInstantCancelCoordinator();
        break;
      case BillingJobName.SUBSCRIPTION_PROVISIONING_COORDINATOR:
        await this.runSubscriptionProvisioningCoordinator();
        break;
      case BillingJobName.SCRIPT_PAYLOAD_CLEANUP_COORDINATOR:
        await this.scriptDelivery?.wipeExpired();
        break;
      case BillingJobName.ADDON_METRICS_COLLECT_COORDINATOR:
        await this.addonMetricsCollector?.run();
        break;
      case BillingJobName.SERVER_TEARDOWN_RETRY_COORDINATOR:
        await this.serverTeardown?.retryDue();
        break;
      case BillingJobName.NODE_AGENT_MAINTENANCE_COORDINATOR:
        await this.nodeAgentMaintenance?.run();
        break;
      case BillingJobName.SUBSCRIPTION_CONFIG_CHANGE_COORDINATOR:
        await this.runSubscriptionConfigChangeCoordinator();
        break;
      case BillingJobName.ACCOUNTING_CATCH_UP_COORDINATOR:
        await this.accountingCatchUp.run();
        break;
      case BillingJobName.COST_CENTER_CATCH_UP_COORDINATOR:
        // Per tenant: amounts are converted into the tenant's own functional currency (tenant-scoped setting).
        await this.forEachConfiguredTenant(async (tenantId) => {
          await this.costCenterLedger.catchUp(tenantId);
          // Calculated employee costs of project hours and trips (never booked into the ledger).
          await this.projectCostValuation?.valuePending({ tenantId });
        });
        break;
      case BillingJobName.COST_CENTER_ALLOCATION_COORDINATOR:
        await this.forEachConfiguredTenant(async (tenantId) => {
          await this.costCenterLedger.catchUp(tenantId);
          await this.costCenterAllocation.autoRun(tenantId);
        });
        break;
      case BillingJobName.VEHICLE_REMINDERS_COORDINATOR:
        // Per tenant (tenant settings apply): maintenance / licence check webhooks, position retention.
        await this.forEachConfiguredTenant(async (tenantId) => {
          await this.vehicleReminders?.run(tenantId);
        });
        break;
      case BillingJobName.ACCOUNTING_FX_RATES_COORDINATOR:
        await this.fetchExchangeRatesWhenNeeded();
        break;
      case BillingJobName.ACCOUNTING_PROCESSOR_SYNC_COORDINATOR:
        await this.accountingProcessorSync.syncAll();
        break;
      case BillingJobName.INVOICE_OVERDUE_COORDINATOR:
        await this.runInvoiceOverdueCoordinator();
        break;
      case BillingJobName.INVOICE_AUTO_PAYMENT_COORDINATOR:
        await this.runInvoiceAutoPaymentCoordinator();
        break;
      case BillingJobName.OPEN_POSITION_INVOICE_COORDINATOR:
        await this.runOpenPositionInvoiceCoordinator();
        break;
      case BillingJobName.RENEWAL_REMINDER_COORDINATOR:
        await this.runRenewalReminderCoordinator();
        break;
      case BillingJobName.SUBSCRIPTION_ITEM_UPDATE_COORDINATOR:
        await this.runSubscriptionItemUpdateCoordinator();
        break;
      case BillingJobName.BACKORDER_RETRY_COORDINATOR:
        await this.runBackorderRetryCoordinator();
        break;
      case BillingJobName.ARTICLE_ORDER_BACKORDER_COORDINATOR:
        await this.runArticleOrderBackorderCoordinator();
        break;
      case BillingJobName.DATEV_EXPORT_COORDINATOR:
        await this.runDatevExportCoordinator();
        break;
      case BillingJobName.PRICE_RECALC_COORDINATOR:
        await this.runPriceRecalcCoordinator();
        break;
      case BillingJobName.METER_COLLECT_COORDINATOR:
        await this.runMeterCollectCoordinator();
        break;
      case BillingJobName.CONTRIBUTOR_COLLECT_COORDINATOR:
        await this.runContributorCollectCoordinator();
        break;
      case BillingJobName.SEARCH_REINDEX_COORDINATOR:
        await this.runSearchReindexCoordinator();
        break;
      case BillingJobName.STORED_FILES_BACKFILL_COORDINATOR:
        await this.runStoredFilesBackfillCoordinator();
        break;
      case BillingJobName.OFFER_EXPIRATION_COORDINATOR:
        await this.runOfferExpirationCoordinator();
        break;
      case BillingJobName.DOCUMENT_COMPLETION_COORDINATOR:
        await this.runDocumentCompletionCoordinator();
        break;
      case BillingJobName.DOCUMENT_REMINDERS_COORDINATOR:
        await this.runDocumentRemindersCoordinator();
        break;
      case BillingJobName.DOCUMENT_EXPIRATION_COORDINATOR:
        await this.runDocumentExpirationCoordinator();
        break;
      case BillingJobName.OFFER_FULFILLMENT_COORDINATOR:
        await this.runOfferFulfillmentCoordinator();
        break;
      case BillingJobName.OFFER_INVOICE_RELEASE_COORDINATOR:
        await this.runOfferInvoiceReleaseCoordinator();
        break;
      case BillingJobName.SPOOLER_COORDINATOR:
        await this.spooler.coordinate();
        break;
      case BillingJobName.DUNNING_COORDINATOR:
        await this.runDunningCoordinator();
        break;
      case BillingJobName.DUNNING_UNIT:
        await this.runWithJobTenant(job, job.data as TenantScopedPayload, () =>
          this.dunning.syncInvoice((job.data as { invoiceId: string }).invoiceId),
        );
        break;
      case BillingJobName.SPOOLER_UNIT:
        await this.runWithJobTenant(job, job.data as TenantScopedPayload, () =>
          this.spooler.process((job.data as { spoolJobId: string }).spoolJobId, {
            attemptsMade: job.attemptsMade,
            maxAttempts: job.opts.attempts ?? 1,
          }),
        );
        break;
      case BillingJobName.UPDATE_CHECK:
      case UPDATE_CHECK_JOB_NAME:
        await this.updateCheckService.runCheck();
        break;
      case BillingJobName.DATEV_EXPORT_UNIT:
        await this.runDatevExportUnit(
          job.data as {
            tenantId: string;
            scope: DatevExportScope;
            year: number;
            month: number;
            triggeredBy: string;
            force?: boolean;
          },
        );
        break;
      case BillingJobName.VAT_ID_VALIDATION_UNIT:
        await this.vatIdValidationJobHandler.processUnit(
          job.data as { profileId: string; userId: string; vatId: string },
        );
        break;
      case BillingJobName.ADMIN_BILL_NOW_COORDINATOR:
        await this.runWithJobTenant(job, job.data as TenantScopedPayload, () =>
          this.runAdminBillNowCoordinator(job.data as AdminBillNowCoordinatorPayload),
        );
        break;
      default:
        await this.runWithJobTenant(job, job.data as TenantScopedPayload, async () => {
          switch (job.name) {
            case BillingJobName.SUBSCRIPTION_BILLING_UNIT:
              await this.subscriptionBilling.processSubscription(
                (job.data as { subscriptionId: string }).subscriptionId,
              );
              break;
            case BillingJobName.SUBSCRIPTION_EXPIRATION_UNIT:
              await this.subscriptionExpiration.processSubscriptionCancellation(
                (job.data as { subscriptionId: string }).subscriptionId,
              );
              break;
            case BillingJobName.SUBSCRIPTION_WITHDRAWAL_UNIT:
              await this.subscriptionWithdrawal.processSubscriptionWithdrawal(
                (job.data as { subscriptionId: string }).subscriptionId,
              );
              break;
            case BillingJobName.SUBSCRIPTION_INSTANT_CANCEL_UNIT:
              await this.subscriptionInstantCancel.processSubscriptionInstantCancel(
                (job.data as { subscriptionId: string }).subscriptionId,
              );
              break;
            case BillingJobName.SUBSCRIPTION_PROVISIONING_UNIT:
              await this.subscriptionProvisioning.processItemProvisioning(
                (job.data as { subscriptionItemId: string }).subscriptionItemId,
              );
              break;
            case BillingJobName.SUBSCRIPTION_CONFIG_CHANGE_UNIT:
              await this.subscriptionConfigChange.processConfigChange(
                (job.data as { configChangeId: string }).configChangeId,
              );
              break;
            case BillingJobName.INVOICE_OVERDUE_UNIT:
              await this.invoiceOverdue.markOverdueIfNeeded((job.data as { invoiceRefId: string }).invoiceRefId);
              break;
            case BillingJobName.INVOICE_AUTO_PAYMENT_UNIT:
              await this.invoiceAutoPayment.attemptAutoPayment((job.data as { invoiceRefId: string }).invoiceRefId);
              break;
            case BillingJobName.OPEN_POSITION_INVOICE_UNIT:
              await this.runOpenPositionInvoiceUnit(
                job.data as {
                  userId: string;
                  triggeredBy?: string;
                  scope?: 'all' | 'user';
                  requestId?: string;
                },
              );
              break;
            case BillingJobName.RENEWAL_REMINDER_UNIT:
              await this.renewalReminder.processReminder(job.data as { subscriptionId: string; periodKey: string });
              break;
            case BillingJobName.SUBSCRIPTION_ITEM_UPDATE_UNIT:
              await this.subscriptionItemUpdate.updateItem(
                (job.data as { subscriptionItemId: string }).subscriptionItemId,
              );
              break;
            case BillingJobName.BACKORDER_RETRY_UNIT:
              await this.backorderRetry.retryBackorder((job.data as { backorderId: string }).backorderId);
              break;
            case BillingJobName.ARTICLE_ORDER_BACKORDER_UNIT:
              await this.runArticleOrderBackorderUnit();
              break;
            case BillingJobName.ADMIN_BILL_NOW_UNIT:
              await this.runOpenPositionInvoiceUnit(job.data as AdminBillNowCoordinatorPayload & { userId: string });
              break;
            case BillingJobName.PRICE_RECALC_UNIT:
              await this.runPriceRecalcUnit(job.data as { tenantId: string; runDate: string });
              break;
            case BillingJobName.METER_COLLECT_UNIT:
              await this.runMeterCollectUnit(job.data as { tenantId: string });
              break;
            case BillingJobName.CONTRIBUTOR_COLLECT_UNIT:
              // Queued by an earlier version: the units run in their own queue now (ContributorCollectProcessor).
              break;
            case BillingJobName.PLAN_PRICE_MIGRATE_UNIT:
              await this.priceRecalc.processPlanCommercialMigrate(job.data as PlanPriceMigrateUnitPayload);
              break;
            case BillingJobName.SEARCH_REINDEX_UNIT:
              await this.runSearchReindexUnit(job.data as SearchReindexUnitPayload);
              break;
            case BillingJobName.STORED_FILES_BACKFILL_UNIT:
              await this.runStoredFilesBackfillUnit(job.data as { offset?: number; limit?: number; tenantId?: string });
              break;
            case BillingJobName.SEARCH_INDEX_SYNC_UNIT:
              await this.searchReindexJobHandler.processSyncUnit(job.data as SearchIndexSyncUnitPayload);
              break;
            case BillingJobName.OFFER_EXPIRATION_UNIT:
              await this.offerExpiration.expireOffer((job.data as { offerId: string }).offerId);
              break;
            case BillingJobName.DOCUMENT_COMPLETION_UNIT:
              await this.documentCompletion.completeDocument((job.data as { documentId: string }).documentId);
              break;
            case BillingJobName.DOCUMENT_REMINDERS_UNIT:
              await this.documentReminders.remindDocument((job.data as { documentId: string }).documentId);
              break;
            case BillingJobName.DOCUMENT_EXPIRATION_UNIT:
              await this.documentExpiration.expireDocument((job.data as { documentId: string }).documentId);
              break;
            case BillingJobName.OFFER_FULFILLMENT_UNIT:
              await this.offerFulfillment.processLine(
                (job.data as { offerId: string; lineItemId: string }).offerId,
                (job.data as { offerId: string; lineItemId: string }).lineItemId,
              );
              break;
            case BillingJobName.OFFER_INVOICE_RELEASE_UNIT:
              await this.offerInvoiceRelease.processInvoice((job.data as { invoiceId: string }).invoiceId);
              break;
            default:
              this.logger.warn(`Unknown billing job name: ${job.name}`);
          }
        });
    }
  }

  private async runWebhookDeliver(job: Job<WebhookDeliverJobPayload>): Promise<void> {
    const payload = resolveWebhookDeliverJobPayload(job);

    await runWithTenantId(payload.scopeKey, () => this.webhookDeliveryService.deliver(payload));
  }

  private async runEmailDeliver(job: Job<EmailDeliverJobPayload>): Promise<void> {
    const payload = resolveEmailDeliverJobPayload(job);

    await runWithTenantId(payload.scopeKey, () => this.emailDeliveryService.deliver(payload));
  }

  private async runWithJobTenant<T>(job: Job, data: TenantScopedPayload, run: () => Promise<T>): Promise<T> {
    const tenantId = resolveBillingJobTenantId(data, { jobName: job.name, jobId: String(job.id) }, this.logger);

    return runWithTenantId(tenantId, run);
  }

  private async enqueueBillingUnitJob<T extends TenantScopedPayload & Record<string, unknown>>(options: {
    queue: Queue;
    jobName: string;
    payload: T;
    jobIdNamespace: string;
    jobIdParts: Array<string | number | undefined>;
  }): Promise<void> {
    const tenantId = requireTenantIdForEnqueue(options.jobName, options.payload);

    await enqueueUnitJob({
      ...options,
      payload: { ...options.payload, tenantId },
    });
  }

  /**
   * ECB rates are fetched when any tenant uses accounting, a non-EUR functional currency or a non-EUR default billing
   * currency, or non-EUR data exists (EUR-only installations make no outbound call).
   */
  private async fetchExchangeRatesWhenNeeded(): Promise<void> {
    let accounting = false;
    const functionalCurrencies: string[] = [];

    await this.forEachConfiguredTenant(async () => {
      accounting ||= this.accountingConfig.isEnabled();
      functionalCurrencies.push(this.accountingFx.functionalCurrency(), process.env.BILLING_DEFAULT_CURRENCY || 'EUR');
    });

    if (accounting || (await this.accountingFx.ratesNeeded(functionalCurrencies))) {
      await this.accountingFx.fetchEcbRates();
    }
  }

  private async forEachConfiguredTenant(run: (tenantId: string) => Promise<void>): Promise<void> {
    for (const tenantId of this.billingTenantService.getConfiguredTenants()) {
      await runWithTenantId(tenantId, () => run(tenantId));
    }
  }

  private async runSubscriptionBillingCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const ids = await this.subscriptionBilling.findDueSubscriptionIds();

      for (const subscriptionId of ids) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.SUBSCRIPTION_BILLING_UNIT,
          payload: { subscriptionId, tenantId },
          jobIdNamespace: 'billing:subscription',
          jobIdParts: [tenantId, subscriptionId],
        });
      }
    });
  }

  private async runSubscriptionExpirationCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const ids = await this.subscriptionExpiration.findExpiredSubscriptionIds();

      for (const subscriptionId of ids) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.SUBSCRIPTION_EXPIRATION_UNIT,
          payload: { subscriptionId, tenantId },
          jobIdNamespace: 'expiration:subscription',
          jobIdParts: [tenantId, subscriptionId],
        });
      }
    });
  }

  private async runSubscriptionWithdrawalCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const ids = await this.subscriptionWithdrawal.findPendingWithdrawalIds();

      for (const subscriptionId of ids) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.SUBSCRIPTION_WITHDRAWAL_UNIT,
          payload: { subscriptionId, tenantId },
          jobIdNamespace: 'withdrawal:subscription',
          jobIdParts: [tenantId, subscriptionId],
        });
      }
    });
  }

  private async runSubscriptionInstantCancelCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const ids = await this.subscriptionInstantCancel.findPendingInstantCancelIds();

      for (const subscriptionId of ids) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.SUBSCRIPTION_INSTANT_CANCEL_UNIT,
          payload: { subscriptionId, tenantId },
          jobIdNamespace: 'instant-cancel:subscription',
          jobIdParts: [tenantId, subscriptionId],
        });
      }
    });
  }

  private async runSubscriptionProvisioningCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const ids = await this.subscriptionProvisioning.findPendingProvisioningItemIds();

      for (const subscriptionItemId of ids) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.SUBSCRIPTION_PROVISIONING_UNIT,
          payload: { subscriptionItemId, tenantId },
          jobIdNamespace: 'provisioning:subscription-item',
          jobIdParts: [tenantId, subscriptionItemId],
        });
      }
    });
  }

  private async runSubscriptionConfigChangeCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      await this.subscriptionConfigChange.reclaimStuckProcessing();

      const ids = await this.subscriptionConfigChange.findPendingConfigChangeIds();

      for (const configChangeId of ids) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.SUBSCRIPTION_CONFIG_CHANGE_UNIT,
          payload: { configChangeId, tenantId },
          jobIdNamespace: 'config-change:subscription',
          jobIdParts: [tenantId, configChangeId],
        });
      }
    });
  }

  private async runInvoiceOverdueCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      let offset = 0;

      await this.invoiceOverdue.markOverdueSupplierInvoices();

      while (true) {
        const ids = await this.invoiceOverdue.findInvoiceIdsPage(offset);

        if (ids.length === 0) {
          break;
        }

        for (const invoiceRefId of ids) {
          await this.enqueueBillingUnitJob({
            queue: this.billingQueue,
            jobName: BillingJobName.INVOICE_OVERDUE_UNIT,
            payload: { invoiceRefId, tenantId },
            jobIdNamespace: 'invoice-overdue:ref',
            jobIdParts: [tenantId, invoiceRefId],
          });
        }

        offset += ids.length;

        if (ids.length < this.invoiceOverdue.batchSizeLimit) {
          break;
        }
      }
    });
  }

  /** Hourly: every invoice with dunning relevance gets a unit job (cases, notices, handover, suspensions). */
  private async runDunningCoordinator(): Promise<void> {
    const batchSize = parseInt(process.env.DUNNING_SCHEDULER_BATCH_SIZE ?? '100', 10);

    await this.forEachConfiguredTenant(async (tenantId) => {
      let offset = 0;

      while (true) {
        const ids = await this.dunning.findInvoiceIdsForSync(batchSize, offset);

        for (const invoiceId of ids) {
          await this.enqueueBillingUnitJob({
            queue: this.billingQueue,
            jobName: BillingJobName.DUNNING_UNIT,
            payload: { invoiceId, tenantId },
            jobIdNamespace: 'dunning:invoice',
            jobIdParts: [tenantId, invoiceId],
          });
        }

        offset += ids.length;

        if (ids.length < batchSize) {
          break;
        }
      }
    });
  }

  private async runInvoiceAutoPaymentCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      let offset = 0;

      while (true) {
        const ids = await this.invoiceAutoPayment.findInvoiceIdsPage(offset);

        if (ids.length === 0) {
          break;
        }

        for (const invoiceRefId of ids) {
          await this.enqueueBillingUnitJob({
            queue: this.billingQueue,
            jobName: BillingJobName.INVOICE_AUTO_PAYMENT_UNIT,
            payload: { invoiceRefId, tenantId },
            jobIdNamespace: 'invoice-auto-payment:ref',
            jobIdParts: [tenantId, invoiceRefId],
          });
        }

        offset += ids.length;

        if (ids.length < this.invoiceAutoPayment.batchSizeLimit) {
          break;
        }
      }
    });
  }

  private async runOpenPositionInvoiceCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const userIds = await this.openPositionInvoice.findUserIdsForTodayBillingDay();

      for (const userId of userIds) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.OPEN_POSITION_INVOICE_UNIT,
          payload: { userId, tenantId },
          jobIdNamespace: 'open-position-invoice:user',
          jobIdParts: [tenantId, userId],
        });
      }
    });
  }

  private async runRenewalReminderCoordinator(): Promise<void> {
    if (!this.renewalReminder.isEmailEnabled()) {
      return;
    }

    await this.forEachConfiguredTenant(async (tenantId) => {
      const units = await this.renewalReminder.findUpcomingReminderUnits();

      for (const unit of units) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.RENEWAL_REMINDER_UNIT,
          payload: { ...unit, tenantId },
          jobIdNamespace: 'renewal-reminder',
          jobIdParts: [tenantId, unit.periodKey],
        });
      }
    });
  }

  private async runSubscriptionItemUpdateCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const ids = await this.subscriptionItemUpdate.findProvisionedItemIds();

      for (const subscriptionItemId of ids) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.SUBSCRIPTION_ITEM_UPDATE_UNIT,
          payload: { subscriptionItemId, tenantId },
          jobIdNamespace: 'subscription-item-update',
          jobIdParts: [tenantId, subscriptionItemId],
        });
      }
    });
  }

  private async runBackorderRetryCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const ids = await this.backorderRetry.findPendingBackorderIds();

      for (const backorderId of ids) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.BACKORDER_RETRY_UNIT,
          payload: { backorderId, tenantId },
          jobIdNamespace: 'backorder-retry',
          jobIdParts: [tenantId, backorderId],
        });
      }
    });
  }

  /** One unit per tenant: backordered article orders are retried oldest first (first come, first served). */
  private async runArticleOrderBackorderCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      if (
        (await this.articleOrders.findBackorderedIds()).length === 0 &&
        (await this.articleOrders.findUnsyncedConfirmedIds()).length === 0
      ) {
        return;
      }

      await this.enqueueBillingUnitJob({
        queue: this.billingQueue,
        jobName: BillingJobName.ARTICLE_ORDER_BACKORDER_UNIT,
        payload: { tenantId },
        jobIdNamespace: 'article-order-backorder',
        jobIdParts: [tenantId],
      });
    });
  }

  private async runArticleOrderBackorderUnit(): Promise<void> {
    for (const orderId of await this.articleOrders.findBackorderedIds()) {
      try {
        await this.articleOrders.retryBackorder(orderId);
      } catch (error) {
        this.logger.warn(`Retrying backordered article order ${orderId} failed: ${(error as Error).message}`);
      }
    }

    // Repair: confirmed orders whose status sync failed after a request decision or shipping.
    for (const orderId of await this.articleOrders.findUnsyncedConfirmedIds()) {
      try {
        await this.articleOrders.syncFulfilment(orderId);
      } catch (error) {
        this.logger.warn(`Syncing article order ${orderId} failed: ${(error as Error).message}`);
      }
    }
  }

  private async runDatevExportCoordinator(): Promise<void> {
    if (!this.datevExportConfig.isEnabled()) {
      this.logger.debug('DATEV export disabled — skipping coordinator');

      return;
    }

    const { year, month } = this.datevExportJobHandler.resolvePreviousMonth();

    for (const tenantId of this.billingTenantService.getConfiguredTenants()) {
      const tenantConfig = this.datevExportConfig.resolveForTenant(tenantId);

      if (!tenantConfig) {
        this.logger.warn(`Skipping DATEV export for tenant ${tenantId} — configuration incomplete`);
        continue;
      }

      const skip = await this.datevExportJobHandler.shouldSkipExport(DatevExportScope.TENANT, tenantId, year, month);

      if (skip) {
        continue;
      }

      await this.billingQueue.add(
        BillingJobName.DATEV_EXPORT_UNIT,
        {
          tenantId,
          scope: DatevExportScope.TENANT,
          year,
          month,
          triggeredBy: 'scheduler',
        },
        {
          jobId: `datev-export.tenant.${tenantId}.${year}-${String(month).padStart(2, '0')}`,
        },
      );
    }

    if (this.datevExportConfig.isUnifiedExportEnabled()) {
      const skipUnified = await this.datevExportJobHandler.shouldSkipExport(
        DatevExportScope.UNIFIED,
        DEFAULT_TENANT,
        year,
        month,
      );

      if (!skipUnified) {
        await this.billingQueue.add(
          BillingJobName.DATEV_EXPORT_UNIT,
          {
            tenantId: DEFAULT_TENANT,
            scope: DatevExportScope.UNIFIED,
            year,
            month,
            triggeredBy: 'scheduler',
          },
          {
            jobId: `datev-export.unified.${year}-${String(month).padStart(2, '0')}`,
          },
        );
      }
    }
  }

  private async runDatevExportUnit(data: {
    tenantId: string;
    scope: DatevExportScope;
    year: number;
    month: number;
    triggeredBy: string;
    force?: boolean;
  }): Promise<void> {
    if (!this.datevExportConfig.isEnabled()) {
      this.logger.debug('DATEV export disabled — skipping unit job');

      return;
    }

    if (data.scope === DatevExportScope.TENANT) {
      await runWithTenantId(data.tenantId, () => this.datevExportJobHandler.runUnit(data));

      return;
    }

    await this.datevExportJobHandler.runUnit(data);
  }

  private isPriceRecalcEnabled(): boolean {
    const raw = process.env.BILLING_PRICE_RECALC_ENABLED;

    if (raw === undefined || raw.trim() === '') {
      return true;
    }

    const normalized = raw.trim().toLowerCase();

    if (normalized === 'true' || normalized === '1') {
      return true;
    }

    if (normalized === 'false' || normalized === '0') {
      return false;
    }

    return true;
  }

  private resolvePriceRecalcRunDate(reference = new Date()): string {
    const timezone = process.env.BILLING_PRICE_RECALC_TIMEZONE ?? 'Europe/Berlin';
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });

    return formatter.format(reference);
  }

  private async runPriceRecalcCoordinator(): Promise<void> {
    if (!this.isPriceRecalcEnabled()) {
      this.logger.debug('Price recalc disabled — skipping coordinator');

      return;
    }

    const runDate = this.resolvePriceRecalcRunDate();

    await this.forEachConfiguredTenant(async (tenantId) => {
      await this.enqueueBillingUnitJob({
        queue: this.billingQueue,
        jobName: BillingJobName.PRICE_RECALC_UNIT,
        payload: { tenantId, runDate },
        jobIdNamespace: 'price-recalc',
        jobIdParts: ['tenant', tenantId, runDate],
      });
    });
  }

  private async runPriceRecalcUnit(data: { tenantId: string; runDate: string }): Promise<void> {
    if (!this.isPriceRecalcEnabled()) {
      this.logger.debug('Price recalc disabled — skipping unit job');

      return;
    }

    await this.priceRecalc.processTenant(data.tenantId, data.runDate);
  }

  private isMeterCollectEnabled(): boolean {
    const raw = process.env.BILLING_METER_COLLECT_ENABLED;

    if (raw === undefined || raw.trim() === '') {
      return true;
    }

    const normalized = raw.trim().toLowerCase();

    if (normalized === 'true' || normalized === '1') {
      return true;
    }

    if (normalized === 'false' || normalized === '0') {
      return false;
    }

    return true;
  }

  private async runMeterCollectCoordinator(): Promise<void> {
    if (!this.isMeterCollectEnabled()) {
      this.logger.debug('Meter collect disabled — skipping coordinator');

      return;
    }

    await this.forEachConfiguredTenant(async (tenantId) => {
      await this.enqueueBillingUnitJob({
        queue: this.billingQueue,
        jobName: BillingJobName.METER_COLLECT_UNIT,
        payload: { tenantId },
        jobIdNamespace: 'meter-collect',
        jobIdParts: ['tenant', tenantId],
      });
    });
  }

  private async runMeterCollectUnit(data: { tenantId: string }): Promise<void> {
    if (!this.isMeterCollectEnabled()) {
      this.logger.debug('Meter collect disabled — skipping unit job');

      return;
    }

    await this.meterCollect.processTenant(data.tenantId);
  }

  private isContributorCollectEnabled(): boolean {
    const raw = process.env.BILLING_CONTRIBUTOR_COLLECT_ENABLED;

    if (raw === undefined || raw.trim() === '') {
      return true;
    }

    const normalized = raw.trim().toLowerCase();

    if (normalized === 'true' || normalized === '1') {
      return true;
    }

    if (normalized === 'false' || normalized === '0') {
      return false;
    }

    return true;
  }

  private async runContributorCollectCoordinator(): Promise<void> {
    if (!this.isContributorCollectEnabled()) {
      this.logger.debug('Contributor collect disabled — skipping coordinator');

      return;
    }

    // One unit per add-on: an add-on that waits for an unreachable server does not hold up the others.
    await this.forEachConfiguredTenant(async (tenantId) => {
      for (const owner of this.contributorCollect.owners()) {
        await this.enqueueBillingUnitJob({
          queue: this.contributorQueue,
          jobName: BillingJobName.CONTRIBUTOR_COLLECT_UNIT,
          payload: { tenantId, ...owner },
          jobIdNamespace: 'contributor-collect',
          jobIdParts: [tenantId, owner.source, owner.sourceKey],
        });
      }
    });
  }

  private async runStoredFilesBackfillCoordinator(): Promise<void> {
    if (!(await this.storedFilesBackfillJobHandler.hasPendingWork())) {
      return;
    }

    await this.enqueueBillingUnitJob({
      queue: this.billingQueue,
      jobName: BillingJobName.STORED_FILES_BACKFILL_UNIT,
      payload: { tenantId: DEFAULT_TENANT, offset: 0, limit: 25 },
      jobIdNamespace: 'stored-files-backfill',
      jobIdParts: ['offset', '0'],
    });
  }

  private async runStoredFilesBackfillUnit(data: {
    offset?: number;
    limit?: number;
    tenantId?: string;
  }): Promise<void> {
    const offset = data.offset ?? 0;
    const limit = data.limit ?? 25;
    const result = await this.storedFilesBackfillJobHandler.processBackfillUnit(offset, limit);

    if (!result.hasMore) {
      return;
    }

    await this.enqueueBillingUnitJob({
      queue: this.billingQueue,
      jobName: BillingJobName.STORED_FILES_BACKFILL_UNIT,
      payload: {
        tenantId: data.tenantId ?? DEFAULT_TENANT,
        offset: result.nextOffset,
        limit,
      },
      jobIdNamespace: 'stored-files-backfill',
      jobIdParts: ['offset', String(result.nextOffset)],
    });
  }

  private async runSearchReindexCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      try {
        this.searchReindexJobHandler.publishReindexStarted(tenantId);

        for (const entityType of this.searchReindexJobHandler.listEntityTypes()) {
          await this.enqueueBillingUnitJob({
            queue: this.billingQueue,
            jobName: BillingJobName.SEARCH_REINDEX_UNIT,
            payload: { tenantId, entityType, offset: 0 },
            jobIdNamespace: 'search-reindex',
            jobIdParts: [tenantId, entityType, '0'],
          });
        }

        this.searchReindexJobHandler.publishReindexCompleted(
          tenantId,
          this.searchReindexJobHandler.listEntityTypes().length,
        );
      } catch (error) {
        this.searchReindexJobHandler.publishReindexFailed(tenantId, (error as Error).message);
        throw error;
      }
    });
  }

  private async runSearchReindexUnit(data: SearchReindexUnitPayload): Promise<void> {
    const result = await this.searchReindexJobHandler.processReindexUnit(data);

    if (!result.hasMore) {
      return;
    }

    await this.enqueueBillingUnitJob({
      queue: this.billingQueue,
      jobName: BillingJobName.SEARCH_REINDEX_UNIT,
      payload: {
        tenantId: data.tenantId,
        entityType: data.entityType,
        offset: result.nextOffset,
      },
      jobIdNamespace: 'search-reindex',
      jobIdParts: [data.tenantId, data.entityType, String(result.nextOffset)],
    });
  }

  private async runAdminBillNowCoordinator(data: AdminBillNowCoordinatorPayload): Promise<void> {
    const tenantId = resolveBillingJobTenantId(
      data,
      { jobName: BillingJobName.ADMIN_BILL_NOW_COORDINATOR },
      this.logger,
    );
    const userIds = await this.adminBillNow.resolveTargetUserIds({ userId: data.userId });

    for (const userId of userIds) {
      await this.enqueueBillingUnitJob({
        queue: this.billingQueue,
        jobName: BillingJobName.ADMIN_BILL_NOW_UNIT,
        payload: {
          userId,
          tenantId,
          adminUserId: data.adminUserId,
          triggeredBy: data.adminUserId,
          scope: data.scope,
          requestId: data.requestId,
        },
        jobIdNamespace: 'admin-bill-now:user',
        jobIdParts: [tenantId, userId, data.requestId],
      });
    }
  }

  private async runOpenPositionInvoiceUnit(data: {
    userId: string;
    triggeredBy?: string;
    scope?: 'all' | 'user';
    requestId?: string;
  }): Promise<void> {
    await this.openPositionInvoice.processUserOpenPositions(data.userId, {
      triggeredBy: data.triggeredBy,
      scope: data.scope,
      requestId: data.requestId,
    });
  }

  private async runOfferExpirationCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const offerIds = await this.offerExpiration.findExpiredOfferIds();

      for (const offerId of offerIds) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.OFFER_EXPIRATION_UNIT,
          payload: { offerId, tenantId },
          jobIdNamespace: 'offer-expiration:offer',
          jobIdParts: [tenantId, offerId],
        });
      }
    });
  }

  private async runDocumentRemindersCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const documentIds = await this.documentReminders.findDueDocumentIds();

      for (const documentId of documentIds) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.DOCUMENT_REMINDERS_UNIT,
          payload: { documentId, tenantId },
          jobIdNamespace: 'document-reminders:document',
          jobIdParts: [tenantId, documentId],
        });
      }
    });
  }

  private async runDocumentExpirationCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const documentIds = await this.documentExpiration.findExpiredDocumentIds();

      for (const documentId of documentIds) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.DOCUMENT_EXPIRATION_UNIT,
          payload: { documentId, tenantId },
          jobIdNamespace: 'document-expiration:document',
          jobIdParts: [tenantId, documentId],
        });
      }
    });
  }

  private async runDocumentCompletionCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const documentIds = await this.documentCompletion.findStuckDocumentIds();

      for (const documentId of documentIds) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.DOCUMENT_COMPLETION_UNIT,
          payload: { documentId, tenantId },
          jobIdNamespace: 'document-completion:document',
          jobIdParts: [tenantId, documentId],
        });
      }
    });
  }

  private async runOfferFulfillmentCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const dueLines = await this.offerFulfillment.findDueLineIds();

      for (const { offerId, lineItemId } of dueLines) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.OFFER_FULFILLMENT_UNIT,
          payload: { offerId, lineItemId, tenantId },
          jobIdNamespace: 'offer-fulfillment:line',
          jobIdParts: [tenantId, offerId, lineItemId],
        });
      }
    });
  }

  private async runOfferInvoiceReleaseCoordinator(): Promise<void> {
    await this.forEachConfiguredTenant(async (tenantId) => {
      const invoiceIds = await this.offerInvoiceRelease.findDueInvoiceIds();

      for (const invoiceId of invoiceIds) {
        await this.enqueueBillingUnitJob({
          queue: this.billingQueue,
          jobName: BillingJobName.OFFER_INVOICE_RELEASE_UNIT,
          payload: { invoiceId, tenantId },
          jobIdNamespace: 'offer-invoice-release:invoice',
          jobIdParts: [tenantId, invoiceId],
        });
      }
    });
  }
}
