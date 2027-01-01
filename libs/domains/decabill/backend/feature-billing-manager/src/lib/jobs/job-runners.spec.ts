// archiver ships ESM only; the jobs load the services that use it.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { type FoundPayload, type JobContext, type JobEnqueuer, runWithTenantId } from '@forepath/shared/backend';

import { DatevExportScope } from '../constants/datev-export.constants';

import { AccountingCatchUpRunner } from './accounting-catch-up.job';
import { AccountingFxRatesRunner } from './accounting-fx-rates.job';
import {
  AccountingProcessorSyncFinder,
  accountingProcessorSyncJob,
  AccountingProcessorSyncRunner,
} from './accounting-processor-sync.job';
import { AddonMetricsCollectFinder, AddonMetricsCollectRunner } from './addon-metrics-collect.job';
import { AddonMetricsRetentionRunner } from './addon-metrics-retention.job';
import { AdminBillNowFinder, AdminBillNowRunner } from './admin-bill-now.job';
import { ArticleOrderBackorderFinder, ArticleOrderBackorderRunner } from './article-order-backorder.job';
import { BackorderRetryFinder, BackorderRetryRunner } from './backorder-retry.job';
import { ContributorCollectFinder, ContributorCollectRunner } from './contributor-collect.job';
import { CostCenterAllocationRunner } from './cost-center-allocation.job';
import { CostCenterCatchUpRunner } from './cost-center-catch-up.job';
import { DatevExportFinder, DatevExportRunner } from './datev-export.job';
import { DocumentCompletionFinder, DocumentCompletionRunner } from './document-completion.job';
import { DocumentExpirationFinder, DocumentExpirationRunner } from './document-expiration.job';
import { DocumentRemindersFinder, DocumentRemindersRunner } from './document-reminders.job';
import { DunningFinder, DunningRunner } from './dunning.job';
import { InvoiceAutoPaymentFinder, InvoiceAutoPaymentRunner } from './invoice-auto-payment.job';
import { InvoiceOverdueFinder, InvoiceOverdueRunner } from './invoice-overdue.job';
import { MeterCollectRunner } from './meter-collect.job';
import { NodeAgentMaintenanceRunner } from './node-agent-maintenance.job';
import { OfferExpirationFinder, OfferExpirationRunner } from './offer-expiration.job';
import { OfferFulfillmentFinder, OfferFulfillmentRunner } from './offer-fulfillment.job';
import { OfferInvoiceReleaseFinder, OfferInvoiceReleaseRunner } from './offer-invoice-release.job';
import { OpenPositionInvoiceFinder, OpenPositionInvoiceRunner } from './open-position-invoice.job';
import { PlanPriceMigrateRunner } from './plan-price-migrate.job';
import { PriceRecalcFinder, PriceRecalcRunner, resolvePriceRecalcRunDate } from './price-recalc.job';
import { RenewalReminderFinder, RenewalReminderRunner } from './renewal-reminder.job';
import { ScriptPayloadCleanupRunner } from './script-payload-cleanup.job';
import { SearchIndexSyncRunner } from './search-index-sync.job';
import { SearchReindexFinder, searchReindexJob, SearchReindexRunner } from './search-reindex.job';
import { ServerTeardownRetryFinder, ServerTeardownRetryRunner } from './server-teardown-retry.job';
import { SpoolerFinder, SpoolerRunner } from './spooler.job';
import {
  StoredFilesBackfillFinder,
  storedFilesBackfillJob,
  StoredFilesBackfillRunner,
} from './stored-files-backfill.job';
import { SubscriptionBillingFinder, SubscriptionBillingRunner } from './subscription-billing.job';
import { SubscriptionConfigChangeFinder, SubscriptionConfigChangeRunner } from './subscription-config-change.job';
import { SubscriptionExpirationFinder, SubscriptionExpirationRunner } from './subscription-expiration.job';
import { SubscriptionInstantCancelFinder, SubscriptionInstantCancelRunner } from './subscription-instant-cancel.job';
import { SubscriptionItemUpdateFinder, SubscriptionItemUpdateRunner } from './subscription-item-update.job';
import { SubscriptionProvisioningFinder, SubscriptionProvisioningRunner } from './subscription-provisioning.job';
import { SubscriptionWithdrawalFinder, SubscriptionWithdrawalRunner } from './subscription-withdrawal.job';
import { VatIdValidationRunner } from './vat-id-validation.job';
import { VehicleRemindersRunner } from './vehicle-reminders.job';

