import { toBookingDate } from '@forepath/decabill/backend/util-booking-date';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  AccountingFxService,
  type FxConversionBatch,
  type FxUnconverted,
} from '../../accounting/services/accounting-fx.service';
import type {
  ProjectStatisticsBucketDto,
  ProjectStatisticsEmployeeDto,
  ProjectStatisticsGroupBy,
  ProjectStatisticsQueryDto,
  ProjectStatisticsResponseDto,
  ProjectStatisticsSeriesPointDto,
  ProjectsStatisticsProjectDto,
  ProjectsStatisticsQueryDto,
  ProjectsStatisticsResponseDto,
} from '../dto/project-statistics.dto';
import type { ProjectEntity } from '../entities/project.entity';
import { ProjectPricingModel, ProjectStatus } from '../entities/project.enums';
import { ProjectsRepository } from '../repositories/projects.repository';

import { ProjectBillingTermsService } from './project-billing-terms.service';
import { ProjectCostValuationService } from './project-cost-valuation.service';
import { ProjectsService } from './projects.service';

const DAY_MS = 86_400_000;
const TOP_TICKETS = 10;
const TOP_PROJECTS = 10;

interface Scope {
  tenantId: string;
  projectId?: string;
  userId?: string;
  status?: ProjectStatus;
}

interface Range {
  from: string;
  to: string;
  groupBy: ProjectStatisticsGroupBy;
}

interface EntryRow {
  project_id: string;
  started_at: Date | string;
  duration_minutes: number | string;
  billed: boolean;
  ticket_id: string | null;
  ticket_title: string | null;
  milestone_id: string | null;
  milestone_name: string | null;
  employee_id: string;
  cost_rate_net: string | null;
  cost_currency: string | null;
}

interface TripRow {
  project_id: string;
  started_at: Date | string;
  minutes: number | string;
  km: number | string;
  driver_user_id: string | null;
  cost_rate_net: string | null;
  cost_currency: string | null;
}

interface InvoiceRow {
  id: string;
  project_id: string;
  invoice_number: string | null;
  issued_at: Date | string;
  status: string;
  currency: string;
  subtotal_net: string;
  balance_due: string;
  travel_net: string | null;
}

interface CreditRow {
  project_id: string;
  withdrawn_at: Date | string;
  currency: string;
  credit_net: string;
}

/** Hours, money and internal costs of one project, or of all projects, in one shape. */
interface Aggregate {
  series: Map<string, ProjectStatisticsSeriesPointDto>;
  workMinutes: number;
  travelMinutes: number;
  billedWorkMinutes: number;
  timeEntryCount: number;
  tripCount: number;
  travelKm: number;
  revenueNet: number;
  travelRevenueNet: number;
  creditedNet: number;
  invoiceCount: number;
  outstandingNet: number;
  workCostNet: number;
  travelCostNet: number;
  valuedMinutes: number;
  unvaluedMinutes: number;
  employees: Map<string, { workMinutes: number; travelMinutes: number; costNet: number; unvaluedMinutes: number }>;
  milestones: Map<string, ProjectStatisticsBucketDto>;
  tickets: Map<string, ProjectStatisticsBucketDto>;
  projects: Map<string, { workMinutes: number; travelMinutes: number; revenueNet: number; costNet: number }>;
  invoices: InvoiceRow[];
  invoiceAmounts: Map<string, number | null>;
}

/**
 * Project controlling: hours (work and driving time), revenue (invoices less credit notes), unbilled value and
 * internal costs (employee hours at their frozen internal cost rate) per project and over all projects. Amounts are in
 * the tenant's functional currency: documents at their date's rate, open amounts at today's rate; amounts without a
 * rate are left out and named (`unconverted`). Internal costs are calculated only (never booked) and admin-only.
 */
