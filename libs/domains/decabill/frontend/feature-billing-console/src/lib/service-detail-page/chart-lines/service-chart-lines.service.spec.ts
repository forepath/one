import { Injectable, Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ServiceChartLines, ServiceChartLinesApi } from '@forepath/decabill/frontend/util-contributor-host';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';
import { firstValueFrom } from 'rxjs';

import { SERVICE_CHART_LINES } from '../../contributors/contributor-ui.types';

import { ServiceChartLinesService } from './service-chart-lines.service';

const loadLines = jest.fn();

@Injectable()
class SampleLines implements ServiceChartLinesApi {
  loadLines(service: Parameters<ServiceChartLinesApi['loadLines']>[0]): Promise<ServiceChartLines> {
    return loadLines(service);
  }
}

describe('ServiceChartLinesService', () => {
  const meter = { key: 'm', aggregator: 'max' };
  const line = { id: 'l', name: 'Limit', severity: 'info', value: 1 } as const;

  function create(sources: readonly unknown[]): ServiceChartLinesService {
    TestBed.configureTestingModule({
      providers: [
        ServiceChartLinesService,
        SampleLines,
        { provide: ContributorInjectorsService, useFactory: () => ({ load: async () => TestBed.inject(Injector) }) },
        { provide: SERVICE_CHART_LINES, useValue: sources },
      ],
    });

    return TestBed.inject(ServiceChartLinesService);
  }

  const sample = { ui: { key: 'sample' }, load: async () => SampleLines };

  it('asks contributors for the lines of the service', async () => {
    loadLines.mockResolvedValue({ listMetricLines: () => [], listMeterLines: () => [line] });

    const lines = await firstValueFrom(create([sample]).lines('s', 'i', true));

    expect(loadLines).toHaveBeenCalledWith({ subscriptionId: 's', itemId: 'i', adminMode: true });
    expect(lines.listMeterLines(meter)).toEqual([line]);
  });

  it('has no lines without contributors or when one fails', async () => {
    loadLines.mockRejectedValue(new Error('404'));

    expect((await firstValueFrom(create([sample]).lines('s', 'i', false))).listMeterLines(meter)).toEqual([]);
    TestBed.resetTestingModule();
    expect((await firstValueFrom(create([]).lines('s', 'i', false))).listMeterLines(meter)).toEqual([]);
  });
});
