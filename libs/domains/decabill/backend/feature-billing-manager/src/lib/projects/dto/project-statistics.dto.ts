import { IsDateString, IsEnum, IsIn, IsOptional, IsUUID } from 'class-validator';

import type { FxUnconverted } from '../../accounting/services/accounting-fx.service';
import { ProjectPricingModel, ProjectStatus } from '../entities/project.enums';

export const PROJECT_STATISTICS_GROUP_BY = ['day', 'week', 'month'] as const;
export type ProjectStatisticsGroupBy = (typeof PROJECT_STATISTICS_GROUP_BY)[number];

/** `GET /admin/billing/projects/{id}/statistics`. Default range: the last 12 months. */
export class ProjectStatisticsQueryDto {
  /** First day (YYYY-MM-DD, inclusive). */
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  /** Last day (YYYY-MM-DD, inclusive). */
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;

  /** Bucket of the series (default `month`). */
  @IsOptional()
  @IsIn(PROJECT_STATISTICS_GROUP_BY)
  groupBy?: ProjectStatisticsGroupBy;
}

/** `GET /admin/billing/projects/statistics`: all projects of the tenant (optionally of one customer / status). */
export class ProjectsStatisticsQueryDto extends ProjectStatisticsQueryDto {
  @IsOptional()
  @IsUUID('4')
  userId?: string;

  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;
}

/** One bucket of the series (amounts in the functional currency). */
export interface ProjectStatisticsSeriesPointDto {
  /** `YYYY-MM-DD` (day, Monday of the week) or `YYYY-MM` (month). */
  period: string;
  workMinutes: number;
  travelMinutes: number;
  /** Work of the bucket that is billed by now / still open. */
  billedWorkMinutes: number;
  unbilledWorkMinutes: number;
  /** Invoiced net (issue date) less credit notes (credit date). */
  revenueNet: number;
  /** Internal cost of the work and driving time of the bucket; null without access to internal costs. */
  costNet: number | null;
  /** Revenue less cost, accumulated from the start of the range; null without access. */
  cumulativeMarginNet: number | null;
}

/** Internal costs (admins only: employee cost rates are HR data). */
export interface ProjectStatisticsCostsDto {
  workCostNet: number;
  travelCostNet: number;
  totalCostNet: number;
  /** Revenue less internal cost of the range. */
  marginNet: number;
  /** Margin in % of the revenue; null without revenue. */
  marginPercent: number | null;
  /** Internal cost per bound hour (work and driving time with a rate). */
  averageCostPerHour: number | null;
  /** Bound minutes without a rate yet (employee without profile / rate, or no exchange rate). */
  unvaluedMinutes: number;
}

export interface ProjectStatisticsEmployeeDto {
  userId: string;
  /** Employee profile name, else the login email. */
  name: string;
  employeeNumber: string | null;
  workMinutes: number;
  travelMinutes: number;
  /** Internal cost (admins only, else null). */
  costNet: number | null;
  unvaluedMinutes: number | null;
}

export interface ProjectStatisticsBucketDto {
  /** Milestone / ticket id; null for work without one. */
  id: string | null;
  name: string;
  minutes: number;
}

export interface ProjectStatisticsInvoiceDto {
  id: string;
  invoiceNumber: string | null;
  issuedAt: string;
  status: string;
  /** Net in the invoice currency. */
  subtotalNet: number;
  currency: string;
  /** Net in the functional currency at the issue date; null without a rate. */
  amountNet: number | null;
  balanceDue: number;
}

/** Statistics of one project (amounts in `currency`, the functional currency of the tenant). */
export interface ProjectStatisticsResponseDto {
  projectId: string;
  from: string;
  to: string;
  groupBy: ProjectStatisticsGroupBy;
  currency: string;
  status: ProjectStatus;
  pricingModel: ProjectPricingModel;
  projectCurrency: string;
  billingCurrency: string | null;
  kpis: {
    workMinutes: number;
    travelMinutes: number;
    /** Work plus driving time: hours bound to employees. */
    boundMinutes: number;
    billedWorkMinutes: number;
    unbilledWorkMinutes: number;
    timeEntryCount: number;
    tripCount: number;
    travelKm: number;
    /** Invoiced net of the range (issue date), credit notes deducted. */
    revenueNet: number;
    /** Part of `revenueNet` billed as travel (km and driving time). */
    travelRevenueNet: number;
    creditedNet: number;
    invoiceCount: number;
    /** Open balance of the project's invoices of the range. */
    outstandingNet: number;
    /** Unbilled work and travel at today's billing rates (functional currency at today's rate); null without a rate. */
    unbilledValueNet: number | null;
    /** List hourly rate in the functional currency (today's rate); null without a rate. */
    listHourlyRateNet: number | null;
    /** Invoiced work revenue per billed work hour over the whole project (shows cap / fixed price effects). */
    effectiveHourlyRateNet: number | null;
  };
  /** Whole project, independent of the range. */
  budget: {
    totalWorkMinutes: number;
    targetHours: number | null;
    /** Tracked hours in % of the target; null without a target. */
    targetUsedPercent: number | null;
    /** Maximum / fixed price in the functional currency (today's rate); null for `hourly`. */
    priceLimitNet: number | null;
    /** Invoiced for time (functional currency, today's rate). */
    billedAmountNet: number;
    priceLimitUsedPercent: number | null;
    /** Work minutes per calendar day over the last 30 days. */
    burnMinutesPerDay: number;
    /** Date the target hours are reached at that pace; null without target, pace or when reached. */
    projectedTargetDate: string | null;
  };
  /** Null without access to internal costs (managers; tokens without `employee_profile:admin`). */
  costs: ProjectStatisticsCostsDto | null;
  series: ProjectStatisticsSeriesPointDto[];
  byEmployee: ProjectStatisticsEmployeeDto[];
  byMilestone: ProjectStatisticsBucketDto[];
  /** Top 10 tickets by minutes plus "other" (id null). */
  byTicket: ProjectStatisticsBucketDto[];
  invoices: ProjectStatisticsInvoiceDto[];
  /** Amounts left out for lack of an exchange rate, per original currency. */
  unconverted: FxUnconverted[];
}

export interface ProjectsStatisticsProjectDto {
  projectId: string;
  name: string;
  status: ProjectStatus;
  pricingModel: ProjectPricingModel;
  workMinutes: number;
  travelMinutes: number;
  revenueNet: number;
  costNet: number | null;
  marginNet: number | null;
}

/** Statistics over all projects of the tenant (amounts in the functional currency). */
export interface ProjectsStatisticsResponseDto {
  from: string;
  to: string;
  groupBy: ProjectStatisticsGroupBy;
  currency: string;
  kpis: {
    projectCount: number;
    activeProjectCount: number;
    workMinutes: number;
    travelMinutes: number;
    revenueNet: number;
    invoiceCount: number;
    /** Unbilled work and travel of all projects (today's rate); amounts without a rate are left out. */
    unbilledValueNet: number;
  };
  costs: Omit<ProjectStatisticsCostsDto, 'workCostNet' | 'travelCostNet'> | null;
  series: ProjectStatisticsSeriesPointDto[];
  /** Top 10 projects by margin (by revenue without access to internal costs). */
  byProject: ProjectsStatisticsProjectDto[];
  byPricingModel: Array<{
    pricingModel: ProjectPricingModel;
    projectCount: number;
    revenueNet: number;
    workMinutes: number;
  }>;
  /** Null without access to internal costs. */
  byEmployee: ProjectStatisticsEmployeeDto[] | null;
  unconverted: FxUnconverted[];
}