@Injectable()
export class ProjectStatisticsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly projectsRepository: ProjectsRepository,
    private readonly projectsService: ProjectsService,
    private readonly fx: AccountingFxService,
    @Optional() private readonly billingTerms?: ProjectBillingTermsService,
    @Optional() private readonly costValuation?: ProjectCostValuationService,
  ) {}

  /** Statistics of one project (`includeCosts`: the caller may see internal costs). */
  async forProject(
    projectId: string,
    query: ProjectStatisticsQueryDto,
    includeCosts: boolean,
  ): Promise<ProjectStatisticsResponseDto> {
    const project = await this.projectsRepository.findByIdOrThrow(projectId);
    const tenantId = getRequiredTenantId();
    const range = resolveRange(query);
    const currency = this.fx.functionalCurrency();
    const batch = this.fx.batch(currency);

    // Hours recorded a moment ago are valued before they are counted (the job values the rest every 5 minutes).
    if (includeCosts) {
      await this.costValuation?.valuePending({ tenantId, projectId }).catch(() => undefined);
    }

    const scope: Scope = { tenantId, projectId };
    const agg = await this.aggregate(scope, range, batch);
    const today = toBookingDate(null);
    const [lifetime, recent, summary, resolved] = await Promise.all([
      this.lifetimeWork(projectId),
      this.workMinutesSince(projectId, new Date(Date.now() - 30 * DAY_MS)),
      this.projectsService.buildSummary(project),
      this.billingTerms ? this.billingTerms.resolveMany([project]) : Promise.resolve([]),
    ]);
    const amountCurrency = summary.amountCurrency ?? project.currency;
    const terms = resolved[0]?.terms ?? null;
    const unbilledValueNet = await batch.convert(summary.openBillableAmountNet, amountCurrency, today);
    const listHourlyRateNet = terms ? await batch.convert(terms.hourlyRateNet, terms.currency, today) : null;
    const priceLimitNet =
      terms && terms.priceLimitNet != null ? await batch.convert(terms.priceLimitNet, terms.currency, today) : null;
    const billedAmountNet = (await batch.convert(summary.billedAmountNet, amountCurrency, today)) ?? 0;
    const targetHours = project.targetHours != null ? Number(project.targetHours) : null;
    const burnMinutesPerDay = round2(recent / 30);
    const remainingTargetMinutes = targetHours != null ? targetHours * 60 - lifetime.workMinutes : null;
    const workRevenue = (await batch.convert(lifetime.workRevenueNet, lifetime.revenueCurrency, today)) ?? null;

    return {
      projectId,
      from: range.from,
      to: range.to,
      groupBy: range.groupBy,
      currency,
      status: project.status,
      pricingModel: project.pricingModel ?? ProjectPricingModel.HOURLY,
      projectCurrency: project.currency,
      billingCurrency: project.billingCurrency ?? null,
      kpis: {
        workMinutes: agg.workMinutes,
        travelMinutes: agg.travelMinutes,
        boundMinutes: agg.workMinutes + agg.travelMinutes,
        billedWorkMinutes: agg.billedWorkMinutes,
        unbilledWorkMinutes: agg.workMinutes - agg.billedWorkMinutes,
        timeEntryCount: agg.timeEntryCount,
        tripCount: agg.tripCount,
        travelKm: agg.travelKm,
        revenueNet: round2(agg.revenueNet),
        travelRevenueNet: round2(agg.travelRevenueNet),
        creditedNet: round2(agg.creditedNet),
        invoiceCount: agg.invoiceCount,
        outstandingNet: round2(agg.outstandingNet),
        unbilledValueNet,
        listHourlyRateNet,
        effectiveHourlyRateNet:
          workRevenue != null && lifetime.billedWorkMinutes > 0
            ? round2(workRevenue / (lifetime.billedWorkMinutes / 60))
            : null,
      },
      budget: {
        totalWorkMinutes: lifetime.workMinutes,
        targetHours,
        targetUsedPercent: targetHours ? round1((lifetime.workMinutes / 60 / targetHours) * 100) : null,
        priceLimitNet,
        billedAmountNet,
        priceLimitUsedPercent: priceLimitNet ? round1((billedAmountNet / priceLimitNet) * 100) : null,
        burnMinutesPerDay,
        projectedTargetDate:
          remainingTargetMinutes != null && remainingTargetMinutes > 0 && burnMinutesPerDay > 0
            ? new Date(Date.now() + Math.ceil(remainingTargetMinutes / burnMinutesPerDay) * DAY_MS)
                .toISOString()
                .slice(0, 10)
            : null,
      },
      costs: includeCosts ? costsOf(agg) : null,
      series: finishSeries(agg, range, includeCosts),
      byEmployee: await this.employees(agg, includeCosts),
      byMilestone: [...agg.milestones.values()].sort((a, b) => b.minutes - a.minutes),
      byTicket: topTickets(agg),
      invoices: agg.invoices.map((row) => ({
        id: row.id,
        invoiceNumber: row.invoice_number,
        issuedAt: toIso(row.issued_at),
        status: row.status,
        subtotalNet: Number(row.subtotal_net),
        currency: row.currency,
        amountNet: agg.invoiceAmounts.get(row.id) ?? null,
        balanceDue: Number(row.balance_due),
      })),
      unconverted: batch.unconverted(),
    };
  }

  /** Statistics over all projects of the tenant (`userId` / `status` narrow them). */
  async forAll(query: ProjectsStatisticsQueryDto, includeCosts: boolean): Promise<ProjectsStatisticsResponseDto> {
    const tenantId = getRequiredTenantId();
    const range = resolveRange(query);
    const currency = this.fx.functionalCurrency();
    const batch = this.fx.batch(currency);
    const scope: Scope = { tenantId, userId: query.userId, status: query.status };

    if (includeCosts) {
      await this.costValuation?.valuePending({ tenantId }).catch(() => undefined);
    }

    const agg = await this.aggregate(scope, range, batch);
    const projects = await this.projectsInScope(scope);
    const open = await this.openProjects(scope);
    const resolved = await this.projectsService.resolveTerms(open);
    const today = toBookingDate(null);
    let unbilledValueNet = 0;

    for (const [index, project] of open.entries()) {
      const item = await this.projectsService.mapListItem(project, resolved[index]);

      unbilledValueNet +=
        (await batch.convert(item.openBillableAmountNet, item.amountCurrency ?? project.currency, today)) ?? 0;
    }

    const byProject: ProjectsStatisticsProjectDto[] = projects
      .filter((project) => agg.projects.has(project.id))
      .map((project) => {
        const figures = projectOf(agg, project.id);

        return {
          projectId: project.id,
          name: project.name,
          status: project.status,
          pricingModel: project.pricingModel ?? ProjectPricingModel.HOURLY,
          workMinutes: figures.workMinutes,
          travelMinutes: figures.travelMinutes,
          revenueNet: round2(figures.revenueNet),
          costNet: includeCosts ? round2(figures.costNet) : null,
          marginNet: includeCosts ? round2(figures.revenueNet - figures.costNet) : null,
        };
      })
      .sort((a, b) => (includeCosts ? (b.marginNet ?? 0) - (a.marginNet ?? 0) : b.revenueNet - a.revenueNet))
      .slice(0, TOP_PROJECTS);
    const models = new Map<ProjectPricingModel, { projectCount: number; revenueNet: number; workMinutes: number }>();

    for (const project of projects) {
      const model = project.pricingModel ?? ProjectPricingModel.HOURLY;
      const figures = agg.projects.get(project.id);
      const entry = models.get(model) ?? { projectCount: 0, revenueNet: 0, workMinutes: 0 };

      entry.projectCount += 1;
      entry.revenueNet += figures?.revenueNet ?? 0;
      entry.workMinutes += figures?.workMinutes ?? 0;
      models.set(model, entry);
    }

    const costs = costsOf(agg);

    return {
      from: range.from,
      to: range.to,
      groupBy: range.groupBy,
      currency,
      kpis: {
        projectCount: projects.length,
        activeProjectCount: projects.filter((project) => project.status === ProjectStatus.ACTIVE).length,
        workMinutes: agg.workMinutes,
        travelMinutes: agg.travelMinutes,
        revenueNet: round2(agg.revenueNet),
        invoiceCount: agg.invoiceCount,
        unbilledValueNet: round2(unbilledValueNet),
      },
      costs: includeCosts
        ? {
            totalCostNet: costs.totalCostNet,
            marginNet: costs.marginNet,
            marginPercent: costs.marginPercent,
            averageCostPerHour: costs.averageCostPerHour,
            unvaluedMinutes: costs.unvaluedMinutes,
          }
        : null,
      series: finishSeries(agg, range, includeCosts),
      byProject,
      byPricingModel: [...models.entries()].map(([pricingModel, figures]) => ({
        pricingModel,
        projectCount: figures.projectCount,
        revenueNet: round2(figures.revenueNet),
        workMinutes: figures.workMinutes,
      })),
      byEmployee: includeCosts ? await this.employees(agg, true) : null,
      unconverted: batch.unconverted(),
    };
  }

  /**
   * Project figures of the current tenant for the admin overview, in `currency` (the tenant's functional currency, or
   * the viewer's for the combined cross-tenant view): bound hours, project revenue (net) and internal cost of the
   * period, unbilled project effort at today's rate, and the internal cost per series bucket.
   */
  async overviewFigures(
    tenantId: string,
    from: Date,
    to: Date,
    groupBy: 'day' | 'month',
    currency: string,
  ): Promise<{
    boundMinutes: number;
    revenueNet: number;
    labourCostNet: number;
    unbilledValueNet: number;
    labourSeries: Array<{ period: string; costNet: number }>;
    unconverted: FxUnconverted[];
  }> {
    const range: Range = { from: toBookingDate(from), to: toBookingDate(to), groupBy };
    const batch = this.fx.batch(currency);
    const agg = await this.aggregate({ tenantId }, range, batch);
    const open = await this.openProjects({ tenantId });
    const resolved = await this.projectsService.resolveTerms(open);
    const today = toBookingDate(null);
    let unbilledValueNet = 0;

    for (const [index, project] of open.entries()) {
      const item = await this.projectsService.mapListItem(project, resolved[index]);

      unbilledValueNet +=
        (await batch.convert(item.openBillableAmountNet, item.amountCurrency ?? project.currency, today)) ?? 0;
    }

    return {
      boundMinutes: agg.workMinutes + agg.travelMinutes,
      revenueNet: round2(agg.revenueNet),
      labourCostNet: round2(agg.workCostNet + agg.travelCostNet),
      unbilledValueNet: round2(unbilledValueNet),
      labourSeries: [...agg.series.values()].map((point) => ({
        // Overview buckets: `YYYY-MM-DD` per day, the first day of the month per month.
        period: groupBy === 'month' ? `${point.period}-01` : point.period,
        costNet: round2(point.costNet ?? 0),
      })),
      unconverted: batch.unconverted(),
    };
  }

  /**
   * Internal cost and hours of the tenant's projects in a period (admin overview, cost-center view): work and driving
   * time of project trips at the frozen employee rates.
   */
  async labourTotals(
    tenantId: string,
    from: Date,
    to: Date,
  ): Promise<{
    workMinutes: number;
    travelMinutes: number;
    costNet: number;
    unvaluedMinutes: number;
    byProject: Map<string, number>;
  }> {
    const range: Range = { from: toBookingDate(from), to: toBookingDate(to), groupBy: 'month' };
    const batch = this.fx.batch(this.fx.functionalCurrency());
    const agg = emptyAggregate();

    await this.addEntries(agg, { tenantId }, range, batch);
    await this.addTrips(agg, { tenantId }, range, batch);

    return {
      workMinutes: agg.workMinutes,
      travelMinutes: agg.travelMinutes,
      costNet: round2(agg.workCostNet + agg.travelCostNet),
      unvaluedMinutes: agg.unvaluedMinutes,
      byProject: new Map([...agg.projects.entries()].map(([id, figures]) => [id, round2(figures.costNet)])),
    };
  }

  private async aggregate(scope: Scope, range: Range, batch: FxConversionBatch): Promise<Aggregate> {
    const agg = emptyAggregate();

    for (const period of periods(range)) {
      agg.series.set(period, emptyPoint(period));
    }

    await this.addEntries(agg, scope, range, batch);
    await this.addTrips(agg, scope, range, batch);
    await this.addInvoices(agg, scope, range, batch);
    await this.addCredits(agg, scope, range, batch);

    return agg;
  }

  private async addEntries(agg: Aggregate, scope: Scope, range: Range, batch: FxConversionBatch): Promise<void> {
    const { where, params } = projectFilter(scope, 4);
    const rows: EntryRow[] = await this.dataSource.query(
      `SELECT e.project_id, e.started_at, e.duration_minutes, (e.billed_at IS NOT NULL) AS billed,
              e.ticket_id, t.title AS ticket_title, t.milestone_id, m.name AS milestone_name,
              COALESCE(e.employee_user_id, e.recorded_by_user_id) AS employee_id, e.cost_rate_net, e.cost_currency
         FROM billing_project_time_entries e
         JOIN billing_projects p ON p.id = e.project_id
         JOIN users u ON u.id = p.user_id
         LEFT JOIN billing_project_tickets t ON t.id = e.ticket_id
         LEFT JOIN billing_project_milestones m ON m.id = t.milestone_id
        WHERE u.tenant_id = $1 AND e.started_at >= $2::date AND e.started_at < ($3::date + 1) ${where}`,
      [scope.tenantId, range.from, range.to, ...params],
    );

    for (const row of rows) {
      const minutes = Number(row.duration_minutes) || 0;
      const date = toBookingDate(asDate(row.started_at));
      const point = pointOf(agg, range, date);
      const cost = await costOf(batch, row.cost_rate_net, row.cost_currency, minutes, date);
      const employee = employeeOf(agg, row.employee_id);
      const project = projectOf(agg, row.project_id);

      agg.workMinutes += minutes;
      agg.timeEntryCount += 1;
      point.workMinutes += minutes;
      employee.workMinutes += minutes;
      project.workMinutes += minutes;

      if (row.billed) {
        agg.billedWorkMinutes += minutes;
        point.billedWorkMinutes += minutes;
      } else {
        point.unbilledWorkMinutes += minutes;
      }

      if (cost === null) {
        agg.unvaluedMinutes += minutes;
        employee.unvaluedMinutes += minutes;
      } else {
        agg.workCostNet += cost;
        agg.valuedMinutes += minutes;
        point.costNet = (point.costNet ?? 0) + cost;
        employee.costNet += cost;
        project.costNet += cost;
      }

      const milestoneKey = row.milestone_id ?? '';
      const milestone = agg.milestones.get(milestoneKey) ?? {
        id: row.milestone_id,
        name: row.milestone_name ?? '',
        minutes: 0,
      };

      milestone.minutes += minutes;
      agg.milestones.set(milestoneKey, milestone);

      const ticketKey = row.ticket_id ?? '';
      const ticket = agg.tickets.get(ticketKey) ?? { id: row.ticket_id, name: row.ticket_title ?? '', minutes: 0 };

      ticket.minutes += minutes;
      agg.tickets.set(ticketKey, ticket);
    }
  }

  private async addTrips(agg: Aggregate, scope: Scope, range: Range, batch: FxConversionBatch): Promise<void> {
    const { where, params } = projectFilter(scope, 4);
    const rows: TripRow[] = await this.dataSource.query(
      `SELECT t.project_id, t.started_at,
              GREATEST(0, ROUND(EXTRACT(EPOCH FROM (t.ended_at - t.started_at)) / 60))::int AS minutes,
              GREATEST(0, t.end_odometer_km - t.start_odometer_km) AS km,
              t.driver_user_id, t.cost_rate_net, t.cost_currency
         FROM billing_vehicle_trips t
         JOIN billing_projects p ON p.id = t.project_id
         JOIN users u ON u.id = p.user_id
        WHERE u.tenant_id = $1 AND t.tenant_id = $1 AND t.voided_at IS NULL
          AND t.started_at >= $2::date AND t.started_at < ($3::date + 1) ${where}`,
      [scope.tenantId, range.from, range.to, ...params],
    );

    for (const row of rows) {
      const minutes = Number(row.minutes) || 0;
      const date = toBookingDate(asDate(row.started_at));
      const point = pointOf(agg, range, date);
      const cost = await costOf(batch, row.cost_rate_net, row.cost_currency, minutes, date);
      const project = projectOf(agg, row.project_id);

      agg.travelMinutes += minutes;
      agg.tripCount += 1;
      agg.travelKm += Number(row.km) || 0;
      point.travelMinutes += minutes;
      project.travelMinutes += minutes;

      const employee = row.driver_user_id ? employeeOf(agg, row.driver_user_id) : null;

      if (employee) {
        employee.travelMinutes += minutes;
      }

      if (cost === null) {
        agg.unvaluedMinutes += minutes;

        if (employee) {
          employee.unvaluedMinutes += minutes;
        }
      } else {
        agg.travelCostNet += cost;
        agg.valuedMinutes += minutes;
        point.costNet = (point.costNet ?? 0) + cost;
        project.costNet += cost;

        if (employee) {
          employee.costNet += cost;
        }
      }
    }
  }

  private async addInvoices(agg: Aggregate, scope: Scope, range: Range, batch: FxConversionBatch): Promise<void> {
    const { where, params } = projectFilter(scope, 4);
    const rows: InvoiceRow[] = await this.dataSource.query(
      `SELECT i.id, i.project_id, i.invoice_number, i.issued_at, i.status, i.currency, i.subtotal_net, i.balance_due,
              (SELECT SUM(t.billed_amount_net) FROM billing_vehicle_trips t WHERE t.invoice_id = i.id) AS travel_net
         FROM billing_invoices i
         JOIN billing_projects p ON p.id = i.project_id
         JOIN users u ON u.id = p.user_id
        WHERE u.tenant_id = $1 AND i.status NOT IN ('draft', 'void') AND i.issued_at IS NOT NULL
          AND i.issued_at >= $2::date AND i.issued_at < ($3::date + 1) ${where}
        ORDER BY i.issued_at DESC`,
      [scope.tenantId, range.from, range.to, ...params],
    );

    for (const row of rows) {
      const date = toBookingDate(asDate(row.issued_at));
      const amount = await batch.convert(Number(row.subtotal_net), row.currency, date);
      const travel = row.travel_net != null ? await batch.convert(Number(row.travel_net), row.currency, date) : 0;
      const outstanding = await batch.convert(Number(row.balance_due), row.currency, toBookingDate(null));
      const point = pointOf(agg, range, date);

      agg.invoiceCount += 1;
      agg.invoices.push(row);
      agg.invoiceAmounts.set(row.id, amount);
      agg.outstandingNet += outstanding ?? 0;

      if (amount !== null) {
        agg.revenueNet += amount;
        agg.travelRevenueNet += travel ?? 0;
        point.revenueNet += amount;
        projectOf(agg, row.project_id).revenueNet += amount;
      }
    }
  }

  private async addCredits(agg: Aggregate, scope: Scope, range: Range, batch: FxConversionBatch): Promise<void> {
    const { where, params } = projectFilter(scope, 4);
    const rows: CreditRow[] = await this.dataSource.query(
      `SELECT i.project_id, c.withdrawn_at, i.currency, c.credit_net
         FROM billing_invoice_credit_documents c
         JOIN billing_invoices i ON i.id = c.invoice_id
         JOIN billing_projects p ON p.id = i.project_id
         JOIN users u ON u.id = p.user_id
        WHERE u.tenant_id = $1 AND c.credit_net <> 0
          AND c.withdrawn_at >= $2::date AND c.withdrawn_at < ($3::date + 1) ${where}`,
      [scope.tenantId, range.from, range.to, ...params],
    );

    for (const row of rows) {
      const date = toBookingDate(asDate(row.withdrawn_at));
      const amount = await batch.convert(Math.abs(Number(row.credit_net)), row.currency, date);

      if (amount === null) {
        continue;
      }

      agg.creditedNet += amount;
      agg.revenueNet -= amount;
      pointOf(agg, range, date).revenueNet -= amount;
      projectOf(agg, row.project_id).revenueNet -= amount;
    }
  }

  /** Whole-project work figures: tracked and billed minutes, invoiced work revenue (travel excluded). */
  private async lifetimeWork(
    projectId: string,
  ): Promise<{ workMinutes: number; billedWorkMinutes: number; workRevenueNet: number; revenueCurrency: string }> {
    const [minutes] = await this.dataSource.query(
      `SELECT COALESCE(SUM(duration_minutes), 0)::int AS work,
              COALESCE(SUM(duration_minutes) FILTER (WHERE billed_at IS NOT NULL), 0)::int AS billed
         FROM billing_project_time_entries WHERE project_id = $1`,
      [projectId],
    );
    const [revenue] = await this.dataSource.query(
      `SELECT MAX(i.currency) AS currency,
              COALESCE(SUM(i.subtotal_net), 0) - COALESCE(SUM((SELECT SUM(t.billed_amount_net)
                FROM billing_vehicle_trips t WHERE t.invoice_id = i.id)), 0) AS work_net
         FROM billing_invoices i
        WHERE i.project_id = $1 AND i.status NOT IN ('draft', 'void')`,
      [projectId],
    );

    return {
      workMinutes: Number(minutes?.work ?? 0),
      billedWorkMinutes: Number(minutes?.billed ?? 0),
      workRevenueNet: Number(revenue?.work_net ?? 0),
      revenueCurrency: revenue?.currency ?? 'EUR',
    };
  }

  private async workMinutesSince(projectId: string, since: Date): Promise<number> {
    const [row] = await this.dataSource.query(
      `SELECT COALESCE(SUM(duration_minutes), 0)::int AS minutes
         FROM billing_project_time_entries WHERE project_id = $1 AND started_at >= $2`,
      [projectId, since],
    );

    return Number(row?.minutes ?? 0);
  }

  private async projectsInScope(scope: Scope): Promise<ProjectEntity[]> {
    const { where, params } = projectFilter(scope, 2);

    return await this.dataSource.query(
      `SELECT p.id, p.name, p.status, p.pricing_model AS "pricingModel"
         FROM billing_projects p JOIN users u ON u.id = p.user_id
        WHERE u.tenant_id = $1 ${where}`,
      [scope.tenantId, ...params],
    );
  }

  /** Projects with unbilled work or billable travel (their open amount counts as unbilled value). */
  private async openProjects(scope: Scope): Promise<ProjectEntity[]> {
    const { where, params } = projectFilter(scope, 2);
    const rows: Array<{ id: string }> = await this.dataSource.query(
      `SELECT p.id FROM billing_projects p JOIN users u ON u.id = p.user_id
        WHERE u.tenant_id = $1 ${where}
          AND (EXISTS (SELECT 1 FROM billing_project_time_entries e WHERE e.project_id = p.id AND e.billed_at IS NULL)
               OR EXISTS (SELECT 1 FROM billing_vehicle_trips t
                           WHERE t.project_id = p.id AND t.billable AND t.billed_at IS NULL AND t.voided_at IS NULL))`,
      [scope.tenantId, ...params],
    );

    return await Promise.all(rows.map((row) => this.projectsRepository.findByIdOrThrow(row.id)));
  }

  private async employees(agg: Aggregate, includeCosts: boolean): Promise<ProjectStatisticsEmployeeDto[]> {
    const ids = [...agg.employees.keys()];

    if (ids.length === 0) {
      return [];
    }

    const rows: Array<{
      id: string;
      email: string | null;
      first_name: string | null;
      last_name: string | null;
      employee_number: string | null;
    }> = await this.dataSource.query(
      `SELECT u.id, u.email, ep.first_name, ep.last_name, ep.employee_number
         FROM users u LEFT JOIN billing_employee_profiles ep ON ep.user_id = u.id
        WHERE u.id = ANY($1::uuid[])`,
      [ids],
    );
    const byId = new Map(rows.map((row) => [row.id, row]));

    return ids
      .map((id) => {
        const figures = employeeOf(agg, id);
        const row = byId.get(id);
        const name = [row?.first_name, row?.last_name].filter((part) => !!part?.trim()).join(' ');

        return {
          userId: id,
          name: name || row?.email || id,
          employeeNumber: row?.employee_number ?? null,
          workMinutes: figures.workMinutes,
          travelMinutes: figures.travelMinutes,
          costNet: includeCosts ? round2(figures.costNet) : null,
          unvaluedMinutes: includeCosts ? figures.unvaluedMinutes : null,
        };
      })
      .sort((a, b) => b.workMinutes + b.travelMinutes - (a.workMinutes + a.travelMinutes));
  }
}

