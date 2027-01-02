import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcSummaryBarComponent,
  FpcSummaryCardComponent,
} from '@forepath/shared/frontend/ui-components';

import { ExchangeRatesFacade } from '../../state/exchange-rates/exchange-rates.facade';

const UNKNOWN = '-';

/** Which currencies the tenant uses, and which of them have no current rate. */
@Component({
  selector: 'decabill-exchange-rate-summary',
  imports: [FpcAlertComponent, FpcBadgeComponent, FpcSummaryBarComponent, FpcSummaryCardComponent],
  templateUrl: './exchange-rate-summary.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExchangeRateSummaryComponent {
  protected readonly facade = inject(ExchangeRatesFacade);

  protected readonly functionalLabel = $localize`:@@tax-currency-summaryFunctional:Functional currency`;
  protected readonly inUseLabel = $localize`:@@tax-currency-summaryInUse:Foreign currencies in use`;
  protected readonly missingLabel = $localize`:@@tax-currency-summaryMissing:Without current rate`;
  protected readonly latestEcbLabel = $localize`:@@tax-currency-summaryLatestEcb:Latest ECB rate`;

  protected readonly functionalCurrency = computed(() => this.facade.overview()?.functionalCurrency ?? UNKNOWN);
  protected readonly inUseCount = computed(() => String(this.facade.overview()?.currencies.length ?? UNKNOWN));
  protected readonly missingCount = computed(() => String(this.facade.overview()?.missingCurrencies.length ?? UNKNOWN));
  protected readonly latestEcb = computed(() => {
    const overview = this.facade.overview();

    return overview ? formatBillingDate(overview.latestEcbRateDate) : UNKNOWN;
  });
  protected readonly missingMessage = computed(() => {
    const currencies = this.facade.overview()?.missingCurrencies.join(', ');

    return currencies
      ? $localize`:@@tax-currency-missingWarning:No current exchange rate (at most 14 days old) for ${currencies}:currencies:. Amounts in these currencies are left out of converted totals until a rate exists.`
      : null;
  });
}
