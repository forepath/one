import { inject, Injectable } from '@angular/core';
import type { ServiceChartLines } from '@forepath/decabill/frontend/util-contributor-host';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';
import { from, type Observable } from 'rxjs';

import { type LazyServiceChartLines, SERVICE_CHART_LINES } from '../../contributors/contributor-ui.types';

import { joinChartLines, NO_CHART_LINES } from './chart-lines.utils';

/** Lines that contributors draw into the charts of a service. They are an addition: a failure leaves the charts as they are. */
@Injectable()
export class ServiceChartLinesService {
  private readonly injectors = inject(ContributorInjectorsService);
  private readonly sources = inject(SERVICE_CHART_LINES);

  lines(subscriptionId: string, itemId: string, adminMode: boolean): Observable<ServiceChartLines> {
    const service = { subscriptionId, itemId, adminMode };
    const load = async ({ ui, load }: LazyServiceChartLines): Promise<ServiceChartLines> => {
      const [injector, token] = await Promise.all([this.injectors.load(ui), load()]);

      return injector.get(token).loadLines(service);
    };

    return from(
      Promise.all(this.sources.map((source) => load(source).catch(() => NO_CHART_LINES))).then(joinChartLines),
    );
  }
}