function emptyAggregate(): Aggregate {
  return {
    series: new Map(),
    workMinutes: 0,
    travelMinutes: 0,
    billedWorkMinutes: 0,
    timeEntryCount: 0,
    tripCount: 0,
    travelKm: 0,
    revenueNet: 0,
    travelRevenueNet: 0,
    creditedNet: 0,
    invoiceCount: 0,
    outstandingNet: 0,
    workCostNet: 0,
    travelCostNet: 0,
    valuedMinutes: 0,
    unvaluedMinutes: 0,
    employees: new Map(),
    milestones: new Map(),
    tickets: new Map(),
    projects: new Map(),
    invoices: [],
    invoiceAmounts: new Map(),
  };
}

function emptyPoint(period: string): ProjectStatisticsSeriesPointDto {
  return {
    period,
    workMinutes: 0,
    travelMinutes: 0,
    billedWorkMinutes: 0,
    unbilledWorkMinutes: 0,
    revenueNet: 0,
    costNet: 0,
    cumulativeMarginNet: 0,
  };
}

/** Project filter of the scope as SQL (alias `p`), parameters numbered from `first`. */
function projectFilter(scope: Scope, first: number): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (scope.projectId) {
    params.push(scope.projectId);
    clauses.push(`AND p.id = $${first + params.length - 1}::uuid`);
  }

  if (scope.userId) {
    params.push(scope.userId);
    clauses.push(`AND p.user_id = $${first + params.length - 1}::uuid`);
  }

  if (scope.status) {
    params.push(scope.status);
    clauses.push(`AND p.status::text = $${first + params.length - 1}`);
  }

  return { where: clauses.join(' '), params };
}

