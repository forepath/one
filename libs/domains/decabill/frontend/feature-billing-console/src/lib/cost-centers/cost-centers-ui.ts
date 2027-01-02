import type {
  CostCenterAssignmentTarget,
  CostCenterDirection,
  CostCenterKind,
  CostCenterOrigin,
  CostCenterResource,
  CostCenterSourceType,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  BILLING_CHART_RESPONSIVE,
  billingLocale,
  DEFAULT_BILLING_CURRENCY,
  formatBillingMoney,
} from '@forepath/decabill/frontend/ui-billing-format';
import {
  FPC_CHART_GRID,
  FPC_CHART_LEGEND,
  FPC_CHART_LABEL_STYLE,
  fpcChart,
  fpcFormatMoney,
} from '@forepath/shared/frontend/ui-components';
import type {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexLegend,
  ApexPlotOptions,
  ApexTooltip,
  ApexXAxis,
  ApexYAxis,
} from 'ng-apexcharts';

import { accountingDonutChart, accountingMonthLabel, accountingSeriesChart } from '../accounting/accounting-ui';

/** Initial value of `toSignal(facade.xxx$)` resource signals. */
export function emptyCostCenterResource<T>(): CostCenterResource<T> {
  return { data: null, loading: false, error: null, loaded: false };
}

export const COST_CENTER_KINDS: readonly CostCenterKind[] = ['primary', 'auxiliary', 'overhead'];
export const COST_CENTER_DIRECTIONS: readonly CostCenterDirection[] = ['income', 'expense'];
export const COST_CENTER_SOURCE_TYPES: readonly CostCenterSourceType[] = [
  'invoice',
  'credit_document',
  'supplier_invoice',
  'inventory_movement',
  'collection_commission',
  'vehicle_fuel',
  'shipment_carrier_cost',
  'journal',
  'reallocation',
  'allocation',
];
export const COST_CENTER_ORIGINS: readonly CostCenterOrigin[] = [
  'line',
  'project',
  'addon',
  'service_plan',
  'inventory_article',
  'supplier',
  'vehicle',
  'tenant_default',
  'unassigned',
  'document',
  'journal',
  'manual',
  'allocation',
];
export const COST_CENTER_ASSIGNMENT_TARGETS: readonly CostCenterAssignmentTarget[] = [
  'service_plan',
  'addon',
  'project',
  'inventory_article',
  'supplier',
  'vehicle',
];

export function costCenterKindLabel(kind: CostCenterKind | string): string {
  const labels: Record<string, string> = {
    primary: $localize`:@@featureCostCenters-kindPrimary:Primary`,
    auxiliary: $localize`:@@featureCostCenters-kindAuxiliary:Auxiliary`,
    overhead: $localize`:@@featureCostCenters-kindOverhead:Overhead`,
  };

  return labels[kind] ?? kind;
}

export function costCenterDirectionLabel(direction: CostCenterDirection | string): string {
  return direction === 'income'
    ? $localize`:@@featureCostCenters-directionIncome:Income`
    : $localize`:@@featureCostCenters-directionExpense:Expense`;
}

export function costCenterSourceLabel(source: CostCenterSourceType | string): string {
  const labels: Record<string, string> = {
    invoice: $localize`:@@featureCostCenters-sourceInvoice:Invoice`,
    credit_document: $localize`:@@featureCostCenters-sourceCreditDocument:Credit note`,
    supplier_invoice: $localize`:@@featureCostCenters-sourceSupplierInvoice:Supplier invoice`,
    inventory_movement: $localize`:@@featureCostCenters-sourceInventory:Cost of goods`,
    collection_commission: $localize`:@@featureCostCenters-sourceCollection:Collection commission`,
    vehicle_fuel: $localize`:@@featureCostCenters-sourceVehicleFuel:Fuel and charging`,
    shipment_carrier_cost: $localize`:@@featureCostCenters-sourceShipmentCarrierCost:Carrier cost`,
    journal: $localize`:@@featureCostCenters-sourceJournal:Accounting entry`,
    reallocation: $localize`:@@featureCostCenters-sourceReallocation:Reallocation`,
    allocation: $localize`:@@featureCostCenters-sourceAllocation:Allocation`,
  };

  return labels[source] ?? source;
}

