const setGauge = jest.fn();
const clearGauge = jest.fn();
const shouldCollectOtelDbMetrics = jest.fn(() => true);
const parseConfiguredTenants = jest.fn(() => ['tenant-a']);
const runWithTenantId = jest.fn(async (_tenantId: string, fn: () => Promise<void>) => fn());

jest.mock('@forepath/shared/backend/util-otel', () => ({
  clearGauge,
  setGauge,
  shouldCollectOtelDbMetrics,
}));

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  parseConfiguredTenants,
  runWithTenantId,
}));

jest.mock('../repositories/invoices.repository', () => ({ InvoicesRepository: class InvoicesRepository {} }));
jest.mock('../repositories/subscriptions.repository', () => ({
  SubscriptionsRepository: class SubscriptionsRepository {},
}));
jest.mock('../repositories/open-positions.repository', () => ({
  OpenPositionsRepository: class OpenPositionsRepository {},
}));
jest.mock('../repositories/customer-profiles.repository', () => ({
  CustomerProfilesRepository: class CustomerProfilesRepository {},
}));
jest.mock('../repositories/supplier-profiles.repository', () => ({
  SupplierProfilesRepository: class SupplierProfilesRepository {},
}));
jest.mock('../repositories/supplier-invoices.repository', () => ({
  SupplierInvoicesRepository: class SupplierInvoicesRepository {},
}));
jest.mock('../repositories/postal-letters.repository', () => ({
  PostalLettersRepository: class PostalLettersRepository {},
}));
jest.mock('../repositories/promotions.repository', () => ({ PromotionsRepository: class PromotionsRepository {} }));
jest.mock('../offers/repositories/offers.repository', () => ({ OffersRepository: class OffersRepository {} }));
jest.mock('../dunning/repositories/dunning.repositories', () => ({
  DunningCasesRepository: class DunningCasesRepository {},
  CollectionCasesRepository: class CollectionCasesRepository {},
}));
jest.mock('../spooler/spool-jobs.repository', () => ({ SpoolJobsRepository: class SpoolJobsRepository {} }));
jest.mock('../inventory/services/inventory-articles.service', () => ({
  InventoryArticlesService: class InventoryArticlesService {},
}));
jest.mock('../vehicles/services/vehicles.service', () => ({ VehiclesService: class VehiclesService {} }));
jest.mock('../cost-centers/services/cost-centers-admin.service', () => ({
  CostCentersAdminService: class CostCentersAdminService {},
}));
jest.mock('./invoice-creation.service', () => ({ InvoiceCreationService: class InvoiceCreationService {} }));
jest.mock('../projects/repositories/projects.repository', () => ({ ProjectsRepository: class ProjectsRepository {} }));
jest.mock('../projects/repositories/project-tickets.repository', () => ({
  ProjectTicketsRepository: class ProjectTicketsRepository {},
}));
jest.mock('../projects/repositories/project-time-entries.repository', () => ({
  ProjectTimeEntriesRepository: class ProjectTimeEntriesRepository {},
}));

jest.mock('../constants/invoice-status.constants', () => ({
  InvoiceStatus: { OVERDUE: 'overdue' },
  OPEN_OVERDUE_INVOICE_STATUSES: ['issued', 'partially_paid', 'overdue'],
}));

jest.mock('../entities/subscription.entity', () => ({
  SubscriptionStatus: { ACTIVE: 'active', CANCELED: 'canceled' },
}));

jest.mock('../projects/entities/project.enums', () => ({
  ProjectStatus: { ACTIVE: 'active', ARCHIVED: 'archived' },
  ProjectTicketStatus: {
    DRAFT: 'draft',
    TODO: 'todo',
    IN_PROGRESS: 'in_progress',
    PROTOTYPE: 'prototype',
    DONE: 'done',
    CLOSED: 'closed',
  },
}));

import { CostCentersMetrics } from '../metrics/collectors/cost-centers.metrics';
import { DunningMetrics } from '../metrics/collectors/dunning.metrics';
import { InventoryMetrics } from '../metrics/collectors/inventory.metrics';
import { InvoicesMetrics } from '../metrics/collectors/invoices.metrics';
import { LettersMetrics } from '../metrics/collectors/letters.metrics';
import { OffersMetrics } from '../metrics/collectors/offers.metrics';
import { ProfilesMetrics } from '../metrics/collectors/profiles.metrics';
import { ProjectsMetrics } from '../metrics/collectors/projects.metrics';
import { PromotionsMetrics } from '../metrics/collectors/promotions.metrics';
import { SpoolerMetrics } from '../metrics/collectors/spooler.metrics';
import { SubscriptionsMetrics } from '../metrics/collectors/subscriptions.metrics';
import { SupplierInvoicesMetrics } from '../metrics/collectors/supplier-invoices.metrics';
import { VehiclesMetrics } from '../metrics/collectors/vehicles.metrics';
import type { MetricsCollector } from '../metrics/metrics-collector.types';
import { TenantGaugesService } from '../metrics/tenant-gauges.service';