/** Longest range per bucket, so a request cannot ask for unbounded work (same idea as the admin overview). */
const MAX_RANGE_DAYS: Record<ProjectStatisticsGroupBy, number> = { day: 366, week: 1100, month: 3660 };

/** Range of the query: the last 12 months by default; `groupBy` month unless given. 400 when the range is too long. */
export function resolveRange(query: ProjectStatisticsQueryDto, today = new Date()): Range {
  const to = query.to ?? toBookingDate(today);
  const from =
    query.from ??
    (() => {
      const date = new Date(`${to}T00:00:00.000Z`);

      date.setUTCMonth(date.getUTCMonth() - 11, 1);

      return date.toISOString().slice(0, 10);
    })();
  const range: Range = { from: from <= to ? from : to, to: from <= to ? to : from, groupBy: query.groupBy ?? 'month' };
  const days = (Date.parse(range.to) - Date.parse(range.from)) / DAY_MS;

  if (days > MAX_RANGE_DAYS[range.groupBy]) {
    throw new BadRequestException(
      `Invalid date range: at most ${MAX_RANGE_DAYS[range.groupBy]} days when grouped by ${range.groupBy}`,
    );
  }

  return range;
}

/** Bucket key of a day (`YYYY-MM-DD`). */
export function periodOf(date: string, groupBy: ProjectStatisticsGroupBy): string {
  if (groupBy === 'month') {
    return date.slice(0, 7);
  }

  if (groupBy === 'week') {
    const day = new Date(`${date}T00:00:00.000Z`);
    const offset = (day.getUTCDay() + 6) % 7;

    return new Date(day.getTime() - offset * DAY_MS).toISOString().slice(0, 10);
  }

  return date;
}

