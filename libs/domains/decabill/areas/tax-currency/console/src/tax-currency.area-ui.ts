import type { CanActivateFn, Route } from '@angular/router';
import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import { defineDecabillAreaUi, navigationUi } from '@forepath/decabill/frontend/util-contributor-host';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { taxCurrencyNavigation } from './labels/tax-currency-navigation.labels';
import { TAX_CURRENCY_SETTING_LABELS } from './labels/tax-currency-settings.labels';
import { taxCurrencyNotices } from './labels/tax-currency.notices';
import { ExchangeRatesService } from './services/exchange-rates.service';
import { exchangeRatesEffects } from './state/exchange-rates/exchange-rates.effects';
import { ExchangeRatesFacade } from './state/exchange-rates/exchange-rates.facade';
import { EXCHANGE_RATES_STATE, exchangeRatesReducer } from './state/exchange-rates/exchange-rates.reducer';

/** Exchange rates, and the settings for taxes and currencies. */
export default defineDecabillAreaUi({
  key: 'tax-currency',
  displayName: () => $localize`:@@tax-currency-page-title:Exchange rates`,
  labels: { settings: TAX_CURRENCY_SETTING_LABELS },
  notices: taxCurrencyNotices,
  contributes: [navigationUi(taxCurrencyNavigation)],
});

/** The list of exchange rates. The application decides who may open it. */
export function createTaxCurrencyRoutes(canActivate: CanActivateFn[], path = 'administration/exchange-rates'): Route[] {
  return [
    {
      path,
      pathMatch: 'full',
      canActivate,
      title: () => buildPageTitle($localize`:@@tax-currency-page-title:Exchange rates`),
      providers: [
        ExchangeRatesService,
        ExchangeRatesFacade,
        provideState(EXCHANGE_RATES_STATE, exchangeRatesReducer),
        provideEffects(exchangeRatesEffects),
      ],
      loadComponent: () =>
        import('./pages/exchange-rates-page/exchange-rates-page.component').then((m) => m.ExchangeRatesPageComponent),
    },
  ];
}
