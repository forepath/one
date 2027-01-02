import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import type { AlertThreshold } from '../types/alert-manager.types';

import { AlertChartLinesService } from './alert-chart-lines.service';
import { AlertManagerService } from './alert-manager.service';

const THRESHOLDS: AlertThreshold[] = [
  {
    ruleId: 'r1',
    name: 'High',
    nameDe: null,
    severity: 'danger',
    dataset: { kind: 'signal', signal: 'cpu_percent' },
    threshold: 90,
  },
  {
    ruleId: 'r2',
    name: 'Traffic',
    nameDe: null,
    severity: 'warning',
    dataset: { kind: 'meter', meterKey: 'traffic', measure: 'value' },
    threshold: 5,
  },
];

describe('AlertChartLinesService', () => {
  it('gives the limits of a service to the charts', async () => {
    const listThresholds = jest.fn(() => of(THRESHOLDS));

    TestBed.configureTestingModule({
      providers: [AlertChartLinesService, { provide: AlertManagerService, useValue: { listThresholds } }],
    });

    const lines = await TestBed.inject(AlertChartLinesService).loadLines({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      adminMode: true,
    });

    expect(listThresholds).toHaveBeenCalledWith({ subscriptionId: 'sub-1', itemId: 'item-1' }, true);
    expect(
      lines.listMetricLines(
        { sourceType: 'provider', sourceKey: 'hetzner' },
        { key: 'cpu', unit: 'percent', series: [] },
      ),
    ).toEqual([{ id: 'r1', name: 'High', severity: 'danger', value: 90 }]);
    expect(lines.listMeterLines({ key: 'traffic', aggregator: 'max' })).toEqual([
      { id: 'r2', name: 'Traffic', severity: 'warning', value: 5 },
    ]);
  });
});
