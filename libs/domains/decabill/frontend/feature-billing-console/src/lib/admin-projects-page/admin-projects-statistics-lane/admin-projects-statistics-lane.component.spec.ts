import { TestBed } from '@angular/core/testing';
import {
  AdminProjectsService,
  type ProjectsStatisticsResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

import { projectsActivityChart, projectsSeriesPoints, projectsStatisticsGroupBy } from '../admin-projects-statistics';

import { AdminProjectsStatisticsLaneComponent } from './admin-projects-statistics-lane.component';

jest.mock('../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

const stats = (withCosts: boolean): ProjectsStatisticsResponse => ({
  from: '2026-01-01',
  to: '2026-03-31',
  groupBy: 'month',
  currency: 'EUR',
  kpis: {
    projectCount: 3,
    activeProjectCount: 2,
    workMinutes: 600,
    travelMinutes: 90,
    revenueNet: 1000,
    invoiceCount: 2,
    unbilledValueNet: 250,
  },
  costs: withCosts
    ? { totalCostNet: 400, marginNet: 600, marginPercent: 60, averageCostPerHour: 40, unvaluedMinutes: 30 }
    : null,
  series: [
    {
      period: '2026-02',
      workMinutes: 600,
      travelMinutes: 90,
      billedWorkMinutes: 600,
      unbilledWorkMinutes: 0,
      revenueNet: 1000,
      costNet: withCosts ? 400 : null,
      cumulativeMarginNet: null,
    },
  ],
  byProject: [
    {
      projectId: 'p1',
      name: 'Site',
      status: 'active',
      pricingModel: 'hourly',
      workMinutes: 600,
      travelMinutes: 90,
      revenueNet: 1000,
      costNet: withCosts ? 400 : null,
      marginNet: withCosts ? 600 : null,
    },
  ],
  byPricingModel: [{ pricingModel: 'hourly', projectCount: 3, revenueNet: 1000, workMinutes: 600 }],
  byEmployee: withCosts
    ? [
        {
          userId: 'u1',
          name: 'Ann',
          employeeNumber: 'EMP-1',
          workMinutes: 600,
          travelMinutes: 90,
          costNet: 400,
          unvaluedMinutes: 30,
        },
      ]
    : null,
  unconverted: [],
});

describe('AdminProjectsStatisticsLaneComponent', () => {
  let service: { getStatistics: jest.Mock };
  const create = (): AdminProjectsStatisticsLaneComponent => {
    TestBed.configureTestingModule({ providers: [{ provide: AdminProjectsService, useValue: service }] });

    return TestBed.runInInjectionContext(() => new AdminProjectsStatisticsLaneComponent());
  };

  it('loads the statistics of the period with automatic grouping and the status filter', () => {
    service = { getStatistics: jest.fn(() => of(stats(true))) };
    const lane = create();

    lane.fromDate.set('2026-01-01');
    lane.toDate.set('2026-01-31');
    lane.status.set('active');
    lane.load();

    expect(service.getStatistics).toHaveBeenLastCalledWith({
      from: '2026-01-01',
      to: '2026-01-31',
      groupBy: 'day',
      status: 'active',
    });
    expect(lane.loading()).toBe(false);
    expect(lane.withCosts()).toBe(true);
    expect(lane.kpiItems().map((item) => item.key)).toEqual([
      'projects',
      'active',
      'workHours',
      'travelHours',
      'revenue',
      'unbilled',
      'cost',
      'margin',
      'marginPercent',
      'unvalued',
    ]);
    expect(lane.topProjectColumns().map((column) => column.id)).toContain('margin');
    expect(lane.employeeRows().map((row) => row.id)).toEqual(['u1']);
  });

  it('hides internal cost and margin for managers (costs null)', () => {
    service = { getStatistics: jest.fn(() => of(stats(false))) };
    const lane = create();

    lane.ngOnInit();

    expect(lane.withCosts()).toBe(false);
    expect(lane.kpiItems().map((item) => item.key)).not.toContain('cost');
    expect(lane.topProjectColumns().map((column) => column.id)).not.toContain('margin');
    expect(lane.employeeRows()).toEqual([]);
  });

  it('reports a load error', () => {
    service = { getStatistics: jest.fn(() => throwError(() => new Error('boom'))) };
    const lane = create();

    lane.ngOnInit();

    expect(lane.statistics()).toBeNull();
    expect(lane.error()).toBe(lane.loadErrorLabel);
  });

  it('emits the project id of a clicked top project', () => {
    service = { getStatistics: jest.fn(() => of(stats(true))) };
    const lane = create();
    const opened: string[] = [];

    lane.projectOpen.subscribe((id) => opened.push(id));
    lane.ngOnInit();
    lane.openProject(lane.topProjectRows()[0]);

    expect(opened).toEqual(['p1']);
  });
});

describe('project statistics helpers', () => {
  it('groups by day, week or month depending on the period length', () => {
    expect(projectsStatisticsGroupBy('2026-01-01', '2026-01-31')).toBe('day');
    expect(projectsStatisticsGroupBy('2026-01-01', '2026-04-30')).toBe('week');
    expect(projectsStatisticsGroupBy('2026-01-01', '2026-12-31')).toBe('month');
  });

  it('fills missing months and builds hours (left) and money (right) series', () => {
    const data = stats(true);

    expect(projectsSeriesPoints(data).map((p) => p.period)).toEqual(['2026-01', '2026-02', '2026-03']);

    const chart = projectsActivityChart(data);

    expect(chart?.series.map((s) => (s as { name: string }).name)).toHaveLength(4);
    expect((chart?.series[0] as { data: number[] }).data).toEqual([0, 10, 0]);
    expect(projectsActivityChart(stats(false))?.series).toHaveLength(3);
    expect(projectsActivityChart({ ...data, series: [] })).toBeNull();
  });
});
