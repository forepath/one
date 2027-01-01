import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { MetricChart } from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { AlertThresholdsService } from './alert-thresholds.service';
import {
  maxWithLines,
  meterThresholdLines,
  metricThresholdLines,
  thresholdAnnotations,
  type AlertThreshold,
} from './alert-thresholds.utils';

const threshold = (dataset: AlertThreshold['dataset'], value = 90): AlertThreshold => ({
  ruleId: 'r1',
  name: 'High',
  nameDe: 'Hoch',
  severity: 'danger',
  dataset,
  threshold: value,
});
const chart = (key: string, unit: MetricChart['unit'], series: MetricChart['series'] = []): MetricChart => ({
  key,
  title: key,
  unit,
  series,
});
const provider = { sourceType: 'provider', sourceKey: 'hetzner' } as const;

describe('alert threshold lines', () => {
  const cpu = threshold({ kind: 'signal', signal: 'cpu_percent' });
  const memory = threshold({ kind: 'signal', signal: 'memory_percent' }, 50);

  it('draws signals in the charts that show them', () => {
    expect(metricThresholdLines([cpu, memory], provider, chart('cpu', 'percent'), 'de')).toEqual([
      { id: 'r1', name: 'Hoch', severity: 'danger', value: 90 },
    ]);
    expect(metricThresholdLines([cpu], provider, chart('disk', 'percent'), 'en')).toEqual([]);
    expect(
      metricThresholdLines([cpu], { sourceType: 'addon', sourceKey: 'dns' }, chart('cpu', 'percent'), 'en'),
    ).toEqual([]);
  });

  it('converts a share into bytes with the latest total', () => {
    const bytes = chart('memory', 'bytes', [
      {
        key: 'total',
        label: 'Total',
        points: [
          [1, 1000],
          [2, 2000],
        ],
      },
    ]);

    expect(metricThresholdLines([memory], provider, bytes, 'en')[0].value).toBe(1000);
    expect(metricThresholdLines([memory], provider, chart('memory', 'bytes'), 'en')).toEqual([]);
  });

  it('matches single charts by source and key', () => {
    const iops = threshold({ kind: 'chart', sourceKey: 'hetzner', chartKey: 'iops', seriesKey: 'read' }, 5);

    expect(metricThresholdLines([iops], provider, chart('iops', 'ops_per_second'), 'en')).toHaveLength(1);
    expect(
      metricThresholdLines([iops], { ...provider, sourceKey: 'x' }, chart('iops', 'ops_per_second'), 'en'),
    ).toEqual([]);
  });

  it('draws no line in meters that add up their days', () => {
    const value = threshold({ kind: 'meter', meterKey: 'traffic', measure: 'value' }, 5);
    const share = threshold({ kind: 'meter', meterKey: 'traffic', measure: 'included_percent' });

    expect(meterThresholdLines([value, share, cpu], { key: 'traffic', aggregator: 'max' }, 'en')).toHaveLength(1);
    expect(meterThresholdLines([value], { key: 'traffic', aggregator: 'sum' }, 'en')).toEqual([]);
    expect(meterThresholdLines([value], { key: 'other', aggregator: 'max' }, 'en')).toEqual([]);
  });

  it('keeps lines above the data visible', () => {
    const lines = metricThresholdLines([cpu], provider, chart('cpu', 'percent'), 'en');

    expect(maxWithLines(20, lines)).toBeGreaterThan(90);
    expect(maxWithLines(200, lines)).toBe(200);
    expect(thresholdAnnotations(lines).yaxis?.[0]).toMatchObject({ y: 90, borderColor: 'var(--bs-danger)' });
  });
});

describe('AlertThresholdsService', () => {
  it('asks the service of the item and treats errors as no lines', () => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: '/api' } } } }],
    });

    const service = TestBed.inject(AlertThresholdsService);
    const http = TestBed.inject(HttpTestingController);
    const results: unknown[] = [];

    service.thresholds('s', 'i', false).subscribe((lines) => results.push(lines));
    http.expectOne('/api/subscriptions/s/items/i/alert-manager/thresholds').flush([1]);
    service.thresholds('s', 'i', true).subscribe((lines) => results.push(lines));
    http
      .expectOne('/api/admin/billing/subscriptions/s/items/i/alert-manager/thresholds')
      .flush(null, { status: 404, statusText: 'Not Found' });
    expect(results).toEqual([[1], []]);
    http.verify();
  });
});
