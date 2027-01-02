import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  createDefaultMeterHistoryFilters,
  ServiceDetailFacade,
  type MeterHistoryFilters,
  type MeterHistorySeries,
  type SubscriptionMeterHistory,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { BehaviorSubject, of } from 'rxjs';

import { NO_CHART_LINES } from '../chart-lines/chart-lines.utils';
import { ServiceChartLinesService } from '../chart-lines/service-chart-lines.service';

import { usageMeterFilters, usageMeterRangeOf } from './usage-meters-range';
import { UsageMetersSectionComponent } from './usage-meters-section.component';

const meter = (meterId: string, overrides: Partial<MeterHistorySeries> = {}) =>
  ({
    meterId,
    key: meterId,
    name: `Meter ${meterId}`,
    aggregator: 'sum',
    attachmentType: 'plan',
    series: [{ period: '2026-12-02', value: 5 }],
    totalValue: 5,
    ...overrides,
  }) as MeterHistorySeries;
const history = (meters: MeterHistorySeries[]): SubscriptionMeterHistory => ({
  subscriptionId: 's1',
  from: '2026-12-01',
  to: '2026-12-03',
  groupBy: 'day',
  meters,
});
const METER_LINES = {
  ...NO_CHART_LINES,
  listMeterLines: ({ key }: { key: string }) =>
    key === 'm1' ? [{ id: 'r1', name: 'Many users', severity: 'warning', value: 40 }] : [],
};

describe('usage meter ranges', () => {
  const now = new Date('2026-12-31T12:00:00Z');

  it('requests days for 7 / 30 days and months for 12 months', () => {
    expect(usageMeterFilters('7d', now)).toEqual({ from: '2026-12-24', to: '2026-12-31', groupBy: 'day' });
    expect(usageMeterFilters('12m', now)).toEqual({ from: '2026-01-01', to: '2026-12-31', groupBy: 'month' });
    expect(usageMeterFilters('30d')).toEqual(createDefaultMeterHistoryFilters());
  });

  it.each(['7d', '30d', '12m'] as const)('recognizes the applied range %s', (range) => {
    expect(usageMeterRangeOf(usageMeterFilters(range))).toBe(range);
  });
});

describe('UsageMetersSectionComponent', () => {
  let facade: {
    loadingHistory$: unknown;
    filters$: BehaviorSubject<MeterHistoryFilters>;
    applyHistoryFilters: jest.Mock;
  };
  const lines = jest.fn();

  function render(meters: MeterHistorySeries[], adminMode = false, itemId = '') {
    lines.mockReset().mockReturnValue(of(METER_LINES));
    facade = {
      loadingHistory$: of(false),
      filters$: new BehaviorSubject(createDefaultMeterHistoryFilters()),
      applyHistoryFilters: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ServiceDetailFacade, useValue: facade },
        { provide: ServiceChartLinesService, useValue: { lines } },
      ],
    });
    TestBed.overrideComponent(UsageMetersSectionComponent, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(UsageMetersSectionComponent);

    fixture.componentRef.setInput('history', history(meters));
    fixture.componentRef.setInput('adminMode', adminMode);
    fixture.componentRef.setInput('itemId', itemId);
    fixture.detectChanges();

    return fixture;
  }

  it('draws one chart per meter, labelled with the service or the add-on, and fills days without usage', () => {
    const fixture = render([
      meter('m1'),
      meter('m2', { attachmentType: 'addon', addonId: 'a1', addonName: 'Backups' }),
    ]);
    const charts = fixture.componentInstance.charts();

    expect((fixture.nativeElement as HTMLElement).querySelectorAll('apx-chart')).toHaveLength(2);
    expect(charts.map((chart) => [chart.sourceLabel, chart.title])).toEqual([
      ['Service', 'Meter m1'],
      ['Backups', 'Meter m2'],
    ]);
    expect(charts[0].series[0].data).toEqual([0, 5, 0]);
  });

  it('loads the picked range and shows it as selected', () => {
    const component = render([meter('m1')], true).componentInstance;

    expect(component.range()).toBe('30d');
    component.setRange('12m');
    expect(facade.applyHistoryFilters).toHaveBeenCalledWith(usageMeterFilters('12m'), true);

    facade.filters$.next(usageMeterFilters('12m'));
    expect(component.range()).toBe('12m');
  });

  it('draws the lines of contributors, once per service', () => {
    const fixture = render([meter('m1', { aggregator: 'max' }), meter('m2')], false, 'item-1');

    fixture.componentRef.setInput('history', history([meter('m1', { aggregator: 'max' })]));
    fixture.detectChanges();
    expect(lines).toHaveBeenCalledTimes(1);
    expect(lines).toHaveBeenCalledWith('s1', 'item-1', false);
    expect(fixture.componentInstance.charts()[0].annotations.yaxis?.map((line) => line.y)).toEqual([40]);
  });

  it('asks for no lines without an item', () => {
    const fixture = render([meter('m1', { aggregator: 'max' })]);

    expect(lines).not.toHaveBeenCalled();
    expect(fixture.componentInstance.charts()[0].annotations.yaxis).toEqual([]);
  });
});
