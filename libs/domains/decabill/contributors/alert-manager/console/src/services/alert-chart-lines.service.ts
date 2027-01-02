import { inject, Injectable, LOCALE_ID } from '@angular/core';
import type { ServiceChartLines, ServiceChartLinesApi } from '@forepath/decabill/frontend/util-contributor-host';
import { firstValueFrom } from 'rxjs';

import type { AlertServiceRef } from '../types/alert-manager.types';
import { meterThresholdLines, metricThresholdLines } from '../utils/alert-thresholds.utils';

import { AlertManagerService } from './alert-manager.service';

/** Limits of active alerts as lines in the charts of a service. */
@Injectable()
export class AlertChartLinesService implements ServiceChartLinesApi {
  private readonly api = inject(AlertManagerService);
  private readonly locale = inject(LOCALE_ID);

  async loadLines({ adminMode, ...service }: AlertServiceRef & { adminMode: boolean }): Promise<ServiceChartLines> {
    const thresholds = await firstValueFrom(this.api.listThresholds(service, adminMode));

    return {
      listMetricLines: (source, chart) => metricThresholdLines(thresholds, source, chart, this.locale),
      listMeterLines: (meter) => meterThresholdLines(thresholds, meter, this.locale),
    };
  }
}
