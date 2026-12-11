import { TestBed } from '@angular/core/testing';
import {
  AdminProjectsService,
  type ProjectStatisticsResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { projectHoursChart, projectRevenueChart, projectStatisticsDefaultFrom } from './project-statistics-ui';
import { ProjectStatisticsComponent } from './project-statistics.component';

// The country list registers i18n-iso-countries locales (JSON import), not needed here.
jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

const stats = (overrides: Partial<ProjectStatisticsResponse> = {}): ProjectStatisticsResponse => ({
  projectId: 'pr1',
  from: '2026-01-01',
  to: '2026-12-10',
  groupBy: 'month',
  currency: 'EUR',
  status: 'active',
  pricingModel: 'hourly',
  projectCurrency: 'EUR',
  billingCurrency: null,
  kpis: {
    workMinutes: 600,
    travelMinutes: 90,
    boundMinutes: 690,
    billedWorkMinutes: 480,
    unbilledWorkMinutes: 120,
    timeEntryCount: 8,
    tripCount: 2,
    travelKm: 120.5,
    revenueNet: 800,
    travelRevenueNet: 60,
    creditedNet: 0,
    invoiceCount: 1,
    outstandingNet: 200,
    unbilledValueNet: 200,
    listHourlyRateNet: 100,
    effectiveHourlyRateNet: 92.5,
  },
  budget: {
    totalWorkMinutes: 600,
    targetHours: 20,
    targetUsedPercent: 50,
    priceLimitNet: null,
    billedAmountNet: 800,
    priceLimitUsedPercent: null,
    burnMinutesPerDay: 30,
    projectedTargetDate: '2027-01-09',
  },
  costs: {
    workCostNet: 400,
    travelCostNet: 30,
    totalCostNet: 430,
    marginNet: 370,
    marginPercent: 46.3,
    averageCostPerHour: 37.4,
    unvaluedMinutes: 60,
  },
  series: [
    {
      period: '2026-11',
      workMinutes: 300,
      travelMinutes: 30,
      billedWorkMinutes: 300,
      unbilledWorkMinutes: 0,
      revenueNet: 500,
      costNet: 200,
      cumulativeMarginNet: 300,
    },
    {
      period: '2026-12',
      workMinutes: 300,
      travelMinutes: 60,
      billedWorkMinutes: 180,
      unbilledWorkMinutes: 120,
      revenueNet: 300,
      costNet: 230,
      cumulativeMarginNet: 370,
    },
  ],
  byEmployee: [
    {
      userId: 'u1',
      name: 'Ada Admin',
      employeeNumber: 'EMP-000001',
      workMinutes: 600,
      travelMinutes: 90,
      costNet: 430,
      unvaluedMinutes: 60,
    },
  ],
  byMilestone: [
    { id: 'm1', name: 'Launch', minutes: 400 },
    { id: null, name: '', minutes: 200 },
  ],
  byTicket: [
    { id: 't1', name: 'Login', minutes: 300 },
    { id: null, name: '', minutes: 300 },
  ],
  invoices: [],
  unconverted: [],
  ...overrides,
});
/** Statistics of a manager: no internal costs anywhere. */
const managerStats = (): ProjectStatisticsResponse => {
  const base = stats();

  return {
    ...base,
    costs: null,
    series: base.series.map((point) => ({ ...point, costNet: null, cumulativeMarginNet: null })),
    byEmployee: base.byEmployee.map((row) => ({ ...row, costNet: null, unvaluedMinutes: null })),
  };
};

describe('ProjectStatisticsComponent', () => {
  let service: { getProjectStatistics: jest.Mock };
  let component: ProjectStatisticsComponent;

  beforeEach(() => {
    service = { getProjectStatistics: jest.fn(() => of(stats())) };
    TestBed.configureTestingModule({ providers: [{ provide: AdminProjectsService, useValue: service }] });
    component = TestBed.runInInjectionContext(() => new ProjectStatisticsComponent());
  });

  it('shows internal costs, margin and cost columns to admins', () => {
    component.statistics.set(stats());

    expect(component.costsVisible()).toBe(true);
    expect(component.costItems().map((item) => item.key)).toEqual(
      expect.arrayContaining(['cost', 'margin', 'marginPercent', 'averageCost', 'unvalued']),
    );
    expect(component.employeeColumns().map((column) => column.id)).toEqual(
      expect.arrayContaining(['cost', 'unvalued']),
    );
  });

  it('hides every cost figure from managers', () => {
    component.statistics.set(managerStats());

    expect(component.costsVisible()).toBe(false);
    expect(component.costItems()).toEqual([]);
    expect(component.employeeColumns().map((column) => column.id)).not.toContain('cost');
    expect(component.employeeColumns().map((column) => column.id)).not.toContain('unvalued');
  });

  it('labels the buckets without milestone and the other tickets', () => {
    component.statistics.set(stats());

    expect(component.milestoneRows().map((row) => row.name)).toEqual(['Launch', 'Without milestone']);
    expect(component.ticketRows().map((row) => row.name)).toEqual(['Login', 'Other tickets']);
    expect(new Set(component.ticketRows().map((row) => row.rowId)).size).toBe(2);
  });

  it('budget: hourly projects show tracked vs target only, capped / fixed the price use too', () => {
    component.statistics.set(stats());

    expect(component.budgetItems().map((item) => item.key)).toEqual([
      'pricingModel',
      'target',
      'burnRate',
      'projection',
    ]);

    component.statistics.set(
      stats({
        pricingModel: 'fixed',
        budget: { ...stats().budget, priceLimitNet: 1000, priceLimitUsedPercent: 80, targetHours: null },
      }),
    );

    const keys = component.budgetItems().map((item) => item.key);

    expect(keys).toContain('priceLimit');
    expect(keys).not.toContain('projection');
  });

  it('archived projects keep their figures but no projection', () => {
    component.statistics.set(stats({ status: 'archived' }));

    expect(component.archived()).toBe(true);
    expect(component.hoursItems().length).toBeGreaterThan(0);
    expect(component.budgetItems().find((item) => item.key === 'projection')?.value).toBe('-');
  });

  it('loads with the applied range and grouping', () => {
    Object.defineProperty(component, 'projectId', { value: () => 'pr1' });
    component.groupBy.set('week');
    component.load();

    expect(service.getProjectStatistics).toHaveBeenCalledWith(
      'pr1',
      expect.objectContaining({ groupBy: 'week', from: projectStatisticsDefaultFrom() }),
    );
    expect(component.statistics()?.projectId).toBe('pr1');
    expect(component.loading()).toBe(false);
  });
});

describe('project statistics charts', () => {
  it('stacks work and travel hours per bucket', () => {
    const chart = projectHoursChart(stats());

    expect(chart?.series.map((entry) => (entry as { data: number[] }).data)).toEqual([
      [5, 5],
      [0.5, 1],
    ]);
  });

  it('admins: revenue and cost columns with the cumulative margin line; managers: revenue only', () => {
    const admin = projectRevenueChart(stats());

    expect(admin?.series.map((entry) => (entry as { type?: string }).type)).toEqual(['column', 'column', 'line']);

    const manager = projectRevenueChart(managerStats());

    expect(manager?.series).toHaveLength(1);
  });

  it('renders the empty state without effort', () => {
    const empty = stats({
      series: stats().series.map((point) => ({
        ...point,
        workMinutes: 0,
        travelMinutes: 0,
        revenueNet: 0,
        costNet: 0,
      })),
    });

    expect(projectHoursChart(empty)).toBeNull();
    expect(projectRevenueChart(empty)).toBeNull();
  });
});
