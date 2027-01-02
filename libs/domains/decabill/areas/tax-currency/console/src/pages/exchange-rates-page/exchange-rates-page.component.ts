import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TAX_CURRENCY_AREA } from '@decabill/tax-currency-api';
import { FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';

import { ExchangeRateListComponent } from '../../components/exchange-rate-list/exchange-rate-list.component';
import { ExchangeRateModalComponent } from '../../components/exchange-rate-modal/exchange-rate-modal.component';
import { ExchangeRateSummaryComponent } from '../../components/exchange-rate-summary/exchange-rate-summary.component';
import { ExchangeRatesFacade } from '../../state/exchange-rates/exchange-rates.facade';

/** Currencies of the tenant and the exchange rates, which apply to the whole installation. */
@Component({
  selector: 'decabill-exchange-rates-page',
  imports: [
    ExchangeRateListComponent,
    ExchangeRateModalComponent,
    ExchangeRateSummaryComponent,
    FpcPageHeaderComponent,
  ],
  templateUrl: './exchange-rates-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column flex-grow-1 w-100 min-h-0 overflow-hidden' },
})
export class ExchangeRatesPageComponent {
  protected readonly title = $localize`:@@tax-currency-title:Exchange rates`;
  protected readonly isFormOpen = signal(false);

  constructor() {
    const facade = inject(ExchangeRatesFacade);

    facade.loadOverview();
    liveReload(TAX_CURRENCY_AREA, () => facade.reload());
  }
}
