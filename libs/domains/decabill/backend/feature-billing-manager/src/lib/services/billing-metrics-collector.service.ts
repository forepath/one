import { FILES_API, type FilesApi } from '@decabill/files-api';
import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { parseConfiguredTenants, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { clearGauge, setGauge, shouldCollectOtelDbMetrics } from '@forepath/shared/backend/util-otel';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { type EntityManager } from 'typeorm';

import { InvoiceStatus, OPEN_OVERDUE_INVOICE_STATUSES } from '../constants/invoice-status.constants';
import { POSTAL_LETTER_STATUSES } from '../constants/postal-letter.constants';
import { CostCentersAdminService } from '../cost-centers/services/cost-centers-admin.service';
import { CollectionCaseStatus } from '../dunning/constants/collection.constants';
import { DunningStatus } from '../dunning/constants/dunning.constants';
import { CollectionCasesRepository, DunningCasesRepository } from '../dunning/repositories/dunning.repositories';
import { SubscriptionStatus } from '../entities/subscription.entity';
import { InventoryArticlesService } from '../inventory/services/inventory-articles.service';
import { OfferStatus } from '../offers/constants/offer-status.constants';
import { OffersRepository } from '../offers/repositories/offers.repository';
import { ProjectStatus, ProjectTicketStatus } from '../projects/entities/project.enums';
import { ProjectTicketsRepository } from '../projects/repositories/project-tickets.repository';
import { ProjectTimeEntriesRepository } from '../projects/repositories/project-time-entries.repository';
import { ProjectsRepository } from '../projects/repositories/projects.repository';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { OpenPositionsRepository } from '../repositories/open-positions.repository';
import { PostalLettersRepository } from '../repositories/postal-letters.repository';
import { PromotionsRepository } from '../repositories/promotions.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { SupplierInvoicesRepository } from '../repositories/supplier-invoices.repository';
import { SupplierProfilesRepository } from '../repositories/supplier-profiles.repository';
import { SpoolJobsRepository } from '../spooler/spool-jobs.repository';
import { SPOOL_JOB_STATUSES } from '../spooler/spooler.constants';
import { DECABILL_METER_NAME } from '../utils/billing-metrics.utils';
import { VEHICLE_STATUSES } from '../vehicles/constants/vehicle.constants';
import { VehiclesService } from '../vehicles/services/vehicles.service';

import { InvoiceCreationService } from './invoice-creation.service';

const METER_NAME = DECABILL_METER_NAME;
const POLL_INTERVAL_MS = 60_000;
/**
 * The unbilled total prices every open position (charge periods, promotions, meters, minimum amounts) per customer;
 * it cannot be reduced to one aggregate query, so it is recomputed at most every 15 minutes per tenant.
 */
const UNBILLED_TOTAL_REFRESH_MS = 15 * 60_000;
const COST_CENTER_STATES = ['active', 'scheduled', 'expired', 'inactive'] as const;
const OTHER_LABEL = 'other';

interface UnbilledTotalSnapshot {
  currency: string;
  total: number;
  computedAt: number;
}

/**
 * Polls tenant gauges of the billing domain (meter `forepath.decabill`, label `tenant_id` on every tenant gauge).
 * Runs only in processes that serve the HTTP API (`shouldCollectOtelDbMetrics`); every query is a tenant-scoped
 * aggregate (counts / sums) except the unbilled total (see {@link UNBILLED_TOTAL_REFRESH_MS}).
 */
@Injectable()
export class BillingMetricsCollectorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BillingMetricsCollectorService.name);
  private intervalHandle: NodeJS.Timeout | undefined;
  private readonly unbilledTotals = new Map<string, UnbilledTotalSnapshot>();
  /** Last currency label per tenant and gauge: a changed functional currency drops the old series. */
  private readonly currencyLabels = new Map<string, string>();

  constructor(
    private readonly invoicesRepository: InvoicesRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly openPositionsRepository: OpenPositionsRepository,
    private readonly invoiceCreationService: InvoiceCreationService,
    private readonly projectsRepository: ProjectsRepository,
    private readonly projectTicketsRepository: ProjectTicketsRepository,
    private readonly projectTimeEntriesRepository: ProjectTimeEntriesRepository,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    private readonly supplierProfilesRepository: SupplierProfilesRepository,
    private readonly offersRepository: OffersRepository,
    private readonly supplierInvoicesRepository: SupplierInvoicesRepository,
    private readonly dunningCasesRepository: DunningCasesRepository,
    private readonly collectionCasesRepository: CollectionCasesRepository,
    private readonly spoolJobsRepository: SpoolJobsRepository,
    private readonly postalLettersRepository: PostalLettersRepository,
    private readonly inventoryArticlesService: InventoryArticlesService,
    private readonly vehiclesService: VehiclesService,
    private readonly costCentersAdminService: CostCentersAdminService,
    @Inject(FILES_API) private readonly storedFileRegistry: FilesApi,
    private readonly promotionsRepository: PromotionsRepository,
  ) {}

  onModuleInit(): void {
    if (!shouldCollectOtelDbMetrics()) {
      return;
    }

    void this.collectMetrics();
    this.intervalHandle = setInterval(() => {
      void this.collectMetrics();
    }, POLL_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = undefined;
    }
  }

  private async collectMetrics(): Promise<void> {
    const tenants = parseConfiguredTenants();

    for (const tenantId of tenants) {
      try {
        await runWithTenantId(tenantId, async () => {
          // One failing area (e.g. a missing table during a rollout) must not hide the others.
          const sections: Array<[string, (tenant: string) => Promise<void>]> = [
            ['receivables', (tenant) => this.collectReceivableMetrics(tenant)],
            ['customers', (tenant) => this.collectCustomerMetrics(tenant)],
            ['projects', (tenant) => this.collectProjectMetrics(tenant)],
            ['offers', (tenant) => this.collectOfferMetrics(tenant)],
            ['payables', (tenant) => this.collectPayableMetrics(tenant)],
            ['dunning', (tenant) => this.collectDunningMetrics(tenant)],
            ['delivery', (tenant) => this.collectDeliveryMetrics(tenant)],
            ['inventory', (tenant) => this.collectInventoryMetrics(tenant)],
            ['vehicles', (tenant) => this.collectVehicleMetrics(tenant)],
            ['cost centers', (tenant) => this.collectCostCenterMetrics(tenant)],
          ];

          for (const [section, collect] of sections) {
            try {
              await collect(tenantId);
            } catch (error) {
              this.logger.warn(
                `Failed to collect billing OTEL ${section} metrics for tenant ${tenantId}: ${(error as Error).message}`,
              );
            }
          }
        });
      } catch (error) {
        this.logger.warn(`Failed to collect billing OTEL metrics for tenant ${tenantId}: ${(error as Error).message}`);
      }
    }

    try {
      // Registry rows of every tenant are backfilled by one global job.
      setGauge(
        METER_NAME,
        'decabill.stored_files.pending_backfill',
        await this.storedFileRegistry.countPendingBackfill(),
      );
    } catch (error) {
      this.logger.warn(`Failed to collect stored file OTEL metrics: ${(error as Error).message}`);
    }
  }

  private async collectReceivableMetrics(tenantId: string): Promise<void> {
    for (const status of OPEN_OVERDUE_INVOICE_STATUSES) {
      const count = await this.invoicesRepository.countByStatus(status);

      setGauge(METER_NAME, 'decabill.invoices.open', count, { tenant_id: tenantId, status });
    }

    const overdueCount = await this.invoicesRepository.countByStatus(InvoiceStatus.OVERDUE);

    setGauge(METER_NAME, 'decabill.invoices.overdue', overdueCount, { tenant_id: tenantId });

    // Amounts in the tenant's functional currency (today's rate); balances without a rate are left out.
    const currency = this.fx.functionalCurrency();
    const openOverdue = await this.invoicesRepository.findGlobalOpenOverdueSummary(currency);

    this.setCurrencyGauge('decabill.invoices.open_total', openOverdue.totalBalance, tenantId, currency);

    const userIdsWithUnbilled = await this.openPositionsRepository.findDistinctUserIdsWithUnbilled();
    const unbilledTotal = await this.resolveUnbilledTotal(tenantId, currency, userIdsWithUnbilled);

    this.setCurrencyGauge('decabill.open_positions.unbilled_total', unbilledTotal, tenantId, currency);
    setGauge(METER_NAME, 'decabill.open_positions.unbilled_users', userIdsWithUnbilled.length, {
      tenant_id: tenantId,
    });
  }

  /**
   * Same total as the admin billing summary: every customer's unbilled amounts (per currency) converted into the
   * functional currency at today's rate. Cached per tenant for {@link UNBILLED_TOTAL_REFRESH_MS}.
   */
  private async resolveUnbilledTotal(tenantId: string, currency: string, userIds: string[]): Promise<number> {
    const cached = this.unbilledTotals.get(tenantId);

    if (cached && cached.currency === currency && Date.now() - cached.computedAt < UNBILLED_TOTAL_REFRESH_MS) {
      return cached.total;
    }

    // Unbilled usage is in the subscription currencies: converted into the functional currency at today's rate.
    const unbilledBatch = this.fx.batch(currency);
    const today = new Date().toISOString().slice(0, 10);
    let unbilledTotal = 0;

    for (const userId of userIds) {
      for (const entry of await this.invoiceCreationService.getUnbilledTotalsForUser(userId)) {
        unbilledTotal += (await unbilledBatch.convert(entry.amount, entry.currency, today)) ?? 0;
      }
    }

    const total = Math.round(unbilledTotal * 100) / 100;

    this.unbilledTotals.set(tenantId, { currency, total, computedAt: Date.now() });

    return total;
  }

  private async collectCustomerMetrics(tenantId: string): Promise<void> {
    const subscriptions = await this.subscriptionsRepository.countGroupedByStatus();

    setGauge(METER_NAME, 'decabill.subscriptions.active', subscriptions[SubscriptionStatus.ACTIVE] ?? 0, {
      tenant_id: tenantId,
    });
    this.setStatusGauges('decabill.subscriptions', tenantId, Object.values(SubscriptionStatus), subscriptions);
    setGauge(METER_NAME, 'decabill.customers', await this.customerProfilesRepository.countAll(), {
      tenant_id: tenantId,
    });
    setGauge(METER_NAME, 'decabill.suppliers', await this.supplierProfilesRepository.countAll(), {
      tenant_id: tenantId,
    });
    setGauge(METER_NAME, 'decabill.promotions.active', await this.promotionsRepository.countActive(), {
      tenant_id: tenantId,
    });
  }

  private async collectProjectMetrics(tenantId: string): Promise<void> {
    for (const status of Object.values(ProjectStatus)) {
      const count = await this.projectsRepository.countByStatus(status);

      setGauge(METER_NAME, 'decabill.projects', count, { tenant_id: tenantId, status });
    }

    for (const status of Object.values(ProjectTicketStatus)) {
      const count = await this.projectTicketsRepository.countByStatus(status);

      setGauge(METER_NAME, 'decabill.project_tickets', count, { tenant_id: tenantId, status });
    }

    setGauge(
      METER_NAME,
      'decabill.project_time.unbilled_minutes',
      await this.projectTimeEntriesRepository.sumUnbilledDurationMinutes(),
      { tenant_id: tenantId },
    );
    setGauge(
      METER_NAME,
      'decabill.project_time.billed_minutes',
      await this.projectTimeEntriesRepository.sumBilledDurationMinutes(),
      { tenant_id: tenantId },
    );
  }

  private async collectOfferMetrics(tenantId: string): Promise<void> {
    this.setStatusGauges(
      'decabill.offers',
      tenantId,
      Object.values(OfferStatus),
      await this.offersRepository.countGroupedByStatus(),
    );

    // Pending = sent (archived) offers, gross at today's rate in the functional currency.
    const currency = this.fx.functionalCurrency();
    const pending = await this.offersRepository.sumGrossByStatus(OfferStatus.ARCHIVED, currency);

    this.setCurrencyGauge('decabill.offers.pending_total', Math.round(pending.total * 100) / 100, tenantId, currency);
  }

  private async collectPayableMetrics(tenantId: string): Promise<void> {
    const currency = this.fx.functionalCurrency();
    const stats = await this.supplierInvoicesRepository.summaryStats(currency);

    setGauge(METER_NAME, 'decabill.payables.open', stats.openCount, { tenant_id: tenantId });
    setGauge(METER_NAME, 'decabill.payables.draft', stats.draftCount, { tenant_id: tenantId });
    this.setCurrencyGauge('decabill.payables.open_total', Math.round(stats.openGross * 100) / 100, tenantId, currency);
  }

  private async collectDunningMetrics(tenantId: string): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    const { due, ...dunningCases } = await this.dunningCasesRepository.countByStatus(today);

    this.setStatusGauges('decabill.dunning.cases', tenantId, Object.values(DunningStatus), dunningCases);
    setGauge(METER_NAME, 'decabill.dunning.cases_due', due ?? 0, { tenant_id: tenantId });
    this.setStatusGauges(
      'decabill.collection.cases',
      tenantId,
      Object.values(CollectionCaseStatus),
      await this.collectionCasesRepository.countByStatus(),
    );
  }

  private async collectDeliveryMetrics(tenantId: string): Promise<void> {
    this.setStatusGauges(
      'decabill.spooler.jobs',
      tenantId,
      SPOOL_JOB_STATUSES,
      await this.spoolJobsRepository.countByStatus(),
    );
    this.setStatusGauges(
      'decabill.postal.letters',
      tenantId,
      POSTAL_LETTER_STATUSES,
      await this.postalLettersRepository.countByStatus(),
    );
  }

  private async collectInventoryMetrics(tenantId: string): Promise<void> {
    const summary = await this.inventoryArticlesService.summary();
    const labels = { tenant_id: tenantId };

    setGauge(METER_NAME, 'decabill.inventory.articles', summary.articleCount, labels);
    setGauge(METER_NAME, 'decabill.inventory.low_stock', summary.lowStockArticleCount, labels);
    setGauge(METER_NAME, 'decabill.inventory.withdrawal_requests_pending', summary.pendingRequestCount, labels);
    setGauge(METER_NAME, 'decabill.inventory.lendings_open', summary.openLendingCount, labels);
    setGauge(METER_NAME, 'decabill.inventory.lendings_overdue', summary.overdueLendingCount, labels);
    setGauge(METER_NAME, 'decabill.inventory.warehouses', summary.warehouseCount, labels);
  }

  private async collectVehicleMetrics(tenantId: string): Promise<void> {
    const scope = { tenantFilter: tenantId, requestTenantId: tenantId, global: false };
    const labels = { tenant_id: tenantId };

    this.setStatusGauges(
      'decabill.vehicles',
      tenantId,
      VEHICLE_STATUSES,
      await this.vehiclesService.countByStatus(scope),
    );

    const summary = await this.vehiclesService.summary(scope);

    setGauge(METER_NAME, 'decabill.vehicles.maintenance_due', summary.maintenanceDue, labels);
    setGauge(METER_NAME, 'decabill.vehicles.maintenance_overdue', summary.maintenanceOverdue, labels);
    setGauge(METER_NAME, 'decabill.vehicles.accidents_open', summary.openAccidents, labels);
    setGauge(METER_NAME, 'decabill.vehicles.trips_incomplete', summary.incompleteTrips, labels);
    setGauge(METER_NAME, 'decabill.vehicles.travel_unbilled', summary.unbilledTravelTrips, labels);
  }

  private async collectCostCenterMetrics(tenantId: string): Promise<void> {
    this.setStatusGauges(
      'decabill.cost_centers',
      tenantId,
      COST_CENTER_STATES,
      await this.costCentersAdminService.countByState(tenantId),
      'state',
    );
  }

  /** One series per known value (zero-filled); unknown values are summed into `other` (only when present). */
  private setStatusGauges(
    gaugeName: string,
    tenantId: string,
    known: readonly string[],
    counts: Record<string, number>,
    labelName = 'status',
  ): void {
    let other = 0;

    for (const [value, count] of Object.entries(counts)) {
      if (!known.includes(value)) {
        other += Number(count) || 0;
      }
    }

    for (const value of known) {
      setGauge(METER_NAME, gaugeName, Number(counts[value] ?? 0) || 0, { tenant_id: tenantId, [labelName]: value });
    }

    if (other > 0) {
      setGauge(METER_NAME, gaugeName, other, { tenant_id: tenantId, [labelName]: OTHER_LABEL });
    } else {
      clearGauge(METER_NAME, gaugeName, { tenant_id: tenantId, [labelName]: OTHER_LABEL });
    }
  }

  /** Amount gauge labelled with the functional currency; the series of a previous currency is dropped. */
  private setCurrencyGauge(gaugeName: string, value: number, tenantId: string, currency: string): void {
    const key = `${gaugeName}:${tenantId}`;
    const previous = this.currencyLabels.get(key);

    if (previous && previous !== currency) {
      clearGauge(METER_NAME, gaugeName, { tenant_id: tenantId, currency: previous });
    }

    this.currencyLabels.set(key, currency);
    setGauge(METER_NAME, gaugeName, value, { tenant_id: tenantId, currency });
  }
}