type AnyClass = new (...args: never[]) => { find?: (...args: never[]) => unknown; run?: (...args: never[]) => unknown };

/** A service of which only the named methods exist. */
const service = (methods: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(methods).map(([name, value]) => [name, typeof value === 'function' ? value : jest.fn(() => value)]),
  ) as Record<string, jest.Mock>;
const create = (type: AnyClass, ...services: unknown[]) => new type(...(services as never[])) as never;
const collect = async (found: AsyncIterable<object>) => {
  const all: object[] = [];

  for await (const payload of found) all.push(payload);

  return all;
};

describe('jobs of the billing manager', () => {
  const env = { ...process.env };
  const tenantId = 'acme';
  const jobs = { enqueue: jest.fn(async () => undefined) };
  const enqueuer = jobs as unknown as JobEnqueuer;

  beforeEach(() => {
    jobs.enqueue.mockClear();
    process.env = { ...env };
  });

  afterAll(() => {
    process.env = env;
  });

  it.each([
    [
      SubscriptionBillingFinder,
      SubscriptionBillingRunner,
      'findDueSubscriptionIds',
      'processSubscription',
      'subscriptionId',
    ],
    [
      SubscriptionExpirationFinder,
      SubscriptionExpirationRunner,
      'findExpiredSubscriptionIds',
      'processSubscriptionCancellation',
      'subscriptionId',
    ],
    [
      SubscriptionWithdrawalFinder,
      SubscriptionWithdrawalRunner,
      'findPendingWithdrawalIds',
      'processSubscriptionWithdrawal',
      'subscriptionId',
    ],
    [
      SubscriptionInstantCancelFinder,
      SubscriptionInstantCancelRunner,
      'findPendingInstantCancelIds',
      'processSubscriptionInstantCancel',
      'subscriptionId',
    ],
    [
      SubscriptionProvisioningFinder,
      SubscriptionProvisioningRunner,
      'findPendingProvisioningItemIds',
      'processItemProvisioning',
      'subscriptionItemId',
    ],
    [
      SubscriptionItemUpdateFinder,
      SubscriptionItemUpdateRunner,
      'findProvisionedItemIds',
      'updateItem',
      'subscriptionItemId',
    ],
    [BackorderRetryFinder, BackorderRetryRunner, 'findPendingBackorderIds', 'retryBackorder', 'backorderId'],
    [OfferExpirationFinder, OfferExpirationRunner, 'findExpiredOfferIds', 'expireOffer', 'offerId'],
    [OfferInvoiceReleaseFinder, OfferInvoiceReleaseRunner, 'findDueInvoiceIds', 'processInvoice', 'invoiceId'],
    [DocumentCompletionFinder, DocumentCompletionRunner, 'findStuckDocumentIds', 'completeDocument', 'documentId'],
    [DocumentRemindersFinder, DocumentRemindersRunner, 'findDueDocumentIds', 'remindDocument', 'documentId'],
    [DocumentExpirationFinder, DocumentExpirationRunner, 'findExpiredDocumentIds', 'expireDocument', 'documentId'],
    [OpenPositionInvoiceFinder, null, 'findUserIdsForTodayBillingDay', '', 'userId'],
  ] as Array<[AnyClass, AnyClass | null, string, string, string]>)(
    '%p hands out one job per record',
    async (finder, runner, findMethod, runMethod, field) => {
      const handler = service({
        [findMethod]: Promise.resolve(['a', 'b']),
        ...(runMethod ? { [runMethod]: undefined } : {}),
      });

      await expect((create(finder, handler) as { find(): Promise<object[]> }).find()).resolves.toEqual([
        { [field]: 'a' },
        { [field]: 'b' },
      ]);

      if (runner) {
        await (create(runner, handler) as { run(payload: object): Promise<void> }).run({ tenantId, [field]: 'a' });
        expect(handler[runMethod]).toHaveBeenCalledWith('a');
      }
    },
  );

  it('takes up changes of services that got stuck before it looks for new ones', async () => {
    const order: string[] = [];
    const handler = service({
      reclaimStuckProcessing: async () => void order.push('reclaim'),
      findPendingConfigChangeIds: async () => (order.push('find'), ['c1']),
      processConfigChange: jest.fn(),
    });

    await expect(new SubscriptionConfigChangeFinder(handler as never).find()).resolves.toEqual([
      { configChangeId: 'c1' },
    ]);
    expect(order).toEqual(['reclaim', 'find']);
    await new SubscriptionConfigChangeRunner(handler as never).run({ tenantId, configChangeId: 'c1' });
    expect(handler['processConfigChange']).toHaveBeenCalledWith('c1');
  });

  it('goes through invoices page by page', async () => {
    const pages = (size: number) =>
      service({
        findInvoiceIdsPage: jest.fn(async (offset: number) => ['1', '2', '3'].slice(offset, offset + size)),
        markOverdueSupplierInvoices: jest.fn(async () => undefined),
        markOverdueIfNeeded: jest.fn(),
        attemptAutoPayment: jest.fn(),
      });
    const methods = pages(2);
    const handler = { ...methods, batchSizeLimit: 2 };
    const expected = ['1', '2', '3'].map((invoiceRefId) => ({ invoiceRefId }));

    expect(await collect(new InvoiceOverdueFinder(handler as never).find())).toEqual(expected);
    expect(methods['markOverdueSupplierInvoices']).toHaveBeenCalledTimes(1);
    expect(await collect(new InvoiceAutoPaymentFinder(handler as never).find())).toEqual(expected);

    await new InvoiceOverdueRunner(handler as never).run({ tenantId, invoiceRefId: '1' });
    expect(methods['markOverdueIfNeeded']).toHaveBeenCalledWith('1');
    await new InvoiceAutoPaymentRunner(handler as never).run({ tenantId, invoiceRefId: '1' });
    expect(methods['attemptAutoPayment']).toHaveBeenCalledWith('1');
  });

  it('ends at a full last page instead of reading it forever', async () => {
    const handler = {
      findInvoiceIdsPage: jest.fn(async (offset: number) => (offset ? [] : ['1', '2'])),
      batchSizeLimit: 2,
    };

    expect(await collect(new InvoiceAutoPaymentFinder(handler as never).find())).toHaveLength(2);
    expect(handler.findInvoiceIdsPage).toHaveBeenCalledTimes(2);
  });

  it('reads the dunning batch size from its setting', async () => {
    process.env.DUNNING_SCHEDULER_BATCH_SIZE = '2';
    const dunning = service({
      findInvoiceIdsForSync: jest.fn(async (limit: number, offset: number) =>
        ['1', '2', '3'].slice(offset, offset + limit),
      ),
      syncInvoice: undefined,
    });

    expect(await collect(new DunningFinder(dunning as never).find())).toEqual([
      { invoiceId: '1' },
      { invoiceId: '2' },
      { invoiceId: '3' },
    ]);
    await new DunningRunner(dunning as never).run({ tenantId, invoiceId: '1' });
    expect(dunning['syncInvoice']).toHaveBeenCalledWith('1');
  });

  it('bills one or all customers now and remembers who asked', async () => {
    const adminBillNow = service({ resolveTargetUserIds: Promise.resolve(['u1']) });
    const start = { tenantId, requestId: 'r', adminUserId: 'admin', scope: 'user' as const, userId: 'u1' };
    const openPositions = service({ processUserOpenPositions: undefined });
    const [found] = await new AdminBillNowFinder(adminBillNow as never).find(start);

    expect(adminBillNow['resolveTargetUserIds']).toHaveBeenCalledWith({ userId: 'u1' });
    await new AdminBillNowRunner(openPositions as never).run({ ...found, tenantId });
    expect(openPositions['processUserOpenPositions']).toHaveBeenCalledWith('u1', {
      triggeredBy: 'admin',
      scope: 'user',
      requestId: 'r',
    });
    await new OpenPositionInvoiceRunner(openPositions as never).run({ tenantId, userId: 'u2' });
    expect(openPositions['processUserOpenPositions']).toHaveBeenLastCalledWith('u2', expect.anything());
  });

  it('looks for renewal reminders only when emails can be sent', async () => {
    const unit = { subscriptionId: 's', periodKey: 'p' };
    const handler = service({ findUpcomingReminderUnits: Promise.resolve([unit]), processReminder: undefined });
    const isEmailEnabled = jest.fn(() => true);
    const finder = new RenewalReminderFinder({ ...handler, isEmailEnabled } as never);

    await expect(finder.find()).resolves.toEqual([unit]);
    isEmailEnabled.mockReturnValue(false);
    await expect(finder.find()).resolves.toEqual([]);
    await new RenewalReminderRunner(handler as never).run({ tenantId, ...unit });
    expect(handler['processReminder']).toHaveBeenCalledWith(unit);
  });

  it('retries backordered article orders and goes on after an error', async () => {
    const orders = service({
      findBackorderedIds: jest.fn(async () => ['a', 'b']),
      findUnsyncedConfirmedIds: jest.fn(async () => ['c']),
      retryBackorder: jest.fn().mockRejectedValueOnce(new Error('out of stock')).mockResolvedValue(undefined),
      syncFulfilment: jest.fn().mockRejectedValue(new Error('busy')),
    });

    await expect(new ArticleOrderBackorderFinder(orders as never).find()).resolves.toEqual([{}]);
    await new ArticleOrderBackorderRunner(orders as never).run();
    expect(orders['retryBackorder']).toHaveBeenCalledTimes(2);
    expect(orders['syncFulfilment']).toHaveBeenCalledWith('c');

    orders['findBackorderedIds'].mockResolvedValue([]);
    orders['findUnsyncedConfirmedIds'].mockResolvedValue([]);
    await expect(new ArticleOrderBackorderFinder(orders as never).find()).resolves.toEqual([]);
  });

  it('delivers the lines of an offer', async () => {
    const handler = service({
      findDueLineIds: Promise.resolve([{ offerId: 'o', lineItemId: 'l' }]),
      processLine: undefined,
    });
    const [found] = await new OfferFulfillmentFinder(handler as never).find();

    await new OfferFulfillmentRunner(handler as never).run({ tenantId, ...found });
    expect(handler['processLine']).toHaveBeenCalledWith('o', 'l');
  });

  describe('datev-export', () => {
    const setup = (enabled = true) => {
      const config = service({
        isEnabled: enabled,
        resolveForTenant: jest.fn((tenant: string) => (tenant === 'incomplete' ? null : {})),
        isUnifiedExportEnabled: true,
      });
      const handler = service({
        resolvePreviousMonth: { year: 2026, month: 12 },
        shouldSkipExport: jest.fn(async (_scope: string, tenant: string) => tenant === 'done'),
        runUnit: undefined,
      });
      const tenants = service({ getConfiguredTenants: [['acme', 'incomplete', 'done']][0] });

      return {
        handler,
        finder: new DatevExportFinder(tenants as never, config as never, handler as never),
        runner: new DatevExportRunner(config as never, handler as never),
      };
    };

    it('finds tenants with a complete configuration and an open month', async () => {
      const month = { year: 2026, month: 12, triggeredBy: 'scheduler' };

      await expect(setup().finder.find()).resolves.toEqual([
        { tenantId: 'acme', scope: DatevExportScope.TENANT, ...month },
        { tenantId: 'default', scope: DatevExportScope.UNIFIED, ...month },
      ]);
      await expect(setup(false).finder.find()).resolves.toEqual([]);
    });

    it('exports nothing once it is switched off', async () => {
      const payload = { tenantId, scope: DatevExportScope.TENANT, year: 2026, month: 12, triggeredBy: 'admin' };
      const on = setup();
      const off = setup(false);

      await on.runner.run(payload);
      await on.runner.run({ ...payload, scope: DatevExportScope.UNIFIED });
      await off.runner.run(payload);
      expect(on.handler['runUnit']).toHaveBeenCalledTimes(2);
      expect(off.handler['runUnit']).not.toHaveBeenCalled();
    });
  });

  it('calculates prices for the day in the time zone of the schedule, unless it is switched off', async () => {
    const handler = service({ processTenant: undefined, processPlanCommercialMigrate: undefined });
    const payload = { tenantId, runDate: '2026-12-31' };

    delete process.env.BILLING_PRICE_RECALC_TIMEZONE;
    expect(resolvePriceRecalcRunDate(new Date('2026-12-30T23:30:00Z'))).toBe('2026-12-31');
    await expect(new PriceRecalcFinder().find()).resolves.toEqual([{ runDate: resolvePriceRecalcRunDate() }]);
    await new PriceRecalcRunner(handler as never).run(payload);
    expect(handler['processTenant']).toHaveBeenCalledWith(tenantId, '2026-12-31');

    process.env.BILLING_PRICE_RECALC_ENABLED = 'false';
    await expect(new PriceRecalcFinder().find()).resolves.toEqual([]);
    await new PriceRecalcRunner(handler as never).run(payload);
    expect(handler['processTenant']).toHaveBeenCalledTimes(1);

    await new PlanPriceMigrateRunner(handler as never).run(payload as never);
    expect(handler['processPlanCommercialMigrate']).toHaveBeenCalledWith(payload);
  });

  it('deletes servers again', async () => {
    const due = { tenantId, subscriptionId: 's', itemId: 'i' };
    const teardown = service({ findDue: Promise.resolve([due]), retry: undefined });

    await expect(new ServerTeardownRetryFinder(teardown as never).find()).resolves.toEqual([due]);
    await new ServerTeardownRetryRunner(teardown as never).run(due);
    expect(teardown['retry']).toHaveBeenCalledWith(due);
  });

  it('fetches the movements of an account, and then those of accounts created by it', async () => {
    const sync = service({
      findAccountIds: jest
        .fn()
        .mockResolvedValueOnce(['eur'])
        .mockResolvedValueOnce(['eur'])
        .mockResolvedValueOnce(['eur', 'usd']),
      syncAccountById: undefined,
    });

    await expect(new AccountingProcessorSyncFinder(sync as never).find()).resolves.toEqual([{ accountId: 'eur' }]);
    await new AccountingProcessorSyncRunner(sync as never, enqueuer).run({ accountId: 'eur' });
    expect(sync['syncAccountById']).toHaveBeenCalledWith('eur');
    expect(jobs.enqueue.mock.calls).toEqual([[accountingProcessorSyncJob, { accountId: 'usd' }]]);
  });

  it.each([
    ['accounting is on', true, false, 1],
    ['a document needs them', false, true, 1],
    ['nobody needs them', false, false, 0],
  ])('fetches exchange rates when %s', async (_when, accounting, needed, calls) => {
    const fx = service({ functionalCurrency: 'CHF', ratesNeeded: Promise.resolve(needed), fetchEcbRates: undefined });

    await new AccountingFxRatesRunner(
      service({ getConfiguredTenants: ['a'] }) as never,
      service({ isEnabled: accounting }) as never,
      fx as never,
    ).run();
    expect(fx['fetchEcbRates']).toHaveBeenCalledTimes(calls);
  });

  it('assigns costs before it distributes them', async () => {
    const ledger = service({ catchUp: undefined });
    const projects = service({ valuePending: undefined });
    const allocation = service({ autoRun: undefined });

    await new CostCenterCatchUpRunner(ledger as never, projects as never).run({ tenantId });
    expect(projects['valuePending']).toHaveBeenCalledWith({ tenantId });
    await new CostCenterAllocationRunner(ledger as never, allocation as never).run({ tenantId });
    expect(ledger['catchUp']).toHaveBeenCalledTimes(2);
    expect(allocation['autoRun']).toHaveBeenCalledWith(tenantId);
  });

  it.each([
    [NodeAgentMaintenanceRunner, 'run'],
    [ScriptPayloadCleanupRunner, 'wipeExpired'],
    [AddonMetricsRetentionRunner, 'deleteExpired'],
    [AccountingCatchUpRunner, 'run'],
  ] as Array<[AnyClass, string]>)('%p calls its service', async (runner, method) => {
    const target = service({ [method]: undefined });

    await (create(runner, target) as { run(): Promise<void> }).run();
    expect(target[method]).toHaveBeenCalledTimes(1);
  });

  it('runs the jobs of one contributor, and none when they are switched off', async () => {
    const owner = { source: 'addon' as const, sourceKey: 'backup-manager' };
    const handler = service({ process: undefined });
    const finder = new ContributorCollectFinder({ owners: () => [owner] } as never);

    await expect(finder.find()).resolves.toEqual([owner]);
    await new ContributorCollectRunner(handler as never).run({ tenantId, ...owner });
    expect(handler['process']).toHaveBeenCalledWith(tenantId, owner);

    process.env.BILLING_CONTRIBUTOR_COLLECT_ENABLED = 'false';
    await expect(finder.find()).resolves.toEqual([]);
  });

  it('collects metrics per add-on of the tenant', async () => {
    const collector = service({ findCollectableIds: Promise.resolve(['a1']), collect: undefined });
    const found = (await runWithTenantId(tenantId, () =>
      new AddonMetricsCollectFinder(collector as never).find(),
    )) as Array<FoundPayload<{ subscriptionAddonId: string; tenantId: string }>>;

    expect(collector['findCollectableIds']).toHaveBeenCalledWith(tenantId);
    await new AddonMetricsCollectRunner(collector as never).run({ tenantId, ...found[0] });
    expect(collector['collect']).toHaveBeenCalledWith('a1');
  });

  it('reads meters unless they are switched off', async () => {
    const handler = service({ processTenant: undefined });

    await new MeterCollectRunner(handler as never).run({ tenantId });
    process.env.BILLING_METER_COLLECT_ENABLED = 'false';
    await new MeterCollectRunner(handler as never).run({ tenantId });
    expect(handler['processTenant']).toHaveBeenCalledTimes(1);
  });

  it('writes the search again page by page and announces it', async () => {
    const handler = service({
      listEntityTypes: ['invoice'],
      publishReindexStarted: undefined,
      publishReindexCompleted: undefined,
      publishReindexFailed: undefined,
      processReindexUnit: jest
        .fn()
        .mockResolvedValueOnce({ hasMore: true, nextOffset: 50 })
        .mockResolvedValue({ hasMore: false }),
      processSyncUnit: undefined,
    });
    const unit = { tenantId, entityType: 'invoice' as never, offset: 0 };
    const finder = new SearchReindexFinder(handler as never, enqueuer);

    await runWithTenantId(tenantId, () => finder.find());
    expect(jobs.enqueue).toHaveBeenLastCalledWith(searchReindexJob, unit);
    expect(handler['publishReindexCompleted']).toHaveBeenCalledWith(tenantId, 1);

    await new SearchReindexRunner(handler as never, enqueuer).run(unit);
    expect(jobs.enqueue).toHaveBeenLastCalledWith(searchReindexJob, { ...unit, offset: 50 });
    await new SearchReindexRunner(handler as never, enqueuer).run({ ...unit, offset: 50 });
    expect(jobs.enqueue).toHaveBeenCalledTimes(2);

    jobs.enqueue.mockRejectedValueOnce(new Error('queue is down'));
    await expect(runWithTenantId(tenantId, () => finder.find())).rejects.toThrow('queue is down');
    expect(handler['publishReindexFailed']).toHaveBeenCalledWith(tenantId, 'queue is down');

    await new SearchIndexSyncRunner(handler as never).run(unit as never);
    expect(handler['processSyncUnit']).toHaveBeenCalledWith(unit);
  });

  it('registers older files page by page while there are some', async () => {
    const handler = service({
      hasPendingWork: jest.fn(async () => true),
      processBackfillUnit: jest
        .fn()
        .mockResolvedValueOnce({ hasMore: true, nextOffset: 25 })
        .mockResolvedValue({ hasMore: false }),
    });
    const finder = new StoredFilesBackfillFinder(handler as never);
    const runner = new StoredFilesBackfillRunner(handler as never, enqueuer);
    const [first] = await finder.find();

    await runner.run(first);
    await runner.run({} as never);
    expect(jobs.enqueue.mock.calls).toEqual([[storedFilesBackfillJob, { ...first, offset: 25 }]]);
    handler['hasPendingWork'].mockResolvedValue(false);
    await expect(finder.find()).resolves.toEqual([]);
  });

  it('tells the spooler which attempt it is', async () => {
    const spooler = service({ coordinate: undefined, process: undefined });
    const context = { job: { attemptsMade: 2 }, maxAttempts: 3 } as unknown as JobContext;

    await new SpoolerFinder(spooler as never).find();
    expect(spooler['coordinate']).toHaveBeenCalledTimes(1);
    await new SpoolerRunner(spooler as never).run({ tenantId, spoolJobId: 's' }, context);
    expect(spooler['process']).toHaveBeenCalledWith('s', { attemptsMade: 2, maxAttempts: 3 });
  });

  it('checks a VAT id and reminds of vehicles', async () => {
    const handler = service({ processUnit: undefined });
    const unit = { profileId: 'p', userId: 'u', vatId: 'DE1' };

    await new VatIdValidationRunner(handler as never).run({ ...unit, tenantId });
    expect(handler['processUnit']).toHaveBeenCalledWith(unit);

    const reminders = service({ run: undefined });

    await new VehicleRemindersRunner(reminders as never).run({ tenantId });
    expect(reminders['run']).toHaveBeenCalledWith(tenantId);
  });
});
