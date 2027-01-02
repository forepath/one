import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  AdminBillingService,
  AdminSupplierInvoicesService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { TurnoverPartner } from '@forepath/decabill/frontend/util-contributor-host';
import { catchError, map, type Observable, of, switchMap, tap } from 'rxjs';

import {
  type AccountingSeriesChart,
  accountingMonthLabel,
  accountingSeriesChart,
} from '../../accounting/accounting-ui';
import { CostCenterChartComponent } from '../../cost-centers/cost-center-chart/cost-center-chart.component';
import { monthsAgoIso, todayIso } from '../profile-detail.util';

/** Revenue with a customer or spend at a supplier in the last twelve months. Moves with the invoices. */
@Component({
  selector: 'framework-turnover-chart',
  imports: [CostCenterChartComponent],
  templateUrl: './turnover-chart.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-panel__grow' },
})
export class TurnoverChartComponent {
  private readonly invoices = inject(AdminBillingService);
  private readonly supplierInvoices = inject(AdminSupplierInvoicesService);

  readonly partner = input.required<TurnoverPartner>();
  readonly partnerId = input.required<string>();
  readonly reloadToken = input(0);

  readonly chart = signal<AccountingSeriesChart | null>(null);
  readonly loading = signal(false);

  private readonly request = computed(() => ({
    partner: this.partner(),
    partnerId: this.partnerId(),
    reloadToken: this.reloadToken(),
  }));
  private readonly titles: Record<TurnoverPartner, string> = {
    customer: $localize`:@@featureProfileDetail-revenue:Revenue (last 12 months)`,
    supplier: $localize`:@@featureProfileDetail-spend:Spend (last 12 months)`,
  };

  constructor() {
    toObservable(this.request)
      .pipe(
        tap(() => this.loading.set(true)),
        switchMap(({ partner, partnerId }) =>
          partnerId ? this.loadChart(partner, partnerId).pipe(catchError(() => of(null))) : of(null),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((chart) => {
        this.chart.set(chart);
        this.loading.set(false);
      });
  }

  private loadChart(partner: TurnoverPartner, id: string): Observable<AccountingSeriesChart | null> {
    const period = { from: monthsAgoIso(11), to: todayIso(), groupBy: 'month' } as const;
    const summary =
      partner === 'customer'
        ? this.invoices.getStatisticsSummary({ userId: id, ...period })
        : this.supplierInvoices.getSummary({ supplierId: id, ...period });

    return summary.pipe(
      map(({ series, currency }) =>
        accountingSeriesChart(
          'bar',
          series.map(({ period: month }) => accountingMonthLabel(month)),
          [{ name: this.titles[partner], data: series.map(({ totalGross }) => totalGross) }],
          {
            money: true,
            currency,
            colors: [partner === 'customer' ? 'var(--bs-primary)' : 'var(--bs-danger)'],
          },
        ),
      ),
    );
  }
}