export function costCenterOriginLabel(origin: CostCenterOrigin | string): string {
  const labels: Record<string, string> = {
    line: $localize`:@@featureCostCenters-originLine:Document line`,
    project: $localize`:@@featureCostCenters-originProject:Project`,
    addon: $localize`:@@featureCostCenters-originAddon:Addon`,
    service_plan: $localize`:@@featureCostCenters-originServicePlan:Service plan`,
    inventory_article: $localize`:@@featureCostCenters-originArticle:Inventory article`,
    supplier: $localize`:@@featureCostCenters-originSupplier:Supplier`,
    vehicle: $localize`:@@featureCostCenters-originVehicle:Vehicle`,
    tenant_default: $localize`:@@featureCostCenters-originDefault:Default cost center`,
    unassigned: $localize`:@@featureCostCenters-originUnassigned:Unassigned`,
    document: $localize`:@@featureCostCenters-originDocument:Split by invoice`,
    journal: $localize`:@@featureCostCenters-originJournal:Accounting line`,
    manual: $localize`:@@featureCostCenters-originManual:Manual`,
    allocation: $localize`:@@featureCostCenters-originAllocation:Allocation key`,
  };

  return labels[origin] ?? origin;
}

export function costCenterTargetLabel(target: CostCenterAssignmentTarget | string): string {
  const labels: Record<string, string> = {
    service_plan: $localize`:@@featureCostCenters-targetServicePlan:Service plans`,
    addon: $localize`:@@featureCostCenters-targetAddon:Addons`,
    project: $localize`:@@featureCostCenters-targetProject:Projects`,
    inventory_article: $localize`:@@featureCostCenters-targetArticle:Inventory articles`,
    supplier: $localize`:@@featureCostCenters-targetSupplier:Suppliers`,
    vehicle: $localize`:@@featureCostCenters-targetVehicle:Vehicles`,
  };

  return labels[target] ?? target;
}

export function unassignedLabel(): string {
  return $localize`:@@featureCostCenters-unassigned:Unassigned`;
}

/** `number name`, or "Unassigned". */
export function costCenterLabel(center: { number?: string | null; name?: string | null } | null | undefined): string {
  if (!center?.number) return unassignedLabel();

  return center.name ? `${center.number} ${center.name}` : center.number;
}

/** Ratio as percent with one decimal (`null` → `-`). */
export function costCenterPercent(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return '-';

  return `${(ratio * 100).toLocaleString(billingLocale(), { maximumFractionDigits: 1 })} %`;
}