/** Every bucket of the range (at most 400, so a wide daily range stays bounded). */
function periods(range: Range): string[] {
  const out: string[] = [];
  let cursor = new Date(`${range.from}T00:00:00.000Z`).getTime();
  const end = new Date(`${range.to}T00:00:00.000Z`).getTime();

  while (cursor <= end && out.length < 400) {
    const key = periodOf(new Date(cursor).toISOString().slice(0, 10), range.groupBy);

    if (out[out.length - 1] !== key) {
      out.push(key);
    }

    cursor += DAY_MS;
  }

  return out;
}

function pointOf(agg: Aggregate, range: Range, date: string): ProjectStatisticsSeriesPointDto {
  const key = periodOf(date, range.groupBy);
  let point = agg.series.get(key);

  if (!point) {
    point = emptyPoint(key);
    agg.series.set(key, point);
  }

  return point;
}

function employeeOf(agg: Aggregate, id: string) {
  let entry = agg.employees.get(id);

  if (!entry) {
    entry = { workMinutes: 0, travelMinutes: 0, costNet: 0, unvaluedMinutes: 0 };
    agg.employees.set(id, entry);
  }

  return entry;
}

function projectOf(agg: Aggregate, id: string) {
  let entry = agg.projects.get(id);

  if (!entry) {
    entry = { workMinutes: 0, travelMinutes: 0, revenueNet: 0, costNet: 0 };
    agg.projects.set(id, entry);
  }

  return entry;
}