import { BillingMetricsCollectorService } from './billing-metrics-collector.service';

describe('BillingMetricsCollectorService', () => {
  const invoicesRepository = {
    countByStatus: jest.fn(),
    findGlobalOpenOverdueSummary: jest.fn(),
  };
  const subscriptionsRepository = { countGroupedByStatus: jest.fn() };
  const openPositionsRepository = { findDistinctUserIdsWithUnbilled: jest.fn() };
  const invoiceCreationService = { getUnbilledTotalsForUser: jest.fn() };
  const projectsRepository = { countByStatus: jest.fn() };
  const projectTicketsRepository = { countByStatus: jest.fn() };
  const projectTimeEntriesRepository = {
    sumUnbilledDurationMinutes: jest.fn(),
    sumBilledDurationMinutes: jest.fn(),
  };
  let functionalCurrency = 'EUR';
  const fx = {
    functionalCurrency: () => functionalCurrency,
    batch: () => ({ convert: async (amount: number) => Math.round(amount * 100) / 100 }),
  };
  const customerProfilesRepository = { countAll: jest.fn() };
  const supplierProfilesRepository = { countAll: jest.fn() };
  const offersRepository = { countGroupedByStatus: jest.fn(), sumGrossByStatus: jest.fn() };
  const supplierInvoicesRepository = { summaryStats: jest.fn() };
  const dunningCasesRepository = { countByStatus: jest.fn() };
  const collectionCasesRepository = { countByStatus: jest.fn() };
  const spoolJobsRepository = { countByStatus: jest.fn() };
  const postalLettersRepository = { countByStatus: jest.fn() };
  const inventoryArticlesService = { summary: jest.fn() };
  const vehiclesService = { countByStatus: jest.fn(), summary: jest.fn() };
  const costCentersAdminService = { countByState: jest.fn() };
  const storedFileRegistry = { countPendingBackfill: jest.fn() };
  const promotionsRepository = { countActive: jest.fn() };
  const createService = () => {
    const gauges = new TenantGaugesService();
    const collectors = new Map<unknown, MetricsCollector>([
      [
        InvoicesMetrics,
        new InvoicesMetrics(
          gauges,
          invoicesRepository as never,
          openPositionsRepository as never,
          invoiceCreationService as never,
          fx as never,
        ),
      ],
      [SubscriptionsMetrics, new SubscriptionsMetrics(gauges, subscriptionsRepository as never)],
      [
        ProfilesMetrics,
        new ProfilesMetrics(gauges, customerProfilesRepository as never, supplierProfilesRepository as never),
      ],
      [PromotionsMetrics, new PromotionsMetrics(gauges, promotionsRepository as never)],
      [
        ProjectsMetrics,
        new ProjectsMetrics(
          gauges,
          projectsRepository as never,
          projectTicketsRepository as never,
          projectTimeEntriesRepository as never,
        ),
      ],
      [OffersMetrics, new OffersMetrics(gauges, fx as never, offersRepository as never)],
      [SupplierInvoicesMetrics, new SupplierInvoicesMetrics(gauges, fx as never, supplierInvoicesRepository as never)],
      [DunningMetrics, new DunningMetrics(gauges, dunningCasesRepository as never, collectionCasesRepository as never)],
      [SpoolerMetrics, new SpoolerMetrics(gauges, spoolJobsRepository as never)],
      [LettersMetrics, new LettersMetrics(gauges, postalLettersRepository as never)],
      [InventoryMetrics, new InventoryMetrics(gauges, inventoryArticlesService as never)],
      [VehiclesMetrics, new VehiclesMetrics(gauges, vehiclesService as never)],
      [CostCentersMetrics, new CostCentersMetrics(gauges, costCentersAdminService as never)],
    ]);

    return new BillingMetricsCollectorService(
      { get: (type: unknown) => collectors.get(type) } as never,
      gauges,
      storedFileRegistry as never,
    );
  };
  const collect = async (service: BillingMetricsCollectorService) =>
    await (service as unknown as { collectMetrics: () => Promise<void> }).collectMetrics();
  const tenant = { tenant_id: 'tenant-a' };

  beforeEach(() => {
    jest.clearAllMocks();
    functionalCurrency = 'EUR';
    shouldCollectOtelDbMetrics.mockReturnValue(true);
    parseConfiguredTenants.mockReturnValue(['tenant-a']);
    runWithTenantId.mockImplementation(async (_tenantId: string, fn: () => Promise<void>) => fn());
    invoicesRepository.countByStatus.mockImplementation(async (status: string) => (status === 'overdue' ? 2 : 1));
    invoicesRepository.findGlobalOpenOverdueSummary.mockResolvedValue({
      count: 4,
      totalBalance: 250.5,
      currency: 'EUR',
      unconverted: [],
    });
    openPositionsRepository.findDistinctUserIdsWithUnbilled.mockResolvedValue(['user-1', 'user-2']);
    invoiceCreationService.getUnbilledTotalsForUser.mockImplementation(async (id: string) => [
      { currency: 'EUR', amount: id === 'user-1' ? 10.125 : 5.5 },
    ]);
    subscriptionsRepository.countGroupedByStatus.mockResolvedValue({ active: 5, legacy: 2 });
    projectsRepository.countByStatus.mockImplementation(async (status: string) => (status === 'active' ? 3 : 1));
    projectTicketsRepository.countByStatus.mockResolvedValue(2);
    projectTimeEntriesRepository.sumUnbilledDurationMinutes.mockResolvedValue(90);
    projectTimeEntriesRepository.sumBilledDurationMinutes.mockResolvedValue(600);
    customerProfilesRepository.countAll.mockResolvedValue(12);
    supplierProfilesRepository.countAll.mockResolvedValue(3);
    promotionsRepository.countActive.mockResolvedValue(1);
    offersRepository.countGroupedByStatus.mockResolvedValue({ archived: 4, accepted: 2 });
    offersRepository.sumGrossByStatus.mockResolvedValue({ total: 1190.004, unconverted: [] });
    supplierInvoicesRepository.summaryStats.mockResolvedValue({
      openCount: 6,
      openGross: 480.25,
      paidCount: 1,
      paidGross: 10,
      draftCount: 2,
      openUnconverted: [],
      paidUnconverted: [],
    });
    dunningCasesRepository.countByStatus.mockResolvedValue({ due: 3, active: 5, closed: 7 });
    collectionCasesRepository.countByStatus.mockResolvedValue({ submitted: 1 });
    spoolJobsRepository.countByStatus.mockResolvedValue({ queued: 2, failed: 1 });
    postalLettersRepository.countByStatus.mockResolvedValue({ sent: 4 });
    inventoryArticlesService.summary.mockResolvedValue({
      warehouseCount: 2,
      compartmentCount: 9,
      articleCount: 40,
      lowStockArticleCount: 5,
      pendingRequestCount: 1,
      openLendingCount: 3,
      overdueLendingCount: 1,
    });
    vehiclesService.countByStatus.mockResolvedValue({ active: 4, workshop: 1 });
    vehiclesService.summary.mockResolvedValue({
      vehicles: 5,
      active: 4,
      inWorkshop: 1,
      maintenanceDue: 2,
      maintenanceOverdue: 1,
      openAccidents: 1,
      incompleteTrips: 3,
      driversCheckDue: 0,
      kmThisMonth: 120,
      unbilledTravelTrips: 6,
    });
    costCentersAdminService.countByState.mockResolvedValue({ active: 8, inactive: 1 });
    storedFileRegistry.countPendingBackfill.mockResolvedValue(11);
  });

  it('does not poll when DB metrics collection is disabled for the process', () => {
    shouldCollectOtelDbMetrics.mockReturnValue(false);
    const service = createService();

    service.onModuleInit();

    expect(parseConfiguredTenants).not.toHaveBeenCalled();
    service.onModuleDestroy();
  });

  it('sets open invoice, unbilled, project, and subscription gauges per tenant', async () => {
    await collect(createService());

    for (const status of ['issued', 'partially_paid', 'overdue']) {
      expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.invoices.open', expect.any(Number), {
        ...tenant,
        status,
      });
    }

    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.invoices.overdue', 2, tenant);
    expect(invoicesRepository.findGlobalOpenOverdueSummary).toHaveBeenCalledWith('EUR');
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.invoices.open_total', 250.5, {
      ...tenant,
      currency: 'EUR',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.open_positions.unbilled_total', 15.63, {
      ...tenant,
      currency: 'EUR',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.open_positions.unbilled_users', 2, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.subscriptions.active', 5, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.subscriptions', 5, {
      ...tenant,
      status: 'active',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.subscriptions', 0, {
      ...tenant,
      status: 'canceled',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.subscriptions', 2, {
      ...tenant,
      status: 'other',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.projects', 3, { ...tenant, status: 'active' });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.project_tickets', 2, {
      ...tenant,
      status: 'todo',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.project_time.unbilled_minutes', 90, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.project_time.billed_minutes', 600, tenant);
    expect(invoiceCreationService.getUnbilledTotalsForUser).toHaveBeenCalledWith('user-1');
    expect(invoiceCreationService.getUnbilledTotalsForUser).toHaveBeenCalledWith('user-2');
  });

  it('recomputes the unbilled total at most every 15 minutes per tenant', async () => {
    const service = createService();

    await collect(service);
    await collect(service);

    expect(invoiceCreationService.getUnbilledTotalsForUser).toHaveBeenCalledTimes(2);
    expect(
      setGauge.mock.calls.filter((call) => call[1] === 'decabill.open_positions.unbilled_total').map((call) => call[2]),
    ).toEqual([15.63, 15.63]);
  });

  it('drops the series of the previous currency when the functional currency changes', async () => {
    const service = createService();

    await collect(service);
    functionalCurrency = 'CHF';
    await collect(service);

    expect(clearGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.invoices.open_total', {
      ...tenant,
      currency: 'EUR',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.open_positions.unbilled_total', 15.63, {
      ...tenant,
      currency: 'CHF',
    });
  });

  it('sets customer, offer, payable, dunning, delivery, inventory, vehicle, and cost center gauges', async () => {
    await collect(createService());

    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.customers', 12, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.suppliers', 3, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.promotions.active', 1, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.offers', 4, { ...tenant, status: 'archived' });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.offers', 0, { ...tenant, status: 'draft' });
    expect(offersRepository.sumGrossByStatus).toHaveBeenCalledWith('archived', 'EUR');
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.offers.pending_total', 1190, {
      ...tenant,
      currency: 'EUR',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.payables.open', 6, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.payables.draft', 2, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.payables.open_total', 480.25, {
      ...tenant,
      currency: 'EUR',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.dunning.cases', 5, {
      ...tenant,
      status: 'active',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.dunning.cases_due', 3, tenant);
    expect(setGauge).not.toHaveBeenCalledWith('forepath.decabill', 'decabill.dunning.cases', 3, {
      ...tenant,
      status: 'other',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.collection.cases', 1, {
      ...tenant,
      status: 'submitted',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.spooler.jobs', 2, {
      ...tenant,
      status: 'queued',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.postal.letters', 4, {
      ...tenant,
      status: 'sent',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.inventory.articles', 40, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.inventory.low_stock', 5, tenant);
    expect(setGauge).toHaveBeenCalledWith(
      'forepath.decabill',
      'decabill.inventory.withdrawal_requests_pending',
      1,
      tenant,
    );
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.inventory.lendings_open', 3, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.inventory.lendings_overdue', 1, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.inventory.warehouses', 2, tenant);
    expect(vehiclesService.countByStatus).toHaveBeenCalledWith({
      tenantFilter: 'tenant-a',
      requestTenantId: 'tenant-a',
      global: false,
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.vehicles', 4, { ...tenant, status: 'active' });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.vehicles', 0, {
      ...tenant,
      status: 'disposed',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.vehicles.maintenance_due', 2, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.vehicles.maintenance_overdue', 1, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.vehicles.accidents_open', 1, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.vehicles.trips_incomplete', 3, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.vehicles.travel_unbilled', 6, tenant);
    expect(costCentersAdminService.countByState).toHaveBeenCalledWith('tenant-a');
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.cost_centers', 8, {
      ...tenant,
      state: 'active',
    });
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.stored_files.pending_backfill', 11);
  });

  it('keeps collecting the other areas when one area fails', async () => {
    supplierInvoicesRepository.summaryStats.mockRejectedValue(new Error('relation does not exist'));

    await collect(createService());

    expect(setGauge).not.toHaveBeenCalledWith('forepath.decabill', 'decabill.payables.open', expect.anything(), tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.dunning.cases_due', 3, tenant);
    expect(setGauge).toHaveBeenCalledWith('forepath.decabill', 'decabill.inventory.articles', 40, tenant);
  });
});