/** Previous calendar month `YYYY-MM` (default allocation period). */
export function costCenterPreviousPeriod(today = new Date()): string {
  const date = new Date(today.getFullYear(), today.getMonth() - 1, 1);

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Horizontal bar chart over named categories (cost centers, tenants): income vs expense, or plan vs actual.
 * Null when there is nothing to show.
 */
export function costCenterBarChart(
  categories: readonly string[],
  series: Array<{ name: string; data: number[] }>,
  options: { colors?: string[]; height?: number; currency?: string | null } = {},
) {
  if (categories.length === 0 || series.every((s) => s.data.every((v) => !v))) return null;

  const currency = options.currency || DEFAULT_BILLING_CURRENCY;
  const money = (value: number) => fpcFormatMoney(value, currency, billingLocale(), { compact: true });

  return {
    series: series as ApexAxisChartSeries,
    chart: fpcChart('bar', options.height ?? Math.max(220, 60 + categories.length * 34)) as ApexChart,
    colors: options.colors ?? ['var(--bs-success)', 'var(--bs-danger)'],
    plotOptions: { bar: { horizontal: true, barHeight: '70%', borderRadius: 2 } } as ApexPlotOptions,
    dataLabels: { enabled: false } as ApexDataLabels,
    legend: { ...FPC_CHART_LEGEND, position: 'top' } as ApexLegend,
    xaxis: {
      categories: [...categories],
      labels: { style: FPC_CHART_LABEL_STYLE, formatter: (value: string) => money(Number(value)) },
    } as ApexXAxis,
    yaxis: { labels: { style: FPC_CHART_LABEL_STYLE, maxWidth: 180 } } as ApexYAxis,
    grid: FPC_CHART_GRID,
    tooltip: { y: { formatter: (value: number) => formatBillingMoney(value, currency) } } as ApexTooltip,
    responsive: BILLING_CHART_RESPONSIVE,
  };
}

export type CostCenterBarChart = NonNullable<ReturnType<typeof costCenterBarChart>>;

// ---- Charts from statistics ----

export interface CostCenterStatisticsLike {
  /** Currency of every figure (the viewer's functional currency). */
  currency?: string;
  series: Array<{ bucket: string; income: number; expense: number; result: number }>;
  byCostCenter: Array<{
    costCenterId?: string | null;
    number: string | null;
    name: string | null;
    income: number;
    expense: number;
  }>;
  bySource: Array<{ sourceType: string; income: number; expense: number }>;
  byOrigin: Array<{ origin: string; amount: number }>;
  byTenant: Array<{ tenantId: string; income: number; expense: number }>;
  budget: Array<{
    number: string;
    name: string;
    budgetIncome: number;
    budgetExpense: number;
    actualIncome: number;
    actualExpense: number;
  }>;
  /** Calculated internal labour (employee cost rates, never booked); admins only, null for managers. */
  labour?: {
    series: Array<{ bucket: string; labour: number }>;
    byCostCenter: Array<{ costCenterId: string | null; labour: number }>;
  } | null;
}

const INCOME = () => $localize`:@@featureCostCenters-chartIncome:Income`;
const EXPENSE = () => $localize`:@@featureCostCenters-chartExpense:Expense`;
const LABOUR = () => $localize`:@@featureCostCenters-chartLabour:Internal labour (calculated)`;
const LABOUR_COLOR = 'var(--bs-warning)';

/** Income vs expense per month. */
export function costCenterMonthlyChart(stats: CostCenterStatisticsLike | null) {
  const series = stats?.series ?? [];
  const labour = stats?.labour;
  const labourByBucket = new Map((labour?.series ?? []).map((p) => [p.bucket, p.labour]));

  return accountingSeriesChart(
    'bar',
    series.map((p) => accountingMonthLabel(p.bucket)),
    [
      { name: INCOME(), data: series.map((p) => p.income) },
      { name: EXPENSE(), data: series.map((p) => p.expense) },
      ...(labour ? [{ name: LABOUR(), data: series.map((p) => labourByBucket.get(p.bucket) ?? 0) }] : []),
    ],
    {
      money: true,
      currency: stats?.currency,
      colors: ['var(--bs-success)', 'var(--bs-danger)', ...(labour ? [LABOUR_COLOR] : [])],
    },
  );
}

/** Monthly result and its running total. */
export function costCenterResultChart(stats: CostCenterStatisticsLike | null) {
  const series = stats?.series ?? [];
  let running = 0;

  return accountingSeriesChart(
    'line',
    series.map((p) => accountingMonthLabel(p.bucket)),
    [
      { name: $localize`:@@featureCostCenters-chartResult:Result`, data: series.map((p) => p.result) },
      {
        name: $localize`:@@featureCostCenters-chartCumulative:Cumulative result`,
        data: series.map((p) => {
          running = Math.round((running + p.result) * 100) / 100;

          return running;
        }),
      },
    ],
    { money: true, currency: stats?.currency, colors: ['var(--bs-primary)', 'var(--bs-info)'] },
  );
}

/** Income and expense per cost center (largest volume first, top 15). */
export function costCenterByCenterChart(stats: CostCenterStatisticsLike | null) {
  const rows = [...(stats?.byCostCenter ?? [])]
    .sort((a, b) => Math.abs(b.income) + Math.abs(b.expense) - (Math.abs(a.income) + Math.abs(a.expense)))
    .slice(0, 15);
  const labour = stats?.labour;
  const labourByCenter = new Map((labour?.byCostCenter ?? []).map((r) => [r.costCenterId ?? null, r.labour]));

  return costCenterBarChart(
    rows.map((r) => costCenterLabel(r)),
    [
      { name: INCOME(), data: rows.map((r) => r.income) },
      { name: EXPENSE(), data: rows.map((r) => r.expense) },
      ...(labour ? [{ name: LABOUR(), data: rows.map((r) => labourByCenter.get(r.costCenterId ?? null) ?? 0) }] : []),
    ],
    {
      currency: stats?.currency,
      colors: ['var(--bs-success)', 'var(--bs-danger)', ...(labour ? [LABOUR_COLOR] : [])],
    },
  );
}

/** Booked volume (income + expense) by source. */
export function costCenterSourceChart(stats: CostCenterStatisticsLike | null, dark: boolean) {
  const rows = (stats?.bySource ?? []).filter((r) => Math.abs(r.income) + Math.abs(r.expense) > 0);

  return accountingDonutChart(
    rows.map((r) => costCenterSourceLabel(r.sourceType)),
    rows.map((r) => Math.round((Math.abs(r.income) + Math.abs(r.expense)) * 100) / 100),
    { money: true, currency: stats?.currency, dark },
  );
}

/** How bookings found their cost center (assignment quality). */
export function costCenterOriginChart(stats: CostCenterStatisticsLike | null, dark: boolean) {
  const rows = (stats?.byOrigin ?? []).filter((r) => r.amount > 0);

  return accountingDonutChart(
    rows.map((r) => costCenterOriginLabel(r.origin)),
    rows.map((r) => r.amount),
    { money: true, currency: stats?.currency, dark },
  );
}

/** Plan vs. actual expense per budgeted cost center (budgets prorated to the period). */
export function costCenterBudgetChart(stats: CostCenterStatisticsLike | null) {
  const rows = stats?.budget ?? [];

  return costCenterBarChart(
    rows.map((r) => costCenterLabel(r)),
    [
      {
        name: $localize`:@@featureCostCenters-chartBudgetExpense:Planned expense`,
        data: rows.map((r) => r.budgetExpense),
      },
      {
        name: $localize`:@@featureCostCenters-chartActualExpense:Actual expense`,
        data: rows.map((r) => r.actualExpense),
      },
      {
        name: $localize`:@@featureCostCenters-chartBudgetIncome:Planned income`,
        data: rows.map((r) => r.budgetIncome),
      },
      { name: $localize`:@@featureCostCenters-chartActualIncome:Actual income`, data: rows.map((r) => r.actualIncome) },
    ],
    {
      currency: stats?.currency,
      colors: ['var(--bs-secondary)', 'var(--bs-danger)', 'var(--bs-info)', 'var(--bs-success)'],
    },
  );
}

/** Income and expense per tenant (aggregate view). */
export function costCenterTenantChart(stats: CostCenterStatisticsLike | null, label: (tenantId: string) => string) {
  const rows = stats?.byTenant ?? [];

  return costCenterBarChart(
    rows.map((r) => label(r.tenantId)),
    [
      { name: INCOME(), data: rows.map((r) => r.income) },
      { name: EXPENSE(), data: rows.map((r) => r.expense) },
    ],
    { currency: stats?.currency },
  );
}