/** Cost of `minutes` at a frozen rate (functional currency; another currency is converted at the day's rate). */
async function costOf(
  batch: FxConversionBatch,
  rate: string | null,
  currency: string | null,
  minutes: number,
  date: string,
): Promise<number | null> {
  if (rate == null) {
    return null;
  }

  return await batch.convert((Number(rate) * minutes) / 60, currency, date);
}

function costsOf(agg: Aggregate) {
  const totalCostNet = round2(agg.workCostNet + agg.travelCostNet);
  const marginNet = round2(agg.revenueNet - totalCostNet);

  return {
    workCostNet: round2(agg.workCostNet),
    travelCostNet: round2(agg.travelCostNet),
    totalCostNet,
    marginNet,
    marginPercent: agg.revenueNet > 0 ? round1((marginNet / agg.revenueNet) * 100) : null,
    averageCostPerHour: agg.valuedMinutes > 0 ? round2(totalCostNet / (agg.valuedMinutes / 60)) : null,
    unvaluedMinutes: agg.unvaluedMinutes,
  };
}

function finishSeries(agg: Aggregate, range: Range, includeCosts: boolean): ProjectStatisticsSeriesPointDto[] {
  let cumulative = 0;

  return [...agg.series.values()]
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((point) => {
      cumulative += point.revenueNet - (point.costNet ?? 0);

      return {
        ...point,
        revenueNet: round2(point.revenueNet),
        costNet: includeCosts ? round2(point.costNet ?? 0) : null,
        cumulativeMarginNet: includeCosts ? round2(cumulative) : null,
      };
    })
    .filter((point) => point.period >= periodOf(range.from, range.groupBy));
}

function topTickets(agg: Aggregate): ProjectStatisticsBucketDto[] {
  const sorted = [...agg.tickets.values()].filter((ticket) => ticket.id).sort((a, b) => b.minutes - a.minutes);
  const withoutTicket = agg.tickets.get('')?.minutes ?? 0;
  const rest = sorted.slice(TOP_TICKETS).reduce((sum, ticket) => sum + ticket.minutes, 0) + withoutTicket;

  return [...sorted.slice(0, TOP_TICKETS), ...(rest > 0 ? [{ id: null, name: '', minutes: rest }] : [])];
}

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function toIso(value: Date | string): string {
  return asDate(value).toISOString();
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
